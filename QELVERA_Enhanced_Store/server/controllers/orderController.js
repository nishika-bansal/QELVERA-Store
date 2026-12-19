import crypto from 'node:crypto';
import { query, withTransaction } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { initiatePaytmPayment, getPaytmTransactionStatus, verifyPaytmCallback } from '../services/paytm.js';

const mapOrder = row => {
  if (!row) return null;
  const order = {
    ...row, _id: row.id, user: row.user || row.user_id,
    orderNumber: row.order_number, shippingAddress: row.shipping_address,
    couponCode: row.coupon_code, createdAt: row.created_at, updatedAt: row.updated_at,
    payment: {
      provider: row.payment_provider, status: row.payment_status,
      paytmOrderId: row.paytm_order_id, paytmTxnId: row.paytm_txn_id
    },
    tracking: row.tracking || {}, statusHistory: row.status_history || [],
    items: (row.items || []).map(i => ({ ...i, _id: i.id, product: i.product_id, qty: i.qty }))
  };
  return order;
};
const orderSelect = `select o.*,
  coalesce((select jsonb_agg(jsonb_build_object(
    'id', oi.id, 'product_id', oi.product_id, 'name', oi.name, 'image', oi.image,
    'price', oi.price, 'qty', oi.qty, 'size', oi.size, 'color', oi.color
  ) order by oi.id) from public.order_items oi where oi.order_id = o.id), '[]'::jsonb) as items
  from public.orders o`;

const confirmPaidOrder = async (order, statusBody) => {
  const status = statusBody.txnStatus || statusBody.resultInfo?.resultStatus;
  const paytmOrderId = statusBody.orderId || statusBody.ORDERID;
  const amount = Number(statusBody.txnAmount ?? statusBody.TXNAMOUNT);
  if (paytmOrderId !== order.order_number || (Number.isFinite(amount) && Math.abs(amount - Number(order.total)) > 0.01)) {
    throw new AppError('Paytm transaction details do not match this order.', 400);
  }
  if (status === 'TXN_SUCCESS') {
    await withTransaction(async client => {
      const locked = await client.query('select payment_status, coupon_code from public.orders where id = $1 for update', [order.id]);
      if (!locked.rowCount) throw new AppError('Order not found.', 404);
      if (locked.rows[0].payment_status !== 'paid') {
        for (const item of order.items || []) {
          const stock = await client.query(
            'update public.products set stock = stock - $1, sold = sold + $1, updated_at = now() where id = $2 and stock >= $1 returning id',
            [item.qty, item.product_id]
          );
          if (!stock.rowCount) throw new AppError(`Stock reconciliation needed for ${item.name}. Contact store admin.`, 409);
        }
        await client.query(
          `update public.orders set payment_status = 'paid', paytm_txn_id = $1, status = 'confirmed',
           status_history = status_history || $2::jsonb, updated_at = now() where id = $3`,
          [statusBody.txnId || statusBody.TXNID || '', JSON.stringify([{ status: 'confirmed', note: 'Paytm payment verified with Transaction Status API', at: new Date().toISOString() }]), order.id]
        );
        if (locked.rows[0].coupon_code) {
          await client.query('update public.coupons set used_count = used_count + 1, updated_at = now() where code = $1', [locked.rows[0].coupon_code]);
        }
      }
    });
    return 'paid';
  }
  if (status === 'TXN_FAILURE') {
    await query("update public.orders set payment_status = 'failed', updated_at = now() where id = $1", [order.id]);
    return 'failed';
  }
  return 'pending';
};

export const createCheckout = asyncHandler(async (req, res) => {
  const { items, shippingAddress, paymentMethod = 'paytm', couponCode = '' } = req.body;
  if (!['paytm', 'cod'].includes(paymentMethod)) throw new AppError('Choose a valid payment method.', 400);
  if (!Array.isArray(items) || !items.length || items.length > 30) throw new AppError('Your bag is empty or invalid.', 400);
  for (const key of ['fullName','phone','line1','city','state','postalCode']) {
    if (!shippingAddress?.[key]) throw new AppError(`Please provide ${key}.`, 400);
  }

  const ids = [...new Set(items.map(x => x.productId))];
  const productResult = await query(
    'select id, name, price, images, stock, is_published from public.products where id = any($1::uuid[])',
    [ids]
  );
  const products = productResult.rows.filter(p => p.is_published);
  if (products.length !== ids.length) throw new AppError('One or more products are unavailable.', 400);

  const snapshots = items.map(x => {
    const p = products.find(y => String(y.id) === String(x.productId));
    const qty = Math.max(1, Math.min(10, Number(x.qty) || 1));
    if (Number(p.stock) < qty) throw new AppError(`${p.name} is out of stock for that quantity.`, 409);
    return { product_id: p.id, name: p.name, image: p.images?.[0]?.url || '', price: Number(p.price), qty, size: x.size || '', color: x.color || '' };
  });
  const subtotal = snapshots.reduce((n, x) => n + x.price * x.qty, 0);
  const freeAt = Number(process.env.FREE_SHIPPING_ABOVE || 5000);
  const shipping = subtotal >= freeAt ? 0 : Number(process.env.SHIPPING_FLAT || 150);
  let discount = 0, appliedCoupon = null;
  if (couponCode) {
    const code = String(couponCode).trim().toUpperCase();
    const couponResult = await query(
      'select * from public.coupons where code = $1 and is_active = true limit 1',
      [code]
    );
    const coupon = couponResult.rows[0];
    if (!coupon) throw new AppError('This coupon is invalid or inactive.', 400);
    if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) throw new AppError('This coupon has expired.', 400);
    if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) throw new AppError('This coupon has reached its usage limit.', 400);
    if (subtotal < Number(coupon.min_order)) throw new AppError(`Minimum order value for this coupon is ₹${coupon.min_order}.`, 400);
    discount = coupon.type === 'percent' ? Math.round(subtotal * Number(coupon.value) / 100) : Math.min(subtotal, Number(coupon.value));
    appliedCoupon = coupon;
  }
  const total = Math.max(0, subtotal + shipping - discount);
  const orderNumber = `QEL${Date.now().toString().slice(-9)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

  const order = await withTransaction(async client => {
    const inserted = await client.query(
      `insert into public.orders
       (order_number, user_id, shipping_address, subtotal, discount, coupon_code, shipping, total,
        payment_provider, payment_status, status, status_history)
       values ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9,'pending',$10,$11::jsonb)
       returning *`,
      [orderNumber, req.user.id, JSON.stringify(shippingAddress), subtotal, discount, appliedCoupon?.code || null, shipping, total,
       paymentMethod, paymentMethod === 'cod' ? 'confirmed' : 'pending_payment',
       JSON.stringify([{ status: paymentMethod === 'cod' ? 'confirmed' : 'pending_payment', note: paymentMethod === 'cod' ? 'Cash on Delivery order placed' : 'Order created', at: new Date().toISOString() }])]
    );
    const saved = inserted.rows[0];
    for (const item of snapshots) {
      await client.query(
        `insert into public.order_items (order_id, product_id, product_snapshot, name, image, price, qty, size, color)
         values ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9)`,
        [saved.id, item.product_id, JSON.stringify(item), item.name, item.image, item.price, item.qty, item.size, item.color]
      );
    }
    if (paymentMethod === 'cod') {
      for (const item of snapshots) {
        const reserved = await client.query(
          'update public.products set stock = stock - $1, sold = sold + $1, updated_at = now() where id = $2 and stock >= $1 returning id',
          [item.qty, item.product_id]
        );
        if (!reserved.rowCount) throw new AppError(`${item.name} is no longer available in the requested quantity.`, 409);
      }
      if (appliedCoupon) {
        await client.query('update public.coupons set used_count = used_count + 1, updated_at = now() where id = $1', [appliedCoupon.id]);
      }
    }
    return saved;
  });

  if (paymentMethod === 'cod') {
    return res.status(201).json({ success: true, cod: true, orderId: order.id, orderNumber, amount: Math.round(total * 100), currency: 'INR' });
  }

  try {
    const payment = await initiatePaytmPayment({ order: { ...order, user: req.user.id, orderNumber, total, shippingAddress }, customer: req.user });
    await query('update public.orders set paytm_order_id = $1, updated_at = now() where id = $2', [orderNumber, order.id]);
    res.status(201).json({ success: true, orderId: order.id, orderNumber, txnToken: payment.txnToken, mid: payment.mid, domain: payment.domain, amount: payment.amount });
  } catch (error) {
    await query('delete from public.orders where id = $1', [order.id]);
    throw error;
  }
});

export const verifyPaytmPayment = asyncHandler(async (req, res) => {
  const { orderId } = req.body;
  const found = await query(`${orderSelect} where o.id = $1 and o.user_id = $2 limit 1`, [orderId, req.user.id]);
  const order = found.rows[0];
  if (!order) throw new AppError('Order not found.', 404);
  const statusBody = await getPaytmTransactionStatus(order.order_number);
  const paymentStatus = await confirmPaidOrder(order, statusBody);
  if (paymentStatus !== 'paid') throw new AppError(paymentStatus === 'failed' ? 'Payment failed. You can try again.' : 'Payment is still pending. Please check your orders shortly.', 409);
  const refreshed = await query(`${orderSelect} where o.id = $1`, [order.id]);
  res.json({ success: true, order: mapOrder(refreshed.rows[0]), paymentStatus });
});

export const paytmCallback = asyncHandler(async (req, res) => {
  const params = req.method === 'GET' ? req.query : req.body;
  const statusBody = await verifyPaytmCallback(params);
  const found = await query(`${orderSelect} where o.order_number = $1 limit 1`, [params.ORDERID]);
  const order = found.rows[0];
  if (!order) throw new AppError('Order not found.', 404);
  const paymentStatus = await confirmPaidOrder(order, statusBody);
  const clientUrl = String(process.env.CLIENT_URL || '/').replace(/\/$/, '');
  const target = `${clientUrl}/?payment=${paymentStatus}&order=${encodeURIComponent(order.order_number)}`;
  res.redirect(303, target);
});

export const myOrders = asyncHandler(async (req, res) => {
  const result = await query(`${orderSelect} where o.user_id = $1 order by o.created_at desc`, [req.user.id]);
  res.json({ success: true, items: result.rows.map(mapOrder) });
});

export const orderDetail = asyncHandler(async (req, res) => {
  const result = await query(`${orderSelect} where o.id = $1 and o.user_id = $2 limit 1`, [req.params.id, req.user.id]);
  if (!result.rowCount) throw new AppError('Order not found.', 404);
  res.json({ success: true, item: mapOrder(result.rows[0]) });
});

export const adminOrders = asyncHandler(async (_req, res) => {
  const result = await query(
    `${orderSelect.replace(' from public.orders o', '')},
     jsonb_build_object('id',u.id,'_id',u.id,'name',u.name,'email',u.email) as user
     from public.orders o join public.users u on u.id = o.user_id
     order by o.created_at desc limit 300`
  );
  res.json({ success: true, items: result.rows.map(mapOrder) });
});

export const updateOrderStatus = asyncHandler(async (req, res) => {
  const allowed = ['confirmed','processing','shipped','delivered','cancelled'];
  if (!allowed.includes(req.body.status)) throw new AppError('Invalid order status.', 400);
  const current = await query('select tracking, status_history from public.orders where id = $1', [req.params.id]);
  if (!current.rowCount) throw new AppError('Order not found.', 404);
  const tracking = { ...(current.rows[0].tracking || {}) };
  for (const key of ['carrier','trackingNumber','trackingUrl']) {
    if (req.body[key] !== undefined) tracking[key] = String(req.body[key]).slice(0, 500);
  }
  const history = [...(current.rows[0].status_history || []), {
    status: req.body.status, note: req.body.note || `Order marked ${req.body.status}`, at: new Date().toISOString()
  }];
  const result = await query(
    `update public.orders set status = $1, tracking = $2::jsonb, status_history = $3::jsonb,
     updated_at = now() where id = $4 returning *`,
    [req.body.status, JSON.stringify(tracking), JSON.stringify(history), req.params.id]
  );
  res.json({ success: true, item: mapOrder({ ...result.rows[0], items: [] }) });
});
