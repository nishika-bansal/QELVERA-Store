import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import BrandSettings from '../models/BrandSettings.js';

const { ADMIN_EMAIL, ADMIN_PASSWORD, MONGODB_URI } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ chars) in server/.env, then run again.');
  process.exit(1);
}
await mongoose.connect(MONGODB_URI);
if (await User.findOne({ role: 'admin' })) {
  console.log('An admin already exists. Nothing changed.');
} else {
  await User.create({ name: 'QÉLVÉRA Admin', email: ADMIN_EMAIL, password: ADMIN_PASSWORD, role: 'admin' });
  console.log('Admin created. Remove ADMIN_PASSWORD from .env now.');
}
if (!(await BrandSettings.findOne())) await BrandSettings.create({});
await mongoose.disconnect();
