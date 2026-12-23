// QA independente da A43 (issue #278, opção (a)): compra manual igual a outra do mesmo dia
// é gravada como a próxima ocorrência (existentes + 1), com o aviso "Já havia um lançamento igual...".
// Dados sintéticos apenas. Repositório falso em memória; sem banco, sem rede, sem login.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FonteDeDados, NovoLancamentoEntrada } from '../../src/contrato';
import {
  criarLancamentoManual,
  type LancamentoParaGravar,
  type NovoLancamento,
  type RepositorioLancamentos,
} from '../../src/application/lancamento-manual';
import { criarFonteReal, sha256 } from '../../src/infrastructure/fonte-real';
import type { Cents } from '../../src/domain/money';
import {
  assignIdentities,
  baseKey,
  type NormalizedTransaction,
} from '../../src/domain/transactions';

const CONTA = '11111111-1111-4111-8111-111111111111';
const CONTA_B = '33333333-3333-4333-8333-333333333333';
const SALVO = 'Lançamento salvo.';
const HAVIA = 'Já havia um lançamento igual neste dia; este foi gravado como outro.';
const CORRIDA =
  'Nada foi gravado: outro lançamento igual foi salvo ao mesmo tempo. Confira em Transações antes de enviar de novo.';
const PAGINA = '/transacoes';

interface Linha {
  contaId: string;
  identityKey: string;
  baseKey: string;
  excluido: boolean;
  tx: NormalizedTransaction;
}

/** Repositório em memória. `cego`: a contagem não enxerga linhas, então só a chave única barra (corrida). */
function repoFalso(opcoes: { cego?: boolean } = {}) {
  const linhas: Linha[] = [];
  const repositorio: RepositorioLancamentos = {
    listarContas: () =>
      Promise.resolve([
        { id: CONTA, nome: 'Conta sintética A' },
        { id: CONTA_B, nome: 'Conta sintética B' },
      ]),
    listarCategorias: () => Promise.resolve([]),
    ultimosLancamentos: () => Promise.resolve([]),
    // Como o repositório real: conta linhas excluídas logicamente e filtra por conta.
    contarPorBaseKey: (contaId, chaves) => {
      const mapa = new Map<string, number>();
      if (opcoes.cego === true) return Promise.resolve(mapa);
      for (const k of chaves) {
        const n = linhas.filter((l) => l.contaId === contaId && l.baseKey === k).length;
        if (n > 0) mapa.set(k, n);
      }
      return Promise.resolve(mapa);
    },
    inserir: async (l: LancamentoParaGravar) => {
      await Promise.resolve();
      // Chave única (conta, identidade), como o índice transactions_account_identity_uq.
      if (linhas.some((x) => x.contaId === l.contaId && x.identityKey === l.identityKey)) {
        return 'ja_existia' as const;
      }
      linhas.push({
        contaId: l.contaId,
        identityKey: l.identityKey,
        baseKey: l.baseKey,
        excluido: false,
        tx: l.tx,
      });
      return { id: `lin-${linhas.length}` };
    },
  };
  return { repositorio, linhas };
}

function fonteCom(repositorio: RepositorioLancamentos): FonteDeDados {
  return criarFonteReal({
    repositorio: () => repositorio,
    agora: () => new Date('2026-12-08T01:30:00Z'),
  });
}

const base: NovoLancamentoEntrada = {
  contaId: CONTA,
  data: '2026-12-07',
  descricao: 'Padaria Sintética',
  valor: '12,50',
  sentido: 'saida',
};
const comCampo = (campo: Partial<NovoLancamentoEntrada>): NovoLancamentoEntrada => ({
  ...base,
  ...campo,
});

/** A transação que o caso de uso monta para `base` (oráculo independente do fluxo de envio). */
const txDe = (over: Partial<NormalizedTransaction> = {}): NormalizedTransaction => ({
  source: 'manual',
  accountRef: CONTA,
  date: '2026-12-07',
  description: 'Padaria Sintética',
  amount: -1250 as Cents,
  currency: 'BRL',
  type: 'expense',
  status: 'posted',
  ...over,
});

/** Gerador determinístico (sem dependência nova) para propriedades. */
function gerador(semente: number) {
  let estado = semente >>> 0;
  return () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 0x100000000;
  };
}
const escolha = <T>(sortear: () => number, lista: readonly T[]): T =>
  lista[Math.floor(sortear() * lista.length)] as T;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('#278 (A43, opção a): sequência de compras iguais', () => {
  it('terceira e quarta compras iguais viram ocorrências 3 e 4, e o oráculo de lote completo bate', async () => {
    const { repositorio, linhas } = repoFalso();
    const fonte = fonteCom(repositorio);
    const resultados = [];
    for (let i = 0; i < 4; i++) resultados.push(await fonte.criarLancamento(base));

    expect(resultados[0]).toEqual({ ok: true, mensagem: SALVO, redirecionarPara: PAGINA });
    for (const r of resultados.slice(1)) expect(r).toEqual({ ok: true, mensagem: HAVIA });
    expect(linhas).toHaveLength(4);
    // Oráculo: 4 transações idênticas num lote completo recebem ocorrências 1..4.
    const oraculo = assignIdentities(
      [txDe(), txDe(), txDe(), txDe()],
      new Map(),
      'complete',
      sha256,
    ).map((x) => x.identityKey);
    expect(linhas.map((l) => l.identityKey)).toEqual(oraculo);
  });

  it('propriedade: n envios iguais geram n linhas, n-1 avisos e chaves iguais ao lote completo', async () => {
    const sortear = gerador(278_1);
    for (let rodada = 0; rodada < 40; rodada++) {
      const n = 1 + Math.floor(sortear() * 6);
      const { repositorio, linhas } = repoFalso();
      const fonte = fonteCom(repositorio);
      let avisos = 0;
      for (let i = 0; i < n; i++) {
        const r = await fonte.criarLancamento(base);
        expect(r.ok).toBe(true);
        if (r.ok && r.mensagem === HAVIA) avisos++;
      }
      expect(linhas).toHaveLength(n);
      expect(avisos).toBe(n - 1);
      const oraculo = assignIdentities(
        Array.from({ length: n }, () => txDe()),
        new Map(),
        'complete',
        sha256,
      ).map((x) => x.identityKey);
      expect(linhas.map((l) => l.identityKey)).toEqual(oraculo);
    }
  });

  it('mesma descrição em dia diferente: ocorrência 1 e sem aviso', async () => {
    const { repositorio, linhas } = repoFalso();
    const fonte = fonteCom(repositorio);
    await fonte.criarLancamento(base);
    const outroDia = await fonte.criarLancamento(comCampo({ data: '2026-12-08' }));
    expect(outroDia).toEqual({ ok: true, mensagem: SALVO, redirecionarPara: PAGINA });
    const tx2 = txDe({ date: '2026-12-08' });
    expect(linhas[1]?.identityKey).toBe(
      assignIdentities([tx2], new Map(), 'complete', sha256)[0]?.identityKey,
    );
    expect(linhas[1]?.baseKey).not.toBe(linhas[0]?.baseKey);
  });

  it('mesma descrição em outra conta: sem aviso e ocorrência 1 na outra conta', async () => {
    const { repositorio, linhas } = repoFalso();
    const fonte = fonteCom(repositorio);
    await fonte.criarLancamento(base);
    const outraConta = await fonte.criarLancamento(comCampo({ contaId: CONTA_B }));
    expect(outraConta).toEqual({ ok: true, mensagem: SALVO, redirecionarPara: PAGINA });
    expect(linhas).toHaveLength(2);
    expect(linhas[1]?.contaId).toBe(CONTA_B);
  });

  it('valor diferente em 1 centavo ou sentido diferente: sem aviso', async () => {
    const { repositorio, linhas } = repoFalso();
    const fonte = fonteCom(repositorio);
    const r1 = await fonte.criarLancamento(base);
    const r2 = await fonte.criarLancamento(comCampo({ valor: '12,51' }));
    const r3 = await fonte.criarLancamento(comCampo({ sentido: 'entrada' }));
    expect(r1).toMatchObject({ mensagem: SALVO });
    expect(r2).toEqual({ ok: true, mensagem: SALVO, redirecionarPara: PAGINA });
    expect(r3).toEqual({ ok: true, mensagem: SALVO, redirecionarPara: PAGINA });
    expect(linhas.map((l) => l.tx.amount).sort((a, b) => a - b)).toEqual([-1251, -1250, 1250]);
  });

  it('fim de mês e virada de ano não contam como igual', async () => {
    const { repositorio, linhas } = repoFalso();
    const fonte = fonteCom(repositorio);
    expect(await fonte.criarLancamento(comCampo({ data: '2026-12-31' }))).toMatchObject({
      mensagem: SALVO,
    });
    expect(await fonte.criarLancamento(comCampo({ data: '2027-01-01' }))).toMatchObject({
      mensagem: SALVO,
    });
    // 29/02 de ano bissexto é um dia real: duas compras nele são iguais.
    expect(await fonte.criarLancamento(comCampo({ data: '2028-02-29' }))).toMatchObject({
      mensagem: SALVO,
    });
    expect(await fonte.criarLancamento(comCampo({ data: '2028-02-29' }))).toEqual({
      ok: true,
      mensagem: HAVIA,
    });
    expect(linhas).toHaveLength(4);
  });

  it('comportamento registrado: caixa, espaços e acento são normalizados, então contam como igual', async () => {
    // normalizeText remove acento, põe em minúsculas e colapsa espaços. Coerente com a spec de identidade.
    const { repositorio, linhas } = repoFalso();
    const fonte = fonteCom(repositorio);
    await fonte.criarLancamento(comCampo({ descricao: 'Padaria Sintética' }));
    const r = await fonte.criarLancamento(comCampo({ descricao: '  PADARIA   sintetica ' }));
    expect(r).toEqual({ ok: true, mensagem: HAVIA });
    expect(linhas).toHaveLength(2);
  });

  it('linha excluída logicamente conta como existente: a nova vai como ocorrência 2, sem colidir', async () => {
    const { repositorio, linhas } = repoFalso();
    const fonte = fonteCom(repositorio);
    await fonte.criarLancamento(base);
    const primeira = linhas[0];
    if (primeira === undefined) throw new Error('primeira linha ausente');
    primeira.excluido = true;
    const r = await fonte.criarLancamento(base);
    // Registro do comportamento: o repositório real conta a linha excluída (a identidade sobrevive).
    // A mensagem diz "Já havia", mas a anterior já foi excluída pelo usuário. Ver relatório.
    expect(r).toEqual({ ok: true, mensagem: HAVIA });
    expect(linhas).toHaveLength(2);
    expect(linhas[1]?.identityKey).not.toBe(primeira.identityKey);
  });
});

describe('#278 (A43, opção a): corrida na chave única', () => {
  it('contagem cega + chave única: devolve ok:false com a mensagem de corrida e nada é gravado', async () => {
    const { repositorio, linhas } = repoFalso({ cego: true });
    const fonte = fonteCom(repositorio);
    expect(await fonte.criarLancamento(base)).toMatchObject({ ok: true, mensagem: SALVO });
    const r = await fonte.criarLancamento(base);
    expect(r).toEqual({ ok: false, mensagem: CORRIDA, campos: {} });
    expect(linhas).toHaveLength(1);
  });

  it('duas submissões simultâneas idênticas: uma grava, a outra recebe ok:false, e as linhas batem com os ok:true', async () => {
    const { repositorio, linhas } = repoFalso();
    const fonte = fonteCom(repositorio);
    const rs = await Promise.all([
      fonte.criarLancamento(base),
      fonte.criarLancamento(base),
      fonte.criarLancamento(base),
    ]);
    const oks = rs.filter((r) => r.ok);
    const falhas = rs.filter((r) => !r.ok);
    expect(linhas).toHaveLength(oks.length);
    for (const f of falhas) expect(f).toEqual({ ok: false, mensagem: CORRIDA, campos: {} });
    // Só pode haver linhas com identidades distintas.
    expect(new Set(linhas.map((l) => l.identityKey)).size).toBe(linhas.length);
  });

  it('caso de uso direto: ja_existia vira ok:false, sem haviaIgual nem criado', async () => {
    const { repositorio } = repoFalso({ cego: true });
    const entradaApp: NovoLancamento = {
      contaId: CONTA,
      data: '2026-12-07',
      descricao: 'Padaria Sintética',
      valor: '12,50',
      sentido: 'saida',
    };
    expect(await criarLancamentoManual({ repositorio, hash: sha256 }, entradaApp)).toMatchObject({
      ok: true,
      criado: true,
    });
    const r = await criarLancamentoManual({ repositorio, hash: sha256 }, entradaApp);
    expect(r).toEqual({ ok: false, mensagem: CORRIDA, campos: {} });
  });
});

describe('#278 (A43, opção a): propriedades de ok:true e de gravação', () => {
  const VALORES = [
    '12,50',
    '0,01',
    '1.234,56',
    '0',
    '-3,00',
    '12.5',
    '',
    '   ',
    '1e3',
    '12,5',
    'R$ 7,00',
  ];
  const DATAS = [
    '2026-12-07',
    '2026-02-29',
    '2028-02-29',
    '2026-13-01',
    '',
    '2026-12-7',
    '2026-12-31',
  ];
  const DESCRICOES = ['Padaria Sintética', '  padaria sintética ', '', '   ', 'Mercado Sintético'];
  const CONTAS = [CONTA, CONTA_B, 'nao-e-uuid', ''];
  const SENTIDOS: unknown[] = ['saida', 'entrada', 'x', undefined];

  for (const cego of [false, true]) {
    it(`ok:true sempre acrescenta exatamente uma linha; ok:false nunca grava (cego=${String(cego)})`, async () => {
      const sortear = gerador(cego ? 278_3 : 278_2);
      const { repositorio, linhas } = repoFalso({ cego });
      const fonte = fonteCom(repositorio);
      let oks = 0;
      for (let i = 0; i < 600; i++) {
        const antes = linhas.length;
        const entrada = {
          contaId: escolha(sortear, CONTAS),
          data: escolha(sortear, DATAS),
          descricao: escolha(sortear, DESCRICOES),
          valor: escolha(sortear, VALORES),
          sentido: escolha(sortear, SENTIDOS),
        } as unknown as NovoLancamentoEntrada;
        const r = await fonte.criarLancamento(entrada);
        if (r.ok) {
          oks++;
          expect(linhas.length).toBe(antes + 1);
          expect([SALVO, HAVIA]).toContain(r.mensagem);
          expect(r.mensagem).not.toBe(CORRIDA);
        } else {
          expect(linhas.length).toBe(antes);
          expect(r.mensagem).not.toBe(SALVO);
        }
      }
      // Garante que a propriedade foi exercitada nos dois lados.
      expect(oks).toBeGreaterThan(0);
      expect(oks).toBeLessThan(600);
    });
  }
});

describe('#278 (A43, opção a): lote de sincronização continua deduplicando', () => {
  it('modo complete: o que já está gravado não é novo; só passa do gravado', () => {
    const tx = txDe({ source: 'open_finance', accountRef: CONTA });
    const bk = baseKey(tx, sha256);
    const [um] = assignIdentities([tx], new Map([[bk, 1]]), 'complete', sha256);
    expect(um?.isNew).toBe(false);
    const dois = assignIdentities([tx, tx], new Map([[bk, 1]]), 'complete', sha256);
    expect(dois.map((x) => x.isNew)).toEqual([false, true]);
    expect(dois.map((x) => x.occurrence)).toEqual([1, 2]);
  });

  it('propriedade: complete com n no lote e k já gravados gera max(0, n-k) novos, ocorrências 1..n', () => {
    const sortear = gerador(278_4);
    for (let i = 0; i < 200; i++) {
      const n = 1 + Math.floor(sortear() * 8);
      const k = Math.floor(sortear() * (n + 2));
      const tx = txDe({ source: 'open_finance' });
      const bk = baseKey(tx, sha256);
      const lote = Array.from({ length: n }, () => tx);
      const r = assignIdentities(lote, new Map([[bk, k]]), 'complete', sha256);
      expect(r.filter((x) => x.isNew)).toHaveLength(Math.max(0, n - k));
      expect(r.map((x) => x.occurrence)).toEqual(Array.from({ length: n }, (_, j) => j + 1));
    }
  });

  it('o caso de uso manual usa só o modo incremental (leitura do código)', () => {
    const codigo = readFileSync(
      new URL('../../src/application/lancamento-manual.ts', import.meta.url),
      'utf8',
    );
    expect(codigo).toMatch(/assignIdentities\(\[tx\], existentes, 'incremental', hash\)/);
    expect(codigo).not.toMatch(/'complete'/);
  });
});

describe('#278 (A43, opção a): fronteira com a sincronização (observação)', () => {
  it('registra: um lançamento manual igual a uma linha da Open Finance não dá aviso (identidade inclui a fonte)', async () => {
    const { repositorio, linhas } = repoFalso();
    const txBanco = txDe({ source: 'open_finance', amount: -1250 as Cents });
    linhas.push({
      contaId: CONTA,
      identityKey: 'chave-do-banco',
      baseKey: baseKey(txBanco, sha256),
      excluido: false,
      tx: txBanco,
    });
    const fonte = fonteCom(repositorio);
    const r = await fonte.criarLancamento(base);
    // Comportamento atual: grava como ocorrência 1, sem aviso. Possível dupla contagem: ver relatório.
    expect(r).toEqual({ ok: true, mensagem: SALVO, redirecionarPara: PAGINA });
    expect(linhas).toHaveLength(2);
  });
});

describe('#278 (A43, opção a): logs sem valor nem descrição', () => {
  it('falha do repositório: o log tem só o evento e o nome do erro, sem valor, descrição nem mensagem', async () => {
    const erro = Object.assign(new Error('falha com Padaria Sintética e valor 12,50 (-1250)'), {
      code: '23505',
      params: ['Padaria Sintética', -1250],
    });
    const repositorio: RepositorioLancamentos = {
      listarContas: () => Promise.resolve([{ id: CONTA, nome: 'Conta sintética A' }]),
      listarCategorias: () => Promise.resolve([]),
      ultimosLancamentos: () => Promise.resolve([]),
      contarPorBaseKey: () => Promise.reject(erro),
      inserir: () => Promise.reject(erro),
    };
    const saidaErro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const saidaLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const r = await fonteCom(repositorio).criarLancamento(base);
    expect(r).toEqual({
      ok: false,
      mensagem: 'Não foi possível salvar o lançamento agora. Tente de novo em instantes.',
    });
    const linhas = [...saidaErro.mock.calls, ...saidaLog.mock.calls].map((c) => String(c[0]));
    expect(linhas.some((l) => l.includes('criar_lancamento_falhou'))).toBe(true);
    for (const l of linhas) {
      expect(l).not.toContain('Padaria');
      expect(l).not.toContain('12,50');
      expect(l).not.toContain('1250');
      expect(l).not.toContain('falha com');
    }
  });

  it('o aviso de igual não gera nenhuma linha de log com valor ou descrição', async () => {
    const { repositorio } = repoFalso();
    const fonte = fonteCom(repositorio);
    await fonte.criarLancamento(base);
    const saidaErro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const saidaLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await fonte.criarLancamento(base);
    const linhas = [...saidaErro.mock.calls, ...saidaLog.mock.calls].map((c) => String(c[0]));
    for (const l of linhas) {
      expect(l).not.toContain('Padaria');
      expect(l).not.toContain('12,50');
      expect(l).not.toContain('1250');
    }
  });
});
