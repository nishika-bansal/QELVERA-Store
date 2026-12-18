import Product from '../models/Product.js';
import Coupon from '../models/Coupon.js';
import { AppError } from '../utils/AppError.js';

const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
// Configurable through env. Confirm real GST/shipping rules with your accountant before launch.
const cfg = () => ({
  shippingFlat: num(process.env.SHIPPING_FLAT, 150),
  freeShippingAbove: num(process.env.FREE_SHIPPING_ABOVE, 5000),
  taxRate: num(process.env.TAX_RATE, 0.05)
});

export async function validateCoupon(code, subtotal) {
  const c = await Coupon.findOne({ code: String(code).trim().toUpperCase(), isActive: true });
  if (!c) throw new AppError('Invalid coupon code', 400);
  if (c.expiresAt && c.expiresAt < new Date()) throw new AppError('Coupon has expired', 400);
  if (c.usageLimit != null && c.usedCount >= c.usageLimit) throw new AppError('Coupon usage limit reached', 400);
  if (subtotal < c.minOrder) throw new AppError(`Minimum order for this coupon is ₹${c.minOrder}`, 400);
  const raw = c.type === 'percent' ? (subtotal * c.value) / 100 : c.value;
  return { coupon: c, discount: Math.min(Math.round(raw * 100) / 100, subtotal) };
}

// items: [{ productId, size, color, qty }]
export async function priceCart(items, couponCode) {
  if (!Array.isArray(items) || !items.length) throw new AppError('Cart is empty', 400);
  const ids = items.map((i) => i.productId);
  const products = await Product.find({ _id: { $in: ids }, isPublished: true });
  const map = new Map(products.map((p) => [String(p._id), p]));
  const lines = items.map((i) => {
    const p = map.get(String(i.productId));
    const qty = Math.max(1, Math.floor(num(i.qty, 1)));
    if (!p) throw new AppError('A product in your cart is no longer available', 400);
    if (p.sizes.length && !p.sizes.includes(i.size)) throw new AppError(`Please choose a valid size for ${p.name}`, 400);
    if (p.stock < qty) throw new AppError(`Only ${p.stock} left of ${p.name}`, 400);
    return { productId: p._id, name: p.name, slug: p.slug, image: p.images?.[0]?.url, size: i.size, color: i.color, qty, unitPrice: p.price, lineTotal: p.price * qty };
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
