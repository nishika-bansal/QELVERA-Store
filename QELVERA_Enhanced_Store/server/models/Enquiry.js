import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  category: String, details: { type: String, required: true },
  status: { type: String, enum: ['new','contacted','closed'], default: 'new' }
}, { timestamps: true });
export default mongoose.model('Enquiry', schema);
