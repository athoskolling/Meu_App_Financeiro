// Cliente Drizzle (postgres.js), criado sob demanda e só no servidor.
// `prepare: false` por causa do pooler do Supabase em modo transação.

import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { env } from '../env';

let db: PostgresJsDatabase | undefined;

export function banco(): PostgresJsDatabase {
  db ??= drizzle(postgres(env().DATABASE_URL, { prepare: false }));
  return db;
}
