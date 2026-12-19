import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { query } from '../config/postgres.js';
import { AppError, asyncHandler } from '../utils/AppError.js';
import { registerSchema, loginSchema } from '../validators/auth.js';

const sign = (user) => jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
  expiresIn: process.env.JWT_EXPIRES_IN || '7d'
});
const publicUser = (user) => ({ id: user.id, name: user.name, email: user.email, role: user.role });

export const register = asyncHandler(async (req, res) => {
  const data = registerSchema.parse(req.body);
  const email = data.email.trim().toLowerCase();
  const existing = await query('select id from public.users where lower(email) = $1 limit 1', [email]);
  if (existing.rowCount) throw new AppError('Email already registered', 409);

  const passwordHash = await bcrypt.hash(data.password, 12);
  let result;
  try {
    result = await query(
      `insert into public.users (name, email, phone, password_hash, role)
       values ($1, $2, $3, $4, 'customer')
       returning id, name, email, role`,
      [data.name.trim(), email, data.phone || null, passwordHash]
    );
  } catch (error) {
    if (error.code === '23505') throw new AppError('Email already registered', 409);
    throw error;
  }
  const user = result.rows[0];
  res.status(201).json({ success: true, token: sign(user), user: publicUser(user) });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const result = await query(
    'select id, name, email, role, password_hash from public.users where lower(email) = $1 limit 1',
    [email.trim().toLowerCase()]
  );
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new AppError('Invalid email or password', 401);
  }
  res.json({ success: true, token: sign(user), user: publicUser(user) });
});

export const me = asyncHandler(async (req, res) => {
  res.json({ success: true, user: publicUser(req.user) });
});
