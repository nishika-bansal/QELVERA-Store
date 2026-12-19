import { query, closePool } from './postgres.js';

export async function connectDB() {
  await query('select 1 as connected');
  console.log('Supabase PostgreSQL connected');
}

export async function disconnectDB() {
  await closePool();
}
