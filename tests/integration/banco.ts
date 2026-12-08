// Apoio dos testes de integração (A6, ADR-0027 seções 4 e 5): um banco NOVO por arquivo de teste,
// criado a partir de DATABASE_URL_TEST, com as migrações de `drizzle/` aplicadas do zero.
// Nunca aponte DATABASE_URL_TEST para o Supabase de produção: ela precisa de um Postgres
// descartável (serviço do CI ou local) com um usuário que possa criar bancos e roles.
import { randomBytes } from 'node:crypto';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

export const URL_TESTE = process.env.DATABASE_URL_TEST?.trim() || undefined;

/** Fora do CI, sem a variável, os testes ficam `skip`. No CI a ausência é falha (ver `ci.test.ts`). */
export const MENSAGEM_SKIP =
  'SKIP: defina DATABASE_URL_TEST (Postgres descartável, ex.: postgres://postgres:postgres@127.0.0.1:5432/postgres) para rodar';

export const EMAIL_DONO = 'dono@exemplo.test';

const silencioso = () => undefined;

export interface BancoTeste {
  readonly nome: string;
  /** Conexão privilegiada (dona do banco) no banco novo. */
  readonly sql: postgres.Sql;
  readonly urlPrivilegiada: string;
  urlDe(usuario: string, senha: string): string;
  conectar(url?: string, max?: number): postgres.Sql;
  encerrar(): Promise<void>;
}

function trocarBanco(url: string, banco: string, usuario?: string, senha?: string): string {
  const u = new URL(url);
  u.pathname = `/${banco}`;
  if (usuario !== undefined) u.username = usuario;
  if (senha !== undefined) u.password = senha;
  return u.toString();
}

/** Cria um banco vazio, aplica as migrações de `drizzle/` e devolve as conexões. */
export async function criarBancoTeste(): Promise<BancoTeste> {
  if (!URL_TESTE) throw new Error(MENSAGEM_SKIP);
  const base = URL_TESTE;
  const nome = `mf_teste_${randomBytes(6).toString('hex')}`;
  const admin = postgres(base, { max: 1, prepare: false, onnotice: silencioso });
  try {
    await admin.unsafe(`CREATE DATABASE "${nome}"`);
  } finally {
    await admin.end();
  }

  const urlPrivilegiada = trocarBanco(base, nome);
  const abertas: postgres.Sql[] = [];
  const conectar = (url = urlPrivilegiada, max = 1) => {
    const c = postgres(url, { max, prepare: false, onnotice: silencioso });
    abertas.push(c);
    return c;
  };
  const sql = conectar(urlPrivilegiada, 10);
  const migrador = postgres(urlPrivilegiada, { max: 1, onnotice: silencioso });
  try {
    await migrate(drizzle(migrador), { migrationsFolder: 'drizzle' });
  } finally {
    await migrador.end();
  }

  return {
    nome,
    sql,
    urlPrivilegiada,
    urlDe: (usuario, senha) => trocarBanco(base, nome, usuario, senha),
    conectar,
    async encerrar() {
      await Promise.allSettled(abertas.map((c) => c.end({ timeout: 2 })));
      const limpeza = postgres(base, { max: 1, prepare: false, onnotice: silencioso });
      try {
        await limpeza.unsafe(`DROP DATABASE IF EXISTS "${nome}" WITH (FORCE)`);
      } finally {
        await limpeza.end();
      }
    },
  };
}

/** Remove papéis de cluster criados pelos testes (eles não morrem com o `DROP DATABASE`). */
export async function removerPapeis(papeis: readonly string[]): Promise<void> {
  if (!URL_TESTE) return;
  const adm = postgres(URL_TESTE, { max: 1, prepare: false, onnotice: silencioso });
  try {
    for (const papel of papeis) await adm.unsafe(`DROP ROLE IF EXISTS "${papel}"`);
  } finally {
    await adm.end();
  }
}

export async function criarUsuarioEConta(sql: postgres.Sql, email = EMAIL_DONO) {
  const [u] = await sql<{ id: string }[]>`INSERT INTO users (email) VALUES (${email}) RETURNING id`;
  if (!u) throw new Error('usuário não criado');
  const [c] = await sql<{ id: string }[]>`
    INSERT INTO accounts (user_id, name, type) VALUES (${u.id}, 'Conta sintética', 'checking')
    RETURNING id`;
  if (!c) throw new Error('conta não criada');
  return { userId: u.id, accountId: c.id };
}

export async function contar(sql: postgres.Sql, consulta: string): Promise<number> {
  const linhas = await sql.unsafe<{ n: number }[]>(
    `SELECT count(*)::int AS n FROM (${consulta}) q`,
  );
  return linhas[0]?.n ?? 0;
}
