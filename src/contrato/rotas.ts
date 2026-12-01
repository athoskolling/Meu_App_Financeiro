// Contrato congelado (ADR-0031): caminhos das rotas e limites compartilhados pelas duas partes.
// A Parte B só usa estes caminhos, nunca escreve um caminho de API à mão.

export const ROTAS = {
  /** POST: inicia o login com Google (Parte A). */
  entrar: '/api/auth/login',
  /** GET: retorno do OAuth (Parte A). */
  callback: '/api/auth/callback',
  /** POST: encerra a sessão (Parte A). */
  sair: '/api/auth/logout',
  /** POST multipart: campo `imagem` (arquivo) e `capturadoEm` (`YYYY-MM-DD`). Responde `ResultadoAcao` em JSON. */
  enviarPrint: '/api/importar/print',
  /** GET `?formato=json|csv`: baixa a exportação completa. */
  exportar: '/api/exportar',
  /** GET com `Authorization: Bearer CRON_SECRET`: sincronização agendada (Parte A). */
  cronSincronizar: '/api/cron/sincronizar',
} as const;

/** Q16 decidida na ADR-0031: recorte, sem EXIF, JPEG, um print por requisição, abaixo do limite da Vercel. */
export const LIMITES_UPLOAD = {
  bytesMaximo: 4_500_000,
  /** Tipos aceitos na escolha do arquivo; o navegador converte para JPEG antes de enviar. */
  tiposAceitos: ['image/png', 'image/jpeg', 'image/heic', 'image/webp'],
  tipoEnviado: 'image/jpeg',
} as const;

export const FORMATOS_EXPORTACAO = ['json', 'csv'] as const;
export type FormatoExportacao = (typeof FORMATOS_EXPORTACAO)[number];
