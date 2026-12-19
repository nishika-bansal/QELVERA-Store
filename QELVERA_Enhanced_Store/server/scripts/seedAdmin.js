import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { query, closePool } from '../config/postgres.js';

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ chars) in server/.env, then run again.');
  process.exit(1);
}

try {
  const existing = await query("select id from public.users where role = 'admin' limit 1");
  if (existing.rowCount) {
    console.log('An admin already exists. Nothing changed.');
  } else {
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
    await query(
      `insert into public.users (name, email, password_hash, role)
       values ('QÉLVÉRA Admin', $1, $2, 'admin')`,
      [ADMIN_EMAIL.trim().toLowerCase(), passwordHash]
    );
    console.log('Admin created. Remove ADMIN_PASSWORD from .env now.');
  }
  await query("insert into public.brand_settings (brand_name) select 'QÉLVÉRA' where not exists (select 1 from public.brand_settings)");
} finally {
  await closePool();
}
