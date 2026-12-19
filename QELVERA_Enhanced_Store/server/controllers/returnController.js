import { query, withTransaction } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';

const mapReturn = r => ({
  ...r, _id: r.id, order: r.order || r.order_id, user: r.user || r.user_id,
  adminNote: r.admin_note, createdAt: r.created_at, updatedAt: r.updated_at
});

export const createReturn = asyncHandler(async (req, res) => {
  const { orderId, reason, type = 'return' } = req.body;
  if (!reason?.trim() || reason.length > 1000 || !['return','exchange'].includes(type)) {
    throw new AppError('Please provide a valid return reason and request type.', 400);
  }
  const orderResult = await query(
    `select id, updated_at from public.orders
     where id = $1 and user_id = $2 and status = 'delivered' limit 1`,
    [orderId, req.user.id]
  );
  const order = orderResult.rows[0];
  if (!order) throw new AppError('Only delivered orders can be returned or exchanged.', 400);
  const windowDays = Number(process.env.RETURN_WINDOW_DAYS || 7);
  if (Date.now() - new Date(order.updated_at).getTime() > windowDays * 86400000) {
    throw new AppError(`The ${windowDays}-day return window has closed.`, 400);
  }
  const existing = await query(
    `select id from public.return_requests
     where order_id = $1 and user_id = $2 and status not in ('rejected','completed','refunded') limit 1`,
    [order.id, req.user.id]
  );
  if (existing.rowCount) throw new AppError('A return or exchange request already exists for this order.', 409);
  const result = await query(
    `insert into public.return_requests (order_id, user_id, reason, type)
     values ($1,$2,$3,$4) returning *`,
    [order.id, req.user.id, reason.trim(), type]
  );
  res.status(201).json({ success: true, item: mapReturn(result.rows[0]) });
});

export const myReturns = asyncHandler(async (req, res) => {
  const result = await query(
    `select rr.*, jsonb_build_object('id',o.id,'_id',o.id,'orderNumber',o.order_number,'total',o.total) as order
     from public.return_requests rr join public.orders o on o.id = rr.order_id
     where rr.user_id = $1 order by rr.created_at desc`,
    [req.user.id]
  );
  res.json({ success: true, items: result.rows.map(mapReturn) });
});

export const adminReturns = asyncHandler(async (_req, res) => {
  const result = await query(
    `select rr.*,
       jsonb_build_object('id',u.id,'_id',u.id,'name',u.name,'email',u.email) as user,
       jsonb_build_object('id',o.id,'_id',o.id,'orderNumber',o.order_number,'total',o.total,'status',o.status) as order
     from public.return_requests rr
     join public.users u on u.id = rr.user_id
     join public.orders o on o.id = rr.order_id
     order by rr.created_at desc`
  );
  res.json({ success: true, items: result.rows.map(mapReturn) });
});

export const updateReturn = asyncHandler(async (req, res) => {
  const allowed = ['approved','rejected','picked_up','refunded','completed'];
  if (!allowed.includes(req.body.status)) throw new AppError('Invalid return status.', 400);
  const item = await withTransaction(async client => {
    const updated = await client.query(
      `update public.return_requests set status = $1, admin_note = $2, updated_at = now()
       where id = $3 returning *`,
      [req.body.status, String(req.body.adminNote || '').slice(0, 1000), req.params.id]
    );
    if (!updated.rowCount) return null;
    const row = updated.rows[0];
    if (req.body.status === 'refunded') {
      const order = await client.query(
        'select id, payment_provider from public.orders where id = $1',
        [row.order_id]
      );
      if (order.rows[0]?.payment_provider === 'paytm') {
        throw new AppError('Issue the refund in the Paytm merchant dashboard and reconcile it before marking this request refunded.', 409);
      }
      if (order.rowCount) {
        await client.query("update public.orders set payment_status = 'refunded', updated_at = now() where id = $1", [row.order_id]);
      }
    }
    return row;
  });
  if (!item) throw new AppError('Return request not found.', 404);
  res.json({ success: true, item: mapReturn(item) });
});
