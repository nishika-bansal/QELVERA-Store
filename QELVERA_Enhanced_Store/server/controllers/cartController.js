import { z } from 'zod';
import Cart from '../models/Cart.js';
import Wishlist from '../models/Wishlist.js';
import Product from '../models/Product.js';
import { asyncHandler, AppError } from '../utils/AppError.js';
import { priceCart } from '../services/pricing.js';

const itemsSchema = z.object({
  items: z.array(z.object({ productId: z.string(), size: z.string().optional(), color: z.string().optional(), qty: z.number().int().min(1).max(20) })).max(50),
  couponCode: z.string().optional()
});

// Public: server-side price quote (never trust client totals)
export const quote = asyncHandler(async (req, res) => {
  const { items, couponCode } = itemsSchema.parse(req.body);
  res.json({ success: true, pricing: await priceCart(items, couponCode) });
});
export const getCart = asyncHandler(async (req, res) => {
  const c = await Cart.findOne({ user: req.user._id });
  res.json({ success: true, items: (c?.items || []).map((i) => ({ productId: i.product, size: i.size, color: i.color, qty: i.qty })) });
});
export const saveCart = asyncHandler(async (req, res) => {
  const { items } = itemsSchema.parse(req.body);
  await Cart.findOneAndUpdate({ user: req.user._id }, { items: items.map((i) => ({ product: i.productId, size: i.size, color: i.color, qty: i.qty })) }, { upsert: true });
  res.json({ success: true });
});

export const getWishlist = asyncHandler(async (req, res) => {
  const w = await Wishlist.findOne({ user: req.user._id }).populate({ path: 'products', match: { isPublished: true } });
  res.json({ success: true, items: w?.products || [] });
});
export const toggleWishlist = asyncHandler(async (req, res) => {
  if (!(await Product.exists({ _id: req.params.productId }))) throw new AppError('Product not found', 404);
  const w = (await Wishlist.findOne({ user: req.user._id })) || new Wishlist({ user: req.user._id, products: [] });
  const id = req.params.productId; const has = w.products.some((p) => String(p) === id);
  w.products = has ? w.products.filter((p) => String(p) !== id) : [...w.products, id];
  await w.save();
  res.json({ success: true, inWishlist: !has });
});
