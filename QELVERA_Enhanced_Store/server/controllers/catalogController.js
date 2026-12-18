import { z } from 'zod';
import Category from '../models/Category.js';
import Collection from '../models/Collection.js';
import Coupon from '../models/Coupon.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { slugify } from '../utils/slug.js';

const nameSchema = z.object({ name: z.string().min(2), description: z.string().optional(), isPublished: z.boolean().optional() }).passthrough();
// generic CRUD for Category / Collection
export const crud = (Model) => ({
  publicList: asyncHandler(async (_req, res) => res.json({ success: true, items: await Model.find({ isPublished: true }).sort({ createdAt: 1 }) })),
  adminList: asyncHandler(async (_req, res) => res.json({ success: true, items: await Model.find().sort({ createdAt: 1 }) })),
  create: asyncHandler(async (req, res) => { const d = nameSchema.parse(req.body); res.status(201).json({ success: true, item: await Model.create({ ...d, slug: slugify(d.name) }) }); }),
  update: asyncHandler(async (req, res) => {
    const d = nameSchema.partial().parse(req.body); if (d.name) d.slug = slugify(d.name);
    const x = await Model.findByIdAndUpdate(req.params.id, d, { new: true }); if (!x) throw new AppError('Not found', 404);
    res.json({ success: true, item: x });
  }),
  remove: asyncHandler(async (req, res) => { if (!(await Model.findByIdAndDelete(req.params.id))) throw new AppError('Not found', 404); res.json({ success: true }); })
});
export const categories = crud(Category);
export const collections = crud(Collection);

const couponSchema = z.object({
  code: z.string().min(3), type: z.enum(['percent', 'fixed']), value: z.number().positive(), minOrder: z.number().min(0).optional(),
  expiresAt: z.string().datetime().optional(), usageLimit: z.number().int().positive().optional(), isActive: z.boolean().optional()
}).refine((c) => c.type !== 'percent' || c.value <= 100, 'Percent coupon cannot exceed 100');
export const couponAdmin = {
  list: asyncHandler(async (_req, res) => res.json({ success: true, items: await Coupon.find().sort({ createdAt: -1 }) })),
  create: asyncHandler(async (req, res) => res.status(201).json({ success: true, item: await Coupon.create(couponSchema.parse(req.body)) })),
  update: asyncHandler(async (req, res) => {
    const x = await Coupon.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!x) throw new AppError('Not found', 404); res.json({ success: true, item: x });
  }),
  remove: asyncHandler(async (req, res) => { await Coupon.findByIdAndDelete(req.params.id); res.json({ success: true }); })
};
