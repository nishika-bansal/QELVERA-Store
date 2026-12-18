import crypto from 'node:crypto';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Coupon from '../models/Coupon.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { initiatePaytmPayment, getPaytmTransactionStatus, verifyPaytmCallback } from '../services/paytm.js';

const confirmPaidOrder = async (order, statusBody) => {
  const status = statusBody.txnStatus || statusBody.resultInfo?.resultStatus;
  const paytmOrderId = statusBody.orderId || statusBody.ORDERID;
  const amount = Number(statusBody.txnAmount ?? statusBody.TXNAMOUNT);
  if (paytmOrderId !== order.orderNumber || (Number.isFinite(amount) && Math.abs(amount - order.total) > 0.01)) {
    throw new AppError('Paytm transaction details do not match this order.', 400);
  }
  if (status === 'TXN_SUCCESS') {
    if (order.payment.status !== 'paid') {
      order.payment.status = 'paid';
      order.payment.paytmTxnId = statusBody.txnId || statusBody.TXNID || '';
      order.status = 'confirmed';
      order.statusHistory.push({ status: 'confirmed', note: 'Paytm payment verified with Transaction Status API' });
      await order.save();
      if (order.couponCode) await Coupon.updateOne({ code: order.couponCode }, { $inc: { usedCount: 1 } });
      for (const item of order.items) {
        const result = await Product.updateOne({ _id: item.product, stock: { $gte: item.qty } }, { $inc: { stock: -item.qty, sold: item.qty } });
        if (!result.modifiedCount) throw new AppError(`Stock reconciliation needed for ${item.name}. Contact store admin.`, 409);
      }
    }
    return 'paid';
  }
  if (status === 'TXN_FAILURE') {
    order.payment.status = 'failed';
    await order.save();
    return 'failed';
  }
  return 'pending';
};

export const createCheckout = asyncHandler(async (req, res) => {
  const { items, shippingAddress, paymentMethod = 'paytm', couponCode = '' } = req.body;
  if (!['paytm', 'cod'].includes(paymentMethod)) throw new AppError('Choose a valid payment method.', 400);
  if (!Array.isArray(items) || !items.length || items.length > 30) throw new AppError('Your bag is empty or invalid.', 400);
  for (const k of ['fullName','phone','line1','city','state','postalCode']) if (!shippingAddress?.[k]) throw new AppError(`Please provide ${k}.`, 400);
  const ids = items.map(x => x.productId);
  const products = await Product.find({ _id: { $in: ids }, isPublished: true });
  if (products.length !== new Set(ids).size) throw new AppError('One or more products are unavailable.', 400);
  const snapshots = items.map(x => {
    const p = products.find(y => String(y._id) === String(x.productId));
    const qty = Math.max(1, Math.min(10, Number(x.qty) || 1));
    if (p.stock < qty) throw new AppError(`${p.name} is out of stock for that quantity.`, 409);
    return { product: p._id, name: p.name, image: p.images?.[0]?.url || '', price: p.price, qty, size: x.size || '', color: x.color || '' };
  });
  const subtotal = snapshots.reduce((n, x) => n + x.price * x.qty, 0);
  const freeAt = Number(process.env.FREE_SHIPPING_ABOVE || 5000);
  const shipping = subtotal >= freeAt ? 0 : Number(process.env.SHIPPING_FLAT || 150);
  let discount = 0;
  let appliedCoupon = null;
  if (couponCode) {
    const code = String(couponCode).trim().toUpperCase();
    const coupon = await Coupon.findOne({ code, isActive: true });
    if (!coupon) throw new AppError('This coupon is invalid or inactive.', 400);
    if (coupon.expiresAt && coupon.expiresAt < new Date()) throw new AppError('This coupon has expired.', 400);
    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) throw new AppError('This coupon has reached its usage limit.', 400);
    if (subtotal < coupon.minOrder) throw new AppError(`Minimum order value for this coupon is ₹${coupon.minOrder}.`, 400);
    discount = coupon.type === 'percent' ? Math.round(subtotal * coupon.value / 100) : Math.min(subtotal, coupon.value);
    appliedCoupon = coupon;
  }
  const total = Math.max(0, subtotal + shipping - discount);
  const orderNumber = `QEL${Date.now().toString().slice(-9)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const order = await Order.create({ orderNumber, user: req.user._id, items: snapshots, shippingAddress, subtotal, discount, couponCode: appliedCoupon?.code || '', shipping, total, payment: { provider: paymentMethod, status: 'pending' }, status: paymentMethod === 'cod' ? 'confirmed' : 'pending_payment', statusHistory: [{ status: paymentMethod === 'cod' ? 'confirmed' : 'pending_payment', note: paymentMethod === 'cod' ? 'Cash on Delivery order placed' : 'Order created' }] });
  if (paymentMethod === 'cod') {
    const reserved = [];
    for (const item of snapshots) {
      const result = await Product.updateOne({ _id: item.product, stock: { $gte: item.qty } }, { $inc: { stock: -item.qty, sold: item.qty } });
      if (!result.modifiedCount) {
        for (const done of reserved) await Product.updateOne({ _id: done.product }, { $inc: { stock: done.qty, sold: -done.qty } });
        await Order.findByIdAndDelete(order._id);
        throw new AppError(`${item.name} is no longer available in the requested quantity.`, 409);
      }
      reserved.push(item);
    }
    if (appliedCoupon) { appliedCoupon.usedCount += 1; await appliedCoupon.save(); }
    return res.status(201).json({ success: true, cod: true, orderId: order._id, orderNumber, amount: Math.round(total * 100), currency: 'INR' });
  }
  try {
    const payment = await initiatePaytmPayment({ order, customer: req.user });
    order.payment.paytmOrderId = orderNumber;
    await order.save();
    res.status(201).json({ success: true, orderId: order._id, orderNumber, txnToken: payment.txnToken, mid: payment.mid, domain: payment.domain, amount: payment.amount });
  } catch (e) {
    await Order.findByIdAndDelete(order._id);
    throw e;
  }
});

export const verifyPaytmPayment = asyncHandler(async (req, res) => {
  const { orderId } = req.body;
  const order = await Order.findOne({ _id: orderId, user: req.user._id });
  if (!order) throw new AppError('Order not found.', 404);
  const statusBody = await getPaytmTransactionStatus(order.orderNumber);
  const paymentStatus = await confirmPaidOrder(order, statusBody);
  if (paymentStatus !== 'paid') throw new AppError(paymentStatus === 'failed' ? 'Payment failed. You can try again.' : 'Payment is still pending. Please check your orders shortly.', 409);
  res.json({ success: true, order, paymentStatus });
});

export const paytmCallback = asyncHandler(async (req, res) => {
  const params = req.method === 'GET' ? req.query : req.body;
  const statusBody = await verifyPaytmCallback(params);
  const order = await Order.findOne({ orderNumber: params.ORDERID });
  if (!order) throw new AppError('Order not found.', 404);
  const paymentStatus = await confirmPaidOrder(order, statusBody);
  const clientUrl = String(process.env.CLIENT_URL || '/').replace(/\/$/, '');
  const target = `${clientUrl}/?payment=${paymentStatus}&order=${encodeURIComponent(order.orderNumber)}`;
  res.redirect(303, target);
});

export const myOrders = asyncHandler(async (req, res) => {
  const items = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, items });
});
export const orderDetail = asyncHandler(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id });
  if (!order) throw new AppError('Order not found.', 404);
  res.json({ success: true, item: order });
});
export const adminOrders = asyncHandler(async (_req, res) => {
  res.json({ success: true, items: await Order.find().populate('user','name email').sort({ createdAt: -1 }).limit(300) });
});
export const updateOrderStatus = asyncHandler(async (req, res) => {
  const allowed = ['confirmed','processing','shipped','delivered','cancelled'];
  if (!allowed.includes(req.body.status)) throw new AppError('Invalid order status.', 400);
  const order = await Order.findById(req.params.id);
  if (!order) throw new AppError('Order not found.', 404);
  order.status = req.body.status;
  const tracking = {};
  for (const key of ['carrier','trackingNumber','trackingUrl']) if (req.body[key] !== undefined) tracking[key] = String(req.body[key]).slice(0, 500);
  order.tracking = { ...(order.tracking?.toObject?.() || order.tracking || {}), ...tracking };
  order.statusHistory.push({ status: req.body.status, note: req.body.note || `Order marked ${req.body.status}` });
  await order.save();
  res.json({ success: true, item: order });
});
