import Enquiry from '../models/Enquiry.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
export const createEnquiry = asyncHandler(async (req, res) => {
  const { name, email, category, details } = req.body;
  if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(email || '') || !details?.trim()) throw new AppError('Please complete all required enquiry fields.', 400);
  const item = await Enquiry.create({ name, email, category, details });
  res.status(201).json({ success: true, message: 'Your design enquiry has been received.', item: { id: item._id } });
});
export const adminEnquiries = asyncHandler(async (_req, res) => res.json({ success: true, items: await Enquiry.find().sort({ createdAt: -1 }).limit(300) }));
export const updateEnquiry = asyncHandler(async (req, res) => {
  if (!['new','contacted','closed'].includes(req.body.status)) throw new AppError('Invalid enquiry status.', 400);
  const item = await Enquiry.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
  if (!item) throw new AppError('Enquiry not found.', 404);
  res.json({ success: true, item });
});
