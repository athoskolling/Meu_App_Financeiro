/**
 * QA da A32 (issue #167): datas do parser de linhas do Caju contra um oráculo independente.
 *
 * O oráculo usa `Date` em UTC, só aqui no teste (o domínio não usa `Date`). Ele não reaproveita a
 * aritmética de `src/domain/caju/parser.ts`. Regras conferidas: spec 9.3 e as regras do topo de
 * tests/domain/caju/parser.test.ts (sem ano = a data mais recente que não passa da captura; mais de
 * 45 dias antes da captura = data-fora-da-janela; ano explícito depois da captura = data-depois-da-captura).
 *
 * Dados sintéticos. A captura entra por parâmetro: nada depende do relógio do sistema.
 */
import { describe, expect, it } from 'vitest';
import { parseCajuLines, type CodigoProblema, type LinhaCandidata } from '../../src/domain/caju';

const DIA_MS = 86_400_000;
const JANELA_DIAS = 45;

type Previsto = { data: string } | { codigo: CodigoProblema };

interface Falha {
  entrada: string;
  captura: string;
  previsto: Previsto;
  obtido: unknown;
}

function valida(ano: number, mes: number, dia: number): boolean {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

function iso(ano: number, mes: number, dia: number): string {
  return new Date(Date.UTC(ano, mes - 1, dia)).toISOString().slice(0, 10);
}

/** a - b, em dias civis. */
function diasEntre(a: string, b: string): number {
  return (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DIA_MS;
}

function diaAnterior(captura: string): string {
  return new Date(Date.parse(`${captura}T00:00:00Z`) - DIA_MS).toISOString().slice(0, 10);
}

/** Sem ano: a data mais recente com esse dia e mês que não passa da captura. */
function previstoSemAno(dia: number, mes: number, captura: string): Previsto {
  if (!valida(2024, mes, dia)) return { codigo: 'data-invalida' };
  const anoCaptura = Number(captura.slice(0, 4));
  for (let ano = anoCaptura; ano >= anoCaptura - 8; ano -= 1) {
    if (!valida(ano, mes, dia)) continue;
    const d = iso(ano, mes, dia);
    if (d > captura) continue;
    return diasEntre(captura, d) > JANELA_DIAS ? { codigo: 'data-fora-da-janela' } : { data: d };
  }
  return { codigo: 'data-fora-da-janela' };
}

/** Com ano explícito. */
function previstoComAno(dia: number, mes: number, ano: number, captura: string): Previsto {
  if (!valida(ano, mes, dia)) return { codigo: 'data-invalida' };
  const d = iso(ano, mes, dia);
  if (d > captura) return { codigo: 'data-depois-da-captura' };
  return diasEntre(captura, d) > JANELA_DIAS ? { codigo: 'data-fora-da-janela' } : { data: d };
}

function linha(dataTexto: string): LinhaCandidata {
  return { dataTexto, descricao: 'PADARIA EXEMPLO', valorTexto: '-R$ 1,00', confianca: 0.9 };
}

/** Confere uma data: a saída precisa bater com o previsto (lançamento ou um problema no índice 0). */
function conferir(entrada: string, captura: string, previsto: Previsto, falhas: Falha[]): void {
  const r = parseCajuLines([linha(entrada)], { capturadoEm: captura });
  const ok =
    'data' in previsto
      ? r.problemas.length === 0 &&
        r.lancamentos.length === 1 &&
        r.lancamentos[0]?.date === previsto.data
      : r.lancamentos.length === 0 &&
        r.problemas.length === 1 &&
        r.problemas[0]?.indice === 0 &&
        r.problemas[0]?.codigo === previsto.codigo;
  if (!ok) falhas.push({ entrada, captura, previsto, obtido: r });
}

/** Capturas de 2024 a 2028: uma a cada 9 dias, mais todos os dias das viradas de ano e do 29/02. */
function capturas(): string[] {
  const set = new Set<string>();
  for (
    let t = Date.parse('2024-01-01T00:00:00Z');
    t <= Date.parse('2028-12-31T00:00:00Z');
    t += 9 * DIA_MS
  ) {
    set.add(new Date(t).toISOString().slice(0, 10));
  }
  const janelas: [string, string][] = [
    ['2024-02-18', '2024-03-03'],
    ['2026-12-18', '2027-01-16'],
    ['2027-02-18', '2027-03-03'],
    ['2027-12-18', '2028-03-03'],
    ['2028-02-18', '2028-03-03'],
    ['2099-12-28', '2100-03-03'],
  ];
  for (const [ini, fim] of janelas) {
    for (let t = Date.parse(`${ini}T00:00:00Z`); t <= Date.parse(`${fim}T00:00:00Z`); t += DIA_MS) {
      set.add(new Date(t).toISOString().slice(0, 10));
    }
  }
  return [...set].sort();
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

const TEMPO_MAXIMO_MS = 120_000;

describe('A32-QA: datas sem ano contra o oráculo (todas as combinações de dia e mês)', () => {
  it(
    'dia 0 a 32 e mês 0 a 13, em todas as capturas: lançamento ou problema exatamente como previsto',
    () => {
      const falhas: Falha[] = [];
      let conferidas = 0;
      for (const cap of capturas()) {
        for (let dia = 0; dia <= 32; dia += 1) {
          for (let mes = 0; mes <= 13; mes += 1) {
            // Alterna forma com e sem zero à esquerda: a forma não pode mudar o resultado.
            const entrada = (dia + mes) % 2 === 0 ? `${pad2(dia)}/${pad2(mes)}` : `${dia}/${mes}`;
            conferir(entrada, cap, previstoSemAno(dia, mes, cap), falhas);
            conferidas += 1;
          }
        }
      }
      expect(conferidas).toBeGreaterThan(100_000);
      expect(falhas.slice(0, 5)).toEqual([]);
      expect(falhas.length).toBe(0);
    },
    TEMPO_MAXIMO_MS,
  );
});

describe('A32-QA: datas com ano explícito contra o oráculo', () => {
  it(
    'ano de 4 dígitos (anos vizinhos da captura) e de 2 dígitos: lançamento ou problema exatamente como previsto',
    () => {
      const falhas: Falha[] = [];
      for (const cap of capturas()) {
        const anoCap = Number(cap.slice(0, 4));
        for (let dia = 0; dia <= 32; dia += 1) {
          for (let mes = 0; mes <= 13; mes += 1) {
            for (const ano of [anoCap - 1, anoCap, anoCap + 1]) {
              conferir(`${dia}/${mes}/${ano}`, cap, previstoComAno(dia, mes, ano, cap), falhas);
            }
            const yy = (anoCap + ((dia + mes) % 3) - 1) % 100;
            conferir(
              `${pad2(dia)}/${pad2(mes)}/${pad2(yy)}`,
              cap,
              previstoComAno(dia, mes, 2000 + yy, cap),
              falhas,
            );
          }
        }
      }
      expect(falhas.slice(0, 5)).toEqual([]);
      expect(falhas.length).toBe(0);
    },
    TEMPO_MAXIMO_MS,
  );

  it(
    'relativas e por extenso (abreviado, completo, maiúsculas, com ponto) batem com o oráculo',
    () => {
      const falhas: Falha[] = [];
      const abreviados = [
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
      ];
      const completos = [
        'janeiro',
        'fevereiro',
        'março',
        'abril',
        'maio',
        'junho',
        'julho',
        'agosto',
        'setembro',
        'outubro',
        'novembro',
        'dezembro',
      ];
      for (const cap of capturas()) {
        conferir('Hoje', cap, { data: cap }, falhas);
        conferir('  HOJE ', cap, { data: cap }, falhas);
        conferir('Ontem', cap, { data: diaAnterior(cap) }, falhas);
        conferir('ontem', cap, { data: diaAnterior(cap) }, falhas);
        conferir('Amanhã', cap, { codigo: 'data-depois-da-captura' }, falhas);
        conferir('amanha', cap, { codigo: 'data-depois-da-captura' }, falhas);
        for (let dia = 1; dia <= 31; dia += 1) {
          const i = dia % 12;
          const mes = i + 1;
          const forma = (dia % 2 === 0 ? abreviados[i] : completos[i]) ?? '';
          conferir(`${dia} ${forma}`, cap, previstoSemAno(dia, mes, cap), falhas);
          conferir(
            `${pad2(dia)} de ${forma.toUpperCase()}`,
            cap,
            previstoSemAno(dia, mes, cap),
            falhas,
          );
          conferir(`${dia} ${abreviados[i]}.`, cap, previstoSemAno(dia, mes, cap), falhas);
        }
      }
      expect(falhas.slice(0, 5)).toEqual([]);
      expect(falhas.length).toBe(0);
    },
    TEMPO_MAXIMO_MS,
  );
});

describe('A32-QA: casos de fronteira, escritos à mão e conferidos contra a regra', () => {
  const casos: [string, string, Previsto][] = [
    ['30/11', '2027-01-14', { data: '2026-11-30' }],
    ['29/11', '2027-01-14', { codigo: 'data-fora-da-janela' }],
    ['31/12', '2027-01-01', { data: '2026-12-31' }],
    ['01/01', '2026-12-31', { codigo: 'data-fora-da-janela' }],
    ['01/01', '2026-01-20', { data: '2026-01-01' }],
    ['29/02', '2027-03-01', { codigo: 'data-fora-da-janela' }],
    ['28/02', '2027-03-01', { data: '2027-02-28' }],
    ['29/02', '2028-03-01', { data: '2028-02-29' }],
    ['29/02', '2028-02-28', { codigo: 'data-fora-da-janela' }],
    ['29/02', '2100-03-01', { codigo: 'data-fora-da-janela' }],
    ['29/02/2100', '2100-03-01', { codigo: 'data-invalida' }],
    ['29/02/00', '2000-03-01', { data: '2000-02-29' }],
    ['29/02/1900', '1900-03-01', { codigo: 'data-invalida' }],
    ['29/02/2026', '2026-03-01', { codigo: 'data-invalida' }],
    ['31/04', '2026-05-01', { codigo: 'data-invalida' }],
    ['31/06', '2026-07-01', { codigo: 'data-invalida' }],
    ['31/09', '2026-10-01', { codigo: 'data-invalida' }],
    ['31/11', '2026-12-04', { codigo: 'data-invalida' }],
    ['31/02/2024', '2024-03-05', { codigo: 'data-invalida' }],
    ['00/12', '2026-12-04', { codigo: 'data-invalida' }],
    ['02/00', '2026-12-04', { codigo: 'data-invalida' }],
    ['02/13', '2026-12-04', { codigo: 'data-invalida' }],
    ['02/12/2027', '2026-12-04', { codigo: 'data-depois-da-captura' }],
    ['05/12/2026', '2026-12-04', { codigo: 'data-depois-da-captura' }],
    ['04/12/2026', '2026-12-04', { data: '2026-12-04' }],
    ['20/10/2026', '2026-12-04', { data: '2026-10-20' }],
    ['19/10/2026', '2026-12-04', { codigo: 'data-fora-da-janela' }],
    ['02/12/2025', '2026-12-04', { codigo: 'data-fora-da-janela' }],
    ['10 de março de 2026', '2026-03-20', { data: '2026-03-10' }],
    ['10 de março de 26', '2026-03-20', { data: '2026-03-10' }],
    ['10 mar 2027', '2026-03-20', { codigo: 'data-depois-da-captura' }],
    ['Anteontem', '2026-12-04', { codigo: 'data-nao-reconhecida' }],
    ['', '2026-12-04', { codigo: 'data-nao-reconhecida' }],
    ['２/12', '2026-12-04', { codigo: 'data-nao-reconhecida' }],
    ['٠٢/١٢', '2026-12-04', { codigo: 'data-nao-reconhecida' }],
  ];
  for (const [entrada, cap, previsto] of casos) {
    it(`"${entrada}" capturado em ${cap}`, () => {
      const falhas: Falha[] = [];
      conferir(entrada, cap, previsto, falhas);
      expect(falhas).toEqual([]);
    });
  }

  it('capturadoEm que não é data civil válida lança (entrada fora do tipo)', () => {
    for (const cap of ['2026-02-30', '2025-02-29', '2026-13-01', '04/12/2026', '2026-12-04 ', '']) {
      expect(() => parseCajuLines([linha('Hoje')], { capturadoEm: cap })).toThrow();
    }
  });

  it('a janela de 45 dias não depende de ordem: a mesma data dá o mesmo resultado em qualquer print', () => {
    const a = parseCajuLines([linha('21/10')], { capturadoEm: '2026-12-04' });
    const b = parseCajuLines([linha('x'), linha('21/10')], { capturadoEm: '2026-12-04' });
    expect(a.lancamentos[0]?.date).toBe('2026-10-21');
    expect(b.lancamentos[0]?.date).toBe('2026-10-21');
  });
});
