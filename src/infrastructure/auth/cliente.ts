import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { NextRequest, NextResponse } from 'next/server';
import type { ConfigAuth } from './config';

export interface ClienteAuth {
  supabase: SupabaseClient;
  /** Grava na resposta os cookies de sessão (e os cabeçalhos anti-cache) que o Supabase pediu. */
  aplicar: <T extends NextResponse>(resposta: T) => T;
}

type OpcoesCookie = Parameters<NextResponse['cookies']['set']>[2];

/**
 * Cliente do Supabase Auth para UMA requisição (nunca compartilhar entre requisições).
 * A sessão vive só em cookies (`@supabase/ssr`); o app não usa o cliente para ler tabelas (ADR-0027).
 * Os cookies novos (renovação, login, logout) são guardados e só vão para a resposta final em `aplicar`.
 */
export function criarClienteAuth(request: NextRequest, config: ConfigAuth): ClienteAuth {
  const pendentes: { name: string; value: string; options: OpcoesCookie }[] = [];
  const cabecalhos: Record<string, string> = {};

  const supabase = createServerClient(config.supabaseUrl, config.supabaseAnonKey, {
    // A auth é 100% no servidor (ADR-0027): o navegador nunca lê estes cookies. Valem na gravação
    // e na remoção, inclusive do verificador PKCE. `lax` mantém o retorno GET do Google funcionando.
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production' || request.nextUrl.protocol === 'https:',
      sameSite: 'lax',
      path: '/',
    },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookies, headers) => {
        for (const { name, value, options } of cookies) {
          // O proxy repassa a requisição adiante: a página já enxerga o token renovado.
          request.cookies.set(name, value);
          pendentes.push({ name, value, options });
        }
        Object.assign(cabecalhos, headers);
      },
    },
  });

  return {
    supabase,
    aplicar: (resposta) => {
      for (const { name, value, options } of pendentes) resposta.cookies.set(name, value, options);
      for (const [k, v] of Object.entries(cabecalhos)) resposta.headers.set(k, v);
      return resposta;
    },
  };
}
