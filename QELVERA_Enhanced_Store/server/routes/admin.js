import { Router } from 'express';
import { protect, requireRole } from '../middleware/auth.js';
import * as P from '../controllers/productController.js';
import { categories, collections, couponAdmin } from '../controllers/catalogController.js';
const r = Router();
r.use(protect, requireRole('admin'));
r.get('/ping', (req, res) => res.json({ success: true, message: `Welcome, ${req.user.name}` }));
r.route('/products').get(P.adminList).post(P.adminCreate);
r.route('/products/:id').put(P.adminUpdate).delete(P.adminDelete);
for (const [path, c] of [['categories', categories], ['collections', collections]]) {
  r.route(`/${path}`).get(c.adminList).post(c.create);
  r.route(`/${path}/:id`).put(c.update).delete(c.remove);
}
r.route('/coupons').get(couponAdmin.list).post(couponAdmin.create);
r.route('/coupons/:id').put(couponAdmin.update).delete(couponAdmin.remove);
export default r;
