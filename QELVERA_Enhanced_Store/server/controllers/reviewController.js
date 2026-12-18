import Review from '../models/Review.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import { AppError, asyncHandler } from '../utils/AppError.js';

export const listReviews = asyncHandler(async (req, res) => {
  const items = await Review.find({ product: req.params.productId, isPublished: true }).populate('user', 'name').sort({ createdAt: -1 });
  res.json({ success: true, items });
});
export const createReview = asyncHandler(async (req, res) => {
  const { orderId, rating, title = '', comment = '' } = req.body;
  if (!Number.isInteger(Number(rating)) || Number(rating) < 1 || Number(rating) > 5) throw new AppError('Rating must be from 1 to 5.', 400);
  const order = await Order.findOne({ _id: orderId, user: req.user._id, status: 'delivered', 'items.product': req.params.productId });
  if (!order) throw new AppError('Only customers with a delivered order can review this product.', 403);
  const review = await Review.create({ product: req.params.productId, user: req.user._id, order: order._id, rating: Number(rating), title, comment });
  const stats = await Review.aggregate([{ $match: { product: review.product, isPublished: true } }, { $group: { _id: '$product', avg: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  await Product.findByIdAndUpdate(review.product, { ratingAvg: stats[0]?.avg || 0, ratingCount: stats[0]?.count || 0 });
  res.status(201).json({ success: true, item: review });
});
export const adminReviews = asyncHandler(async (_req, res) => res.json({ success: true, items: await Review.find().populate('product','name').populate('user','name email').sort({ createdAt: -1 }).limit(300) }));
export const moderateReview = asyncHandler(async (req, res) => {
  const item = await Review.findByIdAndUpdate(req.params.id, { isPublished: Boolean(req.body.isPublished) }, { new: true });
  if (!item) throw new AppError('Review not found.', 404);
  const stats = await Review.aggregate([{ $match: { product: item.product, isPublished: true } }, { $group: { _id: '$product', avg: { $avg: '$rating' }, count: { $sum: 1 } } }]);
  await Product.findByIdAndUpdate(item.product, { ratingAvg: stats[0]?.avg || 0, ratingCount: stats[0]?.count || 0 });
  res.json({ success: true, item });
});
