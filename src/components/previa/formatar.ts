// Formatadores puros em centavos inteiros e datas civis para a fonte de prévia (ADR-0028: sem float,
// sem Intl; mantidos em src/components/previa/ porque src/components/ não importa src/domain/).

const MESES_CURTOS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
] as const;

const MESES_TITULO = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

const DIAS_NO_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export function garantirInteiro(valor: number): number {
  if (!Number.isSafeInteger(valor)) {
    throw new Error('Valor em centavos precisa ser um inteiro seguro.');
  }
  return valor === 0 ? 0 : valor;
}

export function somarCentavos(valores: readonly number[]): number {
  let total = 0;
  for (const valor of valores) {
    total = garantirInteiro(total + garantirInteiro(valor));
  }
  return total;
}

function agruparMilhar(digitos: string): string {
  let saida = '';
  for (let i = 0; i < digitos.length; i += 1) {
    if (i > 0 && (digitos.length - i) % 3 === 0) saida += '.';
    saida += digitos[i];
  }
  return saida;
}

export function formatarMoedaPrevia(centavos: number, opcoes: { comSinal?: boolean } = {}): string {
  const seguro = garantirInteiro(centavos);
  const abs = seguro < 0 ? -seguro : seguro;
  const digitos = String(abs).padStart(3, '0');
  const inteiro = digitos.slice(0, -2);
  const fracao = digitos.slice(-2);
  const prefixo = seguro < 0 ? '−' : opcoes.comSinal && seguro > 0 ? '+' : '';
  return `${prefixo}R$ ${agruparMilhar(inteiro)},${fracao}`;
}

export function formatarDecimalPrevia(centavos: number): string {
  const seguro = garantirInteiro(centavos);
  const abs = seguro < 0 ? -seguro : seguro;
  const digitos = String(abs).padStart(3, '0');
  return `${digitos.slice(0, -2)},${digitos.slice(-2)}`;
}

export function percentualInteiroPrevia(parteCentavos: number, totalCentavos: number): number {
  const parte = garantirInteiro(parteCentavos);
  const total = garantirInteiro(totalCentavos);
  if (total <= 0) return 0;
  return Math.trunc((parte * 200 + total) / (2 * total));
}

function parsearDataIso(dataIso: string): { ano: number; mes: number; dia: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  if (!m) throw new Error(`Data civil inválida na prévia: ${dataIso}`);
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    throw new Error(`Data civil fora da faixa na prévia: ${dataIso}`);
  }
  return { ano, mes, dia };
}

export function diaDaDataPrevia(dataIso: string): number {
  return parsearDataIso(dataIso).dia;
}

export function formatarDataCurtaPrevia(dataIso: string): string {
  const { mes, dia } = parsearDataIso(dataIso);
  return `${dia} ${MESES_CURTOS[mes - 1]}`;
}

export function formatarMesTituloPrevia(mesIso: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(mesIso);
  if (!m) throw new Error(`Mês inválido na prévia: ${mesIso}`);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) throw new Error(`Mês fora da faixa na prévia: ${mesIso}`);
  return `${MESES_TITULO[mes - 1]} de ${m[1]}`;
}

export function nomeMesMinusculoPrevia(mesIso: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(mesIso);
  if (!m) throw new Error(`Mês inválido na prévia: ${mesIso}`);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) throw new Error(`Mês fora da faixa na prévia: ${mesIso}`);
  return MESES_TITULO[mes - 1]!.toLowerCase();
}

export function diasNoMesPrevia(mesIso: string): number {
  const m = /^(\d{4})-(\d{2})$/.exec(mesIso);
  if (!m) throw new Error(`Mês inválido na prévia: ${mesIso}`);
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12) throw new Error(`Mês fora da faixa na prévia: ${mesIso}`);
  if (mes === 2 && ((ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0)) return 29;
  return DIAS_NO_MES[mes - 1]!;
}
