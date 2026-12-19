import { z } from 'zod';
import { query, withTransaction } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { priceCart } from '../services/pricing.js';

const itemsSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), size: z.string().optional(), color: z.string().optional(), qty: z.number().int().min(1).max(20) })).max(50),
  couponCode: z.string().optional()
});

export const quote = asyncHandler(async (req, res) => {
  const { items, couponCode } = itemsSchema.parse(req.body);
  res.json({ success: true, pricing: await priceCart(items, couponCode) });
});

export const getCart = asyncHandler(async (req, res) => {
  const result = await query(
    `select ci.product_id, ci.size, ci.color, ci.qty
     from public.carts c join public.cart_items ci on ci.cart_id = c.id
     where c.user_id = $1 order by ci.id`,
    [req.user.id]
  );
  res.json({ success: true, items: result.rows.map(i => ({ productId: i.product_id, size: i.size, color: i.color, qty: i.qty })) });
});

export const saveCart = asyncHandler(async (req, res) => {
  const { items } = itemsSchema.parse(req.body);
  await withTransaction(async client => {
    const cart = await client.query(
      `insert into public.carts (user_id) values ($1)
       on conflict (user_id) do update set updated_at = now()
       returning id`,
      [req.user.id]
    );
    const cartId = cart.rows[0].id;
    await client.query('delete from public.cart_items where cart_id = $1', [cartId]);
    for (const item of items) {
      await client.query(
        'insert into public.cart_items (cart_id, product_id, size, color, qty) values ($1, $2, $3, $4, $5)',
        [cartId, item.productId, item.size || '', item.color || '', item.qty]
      );
    }
  });
  res.json({ success: true });
});

export const getWishlist = asyncHandler(async (req, res) => {
  const result = await query(
    `select p.*, c.name as category_name, c.slug as category_slug
     from public.wishlists w
     join public.wishlist_items wi on wi.wishlist_id = w.id
     join public.products p on p.id = wi.product_id
     left join public.categories c on c.id = p.category_id
     where w.user_id = $1 and p.is_published = true
     order by wi.created_at desc`,
    [req.user.id]
  );
  const items = result.rows.map(p => ({
    ...p, _id: p.id, comparePrice: p.compare_price, isFeatured: p.is_featured,
    isNewArrival: p.is_new_arrival, isBestSeller: p.is_best_seller, isPublished: p.is_published,
    category: { id: p.category_id, name: p.category_name, slug: p.category_slug }
  }));
  res.json({ success: true, items });
});

export const toggleWishlist = asyncHandler(async (req, res) => {
  const product = await query('select id from public.products where id = $1', [req.params.productId]);
  if (!product.rowCount) throw new AppError('Product not found', 404);
  const wishlist = await query(
    `insert into public.wishlists (user_id) values ($1)
     on conflict (user_id) do update set updated_at = now()
     returning id`,
    [req.user.id]
  );
  const wishlistId = wishlist.rows[0].id;
  const existing = await query(
    'delete from public.wishlist_items where wishlist_id = $1 and product_id = $2 returning product_id',
    [wishlistId, req.params.productId]
  );
  const has = existing.rowCount > 0;
  if (!has) {
    await query('insert into public.wishlist_items (wishlist_id, product_id) values ($1, $2)', [wishlistId, req.params.productId]);
  }
  res.json({ success: true, inWishlist: !has });
});
