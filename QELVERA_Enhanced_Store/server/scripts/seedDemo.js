import 'dotenv/config';
import mongoose from 'mongoose';
import Category from '../models/Category.js';
import Product from '../models/Product.js';
import { slugify } from '../utils/slug.js';
await mongoose.connect(process.env.MONGODB_URI);
if (process.argv[2] === '--remove') {
  const r = await Product.deleteMany({ isDemo: true }); console.log(`Removed ${r.deletedCount} demo products`);
} else {
  const cats = {};
  for (const n of ['Bridal', 'Ethnic', 'Western']) cats[n] = await Category.findOneAndUpdate({ slug: slugify(n) }, { name: n, slug: slugify(n) }, { upsert: true, new: true });
  const demo = [['Ivory Silk Gown', 'Western', 18500], ['Champagne Lehenga', 'Bridal', 64000], ['Noir Cape Dress', 'Western', 22000],
    ['Gold Zari Saree', 'Ethnic', 31000], ['Nude Draped Kurta Set', 'Ethnic', 14500], ['Pearl Bridal Ensemble', 'Bridal', 89000]];
  for (const [name, c, price] of demo) await Product.findOneAndUpdate({ slug: slugify(name) }, {
    name, slug: slugify(name), price, category: cats[c]._id, sizes: ['XS', 'S', 'M', 'L'], stock: 10, isPublished: true, isDemo: true,
    isNewArrival: true, description: 'Demo product for development only.' }, { upsert: true });
  console.log('Demo data added. Remove later: npm run seed:demo -- --remove');
}
await mongoose.disconnect();
