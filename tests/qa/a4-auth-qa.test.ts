import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// QA independente da A4 (#135). Supabase mockado: nenhuma conta nem rede reais. Valores sintéticos.
const auth = {
  getClaims: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  signInWithOAuth: vi.fn(),
  signOut: vi.fn(),
};
vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth }),
}));

import { GET as callback } from '../../src/app/api/auth/callback/route';
import { POST as login } from '../../src/app/api/auth/login/route';
import { POST as logout } from '../../src/app/api/auth/logout/route';
import { ehChamadaDeCron, ehDono, ehRotaPublica } from '../../src/infrastructure/auth/acesso';
import { config as proxyConfig, proxy } from '../../src/proxy';
import { ROTAS } from '../../src/contrato';

const DONO = 'dono@example.com';
const base = 'http://localhost:3000';

let logs: string[] = [];

beforeEach(() => {
  vi.stubEnv('DATABASE_URL', 'postgres://u:p@127.0.0.1:5432/db');
  vi.stubEnv('OWNER_EMAIL', DONO);
  vi.stubEnv('SUPABASE_URL', 'https://projeto-sintetico.supabase.co');
  vi.stubEnv('SUPABASE_ANON_KEY', 'chave-anon-sintetica');
  logs = [];
  vi.spyOn(console, 'log').mockImplementation((l: string) => void logs.push(String(l)));
  vi.spyOn(console, 'warn').mockImplementation((l: string) => void logs.push(String(l)));
  vi.spyOn(console, 'error').mockImplementation(
    (...l: unknown[]) => void logs.push(l.map(String).join(' ')),
  );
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

describe('QA A4: critérios de aceite', () => {
  it('sem sessão: página vai para /entrar', async () => {
    claims();
    const r = await proxy(req('/transacoes'));
    expect(r.status).toBeGreaterThanOrEqual(300);
    expect(destino(r)).toBe('/entrar');
  });

  it('sem sessão: API devolve 401', async () => {
    claims();
    const r = await proxy(req('/api/exportar?formato=csv'));
    expect(r.status).toBe(401);
  });

  it('e-mail diferente do dono: página vai para /entrar?erro=recusado e encerra a sessão', async () => {
    claims('outra@example.com');
    const r = await proxy(req('/contas'));
    expect(destino(r)).toBe('/entrar?erro=recusado');
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('e-mail diferente do dono: API devolve 401', async () => {
    claims('outra@example.com');
    expect((await proxy(req('/api/importar/print'))).status).toBe(401);
  });

  it('falha do provedor no callback vai para /entrar?erro=falha', async () => {
    const r = await callback(req(ROTAS.callback + '?error=access_denied&code=x'));
    expect(destino(r)).toBe('/entrar?erro=falha');
  });

  it('falha do provedor sem code também vai para falha', async () => {
    const r = await callback(req(ROTAS.callback));
    expect(destino(r)).toBe('/entrar?erro=falha');
  });

  it('dono passa pelo proxy (sem redirecionar nem 401)', async () => {
    claims(DONO);
    const r = await proxy(req('/transacoes'));
    expect(r.headers.get('location')).toBeNull();
    expect(r.status).toBe(200);
  });

  it('dono com caixa alta e espaços ainda é o dono (decisão de design, comparação normalizada)', async () => {
    claims('  DONO@Example.com ');
    const r = await proxy(req('/transacoes'));
    expect(r.headers.get('location')).toBeNull();
  });
});

describe('QA A4: ataques na comparação de e-mail', () => {
  it.each([
    'dono@example.com.evil.com',
    'xdono@example.com',
    'dono@example.co',
    'dono@example.com​',
    'ｄono@example.com', // fullwidth: não pode virar o dono
    'dono+tag@example.com',
    '',
  ])('rejeita %j', (email) => {
    expect(ehDono(email, DONO)).toBe(false);
  });

  it('não-string nunca é dono (null, undefined, array, objeto)', () => {
    for (const v of [null, undefined, [DONO], { email: DONO }, 1]) {
      expect(ehDono(v, DONO)).toBe(false);
    }
  });

  it('OWNER_EMAIL vazio: a config recusa (loadEnv), e ehDono nunca libera com dono vazio', async () => {
    const { configAuth } = await import('../../src/infrastructure/auth/config');
    expect(() =>
      configAuth({
        DATABASE_URL: 'postgres://u:p@h/db',
        OWNER_EMAIL: '',
        SUPABASE_URL: 'https://x.supabase.co',
        SUPABASE_ANON_KEY: 'k',
      }),
    ).toThrow();
    expect(ehDono('alguem@example.com', '')).toBe(false);
  });

  it('quebra de linha no fim do e-mail é aparado (aceito, benigno)', () => {
    expect(ehDono('dono@example.com\n', DONO)).toBe(true);
  });

  it('e-mail sem o dono mas com o nome do dono em maiúsculas é recusado', async () => {
    claims('DONO@EXAMPLE.COM.attacker.net');
    expect(destino(await proxy(req('/contas')))).toBe('/entrar?erro=recusado');
  });
});

describe('QA A4: redirecionamento aberto', () => {
  it('callback ignora next= e redirect= externos', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: { user: { email: DONO } } },
      error: null,
    });
    const r = await callback(
      req(
        ROTAS.callback +
          '?code=abc&next=https://evil.example&redirect=//evil.example&return_to=%2F%2Fevil.example',
      ),
    );
    expect(r.headers.get('location')).toBe(base + '/');
  });

  it('callback com recusa ignora destino externo', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: { user: { email: 'outra@example.com' } } },
      error: null,
    });
    const r = await callback(req(ROTAS.callback + '?code=abc&next=https://evil.example'));
    expect(destino(r)).toBe('/entrar?erro=recusado');
  });

  it('login ignora next= externo', async () => {
    auth.signInWithOAuth.mockResolvedValue({
      data: { url: 'https://accounts.google.com/x' },
      error: null,
    });
    await login(req(ROTAS.entrar + '?next=https://evil.example', { method: 'POST' }));
    const opts = auth.signInWithOAuth.mock.calls[0]?.[0] as { options: { redirectTo: string } };
    expect(new URL(opts.options.redirectTo).origin).toBe(base);
    expect(opts.options.redirectTo).toBe(base + ROTAS.callback);
  });
});

describe('QA A4: rotas que passam sem sessão', () => {
  it('cron com Bearer qualquer passa só em /api/cron/sincronizar (a rota confere o segredo)', () => {
    expect(ehChamadaDeCron(ROTAS.cronSincronizar, 'Bearer qualquer')).toBe(true);
    // Achado (baixo): `Bearer ` sem token também passa o proxy; a rota do cron precisa conferir o segredo.
    expect(ehChamadaDeCron(ROTAS.cronSincronizar, 'Bearer ')).toBe(true);
  });

  it('cron sem Bearer ou com outro esquema não passa', () => {
    expect(ehChamadaDeCron(ROTAS.cronSincronizar, null)).toBe(false);
    expect(ehChamadaDeCron(ROTAS.cronSincronizar, 'bearer x')).toBe(false);
    expect(ehChamadaDeCron(ROTAS.cronSincronizar, 'Basic x')).toBe(false);
  });

  it('Bearer em outra rota não libera nada', async () => {
    claims();
    for (const path of ['/api/exportar', '/api/importar/print', '/transacoes', '/api/cron/outra']) {
      const r = await proxy(req(path, { headers: { authorization: 'Bearer qualquer' } }));
      expect(r.status === 401 || destino(r) === '/entrar', path).toBe(true);
    }
  });

  it('rotas públicas são exatamente /entrar e as 3 de auth', () => {
    expect(ehRotaPublica('/entrar')).toBe(true);
    expect(ehRotaPublica(ROTAS.entrar)).toBe(true);
    expect(ehRotaPublica(ROTAS.callback)).toBe(true);
    expect(ehRotaPublica(ROTAS.sair)).toBe(true);
    for (const p of [
      '/',
      '/entrar/',
      '/entrar/x',
      '/api/auth',
      '/api/auth/callback/x',
      '/API/auth/login',
    ]) {
      expect(ehRotaPublica(p), p).toBe(false);
    }
  });

  it('matcher do proxy cobre páginas e API (achado: exclui caminhos com extensão de imagem)', () => {
    const [matcher] = proxyConfig.matcher;
    const re = new RegExp('^' + matcher + '$');
    expect(re.test('/api/exportar')).toBe(true);
    expect(re.test('/transacoes')).toBe(true);
    // Caminho com .png/.jpg no fim escapa do proxy inteiro: hoje não há rota dinâmica que o use.
    expect(re.test('/contas/123.png')).toBe(false);
  });
});

describe('QA A4: falhas não liberam acesso', () => {
  it('getClaims lançando exceção nega a página (vai para falha) e a API (503)', async () => {
    auth.getClaims.mockRejectedValue(new Error('rede caiu'));
    expect(destino(await proxy(req('/contas')))).toBe('/entrar?erro=falha');
    expect((await proxy(req('/api/exportar'))).status).toBe(503);
  });

  it('getClaims com data nula e erro de sessão = sem sessão, nunca dono', async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: { message: 'sem sessão' } });
    expect(destino(await proxy(req('/contas')))).toBe('/entrar');
  });

  it('variável ausente (OWNER_EMAIL) nega tudo, sem liberar', async () => {
    vi.stubEnv('OWNER_EMAIL', '');
    claims(DONO);
    expect(destino(await proxy(req('/contas')))).toBe('/entrar?erro=falha');
    expect((await proxy(req('/api/exportar'))).status).toBe(503);
  });

  it('SUPABASE_URL ausente nega tudo', async () => {
    vi.stubEnv('SUPABASE_URL', '');
    claims(DONO);
    expect(destino(await proxy(req('/contas')))).toBe('/entrar?erro=falha');
  });

  it('OWNER_EMAIL inválido nega tudo', async () => {
    vi.stubEnv('OWNER_EMAIL', 'nao-e-email');
    claims(DONO);
    expect((await proxy(req('/api/exportar'))).status).toBe(503);
  });

  it('login sem URL do provedor vai para falha', async () => {
    auth.signInWithOAuth.mockResolvedValue({ data: { url: null }, error: null });
    const r = await login(req(ROTAS.entrar, { method: 'POST' }));
    expect(destino(r)).toBe('/entrar?erro=falha');
  });

  it('exceção do Supabase no callback vai para falha, sem sessão gravada', async () => {
    auth.exchangeCodeForSession.mockRejectedValue(new Error('boom'));
    const r = await callback(req(ROTAS.callback + '?code=abc'));
    expect(destino(r)).toBe('/entrar?erro=falha');
  });

  it('troca de código sem sessão vai para falha', async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: { session: null }, error: null });
    const r = await callback(req(ROTAS.callback + '?code=abc'));
    expect(destino(r)).toBe('/entrar?erro=falha');
  });
});

describe('QA A4: logs e métodos', () => {
  it('nenhum log contém e-mail, token ou código nos caminhos de recusa e falha', async () => {
    claims('intrusa.secreta@example.com');
    await proxy(req('/contas'));
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: { user: { email: 'intrusa.secreta@example.com' } } },
      error: null,
    });
    await callback(req(ROTAS.callback + '?code=TOKEN-SECRETO-123'));
    auth.exchangeCodeForSession.mockRejectedValue(new Error('vazou TOKEN-SECRETO-123 em mensagem'));
    await callback(req(ROTAS.callback + '?code=TOKEN-SECRETO-123'));
    const todos = logs.join('\n');
    expect(todos).not.toMatch(/intrusa\.secreta|TOKEN-SECRETO|@example\.com/);
  });

  it('logout só aceita POST (GET não existe)', async () => {
    const mod = await import('../../src/app/api/auth/logout/route');
    expect(Object.keys(mod).sort()).toEqual(['POST']);
    expect(logout).toBeTypeOf('function');
  });

  it('logout usa escopo local e volta para /entrar sem erro', async () => {
    const r = await logout(req(ROTAS.sair, { method: 'POST' }));
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(destino(r)).toBe('/entrar');
  });
});
