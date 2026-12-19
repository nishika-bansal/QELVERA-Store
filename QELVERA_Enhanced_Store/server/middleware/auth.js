import jwt from 'jsonwebtoken';
import { query } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';

export const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new AppError('Not authenticated', 401);

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new AppError('Invalid or expired token', 401);
  }

  const result = await query(
    'select id, name, email, role from public.users where id = $1 limit 1',
    [payload.id]
  );
  const user = result.rows[0];
  if (!user) throw new AppError('User no longer exists', 401);
  req.user = user;
  next();
});

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(new AppError('Forbidden', 403));
