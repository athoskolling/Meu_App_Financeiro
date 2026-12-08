// Proxy do Next 16 (antigo middleware; roda em Node). Valida a sessão do Supabase em toda rota:
// sem sessão, página vai para /entrar e API devolve 401. Só o e-mail do dono passa (spec 14).
import { NextResponse, type NextRequest } from 'next/server';
import {
  ehApi,
  ehChamadaDeCron,
  ehDono,
  ehRotaPublica,
  urlEntrar,
  type ErroLogin,
} from './infrastructure/auth/acesso';
import { criarClienteAuth } from './infrastructure/auth/cliente';
import { configAuth, segredoDoCron, type ConfigAuth } from './infrastructure/auth/config';
import { log } from './infrastructure/log';

const SEM_CACHE = { 'cache-control': 'no-store' };

type Motivo = 'sem-sessao' | 'recusado' | 'indisponivel';

/** Página: vai para /entrar (com o erro, se houver). API: 401, ou 503 se o login está mal configurado. */
function negar(request: NextRequest, motivo: Motivo): NextResponse {
  if (ehApi(request.nextUrl.pathname)) {
    const indisponivel = motivo === 'indisponivel';
    return NextResponse.json(
      { ok: false, mensagem: indisponivel ? 'Login indisponível.' : 'Entre para continuar.' },
      { status: indisponivel ? 503 : 401, headers: SEM_CACHE },
    );
  }
  const erro: ErroLogin | undefined =
    motivo === 'recusado' ? 'recusado' : motivo === 'indisponivel' ? 'falha' : undefined;
  return NextResponse.redirect(urlEntrar(request.url, erro), { headers: SEM_CACHE });
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;
  if (ehRotaPublica(pathname)) return NextResponse.next();
  if (ehChamadaDeCron(pathname, request.headers.get('authorization'), segredoDoCron()))
    return NextResponse.next();

  let config: ConfigAuth;
  try {
    config = configAuth();
  } catch (error) {
    log.error('auth.config', error, { stage: 'proxy' });
    return negar(request, 'indisponivel');
  }

  const { supabase, aplicar } = criarClienteAuth(request, config);
  let email: unknown;
  try {
    // getClaims valida o JWT (assinatura e expiração) e renova a sessão se preciso.
    const { data } = await supabase.auth.getClaims();
    email = data?.claims.email;
  } catch (error) {
    log.error('auth.sessao', error, { stage: 'proxy' });
    return aplicar(negar(request, 'indisponivel'));
  }

  if (email === undefined) return aplicar(negar(request, 'sem-sessao'));

  if (!ehDono(email, config.ownerEmail)) {
    log.warn('auth.recusado', { stage: 'proxy' });
    // Encerra a sessão da conta errada (apaga os cookies) antes de recusar.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return aplicar(negar(request, 'recusado'));
  }

  return aplicar(NextResponse.next({ request }));
}

export const config = {
  // Fora do proxy: só os estáticos do Next e o favicon, pelo caminho exato ou segmento inteiro
  // (`/favicon.icoX` e `/_next/staticX` NÃO escapam). Caminho com extensão também não escapa.
  matcher: ['/((?!(?:_next/static|_next/image|favicon\\.ico)(?:/|$)).*)'],
};
