import { z } from 'zod';
import { query } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { slugify } from '../utils/slug.js';

const nameSchema = z.object({ name: z.string().min(2), description: z.string().optional(), isPublished: z.boolean().optional() }).passthrough();
const tables = {
  categories: { table: 'categories', columns: { name: 'name', description: 'description', isPublished: 'is_published', imageUrl: 'image_url', order: 'sort_order' } },
  collections: { table: 'collections', columns: { name: 'name', description: 'description', isPublished: 'is_published', bannerUrl: 'banner_url', isFeatured: 'is_featured' } }
};
const mapRow = row => {
  if (!row) return null;
  const mapped = { ...row, _id: row.id, isPublished: row.is_published, createdAt: row.created_at, updatedAt: row.updated_at };
  if ('image_url' in row) mapped.imageUrl = row.image_url;
  if ('banner_url' in row) mapped.bannerUrl = row.banner_url;
  if ('is_featured' in row) mapped.isFeatured = row.is_featured;
  if ('sort_order' in row) mapped.order = row.sort_order;
  return mapped;
};

export const crud = (kind) => {
  const config = tables[kind];
  return {
    publicList: asyncHandler(async (_req, res) => {
      const result = await query(`select * from public.${config.table} where is_published = true order by ${kind === 'categories' ? 'sort_order, created_at' : 'created_at'} asc`);
      res.json({ success: true, items: result.rows.map(mapRow) });
    }),
    adminList: asyncHandler(async (_req, res) => {
      const result = await query(`select * from public.${config.table} order by created_at asc`);
      res.json({ success: true, items: result.rows.map(mapRow) });
    }),
    create: asyncHandler(async (req, res) => {
      const d = nameSchema.parse(req.body);
      const keys = Object.keys(d).filter(k => k !== 'name' && config.columns[k]);
      const cols = ['name', 'slug', ...keys.map(k => config.columns[k])];
      const vals = [d.name.trim(), slugify(d.name), ...keys.map(k => d[k])];
      const placeholders = vals.map((_, i) => `$${i + 1}`);
      const result = await query(`insert into public.${config.table} (${cols.join(', ')}) values (${placeholders.join(', ')}) returning *`, vals);
      res.status(201).json({ success: true, item: mapRow(result.rows[0]) });
    }),
    update: asyncHandler(async (req, res) => {
      const d = nameSchema.partial().parse(req.body);
      const entries = Object.entries(d).filter(([k]) => config.columns[k]);
      if (d.name) entries.push(['slug', slugify(d.name)]);
      if (!entries.length) throw new AppError('No valid fields supplied', 400);
      const vals = entries.map(([,v]) => v);
      vals.push(req.params.id);
      const sets = entries.map(([k], i) => `${k === 'slug' ? 'slug' : config.columns[k]} = $${i + 1}`);
      const result = await query(`update public.${config.table} set ${sets.join(', ')}, updated_at = now() where id = $${vals.length} returning *`, vals);
      if (!result.rowCount) throw new AppError('Not found', 404);
      res.json({ success: true, item: mapRow(result.rows[0]) });
    }),
    remove: asyncHandler(async (req, res) => {
      const result = await query(`delete from public.${config.table} where id = $1 returning id`, [req.params.id]);
      if (!result.rowCount) throw new AppError('Not found', 404);
      res.json({ success: true });
    })
  };
};
export const categories = crud('categories');
export const collections = crud('collections');

const couponBaseSchema = z.object({
  code: z.string().min(3), type: z.enum(['percent', 'fixed']), value: z.number().positive(), minOrder: z.number().min(0).optional(),
  expiresAt: z.string().datetime().optional(), usageLimit: z.number().int().positive().optional(), isActive: z.boolean().optional()
});
const couponSchema = couponBaseSchema.refine(c => c.type !== 'percent' || c.value <= 100, 'Percent coupon cannot exceed 100');
const mapCoupon = c => ({ ...c, _id: c.id, minOrder: Number(c.min_order), expiresAt: c.expires_at, usageLimit: c.usage_limit, usedCount: c.used_count, isActive: c.is_active, createdAt: c.created_at, updatedAt: c.updated_at });

export const couponAdmin = {
  list: asyncHandler(async (_req, res) => {
    const result = await query('select * from public.coupons order by created_at desc');
    res.json({ success: true, items: result.rows.map(mapCoupon) });
  }),
  create: asyncHandler(async (req, res) => {
    const d = couponSchema.parse(req.body);
    const result = await query(
      `insert into public.coupons (code, type, value, min_order, expires_at, usage_limit, is_active)
       values ($1,$2,$3,$4,$5,$6,$7) returning *`,
      [d.code.trim().toUpperCase(), d.type, d.value, d.minOrder || 0, d.expiresAt || null, d.usageLimit || null, d.isActive ?? true]
    );
    res.status(201).json({ success: true, item: mapCoupon(result.rows[0]) });
  }),
  update: asyncHandler(async (req, res) => {
    const d = couponBaseSchema.partial().parse(req.body);
    if (d.type === 'percent' && d.value !== undefined && d.value > 100) throw new AppError('Percent coupon cannot exceed 100', 400);
    const fields = { code:'code', type:'type', value:'value', minOrder:'min_order', expiresAt:'expires_at', usageLimit:'usage_limit', isActive:'is_active' };
    const entries = Object.entries(d).filter(([k]) => fields[k]);
    if (!entries.length) throw new AppError('No valid coupon fields supplied', 400);
    const values = entries.map(([k,v]) => k === 'code' ? v.trim().toUpperCase() : v);
    values.push(req.params.id);
    const sets = entries.map(([k],i) => `${fields[k]} = $${i+1}`);
    const result = await query(`update public.coupons set ${sets.join(', ')}, updated_at = now() where id = $${values.length} returning *`, values);
    if (!result.rowCount) throw new AppError('Not found', 404);
    res.json({ success: true, item: mapCoupon(result.rows[0]) });
  }),
  remove: asyncHandler(async (req, res) => {
    await query('delete from public.coupons where id = $1', [req.params.id]);
    res.json({ success: true });
  })
};
