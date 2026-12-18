import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { register, login, me } from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true });
const r = Router();
r.post('/register', limiter, register);
r.post('/login', limiter, login);
r.get('/me', protect, me);
export default r;
