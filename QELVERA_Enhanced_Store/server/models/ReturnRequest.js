import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  reason: { type: String, required: true, maxlength: 1000 },
  type: { type: String, enum: ['return', 'exchange'], default: 'return' },
  status: { type: String, enum: ['requested', 'approved', 'rejected', 'picked_up', 'refunded', 'completed'], default: 'requested' },
  adminNote: String
}, { timestamps: true });
export default mongoose.model('ReturnRequest', schema);
