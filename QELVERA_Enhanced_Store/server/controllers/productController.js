import { query } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { slugify } from '../utils/slug.js';
import { z } from 'zod';

const productSchema = z.object({
  name: z.string().min(2).max(140), description: z.string().optional(), price: z.number().min(0),
  comparePrice: z.number().min(0).optional(), category: z.string(), collection_: z.string().optional().nullable(),
  images: z.array(z.object({ url: z.string().url(), publicId: z.string().optional(), alt: z.string().optional() })).optional(),
  sizes: z.array(z.string()).optional(), colors: z.array(z.object({ name: z.string(), hex: z.string().optional() })).optional(),
  stock: z.number().int().min(0).optional(), tags: z.array(z.string()).optional(),
  isFeatured: z.boolean().optional(), isNewArrival: z.boolean().optional(), isBestSeller: z.boolean().optional(),
  isPublished: z.boolean().optional(), seo: z.object({ title: z.string().optional(), description: z.string().optional() }).optional()
});

const mapProduct = (row) => {
  if (!row) return null;
  const { category_name, category_slug, ...p } = row;
  return {
    ...p,
    _id: p.id,
    comparePrice: p.compare_price,
    collection_: p.collection_id,
    isFeatured: p.is_featured,
    isNewArrival: p.is_new_arrival,
    isBestSeller: p.is_best_seller,
    isPublished: p.is_published,
    isDemo: p.is_demo,
    ratingAvg: Number(p.rating_avg || 0),
    ratingCount: p.rating_count,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    category: category_name ? { id: p.category_id, name: category_name, slug: category_slug } : p.category_id
  };
};
const productSelect = `select p.*, c.name as category_name, c.slug as category_slug
  from public.products p left join public.categories c on c.id = p.category_id`;

export const listProducts = asyncHandler(async (req, res) => {
  const { q, category, collection, minPrice, maxPrice, size, color, inStock, sort, flag } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(48, Math.max(1, Number(req.query.limit) || 12));
  const where = ['p.is_published = true'];
  const values = [];
  const add = (sql, value) => { values.push(value); where.push(sql.replace('?', `$${values.length}`)); };

  if (q) add(`to_tsvector('simple', coalesce(p.name,'') || ' ' || coalesce(p.description,'')) @@ plainto_tsquery('simple', ?)`, String(q));
  if (category) add('p.category_id = (select id from public.categories where slug = ?)', String(category));
  if (collection) add('p.collection_id = (select id from public.collections where slug = ?)', String(collection));
  if (minPrice !== undefined && minPrice !== '') add('p.price >= ?', Number(minPrice));
  if (maxPrice !== undefined && maxPrice !== '') add('p.price <= ?', Number(maxPrice));
  if (size) add('p.sizes @> ?::jsonb', JSON.stringify([String(size)]));
  if (color) add(`exists (select 1 from jsonb_array_elements(p.colors) col where lower(col->>'name') = lower(?))`, String(color));
  if (inStock === 'true') where.push('p.stock > 0');
  const flags = { isFeatured: 'is_featured', isNewArrival: 'is_new_arrival', isBestSeller: 'is_best_seller' };
  if (flags[flag]) where.push(`p.${flags[flag]} = true`);

  const orderBy = { price_asc: 'p.price asc', price_desc: 'p.price desc', popular: 'p.sold desc', newest: 'p.created_at desc' }[sort] || 'p.created_at desc';
  const count = await query(`select count(*)::int as total from public.products p where ${where.join(' and ')}`, values);
  const rows = await query(`${productSelect} where ${where.join(' and ')} order by ${orderBy} limit $${values.length + 1} offset $${values.length + 2}`, [...values, limit, (page - 1) * limit]);
  const total = count.rows[0].total;
  res.json({ success: true, items: rows.rows.map(mapProduct), page, pages: Math.ceil(total / limit), total });
});

export const getProduct = asyncHandler(async (req, res) => {
  const result = await query(`${productSelect} where p.slug = $1 and p.is_published = true limit 1`, [req.params.slug]);
  const p = mapProduct(result.rows[0]);
  if (!p) throw new AppError('Product not found', 404);
  const related = await query(`${productSelect} where p.category_id = $1 and p.id <> $2 and p.is_published = true order by p.created_at desc limit 4`, [p.category_id, p.id]);
  res.json({ success: true, item: p, related: related.rows.map(mapProduct) });
});

async function uniqueSlug(name, ignoreId) {
  const base = slugify(name) || 'product';
  let slug = base, n = 1;
  while (true) {
    const values = [slug];
    let sql = 'select id from public.products where slug = $1';
    if (ignoreId) { values.push(ignoreId); sql += ' and id <> $2'; }
    const found = await query(sql + ' limit 1', values);
    if (!found.rowCount) return slug;
    slug = `${base}-${++n}`;
  }
}

const columns = {
  name: 'name', description: 'description', price: 'price', comparePrice: 'compare_price',
  category: 'category_id', collection_: 'collection_id', images: 'images', sizes: 'sizes', colors: 'colors',
  stock: 'stock', tags: 'tags', isFeatured: 'is_featured', isNewArrival: 'is_new_arrival',
  isBestSeller: 'is_best_seller', isPublished: 'is_published', seo: 'seo'
};
const jsonFields = new Set(['images','sizes','colors','tags','seo']);
const toDbValue = (key, value) => jsonFields.has(key) ? JSON.stringify(value) : value;

export const adminList = asyncHandler(async (_req, res) => {
  const rows = await query(`${productSelect} order by p.created_at desc`);
  res.json({ success: true, items: rows.rows.map(mapProduct) });
});

export const adminCreate = asyncHandler(async (req, res) => {
  const d = productSchema.parse(req.body);
  const slug = await uniqueSlug(d.name);
  const keys = Object.keys(d);
  const dbCols = keys.map(k => columns[k]);
  const values = keys.map(k => toDbValue(k, d[k]));
  const placeholders = keys.map((k, i) => jsonFields.has(k) ? `$${i + 1}::jsonb` : `$${i + 1}`);
  const result = await query(
    `insert into public.products (slug, ${dbCols.join(', ')}) values ($${values.length + 1}, ${placeholders.join(', ')}) returning *`,
    [...values, slug]
  );
  res.status(201).json({ success: true, item: mapProduct(result.rows[0]) });
});

export const adminUpdate = asyncHandler(async (req, res) => {
  const d = productSchema.partial().parse(req.body);
  if (d.name) d.slug = await uniqueSlug(d.name, req.params.id);
  const entries = Object.entries(d).filter(([key]) => columns[key] || key === 'slug');
  if (!entries.length) throw new AppError('No valid product fields supplied', 400);
  const values = entries.map(([key, value]) => toDbValue(key, value));
  const assignments = entries.map(([key], i) => `${key === 'slug' ? 'slug' : columns[key]} = $${i + 1}${jsonFields.has(key) ? '::jsonb' : ''}`);
  values.push(req.params.id);
  const result = await query(`update public.products set ${assignments.join(', ')}, updated_at = now() where id = $${values.length} returning *`, values);
  if (!result.rowCount) throw new AppError('Product not found', 404);
  res.json({ success: true, item: mapProduct(result.rows[0]) });
});

export const adminDelete = asyncHandler(async (req, res) => {
  const result = await query('delete from public.products where id = $1 returning id', [req.params.id]);
  if (!result.rowCount) throw new AppError('Product not found', 404);
  res.json({ success: true });
});
