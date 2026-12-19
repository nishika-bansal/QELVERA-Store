import { query } from '../config/postgres.js';
import { AppError } from '../utils/AppError.js';

const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
const cfg = () => ({
  shippingFlat: num(process.env.SHIPPING_FLAT, 150),
  freeShippingAbove: num(process.env.FREE_SHIPPING_ABOVE, 5000),
  taxRate: num(process.env.TAX_RATE, 0.05)
});

export async function validateCoupon(code, subtotal) {
  const result = await query(
    'select id, code, type, value, min_order, expires_at, usage_limit, used_count, is_active from public.coupons where code = $1 and is_active = true limit 1',
    [String(code).trim().toUpperCase()]
  );
  const c = result.rows[0];
  if (!c) throw new AppError('Invalid coupon code', 400);
  if (c.expires_at && new Date(c.expires_at) < new Date()) throw new AppError('Coupon has expired', 400);
  if (c.usage_limit != null && c.used_count >= c.usage_limit) throw new AppError('Coupon usage limit reached', 400);
  if (subtotal < Number(c.min_order)) throw new AppError(`Minimum order for this coupon is ₹${c.min_order}`, 400);
  const raw = c.type === 'percent' ? (subtotal * Number(c.value)) / 100 : Number(c.value);
  return {
    coupon: { ...c, minOrder: Number(c.min_order), usedCount: c.used_count, usageLimit: c.usage_limit, expiresAt: c.expires_at, isActive: c.is_active },
    discount: Math.min(Math.round(raw * 100) / 100, subtotal)
  };
}

export async function priceCart(items, couponCode) {
  if (!Array.isArray(items) || !items.length) throw new AppError('Cart is empty', 400);
  const ids = [...new Set(items.map(i => i.productId))];
  const result = await query(
    'select id, name, slug, images, sizes, stock, price from public.products where id = any($1::uuid[]) and is_published = true',
    [ids]
  );
  const map = new Map(result.rows.map(p => [String(p.id), p]));
  const lines = items.map((i) => {
    const p = map.get(String(i.productId));
    const qty = Math.max(1, Math.floor(num(i.qty, 1)));
    if (!p) throw new AppError('A product in your cart is no longer available', 400);
    const sizes = Array.isArray(p.sizes) ? p.sizes : [];
    if (sizes.length && !sizes.includes(i.size)) throw new AppError(`Please choose a valid size for ${p.name}`, 400);
    if (Number(p.stock) < qty) throw new AppError(`Only ${p.stock} left of ${p.name}`, 400);
    return {
      productId: p.id, name: p.name, slug: p.slug, image: p.images?.[0]?.url,
      size: i.size, color: i.color, qty, unitPrice: Number(p.price), lineTotal: Number(p.price) * qty
    };
  });
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  let discount = 0, coupon = null;
  if (couponCode) ({ coupon, discount } = await validateCoupon(couponCode, subtotal));
  const { shippingFlat, freeShippingAbove, taxRate } = cfg();
  const afterDiscount = subtotal - discount;
  const shipping = afterDiscount >= freeShippingAbove ? 0 : shippingFlat;
  const tax = Math.round(afterDiscount * taxRate * 100) / 100;
  const total = Math.round((afterDiscount + shipping + tax) * 100) / 100;
  return { lines, subtotal, discount, couponCode: coupon?.code || null, shipping, tax, total, currency: 'INR' };
}
