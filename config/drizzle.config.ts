import { defineConfig } from 'drizzle-kit';

// Migrações usam a conexão direta/sessão (porta 5432), nunca o pooler de transação (ADR-0027).
// Rode pelos scripts db:generate e db:migrate (ADR-0040): os caminhos partem da raiz.
// A URL vem só do ambiente; nunca escreva credenciais neste arquivo.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/infrastructure/database/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL_MIGRATIONS ?? '',
  },
});
