// Inicia o login com Google (Supabase Auth, PKCE). Contrato: ROTAS.entrar.
import { NextResponse, type NextRequest } from 'next/server';
import { ROTAS } from '../../../../contrato';
import { urlEntrar } from '../../../../infrastructure/auth/acesso';
import { criarClienteAuth } from '../../../../infrastructure/auth/cliente';
import { configAuth } from '../../../../infrastructure/auth/config';
import { log } from '../../../../infrastructure/log';

export async function POST(request: NextRequest): Promise<NextResponse> {
  const falha = () =>
    NextResponse.redirect(urlEntrar(request.url, 'falha'), {
      status: 303,
      headers: { 'cache-control': 'no-store' },
    });
  try {
    const { supabase, aplicar } = criarClienteAuth(request, configAuth());
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: new URL(ROTAS.callback, request.url).toString() },
    });
    if (error || !data.url) {
      log.warn('auth.login', { stage: 'oauth', code: 'sem-url' });
      return falha();
    }
    // O cookie do verificador PKCE vai junto desta resposta.
    return aplicar(NextResponse.redirect(data.url, { status: 303 }));
  } catch (e) {
    log.error('auth.login', e, { stage: 'oauth' });
    return falha();
  }
}
