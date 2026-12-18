import ReturnRequest from '../models/ReturnRequest.js';
import Order from '../models/Order.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
export const createReturn = asyncHandler(async (req, res) => {
  const { orderId, reason, type = 'return' } = req.body;
  const order = await Order.findOne({ _id: orderId, user: req.user._id, status: 'delivered' });
  if (!order) throw new AppError('Only delivered orders can be returned or exchanged.', 400);
  const windowDays = Number(process.env.RETURN_WINDOW_DAYS || 7);
  if (Date.now() - new Date(order.updatedAt).getTime() > windowDays * 86400000) throw new AppError(`The ${windowDays}-day return window has closed.`, 400);
  const exists = await ReturnRequest.findOne({ order: order._id, user: req.user._id, status: { $nin: ['rejected', 'completed', 'refunded'] } });
  if (exists) throw new AppError('A return or exchange request already exists for this order.', 409);
  const item = await ReturnRequest.create({ order: order._id, user: req.user._id, reason, type });
  res.status(201).json({ success: true, item });
});
export const myReturns = asyncHandler(async (req, res) => res.json({ success: true, items: await ReturnRequest.find({ user: req.user._id }).populate('order', 'orderNumber total').sort({ createdAt: -1 }) }));
export const adminReturns = asyncHandler(async (_req, res) => res.json({ success: true, items: await ReturnRequest.find().populate('user','name email').populate('order','orderNumber total status').sort({ createdAt: -1 }) }));
export const updateReturn = asyncHandler(async (req, res) => {
  const allowed = ['approved','rejected','picked_up','refunded','completed'];
  if (!allowed.includes(req.body.status)) throw new AppError('Invalid return status.', 400);
  const item = await ReturnRequest.findByIdAndUpdate(req.params.id, { status: req.body.status, adminNote: String(req.body.adminNote || '').slice(0, 1000) }, { new: true });
  if (!item) throw new AppError('Return request not found.', 404);
  if (req.body.status === 'refunded') {
    const order = await Order.findById(item.order);
    if (order && order.payment.provider === 'paytm') throw new AppError('Issue the refund in the Paytm merchant dashboard and reconcile it before marking this request refunded.', 409);
    if (order) { order.payment.status = 'refunded'; await order.save(); }
  }
  res.json({ success: true, item });
});
