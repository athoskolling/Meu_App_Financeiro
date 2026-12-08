import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock do Supabase: nenhuma conta nem rede reais. Valores sintéticos.
const auth = {
  getClaims: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  signInWithOAuth: vi.fn(),
  signOut: vi.fn(),
};
type SetAll = (c: { name: string; value: string; options: object }[], h: object) => void;
const opcoesRecebidas: { cookieOptions?: Record<string, unknown> }[] = [];
vi.mock('@supabase/ssr', () => ({
  createServerClient: (
    _url: string,
    _key: string,
    opts: { cookieOptions?: Record<string, unknown>; cookies: { setAll: SetAll } },
  ) => (
    opcoesRecebidas.push(opts),
    {
      auth: {
        ...auth,
        // Simula o Supabase gravando o cookie de sessão ao trocar o código.
        exchangeCodeForSession: async (code: string) => {
          const r: unknown = await auth.exchangeCodeForSession(code);
          opts.cookies.setAll([{ name: 'sb-teste-auth-token', value: 'x', options: {} }], {
            'cache-control': 'no-store',
          });
          return r;
        },
      },
    }
  ),
}));

import { GET as callback } from '../../../src/app/api/auth/callback/route';
import { POST as login } from '../../../src/app/api/auth/login/route';
import { POST as logout } from '../../../src/app/api/auth/logout/route';
import { proxy } from '../../../src/proxy';

const DONO = 'dono@example.com';
const base = 'http://localhost:3000';

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://u:p@127.0.0.1:5432/db');
  vi.stubEnv('OWNER_EMAIL', DONO);
  vi.stubEnv('SUPABASE_URL', 'https://projeto.supabase.co');
  vi.stubEnv('SUPABASE_ANON_KEY', 'chave-anon-sintetica');
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  auth.signOut.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  Object.values(auth).forEach((f) => f.mockReset());
});

const req = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(base + path, init);
const claims = (email?: string) =>
  auth.getClaims.mockResolvedValue({ data: email ? { claims: { email } } : null, error: null });
const destino = (r: Response) => {
  const l = r.headers.get('location');
  return l ? new URL(l).pathname + new URL(l).search : null;
};

describe('proxy: sem sessão', () => {
  it('página vai para /entrar', async () => {
    claims();
    const r = await proxy(req('/transacoes'));
    expect(r.status).toBe(307);
    expect(destino(r)).toBe('/entrar');
  });

  it('API devolve 401', async () => {
    claims();
    const r = await proxy(req('/api/exportar?formato=csv'));
    expect(r.status).toBe(401);
  });

  it('a tela de login e as rotas de auth passam sem sessão', async () => {
    for (const p of ['/entrar', '/api/auth/login', '/api/auth/callback', '/api/auth/logout']) {
      const r = await proxy(req(p));
      expect(r.headers.get('location')).toBeNull();
      expect(r.status).toBe(200);
    }
    expect(auth.getClaims).not.toHaveBeenCalled();
  });

  describe('cron', () => {
    const SEGREDO = 'c'.repeat(32);
    const cron = (authorization?: string) =>
      proxy(
        req('/api/cron/sincronizar', authorization ? { headers: { authorization } } : undefined),
      );
    beforeEach(() => {
      claims();
      vi.stubEnv('CRON_SECRET', SEGREDO);
    });

    it('token certo passa', async () => {
      expect((await cron(`Bearer ${SEGREDO}`)).status).toBe(200);
    });
    it('sem cabeçalho, Bearer vazio ou token errado são recusados', async () => {
      expect((await cron()).status).toBe(401);
      expect((await cron('Bearer ')).status).toBe(401);
      expect((await cron(`Bearer ${'d'.repeat(32)}`)).status).toBe(401);
      expect((await cron('Bearer curto')).status).toBe(401);
    });
    it('sem CRON_SECRET configurado, nada passa', async () => {
      vi.stubEnv('CRON_SECRET', '');
      expect((await cron(`Bearer ${SEGREDO}`)).status).toBe(401);
      expect((await cron('Bearer ')).status).toBe(401);
    });
  });

  it('caminho com extensão de imagem não escapa da guarda', async () => {
    claims();
    expect((await proxy(req('/api/x/1.png'))).status).toBe(401);
  });
});

describe('proxy: com sessão', () => {
  it('o dono passa (sem diferenciar maiúsculas)', async () => {
    claims('Dono@Example.com');
    const r = await proxy(req('/'));
    expect(r.status).toBe(200);
  });

  it('outra conta: página vai para /entrar?erro=recusado e a sessão é encerrada', async () => {
    claims('outra@example.com');
    const r = await proxy(req('/'));
    expect(destino(r)).toBe('/entrar?erro=recusado');
    expect(auth.signOut).toHaveBeenCalled();
  });

  it('outra conta: API devolve 401', async () => {
    claims('outra@example.com');
    expect((await proxy(req('/api/exportar?formato=json'))).status).toBe(401);
  });

  it('falha ao validar a sessão não libera: página vai para falha, API 503', async () => {
    auth.getClaims.mockRejectedValue(new Error('rede'));
    expect(destino(await proxy(req('/')))).toBe('/entrar?erro=falha');
    expect((await proxy(req('/api/exportar'))).status).toBe(503);
  });

  it('login mal configurado não libera', async () => {
    vi.stubEnv('SUPABASE_URL', '');
    expect((await proxy(req('/api/exportar'))).status).toBe(503);
  });
});

describe('callback do Google', () => {
  it('o dono entra e vai para a página inicial, com os cookies da sessão', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: { user: { email: DONO } } },
      error: null,
    });
    const r = await callback(req('/api/auth/callback?code=abc'));
    expect(destino(r)).toBe('/');
    expect(r.cookies.get('sb-teste-auth-token')).toBeDefined();
  });

  it('outra conta Google é recusada e a sessão é encerrada', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: { user: { email: 'outra@example.com' } } },
      error: null,
    });
    const r = await callback(req('/api/auth/callback?code=abc'));
    expect(destino(r)).toBe('/entrar?erro=recusado');
    expect(auth.signOut).toHaveBeenCalled();
  });

  it('erro do provedor vai para falha', async () => {
    const r = await callback(req('/api/auth/callback?error=access_denied'));
    expect(destino(r)).toBe('/entrar?erro=falha');
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('falha na troca do código vai para falha', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: null },
      error: { message: 'x' },
    });
    const r = await callback(req('/api/auth/callback?code=abc'));
    expect(destino(r)).toBe('/entrar?erro=falha');
  });

  it('exceção na troca vai para falha', async () => {
    auth.exchangeCodeForSession.mockRejectedValue(new Error('rede'));
    const r = await callback(req('/api/auth/callback?code=abc'));
    expect(destino(r)).toBe('/entrar?erro=falha');
  });
});

describe('cookies de sessão', () => {
  it('são httpOnly, sameSite lax, path / e secure só em https (ou produção)', async () => {
    auth.signInWithOAuth.mockResolvedValue({ data: { url: 'https://g.example/x' }, error: null });
    opcoesRecebidas.length = 0;
    await login(req('/api/auth/login', { method: 'POST' }));
    await login(new NextRequest('https://app.example/api/auth/login', { method: 'POST' }));
    expect(opcoesRecebidas[0]?.cookieOptions).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/',
    });
    expect(opcoesRecebidas[1]?.cookieOptions).toMatchObject({ httpOnly: true, secure: true });
  });

  it('em produção é sempre secure', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    auth.signInWithOAuth.mockResolvedValue({ data: { url: 'https://g.example/x' }, error: null });
    opcoesRecebidas.length = 0;
    await login(req('/api/auth/login', { method: 'POST' }));
    expect(opcoesRecebidas[0]?.cookieOptions).toMatchObject({ secure: true });
  });

  it('conta recusada com signOut falhando não recebe cookie de sessão', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: { user: { email: 'outra@example.com' } } },
      error: null,
    });
    auth.signOut.mockRejectedValue(new Error('rede'));
    const r = await callback(req('/api/auth/callback?code=abc'));
    expect(destino(r)).toBe('/entrar?erro=recusado');
    expect(r.cookies.get('sb-teste-auth-token')).toBeUndefined();
  });
});

describe('login e sair', () => {
  it('login redireciona para o Google com o retorno em ROTAS.callback', async () => {
    auth.signInWithOAuth.mockResolvedValue({
      data: { url: 'https://accounts.google.com/x' },
      error: null,
    });
    const r = await login(req('/api/auth/login', { method: 'POST' }));
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('https://accounts.google.com/x');
    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${base}/api/auth/callback` },
    });
  });

  it('login com erro do provedor vai para falha', async () => {
    auth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: { message: 'x' } });
    const r = await login(req('/api/auth/login', { method: 'POST' }));
    expect(destino(r)).toBe('/entrar?erro=falha');
  });

  it('sair encerra a sessão e volta para /entrar', async () => {
    const r = await logout(req('/api/auth/logout', { method: 'POST' }));
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(r.status).toBe(303);
    expect(destino(r)).toBe('/entrar');
  });
});
