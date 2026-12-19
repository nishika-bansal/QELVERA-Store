import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { query, closePool } from '../config/postgres.js';

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));

app.get('/api/health', (_req, res) => res.json({ success: true, brand: 'QÉLVÉRA', message: 'API is running' }));

const port = process.env.PORT || 5000;
try {
  await query('select 1');
  const server = app.listen(port, () => console.log(`QÉLVÉRA API listening on ${port}`));
  const shutdown = async () => {
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
} catch (error) {
  console.error('PostgreSQL connection failed:', error.message);
  process.exit(1);
}
