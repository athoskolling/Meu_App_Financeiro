// Parser de linhas do Caju (A32): texto cru do extrator → linhas tipadas. Spec 9.1, 9.3 e 5.2.
// Puro: sem relógio do sistema (a captura entra por parâmetro), sem E/S. O texto do print é dado,
// nunca instrução. Não lança por regra de negócio; o que não entende vira `Problema` com o índice.
import { cents, type Cents } from '../money';
import { isCivilDate, type NormalizedTransaction, type TransactionStatus } from '../transactions';

export type Cor = 'vermelho' | 'verde' | 'neutro';

/** O que o `ExtractionProvider` devolve por lançamento (spec 9.2). */
export interface LinhaCandidata {
  dataTexto: string;
  horaTexto?: string;
  descricao: string;
  valorTexto: string;
  cor?: Cor;
  statusTexto?: string;
  confianca: number;
}

export interface LinhaExtraida {
  date: string;
  time?: string;
  description: string;
  descriptionTruncated: boolean;
  /** Centavos, com sinal: entrada positiva, saída negativa (spec 5.2). */
  amount: Cents;
  status: TransactionStatus;
  confidence: number;
}

export type CodigoProblema =
  | 'data-nao-reconhecida'
  | 'data-invalida'
  | 'data-depois-da-captura'
  | 'data-fora-da-janela'
  | 'valor-invalido'
  | 'valor-zero'
  | 'sinal-indefinido'
  | 'sinal-conflitante'
  | 'descricao-vazia'
  | 'saldo-negativo'
  | 'saldo-conflitante'
  | 'estado-desconhecido'
  | 'hora-invalida'
  | 'confianca-invalida';

/** Sem texto do print: só o índice da linha e o código (cabe em log). */
export interface Problema {
  indice: number;
  codigo: CodigoProblema;
}

export interface ContextoCaju {
  /** Data civil da captura, `YYYY-MM-DD`. */
  capturadoEm: string;
}

export interface ResultadoCaju {
  lancamentos: LinhaExtraida[];
  saldoInformado?: Cents;
  problemas: Problema[];
}

/** Rótulos que fazem de uma linha o saldo do print (lista fechada). */
export const ROTULOS_SALDO = ['Saldo disponível', 'Saldo'] as const;
const ROTULOS_SALDO_MINUSCULOS: ReadonlySet<string> = new Set(
  ROTULOS_SALDO.map((r) => r.toLowerCase()),
);

/** Os prints são semanais: data mais antiga que isso indica erro de leitura. */
const JANELA_DIAS = 45;

// ---------- datas civis (aritmética pura, sem Date) ----------

function diasNoMes(ano: number, mes: number): number {
  if (mes === 2) return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0 ? 29 : 28;
  return mes === 4 || mes === 6 || mes === 9 || mes === 11 ? 30 : 31;
}

function pad(n: number, largura: number): string {
  return String(n).padStart(largura, '0');
}

function formatar(ano: number, mes: number, dia: number): string {
  return `${pad(ano, 4)}-${pad(mes, 2)}-${pad(dia, 2)}`;
}

/** Dias desde 1970-01-01 (algoritmo de dias civis). */
function diasCivis(ano: number, mes: number, dia: number): number {
  const a = mes <= 2 ? ano - 1 : ano;
  const era = Math.floor(a / 400);
  const yoe = a - era * 400;
  const doy = Math.floor((153 * (mes + (mes > 2 ? -3 : 9)) + 2) / 5) + dia - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function partes(data: string): [number, number, number] {
  return [Number(data.slice(0, 4)), Number(data.slice(5, 7)), Number(data.slice(8, 10))];
}

function diasDaData(data: string): number {
  const [a, m, d] = partes(data);
  return diasCivis(a, m, d);
}

function diaAnterior(data: string): string {
  const [a, m, d] = partes(data);
  if (d > 1) return formatar(a, m, d - 1);
  if (m > 1) return formatar(a, m - 1, diasNoMes(a, m - 1));
  return formatar(a - 1, 12, 31);
}

const MESES: ReadonlyMap<string, number> = new Map([
  ['jan', 1],
  ['janeiro', 1],
  ['fev', 2],
  ['fevereiro', 2],
  ['mar', 3],
  ['marco', 3],
  ['março', 3],
  ['abr', 4],
  ['abril', 4],
  ['mai', 5],
  ['maio', 5],
  ['jun', 6],
  ['junho', 6],
  ['jul', 7],
  ['julho', 7],
  ['ago', 8],
  ['agosto', 8],
  ['set', 9],
  ['setembro', 9],
  ['out', 10],
  ['outubro', 10],
  ['nov', 11],
  ['novembro', 11],
  ['dez', 12],
  ['dezembro', 12],
]);

type ResultadoData =
  | { tipo: 'data'; data: string }
  | { tipo: 'nao-reconhecida' }
  | { tipo: 'problema'; codigo: CodigoProblema };

const NAO_RECONHECIDA: ResultadoData = { tipo: 'nao-reconhecida' };
const REL_NUMERICA = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/;
const REL_EXTENSO = /^(\d{1,2})\s*(?:de\s+)?([a-zç]+)\.?(?:\s*(?:de\s+)?(\d{4}|\d{2}))?$/;

function foraDaJanela(data: string, captura: string): boolean {
  return diasDaData(captura) - diasDaData(data) > JANELA_DIAS;
}

function resolverData(textoCru: string, captura: string): ResultadoData {
  const texto = textoCru.trim().toLowerCase();
  if (texto === 'hoje') return { tipo: 'data', data: captura };
  if (texto === 'ontem') return { tipo: 'data', data: diaAnterior(captura) };
  if (texto === 'amanhã' || texto === 'amanha') {
    return { tipo: 'problema', codigo: 'data-depois-da-captura' };
  }

  let dia: number;
  let mes: number;
  let anoTexto: string | undefined;
  const num = REL_NUMERICA.exec(texto);
  if (num !== null) {
    dia = Number(num[1]);
    mes = Number(num[2]);
    anoTexto = num[3];
  } else {
    const ext = REL_EXTENSO.exec(texto);
    const mesNum = ext === null ? undefined : MESES.get(ext[2] ?? '');
    if (ext === null || mesNum === undefined) return NAO_RECONHECIDA;
    dia = Number(ext[1]);
    mes = mesNum;
    anoTexto = ext[3];
  }

  if (mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes(2024, mes)) {
    return { tipo: 'problema', codigo: 'data-invalida' };
  }

  const [anoCaptura] = partes(captura);
  if (anoTexto !== undefined) {
    const ano = anoTexto.length === 2 ? 2000 + Number(anoTexto) : Number(anoTexto);
    if (dia > diasNoMes(ano, mes)) return { tipo: 'problema', codigo: 'data-invalida' };
    const data = formatar(ano, mes, dia);
    if (diasDaData(data) > diasDaData(captura)) {
      return { tipo: 'problema', codigo: 'data-depois-da-captura' };
    }
    if (foraDaJanela(data, captura)) return { tipo: 'problema', codigo: 'data-fora-da-janela' };
    return { tipo: 'data', data };
  }

  // Sem ano: a data mais recente com esse dia e mês que não passa da captura.
  for (let ano = anoCaptura; ano >= anoCaptura - 8; ano -= 1) {
    if (dia > diasNoMes(ano, mes)) continue;
    const data = formatar(ano, mes, dia);
    if (diasDaData(data) > diasDaData(captura)) continue;
    if (foraDaJanela(data, captura)) return { tipo: 'problema', codigo: 'data-fora-da-janela' };
    return { tipo: 'data', data };
  }
  return { tipo: 'problema', codigo: 'data-fora-da-janela' };
}

// ---------- valor ----------

interface ValorLido {
  prefixo: '-' | '+' | null;
  centavos: number;
}

const MENOS = /[−–—]/g;
// Cada \s* fica preso ao grupo que o segue (sem quantificadores opcionais em sequência sobre \s),
// para não haver backtracking cúbico (corrigido na A32 r2).
const FORMATO_VALOR = /^(?:([+-])\s*)?(?:R\$\s*)?(?:([+-])\s*)?(\S+)$/;
/** Um valor em reais legível cabe folgado em 64 caracteres; mais que isso é lixo do extrator. */
const TAMANHO_MAXIMO_VALOR = 64;
/** Caracteres de formato (largura zero, marcas de direção, U+FEFF etc.): invisíveis. */
const INVISIVEIS = /\p{Cf}/gu;

/** Texto sem invisíveis nem espaços nas pontas: a única medida de "descrição vazia" (cabeçalho, regra 3 e `descricao-vazia`). */
function visivel(texto: string): string {
  return texto.replace(INVISIVEIS, '').trim();
}
const COM_CENTAVOS = /^(?:[1-9]\d{0,2}(?:\.\d{3})+|0|[1-9]\d*),(\d{2})$/;
const SEM_CENTAVOS = /^[1-9]\d?$/;

/** `null` quando o texto não é um valor em reais que se possa ler sem adivinhar. */
function lerValor(textoCru: string): ValorLido | null {
  const texto = textoCru.replace(MENOS, '-').trim();
  if (texto.length > TAMANHO_MAXIMO_VALOR) return null;
  const m = FORMATO_VALOR.exec(texto);
  if (m === null) return null;
  const antes = m[1];
  const depois = m[2];
  if (antes !== undefined && depois !== undefined) return null;
  const sinal = antes ?? depois;
  const prefixo = sinal === '-' || sinal === '+' ? sinal : null;
  const numero = m[3] ?? '';

  let centavos: number;
  if (COM_CENTAVOS.test(numero)) {
    const [inteiro = '', frac = ''] = numero.split(',');
    const digitos = inteiro.replace(/\./g, '') + frac;
    if (digitos.length > 15) return null;
    centavos = Number(digitos);
  } else if (SEM_CENTAVOS.test(numero)) {
    centavos = Number(numero) * 100;
  } else {
    return null;
  }
  if (!Number.isSafeInteger(centavos)) return null;
  return { prefixo, centavos };
}

// ---------- demais campos ----------

function lerHora(texto: unknown): { ok: true; hora?: string } | { ok: false } {
  if (texto !== undefined && typeof texto !== 'string') return { ok: false };
  const t = texto?.trim() ?? '';
  if (t === '') return { ok: true };
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  if (m === null) return { ok: false };
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return { ok: false };
  return { ok: true, hora: `${pad(h, 2)}:${pad(min, 2)}` };
}

function lerEstado(texto: unknown): TransactionStatus | null {
  if (texto !== undefined && typeof texto !== 'string') return null;
  const t = (texto ?? '').trim().toLowerCase();
  if (t === '') return 'posted';
  if (t === 'pendente') return 'pending';
  if (t === 'efetivado' || t === 'efetivada') return 'posted';
  return null;
}

function lerDescricao(texto: string): { descricao: string; truncada: boolean } {
  let d = texto.trim();
  let truncada = false;
  if (d.endsWith('…')) {
    d = d.slice(0, -1);
    truncada = true;
  } else if (d.endsWith('...')) {
    d = d.slice(0, -3);
    truncada = true;
  }
  if (truncada) {
    // Só no truncado: tira espaços e invisíveis colados antes das reticências.
    let fim = d.length;
    while (fim > 0) {
      const ultimo = d.codePointAt(fim - 1) ?? 0;
      const baixo = ultimo >= 0xdc00 && ultimo <= 0xdfff && fim >= 2;
      const ponto = baixo ? (d.codePointAt(fim - 2) ?? 0) : ultimo;
      const passo = ponto > 0xffff ? 2 : 1;
      if (!/[\s\p{Cf}]/u.test(String.fromCodePoint(ponto))) break;
      fim -= passo;
    }
    d = d.slice(0, fim);
  }
  return { descricao: d, truncada };
}

// ---------- print inteiro ----------

export function parseCajuLines(
  linhas: readonly LinhaCandidata[],
  contexto: ContextoCaju,
): ResultadoCaju {
  const captura = contexto.capturadoEm;
  if (!isCivilDate(captura)) {
    throw new TypeError('capturadoEm precisa ser uma data civil YYYY-MM-DD válida');
  }

  const lancamentos: LinhaExtraida[] = [];
  const problemas: Problema[] = [];
  const saldos: { indice: number; valor: Cents }[] = [];
  let herdada: string | undefined;

  linhas.forEach((linha, indice) => {
    const problema = (codigo: CodigoProblema): void => {
      problemas.push({ indice, codigo });
    };
    // Item que não é objeto: zera a data herdada (regra 1 da rodada 4).
    if (linha === null || typeof linha !== 'object') {
      herdada = undefined;
      return problema('data-nao-reconhecida');
    }
    // `null`/ausente vale texto vazio (como o cabeçalho de dia); outro tipo vira o problema do campo.
    const texto = (v: unknown): unknown => (v === null || v === undefined ? '' : v);
    const dataCampo = texto(linha.dataTexto);
    const valorCampo = texto(linha.valorTexto);
    const descCampo = texto(linha.descricao);

    // Zera a data herdada (as linhas de baixo sem data viram `data-nao-reconhecida`) quando:
    // (2) a data não é texto; (3) a linha parece um cabeçalho que falhou: data preenchida, sem
    // descrição legível e sem valor legível. Rodada 4 (cto), em tests/domain/caju/parser.test.ts.
    if (typeof dataCampo !== 'string') {
      herdada = undefined;
    } else if (dataCampo.trim() !== '') {
      const descVazia = typeof descCampo === 'string' && visivel(descCampo) === '';
      const valorVazio = typeof valorCampo === 'string' && valorCampo.trim() === '';
      const valorLegivel = typeof valorCampo === 'string' && lerValor(valorCampo.trim()) !== null;
      const falhou =
        typeof descCampo !== 'string' ? !valorLegivel : descVazia && !valorVazio && !valorLegivel;
      if (falhou) herdada = undefined;
    }

    if (
      typeof dataCampo !== 'string' ||
      typeof valorCampo !== 'string' ||
      typeof descCampo !== 'string'
    ) {
      if (typeof dataCampo !== 'string') return problema('data-nao-reconhecida');
      if (typeof valorCampo !== 'string') return problema('valor-invalido');
      return problema('descricao-vazia');
    }
    const descBruta = descCampo.trim();
    const valorBruto = valorCampo.trim();
    const dataBruta = dataCampo.trim();

    // Saldo vem antes de qualquer regra de data e não mexe na data herdada.
    if (ROTULOS_SALDO_MINUSCULOS.has(descBruta.toLowerCase())) {
      const v = lerValor(valorBruto);
      if (v === null) return problema('valor-invalido');
      if (v.prefixo === '-' && v.centavos !== 0) return problema('saldo-negativo');
      saldos.push({ indice, valor: cents(v.centavos) });
      return;
    }

    // Cabeçalho do dia (ou elemento de interface): sem descrição nem valor.
    if (visivel(descBruta) === '' && valorBruto === '') {
      if (dataBruta === '') return;
      const r = resolverData(dataBruta, captura);
      if (r.tipo === 'data') {
        herdada = r.data;
      } else {
        herdada = undefined;
        if (r.tipo === 'problema') problema(r.codigo);
      }
      return;
    }

    // Um problema por linha, na ordem: data, valor, sinal, descrição, estado, hora, confiança.
    let data: string;
    if (dataBruta === '') {
      if (herdada === undefined) return problema('data-nao-reconhecida');
      data = herdada;
    } else {
      const r = resolverData(dataBruta, captura);
      if (r.tipo === 'nao-reconhecida') return problema('data-nao-reconhecida');
      if (r.tipo === 'problema') return problema(r.codigo);
      data = r.data;
    }

    const valor = lerValor(valorBruto);
    if (valor === null) return problema('valor-invalido');
    if (valor.centavos === 0) return problema('valor-zero');

    let negativo: boolean;
    if (valor.prefixo !== null) {
      negativo = valor.prefixo === '-';
      const corContraria = negativo ? 'verde' : 'vermelho';
      if (linha.cor === corContraria) return problema('sinal-conflitante');
    } else if (linha.cor === 'vermelho') {
      negativo = true;
    } else if (linha.cor === 'verde') {
      negativo = false;
    } else {
      return problema('sinal-indefinido');
    }

    const { descricao, truncada } = lerDescricao(descBruta);
    if (visivel(descricao) === '') return problema('descricao-vazia');

    const status = lerEstado(linha.statusTexto);
    if (status === null) return problema('estado-desconhecido');

    const hora = lerHora(linha.horaTexto);
    if (!hora.ok) return problema('hora-invalida');

    const c = linha.confianca;
    if (typeof c !== 'number' || !Number.isFinite(c) || c < 0 || c > 1) {
      return problema('confianca-invalida');
    }

    const extraida: LinhaExtraida = {
      date: data,
      description: descricao,
      descriptionTruncated: truncada,
      amount: cents(negativo ? -valor.centavos : valor.centavos),
      status,
      confidence: c,
    };
    if (hora.hora !== undefined) extraida.time = hora.hora;
    lancamentos.push(extraida);
  });

  const resultado: ResultadoCaju = { lancamentos, problemas };
  const primeiro = saldos[0];
  if (primeiro !== undefined) {
    const divergente = saldos.find((s) => s.valor !== primeiro.valor);
    if (divergente === undefined) {
      resultado.saldoInformado = primeiro.valor;
    } else {
      problemas.push({ indice: divergente.indice, codigo: 'saldo-conflitante' });
    }
  }
  problemas.sort((a, b) => a.indice - b.indice);
  return resultado;
}

/** Converte uma linha extraída (já confirmada na revisão) para o formato comum do domínio. */
export function linhaParaTransacao(
  linha: LinhaExtraida,
  accountRef: string,
): NormalizedTransaction {
  const t: NormalizedTransaction = {
    source: 'caju_ocr',
    accountRef,
    date: linha.date,
    description: linha.description,
    amount: linha.amount,
    currency: 'BRL',
    type: linha.amount > 0 ? 'income' : 'expense',
    status: linha.status,
  };
  if (linha.time !== undefined) t.time = linha.time;
  return t;
}
