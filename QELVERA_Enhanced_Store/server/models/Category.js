import mongoose from 'mongoose';
const s = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  description: String, imageUrl: String, isPublished: { type: Boolean, default: true }, order: { type: Number, default: 0 }
}, { timestamps: true });
export default mongoose.model('Category', s);
