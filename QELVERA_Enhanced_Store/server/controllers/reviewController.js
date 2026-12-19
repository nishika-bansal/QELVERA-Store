import { query, withTransaction } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';

const mapReview = r => ({
  ...r, _id: r.id, product: r.product || r.product_id, user: r.user || r.user_id, order: r.order_id,
  isPublished: r.is_published, createdAt: r.created_at, updatedAt: r.updated_at
});

export const listReviews = asyncHandler(async (req, res) => {
  const result = await query(
    `select r.*, jsonb_build_object('id',u.id,'_id',u.id,'name',u.name) as user
     from public.reviews r join public.users u on u.id = r.user_id
     where r.product_id = $1 and r.is_published = true
     order by r.created_at desc`,
    [req.params.productId]
  );
  res.json({ success: true, items: result.rows.map(mapReview) });
});

export const createReview = asyncHandler(async (req, res) => {
  const { orderId, rating, title = '', comment = '' } = req.body;
  const score = Number(rating);
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new AppError('Rating must be from 1 to 5.', 400);
  const order = await query(
    `select o.id from public.orders o
     join public.order_items oi on oi.order_id = o.id
     where o.id = $1 and o.user_id = $2 and o.status = 'delivered' and oi.product_id = $3
     limit 1`,
    [orderId, req.user.id, req.params.productId]
  );
  if (!order.rowCount) throw new AppError('Only customers with a delivered order can review this product.', 403);

  const result = await withTransaction(async client => {
    const inserted = await client.query(
      `insert into public.reviews (product_id, user_id, order_id, rating, title, comment)
       values ($1,$2,$3,$4,$5,$6) returning *`,
      [req.params.productId, req.user.id, orderId, score, String(title).slice(0,100), String(comment).slice(0,1500)]
    );
    await client.query(
      `update public.products p set
         rating_avg = coalesce((select round(avg(r.rating)::numeric, 2) from public.reviews r where r.product_id = p.id and r.is_published = true), 0),
         rating_count = (select count(*)::int from public.reviews r where r.product_id = p.id and r.is_published = true),
         updated_at = now()
       where p.id = $1`,
      [req.params.productId]
    );
    return inserted.rows[0];
  });
  res.status(201).json({ success: true, item: mapReview(result) });
});

export const adminReviews = asyncHandler(async (_req, res) => {
  const result = await query(
    `select r.*, jsonb_build_object('id',p.id,'_id',p.id,'name',p.name) as product,
       jsonb_build_object('id',u.id,'_id',u.id,'name',u.name,'email',u.email) as user
     from public.reviews r
     join public.products p on p.id = r.product_id
     join public.users u on u.id = r.user_id
     order by r.created_at desc limit 300`
  );
  res.json({ success: true, items: result.rows.map(mapReview) });
});

export const moderateReview = asyncHandler(async (req, res) => {
  const result = await withTransaction(async client => {
    const updated = await client.query(
      'update public.reviews set is_published = $1, updated_at = now() where id = $2 returning *',
      [Boolean(req.body.isPublished), req.params.id]
    );
    if (!updated.rowCount) return null;
    const review = updated.rows[0];
    await client.query(
      `update public.products p set
         rating_avg = coalesce((select round(avg(r.rating)::numeric, 2) from public.reviews r where r.product_id = p.id and r.is_published = true), 0),
         rating_count = (select count(*)::int from public.reviews r where r.product_id = p.id and r.is_published = true),
         updated_at = now()
       where p.id = $1`,
      [review.product_id]
    );
    return review;
  });
  if (!result) throw new AppError('Review not found.', 404);
  res.json({ success: true, item: mapReview(result) });
});
