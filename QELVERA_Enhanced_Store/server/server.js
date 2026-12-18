import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { connectDB } from './config/db.js';
import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import catalogRoutes from './routes/catalog.js';
import commerceRoutes from './routes/orders.js';
import { notFound, errorHandler } from './middleware/error.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 200 }));

app.get('/api/health', (_req, res) => res.json({ success: true, brand: 'QÉLVÉRA' }));
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', catalogRoutes);
app.use('/api', commerceRoutes);

app.use(notFound);
app.use((err, req, res, next) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ success: false, message: err.issues.map(i => i.message).join(', ') });
  }
  errorHandler(err, req, res, next);
});

const port = process.env.PORT || 5000;
connectDB().then(() => app.listen(port, () => console.log(`API on :${port}`)))
  .catch((e) => { console.error(e.message); process.exit(1); });
