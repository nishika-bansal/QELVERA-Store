import PaytmChecksum from 'paytmchecksum';
import { AppError } from '../utils/AppError.js';

export function paytmConfig() {
  const mid = process.env.PAYTM_MID;
  const merchantKey = process.env.PAYTM_MERCHANT_KEY;
  const websiteName = process.env.PAYTM_WEBSITE_NAME;
  const environment = (process.env.PAYTM_ENV || 'staging').toLowerCase();
  if (!mid || !merchantKey || !websiteName) {
    throw new AppError('Paytm payments are not configured. Please contact the store.', 503);
  }
  if (!['staging', 'production'].includes(environment)) throw new AppError('Invalid Paytm environment configuration.', 500);
  return {
    mid, merchantKey, websiteName, environment,
    domain: environment === 'production' ? 'https://secure.paytmpayments.com' : 'https://securestage.paytmpayments.com'
  };
}

async function signedPost(url, body, merchantKey) {
  const rawBody = JSON.stringify(body);
  const signature = await PaytmChecksum.generateSignature(rawBody, merchantKey);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body, head: { signature } }),
    signal: AbortSignal.timeout(20000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new AppError('Paytm could not process the request. Please try again.', 502);
  return data;
}

export async function initiatePaytmPayment({ order, customer }) {
  const cfg = paytmConfig();
  const callbackUrl = process.env.PAYTM_CALLBACK_URL || `${String(process.env.API_PUBLIC_URL || '').replace(/\/$/, '')}/api/paytm/callback`;
  if (!callbackUrl.startsWith('https://')) throw new AppError('Set PAYTM_CALLBACK_URL or API_PUBLIC_URL to your public HTTPS backend URL.', 503);
  const body = {
    requestType: 'Payment',
    mid: cfg.mid,
    websiteName: cfg.websiteName,
    orderId: order.orderNumber,
    callbackUrl,
    txnAmount: { value: Number(order.total).toFixed(2), currency: 'INR' },
    userInfo: {
      custId: String(order.user),
      email: customer?.email || '',
      mobile: order.shippingAddress?.phone || ''
    }
  };
  const url = `${cfg.domain}/theia/api/v1/initiateTransaction?mid=${encodeURIComponent(cfg.mid)}&orderId=${encodeURIComponent(order.orderNumber)}`;
  const result = await signedPost(url, body, cfg.merchantKey);
  if (result.body?.resultInfo?.resultStatus !== 'S' || !result.body?.txnToken) {
    throw new AppError(result.body?.resultInfo?.resultMsg || 'Paytm could not start this payment. Please try again.', 502);
  }
  return { txnToken: result.body.txnToken, mid: cfg.mid, domain: cfg.domain, amount: body.txnAmount.value, orderId: order.orderNumber };
}

export async function getPaytmTransactionStatus(orderNumber) {
  const cfg = paytmConfig();
  const body = { mid: cfg.mid, orderId: orderNumber };
  const data = await signedPost(`${cfg.domain}/v3/order/status`, body, cfg.merchantKey);
  if (!data.body || !data.head?.signature) throw new AppError('Paytm returned an incomplete payment status.', 502);
  const valid = await PaytmChecksum.verifySignature(JSON.stringify(data.body), cfg.merchantKey, data.head.signature);
  if (!valid) throw new AppError('Paytm payment status signature could not be verified.', 502);
  return data.body;
}

export async function verifyPaytmCallback(params) {
  const cfg = paytmConfig();
  const checksum = params.CHECKSUMHASH;
  if (!checksum) throw new AppError('Missing Paytm payment signature.', 400);
  const valid = await PaytmChecksum.verifySignature({ ...params }, cfg.merchantKey, checksum);
  if (!valid) throw new AppError('Invalid Paytm payment callback signature.', 400);
  return getPaytmTransactionStatus(params.ORDERID);
}
