import mongoose from 'mongoose';
const s = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, required: true },
  items: [{ product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' }, size: String, color: String, qty: { type: Number, min: 1, default: 1 } }]
}, { timestamps: true });
export default mongoose.model('Cart', s);
