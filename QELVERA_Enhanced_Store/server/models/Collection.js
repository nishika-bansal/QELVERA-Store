import mongoose from 'mongoose';
const s = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  description: String, bannerUrl: String, isFeatured: { type: Boolean, default: false }, isPublished: { type: Boolean, default: true }
}, { timestamps: true });
export default mongoose.model('Collection', s);
