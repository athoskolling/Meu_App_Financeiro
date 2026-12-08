// Uso: DATABASE_URL_MIGRATIONS=... OWNER_EMAIL=... node scripts/seed.ts
// Carrega as categorias padrão do dono. Idempotente: pode rodar quantas vezes quiser, pois
// cada insert cai na restrição única `categories_user_parent_name_uq` (NULLS NOT DISTINCT).
import postgres from 'postgres';
// O Node exige a extensão `.ts`; o `tsc` do projeto não a aceita (TS5097), por isso o ignore.
// @ts-expect-error TS5097
import { CATEGORIAS_PADRAO } from '../src/infrastructure/database/categorias-padrao.ts';

const url = process.env.DATABASE_URL_MIGRATIONS;
const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
if (!url || !email) {
  console.error('Faltam DATABASE_URL_MIGRATIONS e/ou OWNER_EMAIL.');
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false });
try {
  await sql.begin(async (tx) => {
    await tx`INSERT INTO users (email) VALUES (${email}) ON CONFLICT (email) DO NOTHING`;
    const [dono] = await tx<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
    if (!dono) throw new Error('Usuário dono não encontrado após o upsert.');
    for (const raiz of CATEGORIAS_PADRAO) {
      await tx`INSERT INTO categories (user_id, name, parent_id) VALUES (${dono.id}, ${raiz.nome}, NULL)
        ON CONFLICT ON CONSTRAINT categories_user_parent_name_uq DO NOTHING`;
      if (raiz.filhas.length === 0) continue;
      const [pai] = await tx<{ id: string }[]>`SELECT id FROM categories
        WHERE user_id = ${dono.id} AND name = ${raiz.nome} AND parent_id IS NULL`;
      if (!pai) throw new Error('Categoria raiz não encontrada após o upsert.');
      for (const filha of raiz.filhas) {
        await tx`INSERT INTO categories (user_id, name, parent_id) VALUES (${dono.id}, ${filha}, ${pai.id})
          ON CONFLICT ON CONSTRAINT categories_user_parent_name_uq DO NOTHING`;
      }
    }
  });
  console.log('Categorias padrão carregadas.');
} finally {
  await sql.end();
}
