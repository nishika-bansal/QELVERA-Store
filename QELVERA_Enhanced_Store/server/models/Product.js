import mongoose from 'mongoose';
const s = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 140 },
  slug: { type: String, required: true, unique: true, lowercase: true },
  description: { type: String, default: '' },
  price: { type: Number, required: true, min: 0 },
  comparePrice: { type: Number, min: 0 },
  category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
  collection_: { type: mongoose.Schema.Types.ObjectId, ref: 'Collection', index: true },
  images: [{ url: String, publicId: String, alt: String }],
  sizes: [String],
  colors: [{ name: String, hex: String }],
  stock: { type: Number, default: 0, min: 0 },
  tags: [String],
  isFeatured: { type: Boolean, default: false },
  isNewArrival: { type: Boolean, default: false },
  isBestSeller: { type: Boolean, default: false },
  isPublished: { type: Boolean, default: false, index: true },
  isDemo: { type: Boolean, default: false },
  sold: { type: Number, default: 0 },
  ratingAvg: { type: Number, default: 0 },
  ratingCount: { type: Number, default: 0 },
  seo: { title: String, description: String }
}, { timestamps: true });
s.index({ name: 'text', description: 'text', tags: 'text' });
s.index({ price: 1 });
export default mongoose.model('Product', s);
