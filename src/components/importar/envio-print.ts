// Regras puras do envio de print (B8, Q16 / ADR-0031): validação do arquivo, recorte em
// porcentagem, remoção de metadados (EXIF) do JPEG e montagem da requisição. Nada aqui calcula
// regra financeira e nada depende do navegador, então tudo é testável em Node.

import { LIMITES_UPLOAD } from '../../contrato';
import type { ResultadoAcao } from '../../contrato';

export type LadoRecorte = 'topo' | 'base' | 'esquerda' | 'direita';

/** Quanto cortar de cada lado, em % da imagem (0 a 100). */
export type MargensRecorte = Readonly<Record<LadoRecorte, number>>;

export const MARGENS_INICIAIS: MargensRecorte = { topo: 0, base: 0, esquerda: 0, direita: 0 };

/** Sempre sobra pelo menos 10% da imagem em cada eixo. */
export const SOBRA_MINIMA_PERCENTUAL = 10;

const OPOSTO: Readonly<Record<LadoRecorte, LadoRecorte>> = {
  topo: 'base',
  base: 'topo',
  esquerda: 'direita',
  direita: 'esquerda',
};

export function maximoDaMargem(margens: MargensRecorte, lado: LadoRecorte): number {
  return 100 - SOBRA_MINIMA_PERCENTUAL - margens[OPOSTO[lado]];
}

export function ajustarMargem(
  margens: MargensRecorte,
  lado: LadoRecorte,
  valor: number,
): MargensRecorte {
  const numero = Number.isFinite(valor) ? valor : 0;
  const limitado = Math.min(Math.max(Math.round(numero), 0), maximoDaMargem(margens, lado));
  return { ...margens, [lado]: limitado };
}

export interface AreaRecorte {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

/** Converte as margens em pixels da imagem original. */
export function calcularAreaRecorte(
  larguraImagem: number,
  alturaImagem: number,
  margens: MargensRecorte,
): AreaRecorte {
  const x = Math.round((larguraImagem * margens.esquerda) / 100);
  const y = Math.round((alturaImagem * margens.topo) / 100);
  const fimX = Math.round(larguraImagem * (1 - margens.direita / 100));
  const fimY = Math.round(alturaImagem * (1 - margens.base / 100));
  return {
    x,
    y,
    largura: Math.max(1, fimX - x),
    altura: Math.max(1, fimY - y),
  };
}

export type ResultadoValidacao = { ok: true } | { ok: false; mensagem: string };

export function validarTipoDoArquivo(arquivo: { type: string }): ResultadoValidacao {
  const tipo = arquivo.type.toLowerCase();
  const aceitos: readonly string[] = LIMITES_UPLOAD.tiposAceitos;
  if (aceitos.includes(tipo)) return { ok: true };
  return {
    ok: false,
    mensagem: 'Este arquivo não é uma imagem aceita. Escolha um print em PNG, JPEG, HEIC ou WebP.',
  };
}

/**
 * Limite do JPEG que o navegador envia. Fica abaixo de `LIMITES_UPLOAD.bytesMaximo` (4.500.000)
 * porque o corpo da requisição leva também o envelope multipart (campos e cabeçalhos) e a
 * plataforma pode contar isso no limite.
 * [VERIFICAR] o limite exato do corpo da requisição na Vercel na documentação oficial; os
 * 4.400.000 bytes são só uma folga de 100 mil bytes sobre o limite do contrato, não um número
 * confirmado.
 */
export const LIMITE_ENVIO_BYTES = 4_400_000;

export function cabeNoLimite(bytes: number): boolean {
  return bytes <= Math.min(LIMITE_ENVIO_BYTES, LIMITES_UPLOAD.bytesMaximo);
}

export const ERRO_REDE =
  'Não foi possível enviar agora. Confira sua conexão e toque em Enviar print.';
export const ERRO_GRANDE = 'O print ficou grande demais, recorte só a lista e tente de novo.';

/** Lê a resposta do envio. 413 (grande demais) tem mensagem própria, sem depender do corpo. */
export async function lerResultadoEnvio(
  resposta: Pick<Response, 'status' | 'json'>,
): Promise<ResultadoAcao> {
  if (resposta.status === 413) return { ok: false, mensagem: ERRO_GRANDE };
  let corpo: unknown;
  try {
    corpo = await resposta.json();
  } catch {
    return { ok: false, mensagem: ERRO_REDE };
  }
  // Valida o formato do contrato; qualquer outra coisa vira o erro genérico.
  if (typeof corpo === 'object' && corpo !== null && 'ok' in corpo) {
    if (corpo.ok === true) {
      if ('redirecionarPara' in corpo && typeof corpo.redirecionarPara === 'string') {
        if (corpo.redirecionarPara.trim() === '') return { ok: false, mensagem: ERRO_REDE };
        return { ok: true, redirecionarPara: corpo.redirecionarPara };
      }
      if (!('redirecionarPara' in corpo) || corpo.redirecionarPara === undefined) {
        return { ok: true };
      }
    } else if (
      corpo.ok === false &&
      'mensagem' in corpo &&
      typeof corpo.mensagem === 'string' &&
      corpo.mensagem.trim() !== ''
    ) {
      return { ok: false, mensagem: corpo.mensagem };
    }
  }
  return { ok: false, mensagem: ERRO_REDE };
}

/** Só aceita `YYYY-MM-DD` de um dia que existe. */
export function dataValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [ano, mes, dia] = texto.split('-').map(Number) as [number, number, number];
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Hoje em America/Sao_Paulo, `YYYY-MM-DD`. */
export function hojeEmSaoPaulo(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

/**
 * Remove de um JPEG todos os blocos de metadados (EXIF, XMP, ICC, comentários: APP1 a APP15 e COM).
 * Mantém APP0 (JFIF) e os dados da imagem. Segunda barreira: o canvas já descarta o EXIF ao
 * recodificar, e aqui garantimos que nada sobrou.
 */
export function removerMetadadosJpeg(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error('Não é um JPEG.');
  }
  const partes: Uint8Array[] = [bytes.subarray(0, 2)];
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) throw new Error('JPEG malformado.');
    const marcador = bytes[i + 1];
    if (marcador === undefined) throw new Error('JPEG malformado.');
    if (marcador === 0xff) {
      // Byte 0xFF de preenchimento antes do marcador.
      i += 1;
      continue;
    }
    if (marcador === 0xd9) {
      partes.push(bytes.subarray(i, i + 2));
      break;
    }
    if (marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd8)) {
      partes.push(bytes.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (marcador === 0xda) {
      // Início dos dados da imagem: copia o resto como está.
      partes.push(bytes.subarray(i));
      break;
    }
    const tamanho = ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    if (tamanho < 2 || i + 2 + tamanho > bytes.length) throw new Error('JPEG malformado.');
    const metadado = (marcador >= 0xe1 && marcador <= 0xef) || marcador === 0xfe;
    if (!metadado) partes.push(bytes.subarray(i, i + 2 + tamanho));
    i += 2 + tamanho;
  }
  const total = partes.reduce((soma, p) => soma + p.length, 0);
  const saida = new Uint8Array(total);
  let posicao = 0;
  for (const p of partes) {
    saida.set(p, posicao);
    posicao += p.length;
  }
  return saida;
}

/** Procura blocos de metadados num JPEG (prova de que o envio sai limpo). */
export function temMetadadosJpeg(bytes: Uint8Array): boolean {
  let i = 2;
  while (i + 3 < bytes.length && bytes[i] === 0xff) {
    const marcador = bytes[i + 1] as number;
    if (marcador === 0xda || marcador === 0xd9) return false;
    if ((marcador >= 0xe1 && marcador <= 0xef) || marcador === 0xfe) return true;
    if (marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd8)) {
      i += 2;
      continue;
    }
    i += 2 + (((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0));
  }
  return false;
}

/** Um print por requisição, nos campos que a rota do contrato espera. */
export function montarEnvio(imagem: Blob, capturadoEm: string): FormData {
  const form = new FormData();
  form.append('imagem', imagem, 'print.jpg');
  form.append('capturadoEm', capturadoEm);
  return form;
}
