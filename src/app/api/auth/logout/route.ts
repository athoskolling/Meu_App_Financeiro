// Encerra a sessão. Contrato: ROTAS.sair.
import { NextResponse, type NextRequest } from 'next/server';
import { urlEntrar } from '../../../../infrastructure/auth/acesso';
import { criarClienteAuth } from '../../../../infrastructure/auth/cliente';
import { configAuth } from '../../../../infrastructure/auth/config';
import { log } from '../../../../infrastructure/log';

export async function POST(request: NextRequest): Promise<NextResponse> {
  const resposta = NextResponse.redirect(urlEntrar(request.url), {
    status: 303,
    headers: { 'cache-control': 'no-store' },
  });
  try {
    const { supabase, aplicar } = criarClienteAuth(request, configAuth());
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) log.warn('auth.logout', { stage: 'signout', code: 'erro' });
    return aplicar(resposta);
  } catch (e) {
    log.error('auth.logout', e, { stage: 'signout' });
    return resposta;
  }
}
