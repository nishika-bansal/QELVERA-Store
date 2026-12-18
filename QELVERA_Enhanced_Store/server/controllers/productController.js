import Product from '../models/Product.js';
import Category from '../models/Category.js';
import Collection from '../models/Collection.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { slugify } from '../utils/slug.js';
import { z } from 'zod';

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const listProducts = asyncHandler(async (req, res) => {
  const { q, category, collection, minPrice, maxPrice, size, color, inStock, sort, flag } = req.query;
  const page = Math.max(1, +req.query.page || 1);
  const limit = Math.min(48, Math.max(1, +req.query.limit || 12));
  const f = { isPublished: true };
  if (q) f.$text = { $search: String(q) };
  if (category) { const c = await Category.findOne({ slug: category }); f.category = c ? c._id : null; }
  if (collection) { const c = await Collection.findOne({ slug: collection }); f.collection_ = c ? c._id : null; }
  if (minPrice || maxPrice) f.price = { ...(minPrice && { $gte: +minPrice }), ...(maxPrice && { $lte: +maxPrice }) };
  if (size) f.sizes = size;
  if (color) f['colors.name'] = new RegExp(`^${esc(color)}$`, 'i');
  if (inStock === 'true') f.stock = { $gt: 0 };
  if (['isFeatured', 'isNewArrival', 'isBestSeller'].includes(flag)) f[flag] = true;
  const sorts = { price_asc: { price: 1 }, price_desc: { price: -1 }, popular: { sold: -1 }, newest: { createdAt: -1 } };
  const [items, total] = await Promise.all([
    Product.find(f).populate('category', 'name slug').sort(sorts[sort] || { createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Product.countDocuments(f)
  ]);
  res.json({ success: true, items, page, pages: Math.ceil(total / limit), total });
});

export const getProduct = asyncHandler(async (req, res) => {
  const p = await Product.findOne({ slug: req.params.slug, isPublished: true }).populate('category', 'name slug');
  if (!p) throw new AppError('Product not found', 404);
  const related = await Product.find({ category: p.category._id, _id: { $ne: p._id }, isPublished: true }).limit(4);
  res.json({ success: true, item: p, related });
});

const productSchema = z.object({
  name: z.string().min(2).max(140), description: z.string().optional(), price: z.number().min(0),
  comparePrice: z.number().min(0).optional(), category: z.string(), collection_: z.string().optional().nullable(),
  images: z.array(z.object({ url: z.string().url(), publicId: z.string().optional(), alt: z.string().optional() })).optional(),
  sizes: z.array(z.string()).optional(), colors: z.array(z.object({ name: z.string(), hex: z.string().optional() })).optional(),
  stock: z.number().int().min(0).optional(), tags: z.array(z.string()).optional(),
  isFeatured: z.boolean().optional(), isNewArrival: z.boolean().optional(), isBestSeller: z.boolean().optional(),
  isPublished: z.boolean().optional(), seo: z.object({ title: z.string().optional(), description: z.string().optional() }).optional()
});

async function uniqueSlug(name, ignoreId) {
  const base = slugify(name) || 'product'; let slug = base, n = 1;
  while (await Product.findOne({ slug, _id: { $ne: ignoreId } })) slug = `${base}-${++n}`;
  return slug;
}

export const adminList = asyncHandler(async (_req, res) => {
  res.json({ success: true, items: await Product.find().populate('category', 'name').sort({ createdAt: -1 }) });
});
export const adminCreate = asyncHandler(async (req, res) => {
  const d = productSchema.parse(req.body);
  res.status(201).json({ success: true, item: await Product.create({ ...d, slug: await uniqueSlug(d.name) }) });
});
export const adminUpdate = asyncHandler(async (req, res) => {
  const d = productSchema.partial().parse(req.body);
  if (d.name) d.slug = await uniqueSlug(d.name, req.params.id);
  const p = await Product.findByIdAndUpdate(req.params.id, d, { new: true, runValidators: true });
  if (!p) throw new AppError('Product not found', 404);
  res.json({ success: true, item: p });
});
export const adminDelete = asyncHandler(async (req, res) => {
  if (!(await Product.findByIdAndDelete(req.params.id))) throw new AppError('Product not found', 404);
  res.json({ success: true });
});
