import { loadEnv } from '../env';

export interface ConfigAuth {
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** Já em minúsculas (o `loadEnv` normaliza). */
  ownerEmail: string;
}

/**
 * Variáveis que o login exige. `SUPABASE_URL` e `SUPABASE_ANON_KEY` são opcionais no schema geral
 * e passam a ser obrigatórias aqui. Lança erro citando só os NOMES (nunca valores).
 * Sem cache, para o teste poder trocar as variáveis.
 */
export function configAuth(source: Record<string, string | undefined> = process.env): ConfigAuth {
  const e = loadEnv(source);
  if (!e.SUPABASE_URL || !e.SUPABASE_ANON_KEY) {
    const faltando = [
      ...(e.SUPABASE_URL ? [] : ['SUPABASE_URL']),
      ...(e.SUPABASE_ANON_KEY ? [] : ['SUPABASE_ANON_KEY']),
    ];
    throw new Error(`Variáveis de ambiente do login ausentes: ${faltando.join(', ')}.`);
  }
  return {
    supabaseUrl: e.SUPABASE_URL,
    supabaseAnonKey: e.SUPABASE_ANON_KEY,
    ownerEmail: e.OWNER_EMAIL,
  };
}

/** `CRON_SECRET` do ambiente, ou `undefined` se ausente ou inválido (quem usa recusa tudo, fail-closed). */
export function segredoDoCron(
  source: Record<string, string | undefined> = process.env,
): string | undefined {
  try {
    return loadEnv(source).CRON_SECRET;
  } catch {
    return undefined;
  }
}
