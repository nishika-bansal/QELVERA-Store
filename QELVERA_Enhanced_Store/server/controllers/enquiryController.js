import { query } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';

const mapEnquiry = item => ({ ...item, _id: item.id, createdAt: item.created_at, updatedAt: item.updated_at });

export const createEnquiry = asyncHandler(async (req, res) => {
  const { name, email, category, details } = req.body;
  if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(email || '') || !details?.trim()) {
    throw new AppError('Please complete all required enquiry fields.', 400);
  }
  const result = await query(
    'insert into public.enquiries (name, email, category, details) values ($1,$2,$3,$4) returning id',
    [name.trim(), email.trim().toLowerCase(), category || null, details.trim()]
  );
  res.status(201).json({ success: true, message: 'Your design enquiry has been received.', item: { id: result.rows[0].id } });
});

export const adminEnquiries = asyncHandler(async (_req, res) => {
  const result = await query('select * from public.enquiries order by created_at desc limit 300');
  res.json({ success: true, items: result.rows.map(mapEnquiry) });
});

export const updateEnquiry = asyncHandler(async (req, res) => {
  if (!['new','contacted','closed'].includes(req.body.status)) throw new AppError('Invalid enquiry status.', 400);
  const result = await query(
    'update public.enquiries set status = $1, updated_at = now() where id = $2 returning *',
    [req.body.status, req.params.id]
  );
  if (!result.rowCount) throw new AppError('Enquiry not found.', 404);
  res.json({ success: true, item: mapEnquiry(result.rows[0]) });
});
