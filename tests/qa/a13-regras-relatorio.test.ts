// QA independente, A13 (#145): ataque às três regras de relatório juntas.
// spendingForPeriod (A10), detectTransfers (A11) e categorize (A12) são testadas como um pipeline:
// cada propriedade liga pelo menos duas delas. Os testes unitários de cada issue já existem em
// tests/qa/a10-*, a11-* e a12-*; este arquivo cobre as junções entre elas.
// Dados sintéticos. Sem Math.random() nem Date.now(): mulberry32 com semente fixa. Date.parse e
// Date.UTC só montam o calendário civil (sem fuso local). O domínio não lê fuso: `date` chega
// pronta do adapter.
import { describe, expect, it } from 'vitest';
import {
  categorize,
  DEFAULT_CATEGORIES,
  type CategorizeContext,
  type CategoryRule,
} from '../../src/domain/categories';
import { spendingForPeriod, type SpendingTransactionInput } from '../../src/domain/credit-card';
import { cents, type Cents } from '../../src/domain/money';
import { detectTransfers } from '../../src/domain/transfers';
import {
  validateTransaction,
  type NormalizedTransaction,
  type TransactionType,
} from '../../src/domain/transactions';

// ---------- utilitários determinísticos ----------

const DIA_MS = 86_400_000;
const MAX = Number.MAX_SAFE_INTEGER;

function at<T>(arr: readonly T[], i: number): T {
  const v = arr[i];
  if (v === undefined) throw new Error(`índice fora do array: ${i}`);
  return v;
}

/** mulberry32: gerador determinístico com semente fixa. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function int(r: () => number, lo: number, hi: number): number {
  return lo + Math.floor(r() * (hi - lo + 1));
}

function chance(r: () => number, p: number): boolean {
  return r() < p;
}

function pick<T>(arr: readonly T[], r: () => number): T {
  return at(arr, Math.floor(r() * arr.length));
}

function shuffle<T>(arr: readonly T[], r: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const x = at(a, i);
    a[i] = at(a, j);
    a[j] = x;
  }
  return a;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

// ---------- calendário civil (sem fuso local) ----------

function diasCivis(de: string, ate: string): string[] {
  const out: string[] = [];
  const fim = Date.parse(`${ate}T00:00:00Z`);
  for (let t = Date.parse(`${de}T00:00:00Z`); t <= fim; t += DIA_MS) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

/** Diferença em dias corridos entre duas datas civis (oráculo independente do detector). */
function diaEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DIA_MS);
}

const CALENDARIO = diasCivis('2026-09-01', '2027-03-31');

interface Periodo {
  from: string;
  to: string;
}

const INTERVALO: Periodo = { from: at(CALENDARIO, 0), to: at(CALENDARIO, CALENDARIO.length - 1) };

/** Um período por mês civil, cobrindo o intervalo inteiro (inclui a virada de ano). */
const MESES: Periodo[] = [];
for (const dia of CALENDARIO) {
  const ultimo = MESES.at(-1);
  if (ultimo !== undefined && ultimo.from.slice(0, 7) === dia.slice(0, 7)) ultimo.to = dia;
  else MESES.push({ from: dia, to: dia });
}

// ---------- geradores de lançamentos e regras ----------

const TODOS_TIPOS: readonly TransactionType[] = [
  'income',
  'expense',
  'transfer',
  'credit_card_purchase',
  'credit_card_payment',
  'refund',
  'investment',
  'other',
];
const INELEGIVEIS: ReadonlySet<TransactionType> = new Set([
  'credit_card_purchase',
  'credit_card_payment',
  'investment',
  'refund',
]);
const CONTAS = ['conta-a', 'conta-b', 'cartao-c'] as const;
const STATUS = ['pending', 'posted'] as const;
const MAGNITUDES = [1, 99, 100, 250, 1000, 4500, 12345, 100000] as const;
const FONTES = ['Lazer', 'Compras', 'Renda', 'Viagens', 'Categoria da fonte X'] as const;
const DESCRICOES = [
  'Transferência entre contas próprias',
  'Pix recebido',
  'Pagamento fatura cartão',
  'Aplicação CDB',
  'Resgate caixinha',
  'UBER *TRIP',
  'UBER EATS',
  'Supermercado Bom Preço',
  'Salário Empresa X',
  'Reembolso Uber',
  'Compra Loja Z',
  'Netflix.com',
  'Estorno Loja Z',
  'Posto Shell',
  'Mercado Livre',
  'Ajuste diverso',
  'Farmácia Central',
] as const;
const TRECHOS_REGRA = [
  'uber',
  'uber eats',
  'posto',
  'supermercado',
  'pix',
  'salário',
  'netflix',
  'compra loja',
  'reembolso',
  'aplicação',
  'pagamento fatura',
  'mercado',
  'farmácia',
  'transferência entre contas próprias',
  'estorno',
] as const;
const MODOS = ['exact', 'prefix', 'contains', undefined] as const;

function signOf(type: TransactionType, r: () => number): 1 | -1 {
  switch (type) {
    case 'income':
    case 'refund':
      return 1;
    case 'expense':
    case 'credit_card_purchase':
      return -1;
    default:
      return chance(r, 0.5) ? 1 : -1;
  }
}

function genTx(
  r: () => number,
  ancora: number,
  tipos: readonly TransactionType[],
): NormalizedTransaction {
  const type = pick(tipos, r);
  const dia = Math.min(CALENDARIO.length - 1, Math.max(0, ancora + int(r, 0, 14)));
  const magnitude = chance(r, 0.7) ? pick(MAGNITUDES, r) : int(r, 1, 300000);
  // 3% de valor zero: passa na validação (só aviso) e não pode quebrar nada.
  const amount = chance(r, 0.03) ? 0 : signOf(type, r) * magnitude;
  const tx: NormalizedTransaction = {
    source: 'manual',
    accountRef: pick(CONTAS, r),
    date: at(CALENDARIO, dia),
    description: pick(DESCRICOES, r),
    amount: cents(amount),
    currency: 'BRL',
    type,
    status: pick(STATUS, r),
  };
  if (chance(r, 0.3)) tx.time = `${pad2(int(r, 0, 23))}:${pad2(int(r, 0, 59))}`;
  return Object.freeze(tx);
}

interface Cenario {
  txs: NormalizedTransaction[];
  apagado: boolean[];
  fonte: (string | undefined)[];
  periodo: Periodo;
}

/** Cenário sintético: lançamentos agrupados perto de uma âncora, com excluídos e período sorteado. */
function cenario(seed: number, tipos: readonly TransactionType[] = TODOS_TIPOS): Cenario {
  const r = prng(seed);
  const ancora = int(r, 0, CALENDARIO.length - 1);
  const n = int(r, 1, 60);
  const txs: NormalizedTransaction[] = [];
  for (let k = 0; k < n; k++) txs.push(genTx(r, ancora, tipos));
  const apagado = txs.map(() => chance(r, 0.05));
  const fonte = txs.map(() => (chance(r, 0.5) ? pick(FONTES, r) : undefined));
  const i = int(r, 0, CALENDARIO.length - 1);
  const j = int(r, i, CALENDARIO.length - 1);
  return { txs, apagado, fonte, periodo: { from: at(CALENDARIO, i), to: at(CALENDARIO, j) } };
}

interface Contexto {
  regrasUsuario: CategoryRule[];
  estabelecimentos: CategoryRule[];
  mapaFonte: Map<string, string>;
}

function genRegra(r: () => number, id: string): CategoryRule {
  const regra: CategoryRule = {
    id,
    pattern: pick(TRECHOS_REGRA, r),
    category: pick(DEFAULT_CATEGORIES, r),
  };
  // Indexação direta: MODOS tem `undefined` de propósito, e `at` não aceita elemento indefinido.
  const modo = MODOS[Math.floor(r() * MODOS.length)];
  if (modo !== undefined) regra.matchType = modo;
  if (chance(r, 0.3)) regra.priority = int(r, -2, 2);
  return regra;
}

function genContexto(r: () => number): Contexto {
  const regrasUsuario = Array.from({ length: int(r, 0, 5) }, (_, k) => genRegra(r, `u${k}`));
  const estabelecimentos = Array.from({ length: int(r, 0, 4) }, (_, k) => genRegra(r, `k${k}`));
  const mapaFonte = new Map<string, string>();
  for (const chave of FONTES) {
    if (chance(r, 0.6)) mapaFonte.set(chave, pick(DEFAULT_CATEGORIES, r));
  }
  return { regrasUsuario, estabelecimentos, mapaFonte };
}

function ctxDe(base: Contexto, fonte: string | undefined): CategorizeContext {
  const ctx: CategorizeContext = {
    userRules: base.regrasUsuario,
    knownMerchants: base.estabelecimentos,
    sourceCategoryMap: base.mapaFonte,
  };
  if (fonte !== undefined) ctx.sourceCategory = fonte;
  return ctx;
}

// ---------- oráculos independentes (BigInt, sem reaproveitar o código sob teste) ----------

/** Contribuição de um lançamento para totalExpenses (positivo = gasto). */
function gastoDe(tx: NormalizedTransaction): bigint {
  switch (tx.type) {
    case 'expense':
    case 'credit_card_purchase':
    case 'refund':
      return -BigInt(tx.amount);
    case 'other':
      return tx.amount < 0 ? -BigInt(tx.amount) : 0n;
    default:
      return 0n;
  }
}

/** Contribuição de um lançamento para totalIncome. */
function receitaDe(tx: NormalizedTransaction): bigint {
  switch (tx.type) {
    case 'income':
      return BigInt(tx.amount);
    case 'other':
      return tx.amount > 0 ? BigInt(tx.amount) : 0n;
    default:
      return 0n;
  }
}

function noPeriodo(tx: NormalizedTransaction, p: Periodo): boolean {
  return tx.date >= p.from && tx.date <= p.to;
}

function somaBig(valores: Iterable<bigint>): bigint {
  let total = 0n;
  for (const v of valores) total += v;
  return total;
}

function canonico(tx: NormalizedTransaction): string {
  return JSON.stringify([
    tx.date,
    tx.time ?? '',
    tx.accountRef,
    tx.description,
    tx.type,
    tx.amount,
    tx.status,
  ]);
}

// ---------- composição de referência (a ordem que o relatório deve seguir) ----------

interface Composicao {
  itens: SpendingTransactionInput[];
  pares: { saida: number; entrada: number; confianca: 'high' | 'medium' }[];
  marcados: Set<number>;
}

/**
 * Pareia só os lançamentos vivos (exclusão lógica antes do pareamento) sobre a lista inteira,
 * sem olhar o período; depois marca as pernas e monta os itens para spendingForPeriod.
 */
function compor(cen: Cenario, windowDays: number): Composicao {
  const vivos = cen.txs.map((_, i) => i).filter((i) => cen.apagado[i] !== true);
  const pares = detectTransfers(
    vivos.map((i) => at(cen.txs, i)),
    { windowDays },
  );
  const marcados = new Set<number>();
  const mapeados = pares.map((p) => {
    const saida = at(vivos, p.outflowIndex);
    const entrada = at(vivos, p.inflowIndex);
    marcados.add(saida);
    marcados.add(entrada);
    return { saida, entrada, confianca: p.confidence };
  });
  const itens: SpendingTransactionInput[] = cen.txs.map((tx, i) => ({
    tx,
    isMatchedTransfer: marcados.has(i),
    isDeleted: cen.apagado[i] === true,
  }));
  return { itens, pares: mapeados, marcados };
}

/** Soma por categoria de gasto (ou receita) de cada lançamento que entra no período. */
function porCategoria(
  cen: Cenario,
  comp: Composicao,
  base: Contexto,
  campo: 'gasto' | 'receita',
): Map<string, bigint> {
  const mapa = new Map<string, bigint>();
  cen.txs.forEach((tx, i) => {
    if (cen.apagado[i] === true || comp.marcados.has(i) || !noPeriodo(tx, cen.periodo)) return;
    const { category } = categorize(tx, ctxDe(base, cen.fonte[i]));
    const valor = campo === 'gasto' ? gastoDe(tx) : receitaDe(tx);
    mapa.set(category, (mapa.get(category) ?? 0n) + valor);
  });
  return mapa;
}

function canonMapa(m: Map<string, bigint>): string {
  return JSON.stringify([...m].map(([k, v]) => [k, v.toString()]).sort());
}

function item(
  tx: NormalizedTransaction,
  marca: { casado?: boolean; excluido?: boolean } = {},
): SpendingTransactionInput {
  return { tx, isMatchedTransfer: marca.casado === true, isDeleted: marca.excluido === true };
}

function lancar(
  amount: number,
  type: TransactionType,
  accountRef: string,
  date: string,
  description = 'Movimento sintético',
): NormalizedTransaction {
  return Object.freeze({
    source: 'manual',
    accountRef,
    date,
    description,
    amount: cents(amount),
    currency: 'BRL',
    type,
    status: 'posted',
  });
}

const PAGAMENTO_TRANSFERENCIA = 'Transferência entre contas próprias';
const DEZ: Periodo = { from: '2026-12-01', to: '2026-12-31' };
const JAN: Periodo = { from: '2027-01-01', to: '2027-01-31' };
const OUT: Periodo = { from: '2026-10-01', to: '2026-10-31' };

// ---------- testes ----------

describe('A13 — pré-condição dos geradores', () => {
  it('todo lançamento gerado passa em validateTransaction, senão os oráculos não valem', () => {
    for (let s = 1; s <= 400; s++) {
      for (const tx of cenario(s).txs) {
        const res = validateTransaction(tx);
        expect(res.ok, `cenário ${s}: ${JSON.stringify(res.problems)}`).toBe(true);
      }
    }
  });

  it('o gerador cobre todos os tipos e cenários com pares de transferência', () => {
    const tipos = new Set<TransactionType>();
    let comPar = 0;
    for (let s = 1; s <= 400; s++) {
      const cen = cenario(s);
      cen.txs.forEach((tx) => tipos.add(tx.type));
      if (compor(cen, 3).pares.length > 0) comPar++;
    }
    expect(tipos.size).toBe(TODOS_TIPOS.length);
    expect(comPar).toBeGreaterThan(100);
  });
});

describe('A13 — (a) soma do gasto por categoria fecha com totalExpenses', () => {
  it('categorizar cada lançamento e somar por categoria dá totalExpenses e totalIncome, em 400 cenários', () => {
    let comGasto = 0;
    for (let s = 1; s <= 400; s++) {
      const cen = cenario(s);
      const r = prng(s * 7919 + 1);
      const base = genContexto(r);
      const comp = compor(cen, int(r, 0, 5));
      const gastos = porCategoria(cen, comp, base, 'gasto');
      const receitas = porCategoria(cen, comp, base, 'receita');
      for (const cat of gastos.keys()) expect(cat, `cenário ${s}`).not.toBe('');
      const resumo = spendingForPeriod(comp.itens, cen.periodo);
      expect(somaBig(gastos.values()), `gasto por categoria, cenário ${s}`).toBe(
        BigInt(resumo.totalExpenses),
      );
      expect(somaBig(receitas.values()), `receita por categoria, cenário ${s}`).toBe(
        BigInt(resumo.totalIncome),
      );
      if (resumo.totalExpenses !== 0) comGasto++;
    }
    // Guarda de não-vacuidade: cenários com gasto diferente de zero (valor medido: 122 de 400).
    expect(comGasto).toBeGreaterThan(100);
  });
});

describe('A13 — (b) transferências pareadas e marcadas não mudam totais além das pernas', () => {
  it('pares são válidos (valor oposto, conta diferente, janela, tipo elegível, sem reuso) e a marcação tira só as pernas', () => {
    let pares = 0;
    for (let s = 1; s <= 400; s++) {
      const cen = cenario(s);
      const r = prng(s * 104729);
      const w = int(r, 0, 5);
      const comp = compor(cen, w);
      for (const p of comp.pares) {
        const o = at(cen.txs, p.saida);
        const n = at(cen.txs, p.entrada);
        expect(o.amount + n.amount, `cenário ${s}: valores opostos`).toBe(0);
        expect(o.accountRef, `cenário ${s}: contas`).not.toBe(n.accountRef);
        expect(Math.abs(diaEntre(o.date, n.date)), `cenário ${s}: janela`).toBeLessThanOrEqual(w);
        expect(INELEGIVEIS.has(o.type) || INELEGIVEIS.has(n.type), `cenário ${s}: tipo`).toBe(
          false,
        );
        pares++;
      }
      const usados = comp.pares.flatMap((p) => [p.saida, p.entrada]);
      expect(new Set(usados).size, `cenário ${s}: reuso de transação`).toBe(usados.length);

      // Sem marcar: mesmos itens, todos com isMatchedTransfer = false.
      const semMarca: SpendingTransactionInput[] = cen.txs.map((tx, i) =>
        item(tx, { excluido: cen.apagado[i] === true }),
      );
      const antes = spendingForPeriod(semMarca, cen.periodo);
      const depois = spendingForPeriod(comp.itens, cen.periodo);

      // Marcar é o mesmo que tirar as pernas da lista.
      const semPernas = cen.txs
        .map((tx, i) => item(tx, { excluido: cen.apagado[i] === true }))
        .filter((_, i) => !comp.marcados.has(i));
      expect(depois, `cenário ${s}: marcar = tirar as pernas`).toEqual(
        spendingForPeriod(semPernas, cen.periodo),
      );

      // Efeito exato: o que sai de gasto e de receita são as pernas vivas no período.
      let saiGasto = 0n;
      let saiReceita = 0n;
      for (const i of comp.marcados) {
        const tx = at(cen.txs, i);
        if (cen.apagado[i] === true || !noPeriodo(tx, cen.periodo)) continue;
        saiGasto += gastoDe(tx);
        saiReceita += receitaDe(tx);
      }
      expect(
        BigInt(antes.totalExpenses) - BigInt(depois.totalExpenses),
        `cenário ${s}: gasto`,
      ).toBe(saiGasto);
      expect(BigInt(antes.totalIncome) - BigInt(depois.totalIncome), `cenário ${s}: receita`).toBe(
        saiReceita,
      );
    }
    expect(pares).toBeGreaterThan(100);
  });

  it('pernas só do tipo transfer: marcar o par não muda gasto, receita, saldo líquido nem caixinha; só tira o alerta de transferência sem par', () => {
    const tiposComPernas: TransactionType[] = ['transfer', 'expense', 'income', 'investment'];
    let comPar = 0;
    for (let s = 1; s <= 300; s++) {
      const cen = cenario(s, tiposComPernas);
      const comp = compor(cen, int(prng(s), 1, 4));
      // Só os pares em que as DUAS pernas são transfer: a pergunta é sobre a perna transfer.
      const marcas = new Set<number>();
      for (const p of comp.pares) {
        const o = at(cen.txs, p.saida);
        const n = at(cen.txs, p.entrada);
        if (o.type === 'transfer' && n.type === 'transfer') {
          marcas.add(p.saida);
          marcas.add(p.entrada);
          comPar++;
        }
      }
      const semMarca = cen.txs.map((tx, i) => item(tx, { excluido: cen.apagado[i] === true }));
      const comMarca = cen.txs.map((tx, i) =>
        item(tx, { casado: marcas.has(i), excluido: cen.apagado[i] === true }),
      );
      const antes = spendingForPeriod(semMarca, cen.periodo);
      const depois = spendingForPeriod(comMarca, cen.periodo);
      expect(depois.totalExpenses, `cenário ${s}`).toBe(antes.totalExpenses);
      expect(depois.totalIncome, `cenário ${s}`).toBe(antes.totalIncome);
      expect(depois.netCashFlow, `cenário ${s}`).toBe(antes.netCashFlow);
      expect(depois.investmentsNet, `cenário ${s}`).toBe(antes.investmentsNet);
      const alertasAntes = antes.alerts.filter((a) => a.code === 'unmatched_transfer').length;
      const alertasDepois = depois.alerts.filter((a) => a.code === 'unmatched_transfer').length;
      const pernasNoPeriodo = cen.txs.filter(
        (tx, i) => marcas.has(i) && cen.apagado[i] !== true && noPeriodo(tx, cen.periodo),
      ).length;
      expect(alertasAntes - alertasDepois, `cenário ${s}: alertas`).toBe(pernasNoPeriodo);
    }
    expect(comPar).toBeGreaterThan(20);
  });
});

describe('A13 — (c) pagamento de fatura e caixinha: fora de gasto e receita, qualquer que seja a categoria', () => {
  it('regras do usuário e de estabelecimento apontando para todas as categorias não tiram esses tipos de fora (300 cenários)', () => {
    for (let s = 1; s <= 300; s++) {
      const r = prng(s * 31 + 7);
      const cen = cenario(s);
      const ancora = int(r, 0, CALENDARIO.length - 1);
      // Extras: pagamentos de fatura e caixinhas, com sinais e datas sorteados no período.
      const extras: NormalizedTransaction[] = Array.from({ length: int(r, 1, 6) }, () => {
        const data = at(CALENDARIO, Math.min(CALENDARIO.length - 1, ancora + int(r, 0, 20)));
        return { ...genTx(r, 0, ['credit_card_payment', 'investment']), date: data };
      });
      const cen2: Cenario = {
        txs: [...cen.txs, ...extras],
        apagado: [...cen.apagado, ...extras.map(() => false)],
        fonte: [...cen.fonte, ...extras.map(() => undefined)],
        periodo: cen.periodo,
      };

      // Toda descrição tem regra do usuário de prioridade alta para uma categoria sorteada,
      // e estabelecimento conhecido para "Renda" ou "Compras" com prioridade maior.
      const base: Contexto = {
        regrasUsuario: DESCRICOES.map((d, k) => ({
          id: `t${k}`,
          pattern: d,
          matchType: 'exact',
          category: pick(DEFAULT_CATEGORIES, r),
          priority: 3,
        })),
        estabelecimentos: DESCRICOES.map((d, k) => ({
          id: `e${k}`,
          pattern: d,
          matchType: 'contains',
          category: pick(['Renda', 'Compras'], r),
          priority: 9,
        })),
        mapaFonte: new Map([
          ['Renda', 'Renda'],
          ['Compras', 'Compras'],
        ]),
      };

      for (const [i, tx] of cen2.txs.entries()) {
        if (tx.type !== 'credit_card_payment' && tx.type !== 'investment') continue;
        const res = categorize(tx, ctxDe(base, cen2.fonte[i]));
        expect(res.category, `cenário ${s}: categoria de ${tx.type}`).toBe(
          tx.type === 'investment' ? 'Investimentos' : 'Transferências',
        );
        expect(res.source, `cenário ${s}: origem de ${tx.type}`).toBe('transaction_type');
      }

      const semExtras = spendingForPeriod(compor(cen, 2).itens, cen.periodo);
      const comExtras = spendingForPeriod(compor(cen2, 2).itens, cen2.periodo);
      expect(comExtras.totalExpenses, `cenário ${s}: gasto`).toBe(semExtras.totalExpenses);
      expect(comExtras.totalIncome, `cenário ${s}: receita`).toBe(semExtras.totalIncome);
      expect(comExtras.netCashFlow, `cenário ${s}: saldo líquido`).toBe(semExtras.netCashFlow);

      // Caixinha: investimentos extras no período mudam investmentsNet exatamente por -amount.
      const caixinhasNoPeriodo = extras
        .filter((tx) => tx.type === 'investment' && noPeriodo(tx, cen.periodo))
        .reduce((acc, tx) => acc + BigInt(tx.amount), 0n);
      expect(
        BigInt(comExtras.investmentsNet) - BigInt(semExtras.investmentsNet),
        `cenário ${s}: caixinha`,
      ).toBe(-caixinhasNoPeriodo);
    }
  });
});

describe('A13 — (d) recategorizar não muda totais', () => {
  it('trocar as regras muda a distribuição por categoria, mas nem a soma nem o resumo do período (300 cenários)', () => {
    let distribuicaoMudou = 0;
    for (let s = 1; s <= 300; s++) {
      const cen = cenario(s);
      const antes = genContexto(prng(s * 31 + 1));
      const depois = genContexto(prng(s * 31 + 2));
      const comp = compor(cen, int(prng(s), 0, 5));
      const resumo = spendingForPeriod(comp.itens, cen.periodo);
      const distA = porCategoria(cen, comp, antes, 'gasto');
      const distB = porCategoria(cen, comp, depois, 'gasto');
      expect(somaBig(distA.values()), `cenário ${s}: soma antes`).toBe(somaBig(distB.values()));
      expect(somaBig(distB.values()), `cenário ${s}: soma = total`).toBe(
        BigInt(resumo.totalExpenses),
      );
      // Mesmos itens, categorizados de novo: o resumo não muda (categorize é puro).
      expect(spendingForPeriod(comp.itens, cen.periodo), `cenário ${s}`).toEqual(resumo);
      if (canonMapa(distA) !== canonMapa(distB)) distribuicaoMudou++;
    }
    // Guarda de não-vacuidade: trocar regras mudou a distribuição (valor medido: 86 de 300).
    expect(distribuicaoMudou).toBeGreaterThan(60);
  });
});

describe('A13 — (e) categorize é total e determinística', () => {
  it('nunca lança, repete o mesmo resultado e não muda com a ordem das regras (300 cenários)', () => {
    for (let s = 1; s <= 300; s++) {
      const cen = cenario(s);
      const r = prng(s * 17 + 3);
      const base = genContexto(r);
      const embaralhado: Contexto = {
        regrasUsuario: shuffle(base.regrasUsuario, r),
        estabelecimentos: [...base.estabelecimentos].reverse(),
        mapaFonte: base.mapaFonte,
      };
      cen.txs.forEach((tx, i) => {
        const ctx = ctxDe(base, cen.fonte[i]);
        const primeiro = categorize(tx, ctx);
        expect(categorize(tx, ctx), `cenário ${s}: repetição`).toEqual(primeiro);
        expect(categorize(tx, ctxDe(embaralhado, cen.fonte[i])), `cenário ${s}: ordem`).toEqual(
          primeiro,
        );
      });
    }
  });

  it('sem nenhuma regra: investimento vira Investimentos, pagamento e transferência vão para Transferências, receita vira Renda', () => {
    const vazio: CategorizeContext = {
      userRules: [],
      knownMerchants: [],
      sourceCategoryMap: new Map(),
    };
    for (let s = 1; s <= 200; s++) {
      for (const tx of cenario(s).txs) {
        const res = categorize(tx, vazio);
        if (tx.type === 'investment') expect(res.category).toBe('Investimentos');
        else if (tx.type === 'credit_card_payment' || tx.type === 'transfer')
          expect(res.category).toBe('Transferências');
        else if (tx.type === 'income') expect(res.category).toBe('Renda');
        else expect(['fallback', 'heuristic']).toContain(res.source);
      }
    }
  });
});

describe('A13 — (f) aditividade por mês com o pareamento sobre a lista inteira', () => {
  it('a soma dos meses de gasto, receita, saldo e caixinha é igual ao intervalo inteiro, com virada de ano (300 cenários)', () => {
    for (let s = 1; s <= 300; s++) {
      const cen = cenario(s);
      const comp = compor(cen, int(prng(s * 13), 0, 5));
      const todo = spendingForPeriod(comp.itens, INTERVALO);
      let gasto = 0n;
      let receita = 0n;
      let caixinha = 0n;
      for (const mes of MESES) {
        const r = spendingForPeriod(comp.itens, mes);
        gasto += BigInt(r.totalExpenses);
        receita += BigInt(r.totalIncome);
        caixinha += BigInt(r.investmentsNet);
      }
      expect(gasto, `cenário ${s}: gasto`).toBe(BigInt(todo.totalExpenses));
      expect(receita, `cenário ${s}: receita`).toBe(BigInt(todo.totalIncome));
      expect(caixinha, `cenário ${s}: caixinha`).toBe(BigInt(todo.investmentsNet));
    }
    expect(MESES.length).toBe(7);
  });
});

describe('A13 — (g) o pipeline inteiro não depende da ordem de entrada', () => {
  it('embaralhar lançamentos (com excluídos e fonte junto) dá o mesmo resumo, os mesmos pares e a mesma distribuição (150 cenários x 8 ordens)', () => {
    for (let s = 1; s <= 150; s++) {
      const cen = cenario(s);
      const r = prng(s * 5059);
      const base = genContexto(r);
      const w = int(r, 0, 5);
      const comp = compor(cen, w);
      const resumo = spendingForPeriod(comp.itens, cen.periodo);
      const paresConteudo = JSON.stringify(
        comp.pares
          .map((p) => [canonico(at(cen.txs, p.saida)), canonico(at(cen.txs, p.entrada))])
          .sort(),
      );
      const dist = canonMapa(porCategoria(cen, comp, base, 'gasto'));
      for (let k = 0; k < 8; k++) {
        const perm = shuffle(
          cen.txs.map((_, i) => i),
          r,
        );
        const outro: Cenario = {
          txs: perm.map((i) => at(cen.txs, i)),
          apagado: perm.map((i) => cen.apagado[i] === true),
          fonte: perm.map((i) => cen.fonte[i]),
          periodo: cen.periodo,
        };
        const compOutro = compor(outro, w);
        expect(
          spendingForPeriod(compOutro.itens, outro.periodo),
          `cenário ${s}, ordem ${k}`,
        ).toEqual(resumo);
        const paresOutro = JSON.stringify(
          compOutro.pares
            .map((p) => [canonico(at(outro.txs, p.saida)), canonico(at(outro.txs, p.entrada))])
            .sort(),
        );
        expect(paresOutro, `cenário ${s}, ordem ${k}: pares`).toBe(paresConteudo);
        expect(
          canonMapa(porCategoria(outro, compOutro, base, 'gasto')),
          `cenário ${s}, ordem ${k}`,
        ).toBe(dist);
      }
    }
  });
});

// ---------- bordas: centavos, limite seguro, datas ----------

describe('A13 — bordas de centavos e limite seguro', () => {
  it('1 centavo de gasto e 1 centavo de receita entram exatos, sem alerta', () => {
    const r = spendingForPeriod(
      [
        item(lancar(-1, 'expense', 'conta-a', '2026-12-31')),
        item(lancar(1, 'income', 'conta-b', '2026-12-31')),
      ],
      DEZ,
    );
    expect(r).toEqual({
      totalExpenses: 1,
      totalIncome: 1,
      netCashFlow: 0,
      investmentsNet: 0,
      alerts: [],
    });
  });

  it('fatura paga com 1 centavo a mais gera alerta de 1 centavo; paga exata não gera alerta', () => {
    const compra = lancar(-100, 'credit_card_purchase', 'cartao-c', '2026-10-05');
    const a1 = spendingForPeriod(
      [item(compra), item(lancar(-101, 'credit_card_payment', 'conta-a', '2026-10-10'))],
      OUT,
    );
    expect(a1.totalExpenses).toBe(100);
    expect(a1.alerts).toEqual([{ code: 'credit_card_overpayment', amount: 1 }]);
    const a2 = spendingForPeriod(
      [item(compra), item(lancar(-100, 'credit_card_payment', 'conta-a', '2026-10-10'))],
      OUT,
    );
    expect(a2.alerts).toEqual([]);
  });

  it('par de MAX_SAFE_INTEGER: sem marca, gasto e receita valem MAX; marcado, zeram; o saldo líquido é 0 nos dois casos e nada lança', () => {
    const saida = lancar(-MAX, 'expense', 'conta-a', '2026-10-05', PAGAMENTO_TRANSFERENCIA);
    const entrada = lancar(MAX, 'income', 'conta-b', '2026-10-05', PAGAMENTO_TRANSFERENCIA);
    const pares = detectTransfers([saida, entrada], { windowDays: 0 });
    expect(pares).toHaveLength(1);
    const sem = spendingForPeriod([item(saida), item(entrada)], OUT);
    expect(sem).toEqual({
      totalExpenses: MAX,
      totalIncome: MAX,
      netCashFlow: 0,
      investmentsNet: 0,
      alerts: [],
    });
    const com = spendingForPeriod(
      [item(saida, { casado: true }), item(entrada, { casado: true })],
      OUT,
    );
    expect(com).toEqual({
      totalExpenses: 0,
      totalIncome: 0,
      netCashFlow: 0,
      investmentsNet: 0,
      alerts: [],
    });
  });

  it('gasto de MAX mais 1 centavo lança RangeError no pipeline, em vez de devolver um total errado', () => {
    const itens = [
      item(lancar(-MAX, 'expense', 'conta-a', '2026-10-05')),
      item(lancar(-1, 'expense', 'conta-a', '2026-10-06')),
    ];
    expect(() => spendingForPeriod(itens, OUT)).toThrow(RangeError);
  });

  it('fatura de 1 centavo com pagamento de MAX gera alerta de MAX - 1, exato', () => {
    const r = spendingForPeriod(
      [
        item(lancar(-1, 'credit_card_purchase', 'cartao-c', '2026-10-05')),
        item(lancar(-MAX, 'credit_card_payment', 'conta-a', '2026-10-10')),
      ],
      OUT,
    );
    expect(r.totalExpenses).toBe(1);
    expect(r.alerts).toEqual([{ code: 'credit_card_overpayment', amount: MAX - 1 }]);
  });

  it('assimetria de contrato: valor fora da faixa segura é ignorado em silêncio por detectTransfers e lança em spendingForPeriod', () => {
    // cents() recusa fora da faixa, então o valor inválido entra por cast (dado vindo de fonte externa).
    const grande = {
      ...lancar(-1, 'expense', 'conta-a', '2026-10-05', PAGAMENTO_TRANSFERENCIA),
      amount: -(MAX + 1) as Cents,
    };
    const par = {
      ...lancar(1, 'income', 'conta-b', '2026-10-05', PAGAMENTO_TRANSFERENCIA),
      amount: (MAX + 1) as Cents,
    };
    expect(detectTransfers([grande, par], { windowDays: 0 })).toEqual([]);
    expect(() => spendingForPeriod([item(grande)], OUT)).toThrow(RangeError);
  });
});

describe('A13 — bordas de datas: virada, 29/02, date e não postedAt', () => {
  const pagto = (data: string, c: string, descricao = PAGAMENTO_TRANSFERENCIA) =>
    lancar(-5000, 'expense', c, data, descricao);
  const receb = (data: string, c: string, descricao = PAGAMENTO_TRANSFERENCIA) =>
    lancar(5000, 'income', c, data, descricao);

  it('virada de ano: 31/12 e 01/01 casam com janela 1 e não casam com janela 0; o total de cada mês segue a janela', () => {
    const saida = pagto('2026-12-31', 'conta-a');
    const entrada = receb('2027-01-01', 'conta-b');
    expect(detectTransfers([saida, entrada], { windowDays: 0 })).toEqual([]);
    expect(detectTransfers([saida, entrada], { windowDays: 1 })).toHaveLength(1);
    const semPar = [item(saida), item(entrada)];
    expect(spendingForPeriod(semPar, DEZ).totalExpenses).toBe(5000);
    expect(spendingForPeriod(semPar, JAN).totalIncome).toBe(5000);
    const comPar = [item(saida, { casado: true }), item(entrada, { casado: true })];
    expect(spendingForPeriod(comPar, DEZ).totalExpenses).toBe(0);
    expect(spendingForPeriod(comPar, JAN).totalIncome).toBe(0);
  });

  it('29/02/2028 existe: compra conta em fevereiro e não em março; pareia com 01/03 pela janela 1', () => {
    const compra = lancar(-7000, 'credit_card_purchase', 'cartao-c', '2028-02-29');
    const fev: Periodo = { from: '2028-02-01', to: '2028-02-29' };
    const mar: Periodo = { from: '2028-03-01', to: '2028-03-31' };
    expect(spendingForPeriod([item(compra)], fev).totalExpenses).toBe(7000);
    expect(spendingForPeriod([item(compra)], mar).totalExpenses).toBe(0);
    const saida = pagto('2028-02-29', 'conta-a');
    const entrada = receb('2028-03-01', 'conta-b');
    expect(detectTransfers([saida, entrada], { windowDays: 1 })).toHaveLength(1);
    expect(detectTransfers([saida, entrada], { windowDays: 0 })).toEqual([]);
  });

  it('28/02/2027 e 01/03/2027 casam com janela 1 (ano não bissexto); 29/02/2027 é data inexistente e fica fora do pareamento', () => {
    expect(
      detectTransfers([pagto('2027-02-28', 'conta-a'), receb('2027-03-01', 'conta-b')], {
        windowDays: 1,
      }),
    ).toHaveLength(1);
    const inexistente = pagto('2027-02-29', 'conta-a');
    expect(
      detectTransfers([inexistente, receb('2027-03-01', 'conta-b')], { windowDays: 5 }),
    ).toEqual([]);
    expect(() =>
      spendingForPeriod([item(inexistente)], { from: '2027-02-01', to: '2027-02-28' }),
    ).toThrow(RangeError);
  });

  it('o mês é o da date: horário 23:59 e postedAt em fevereiro não mudam o mês; o pareamento usa só a date', () => {
    const tarde = {
      ...lancar(-3000, 'expense', 'conta-a', '2026-01-31', 'Compra sintética'),
      time: '23:59',
      postedAt: '2026-02-02',
    };
    expect(spendingForPeriod([item(tarde)], JAN).totalExpenses).toBe(0);
    const jan: Periodo = { from: '2026-01-01', to: '2026-01-31' };
    const fev: Periodo = { from: '2026-02-01', to: '2026-02-28' };
    expect(spendingForPeriod([item(tarde)], jan).totalExpenses).toBe(3000);
    expect(spendingForPeriod([item(tarde)], fev).totalExpenses).toBe(0);
    const pernaComPostedAtLonge = {
      ...lancar(3000, 'income', 'conta-b', '2026-02-01', PAGAMENTO_TRANSFERENCIA),
    };
    const saidaComPostedAt = {
      ...lancar(-3000, 'expense', 'conta-a', '2026-01-31', PAGAMENTO_TRANSFERENCIA),
      postedAt: '2026-03-20',
    };
    expect(
      detectTransfers([saidaComPostedAt, pernaComPostedAtLonge], { windowDays: 1 }),
    ).toHaveLength(1);
  });

  it('compra parcelada em 3x cai em um mês cada; o pagamento de dezembro não muda o gasto de dezembro', () => {
    const parcelas = [
      lancar(-10000, 'credit_card_purchase', 'cartao-c', '2026-10-05'),
      lancar(-10000, 'credit_card_purchase', 'cartao-c', '2026-11-05'),
      lancar(-10000, 'credit_card_purchase', 'cartao-c', '2026-12-05'),
    ];
    const pagto12 = lancar(-10000, 'credit_card_payment', 'conta-a', '2026-12-10');
    const todas = [...parcelas, pagto12].map((tx) => item(tx));
    expect(spendingForPeriod(todas, OUT).totalExpenses).toBe(10000);
    expect(spendingForPeriod(todas, { from: '2026-11-01', to: '2026-11-30' }).totalExpenses).toBe(
      10000,
    );
    const dez = spendingForPeriod(todas, DEZ);
    expect(dez.totalExpenses).toBe(10000);
    expect(dez.alerts).toEqual([]);
    expect(spendingForPeriod(todas, { from: '2026-10-01', to: '2026-12-31' }).totalExpenses).toBe(
      30000,
    );
  });

  it('compra em setembro e pagamento em outubro: a despesa é de setembro', () => {
    const compra = lancar(-20000, 'credit_card_purchase', 'cartao-c', '2026-09-28');
    const pagto10 = lancar(-20000, 'credit_card_payment', 'conta-a', '2026-10-10');
    const set: Periodo = { from: '2026-09-01', to: '2026-09-30' };
    expect(spendingForPeriod([item(compra), item(pagto10)], set).totalExpenses).toBe(20000);
    expect(spendingForPeriod([item(compra), item(pagto10)], OUT).totalExpenses).toBe(0);
  });

  it('fatura paga a maior no mesmo mês: gasto segue a compra e a diferença vai para o alerta', () => {
    const r = spendingForPeriod(
      [
        item(lancar(-10000, 'credit_card_purchase', 'cartao-c', '2026-10-05')),
        item(lancar(-15000, 'credit_card_payment', 'conta-a', '2026-10-20')),
      ],
      OUT,
    );
    expect(r.totalExpenses).toBe(10000);
    expect(r.alerts).toEqual([{ code: 'credit_card_overpayment', amount: 5000 }]);
  });
});

// ---------- achados: o que o dev não testou junto ----------

describe('A13 — achados de composição e contrato (riscos documentados)', () => {
  it('RISCO DE COMPOSIÇÃO: recortar a lista por mês sem a outra perna cria despesa e receita fantasmas; a composição precisa passar a janela de vizinhança', () => {
    const saida = lancar(-5000, 'expense', 'conta-a', '2026-12-31', PAGAMENTO_TRANSFERENCIA);
    const entrada = lancar(5000, 'income', 'conta-b', '2027-01-01', PAGAMENTO_TRANSFERENCIA);
    // Lista inteira: o pareamento vê as duas pernas.
    const pares = detectTransfers([saida, entrada], { windowDays: 1 });
    const marcados = new Set(pares.flatMap((p) => [p.outflowIndex, p.inflowIndex]));
    const inteira = [saida, entrada].map((tx, i) => item(tx, { casado: marcados.has(i) }));
    expect(spendingForPeriod(inteira, DEZ).totalExpenses).toBe(0);
    expect(spendingForPeriod(inteira, JAN).totalIncome).toBe(0);
    // Recorte de dezembro: a entrada de janeiro não está na lista, então a saída vira despesa.
    expect(spendingForPeriod([item(saida)], DEZ).totalExpenses).toBe(5000);
    // Recorte de janeiro: a saída de dezembro não está na lista, então a entrada vira receita.
    expect(spendingForPeriod([item(entrada)], JAN).totalIncome).toBe(5000);
  });

  it('DEPENDÊNCIA DO ADAPTER (controle): a perna da conta do pagamento tipada como credit_card_payment não conta como gasto; o exemplo da spec 5.6 dá 100', () => {
    const compra = lancar(-10000, 'credit_card_purchase', 'cartao-c', '2026-10-05');
    const pagtoCartao = lancar(10000, 'credit_card_payment', 'cartao-c', '2026-10-10');
    const pagtoBanco = lancar(
      -10000,
      'credit_card_payment',
      'conta-a',
      '2026-10-10',
      'Pagamento fatura cartão',
    );
    const r = spendingForPeriod([item(compra), item(pagtoCartao), item(pagtoBanco)], OUT);
    expect(r.totalExpenses).toBe(10000);
    expect(r.totalIncome).toBe(0);
  });

  it('DEPENDÊNCIA DO ADAPTER (risco): se a perna da conta vier tipada como expense, o pagamento conta duas vezes; a regra não se protege sozinha', () => {
    // Resultado ATUAL, não desejado. A spec 5.6 manda pagamento de fatura nunca virar despesa, e
    // detectTransfers não pareia credit_card_payment, então a perna `expense` não tem par e fica
    // como gasto. Só a tipagem correta do adapter evita isso (verificar na sondagem da Pluggy).
    const compra = lancar(-10000, 'credit_card_purchase', 'cartao-c', '2026-10-05');
    const pagtoCartao = lancar(10000, 'credit_card_payment', 'cartao-c', '2026-10-10');
    const pagtoBanco = lancar(
      -10000,
      'expense',
      'conta-a',
      '2026-10-10',
      'Pagamento fatura cartão',
    );
    expect(detectTransfers([compra, pagtoCartao, pagtoBanco], { windowDays: 3 })).toEqual([]);
    const r = spendingForPeriod([item(compra), item(pagtoCartao), item(pagtoBanco)], OUT);
    expect(r.totalExpenses).toBe(20000);
  });

  it('RISCO (decidir): isMatchedTransfer marcado numa compra do cartão tira a compra do total; a spec 5.6 diz que compra conta como despesa', () => {
    // Comportamento ATUAL. A correção manual (spec 5.5, "marcar/desmarcar") não deveria poder
    // apagar uma compra do cartão. Decisão do CTO: bloquear no domínio ou na tela.
    const compra = lancar(-10000, 'credit_card_purchase', 'cartao-c', '2026-10-05');
    expect(spendingForPeriod([item(compra, { casado: true })], OUT).totalExpenses).toBe(0);
  });

  it('controle: com o lançamento excluído fora da entrada de detectTransfers, o par vivo casa e a transferência não vira despesa', () => {
    const saida = lancar(-10000, 'expense', 'conta-a', '2026-10-05', PAGAMENTO_TRANSFERENCIA);
    const entrada = lancar(10000, 'income', 'conta-b', '2026-10-05', PAGAMENTO_TRANSFERENCIA);
    const pares = detectTransfers([saida, entrada], { windowDays: 0 });
    const marcados = new Set(pares.flatMap((p) => [p.outflowIndex, p.inflowIndex]));
    const r = spendingForPeriod(
      [item(saida, { casado: marcados.has(0) }), item(entrada, { casado: marcados.has(1) })],
      OUT,
    );
    expect(r.totalExpenses).toBe(0);
    expect(r.totalIncome).toBe(0);
  });

  it.fails(
    'BUG (contrato, média), corrigido na A41: lançamento EXCLUÍDO logicamente com o mesmo conteúdo de um lançamento vivo rouba a perna do par e deixa a transferência real como despesa de 100,00. Reprodução: detectTransfers([excluido, viva, entrada]) com windowDays 0 e isDeleted só no primeiro. Quando a A41 for mergeada, trocar it.fails por it',
    () => {
      const excluido = lancar(-10000, 'expense', 'conta-a', '2026-10-05', PAGAMENTO_TRANSFERENCIA);
      const viva = lancar(-10000, 'expense', 'conta-a', '2026-10-05', PAGAMENTO_TRANSFERENCIA);
      const entrada = lancar(10000, 'income', 'conta-b', '2026-10-05', PAGAMENTO_TRANSFERENCIA);
      // Composição ingênua: manda a lista inteira ao pareamento e só depois aplica isDeleted.
      const txs = [excluido, viva, entrada];
      const pares = detectTransfers(txs, { windowDays: 0 });
      const marcados = new Set(pares.flatMap((p) => [p.outflowIndex, p.inflowIndex]));
      const itens = txs.map((tx, i) => item(tx, { casado: marcados.has(i), excluido: i === 0 }));
      const r = spendingForPeriod(itens, OUT);
      // Esperado: a transferência viva é transferência, não gasto nem receita.
      expect(r.totalExpenses).toBe(0);
      expect(r.totalIncome).toBe(0);
    },
  );

  it('decisão da A12: dinheiro que entra é Renda antes de estabelecimento conhecido (income → Renda, sem regra do usuário)', () => {
    // Ordem aprovada na A12: regra do usuário > income → Renda > estabelecimento > fonte > heurística > Outros.
    const reembolso = lancar(5000, 'income', 'conta-b', '2026-10-05', 'Reembolso Uber');
    const res = categorize(reembolso, {
      userRules: [],
      knownMerchants: [{ id: 'k1', pattern: 'uber', category: 'Transporte' }],
      sourceCategoryMap: new Map(),
    });
    expect(res).toEqual({ category: 'Renda', source: 'transaction_type' });
  });

  it('decisão da A12: regra do usuário vence income → Renda; "uber" do usuário faz "Reembolso Uber" de income virar Transporte', () => {
    const reembolso = lancar(5000, 'income', 'conta-b', '2026-10-05', 'Reembolso Uber');
    const res = categorize(reembolso, {
      userRules: [{ id: 'u1', pattern: 'uber', category: 'Transporte' }],
      knownMerchants: [],
      sourceCategoryMap: new Map(),
    });
    expect(res.category).toBe('Transporte');
    expect(res.source).toBe('user_rule');
  });
});
