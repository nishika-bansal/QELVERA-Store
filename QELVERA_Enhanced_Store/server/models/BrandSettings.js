import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  brandName: { type: String, default: 'QÉLVÉRA' },
  tagline: { type: String, default: 'THE ART OF BEING YOU' },
  description: String,
  logoUrl: String,
  monogramUrl: String,
  faviconUrl: String,
  colors: {
    primary: { type: String, default: '#0B0B0B' },
    ivory: { type: String, default: '#FAF7F0' },
    champagne: { type: String, default: '#E8DCC4' },
    nude: { type: String, default: '#E6CFC0' },
    gold: { type: String, default: '#B8975A' }
  },
  contact: { email: String, phone: String, whatsapp: String, address: String },
  social: { instagram: String, facebook: String, pinterest: String, youtube: String },
  analytics: { googleAnalyticsId: String, metaPixelId: String }
}, { timestamps: true });

export default mongoose.model('BrandSettings', schema);
