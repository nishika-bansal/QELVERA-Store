import mongoose from 'mongoose';
const itemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  name: { type: String, required: true }, image: String, price: { type: Number, required: true },
  qty: { type: Number, min: 1, required: true }, size: String, color: String
}, { _id: false });
const orderSchema = new mongoose.Schema({
  orderNumber: { type: String, unique: true, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  items: [itemSchema],
  shippingAddress: { fullName: String, phone: String, line1: String, line2: String, city: String, state: String, postalCode: String, country: { type: String, default: 'India' } },
  subtotal: Number, discount: { type: Number, default: 0 }, couponCode: String, shipping: Number, total: Number,
  payment: { provider: { type: String, enum: ['paytm','cod'], default: 'paytm' }, status: { type: String, enum: ['pending','paid','failed','refunded'], default: 'pending' }, paytmOrderId: String, paytmTxnId: String },
  status: { type: String, enum: ['pending_payment','confirmed','processing','shipped','delivered','cancelled'], default: 'pending_payment' },
  tracking: { carrier: String, trackingNumber: String, trackingUrl: String, note: String },
  statusHistory: [{ status: String, note: String, at: { type: Date, default: Date.now } }]
}, { timestamps: true });
export default mongoose.model('Order', orderSchema);
