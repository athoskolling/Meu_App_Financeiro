// Retorno do OAuth do Google. Contrato: ROTAS.callback. Só o OWNER_EMAIL fica logado.
import { NextResponse, type NextRequest } from 'next/server';
import { ehDono, urlEntrar } from '../../../../infrastructure/auth/acesso';
import { criarClienteAuth } from '../../../../infrastructure/auth/cliente';
import { configAuth } from '../../../../infrastructure/auth/config';
import { log } from '../../../../infrastructure/log';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const falha = () => NextResponse.redirect(urlEntrar(request.url, 'falha'), { status: 303 });

  const params = request.nextUrl.searchParams;
  const code = params.get('code');
  if (params.has('error') || !code) {
    log.warn('auth.callback', { stage: 'provedor', code: 'sem-codigo' });
    return falha();
  }

  try {
    const config = configAuth();
    const { supabase, aplicar } = criarClienteAuth(request, config);
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session) {
      log.warn('auth.callback', { stage: 'troca', code: 'erro-troca' });
      return aplicar(falha());
    }
    if (!ehDono(data.session.user.email, config.ownerEmail)) {
      log.warn('auth.recusado', { stage: 'callback' });
      // A troca já gravou a sessão nos cookies: encerra antes de recusar.
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      return aplicar(NextResponse.redirect(urlEntrar(request.url, 'recusado'), { status: 303 }));
    }
    // Destino fixo (nunca um parâmetro da URL): sem redirecionamento aberto.
    return aplicar(NextResponse.redirect(new URL('/', request.url), { status: 303 }));
  } catch (e) {
    log.error('auth.callback', e, { stage: 'troca' });
    return falha();
  }
}
