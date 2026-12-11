import { timingSafeEqual } from 'node:crypto';
import { PAGINAS, ROTAS } from '../../contrato';

/** Página de login (rota de tela, não de API). */
export const PAGINA_ENTRAR = PAGINAS.entrar;

export type ErroLogin = 'recusado' | 'falha';

export const urlEntrar = (base: string | URL, erro?: ErroLogin): URL => {
  const url = new URL(PAGINA_ENTRAR, base);
  if (erro) url.searchParams.set('erro', erro);
  return url;
};

/** Só o e-mail do dono entra (spec 14, ADR-0010). Comparação sem diferenciar maiúsculas. */
export function ehDono(email: unknown, ownerEmail: string): boolean {
  return (
    ownerEmail.length > 0 &&
    typeof email === 'string' &&
    email.trim().toLowerCase() === ownerEmail.toLowerCase()
  );
}

const ROTAS_DE_AUTH: readonly string[] = [ROTAS.entrar, ROTAS.callback, ROTAS.sair];

/** Rotas que o proxy deixa passar sem sessão: a tela de login e as 3 rotas de auth. */
export function ehRotaPublica(pathname: string): boolean {
  return pathname === PAGINA_ENTRAR || ROTAS_DE_AUTH.includes(pathname);
}

/**
 * O cron não tem sessão: autentica por `Authorization: Bearer CRON_SECRET`, conferido aqui em tempo
 * constante. Sem segredo configurado, token vazio ou tamanho diferente: recusa (fail-closed).
 */
export function ehChamadaDeCron(
  pathname: string,
  authorization: string | null,
  segredo: string | undefined,
): boolean {
  if (pathname !== ROTAS.cronSincronizar || !segredo) return false;
  if (!authorization?.startsWith('Bearer ')) return false;
  const token = Buffer.from(authorization.slice('Bearer '.length));
  const esperado = Buffer.from(segredo);
  if (token.length === 0 || token.length !== esperado.length) return false;
  return timingSafeEqual(token, esperado);
}

export function ehApi(pathname: string): boolean {
  return pathname === '/api' || pathname.startsWith('/api/');
}
