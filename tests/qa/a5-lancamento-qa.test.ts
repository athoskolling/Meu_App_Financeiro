// QA independente da A5 (#136). Dados sintéticos apenas; repositório falso.
import { describe, expect, it } from 'vitest';
import type { FonteDeDados, NovoLancamentoEntrada } from '../../src/contrato';
import type {
  LancamentoGravado,
  LancamentoParaGravar,
  RepositorioLancamentos,
} from '../../src/application/lancamento-manual';
import { criarFonteReal } from '../../src/infrastructure/fonte-real';
import {
  assignIdentities,
  validateTransaction,
  type NormalizedTransaction,
} from '../../src/domain/transactions';

const CONTA = '11111111-1111-4111-8111-111111111111';
const CONTA_B = '33333333-3333-4333-8333-333333333333';
const CAT = '22222222-2222-4222-8222-222222222222';
const QUALQUER_TEXTO = expect.any(String) as string;
// #278 opção (a): envio igual é compra nova com aviso; a corrida na chave única não grava nada.
const MENSAGEM_HAVIA_IGUAL = 'Já havia um lançamento igual neste dia; este foi gravado como outro.';
const MENSAGEM_CORRIDA =
  'Nada foi gravado: outro lançamento igual foi salvo ao mesmo tempo. Confira em Transações antes de enviar de novo.';
const hashFalso = (s: string) => `h:${s}`;

interface Falso {
  repo: RepositorioLancamentos;
  gravados: LancamentoParaGravar[];
  excluidos: Set<string>;
}

function repoFalso(): Falso {
  const gravados: LancamentoParaGravar[] = [];
  const excluidos = new Set<string>();
  const ultimos: LancamentoGravado[] = [];
  const repo: RepositorioLancamentos = {
    listarContas: () => Promise.resolve([{ id: CONTA, nome: 'Conta teste' }]),
    listarCategorias: () => Promise.resolve([{ id: CAT, nome: 'Mercado' }]),
    ultimosLancamentos: () => Promise.resolve(ultimos),
    contarPorBaseKey: (conta, chaves) => {
      const m = new Map<string, number>();
      for (const k of chaves) {
        const n = gravados.filter((g) => g.contaId === conta && g.baseKey === k).length;
        if (n > 0) m.set(k, n);
      }
      return Promise.resolve(m);
    },
    inserir: (l) => {
      if (gravados.some((g) => g.contaId === l.contaId && g.identityKey === l.identityKey)) {
        return Promise.resolve('ja_existia' as const);
      }
      gravados.push(l);
      return Promise.resolve({ id: `id-${gravados.length}` });
    },
  };
  return { repo, gravados, excluidos };
}

function fonteComFalso(f: Falso): FonteDeDados {
  return criarFonteReal({
    repositorio: () => f.repo,
    hash: hashFalso,
    agora: () => new Date('2026-12-08T01:30:00Z'),
  });
}

const base: NovoLancamentoEntrada = {
  contaId: CONTA,
  data: '2026-12-07',
  descricao: 'Padaria',
  valor: '1.234,56',
  sentido: 'saida',
};

const comCampo = (campo: Record<string, unknown>): NovoLancamentoEntrada => ({ ...base, ...campo });

describe('QA A5: valores (entrada textual)', () => {
  const casos: [string, boolean, number | null][] = [
    ['1.234,56', true, 123456],
    ['0,01', true, 1],
    ['12', true, 1200],
    ['12,5', true, 1250],
    ['-5', false, null],
    ['(5,00)', false, null],
    ['1e3', false, null],
    ['12.80', false, null],
    ['R$ 12,80', true, 1280],
    ['', false, null],
    ['   ', false, null],
    ['0', false, null],
  ];

  for (const [valor, aceito, centavos] of casos) {
    it(`valor ${JSON.stringify(valor)} em saída: ${aceito ? `grava ${centavos}` : 'erro de campo valor, sem gravar'}`, async () => {
      const f = repoFalso();
      const r = await fonteComFalso(f).criarLancamento(comCampo({ valor }));
      if (aceito) {
        expect(r).toMatchObject({ ok: true });
        expect(f.gravados).toHaveLength(1);
        expect(f.gravados[0]?.tx.amount).toBe(-(centavos as number));
        expect(Number.isInteger(f.gravados[0]?.tx.amount)).toBe(true);
      } else {
        expect(r).toMatchObject({ ok: false, campos: { valor: QUALQUER_TEXTO } });
        expect(f.gravados).toHaveLength(0);
      }
    });
  }

  it('valor "1,234.56" (vírgula antes do ponto) é recusado sem gravar', async () => {
    const f = repoFalso();
    const r = await fonteComFalso(f).criarLancamento(comCampo({ valor: '1,234.56' }));
    expect(r).toMatchObject({ ok: false, campos: { valor: QUALQUER_TEXTO } });
    expect(f.gravados).toHaveLength(0);
  });

  it('valor com sinal digitado não é aceito mesmo em entrada (sinal vem só de sentido)', async () => {
    const f = repoFalso();
    const r = await fonteComFalso(f).criarLancamento(
      comCampo({ valor: '-5,00', sentido: 'entrada' }),
    );
    expect(r).toMatchObject({ ok: false, campos: { valor: QUALQUER_TEXTO } });
    expect(f.gravados).toHaveLength(0);
  });
});

describe('QA A5: sentido aplica o sinal', () => {
  it('entrada grava positivo e tipo income', async () => {
    const f = repoFalso();
    const r = await fonteComFalso(f).criarLancamento(
      comCampo({ valor: '12,5', sentido: 'entrada' }),
    );
    expect(r).toMatchObject({ ok: true });
    expect(f.gravados[0]?.tx.amount).toBe(1250);
    expect(f.gravados[0]?.tx.type).toBe('income');
  });

  it('saída grava negativo e tipo expense', async () => {
    const f = repoFalso();
    await fonteComFalso(f).criarLancamento(comCampo({ valor: '12,5', sentido: 'saida' }));
    expect(f.gravados[0]?.tx.amount).toBe(-1250);
    expect(f.gravados[0]?.tx.type).toBe('expense');
  });

  it('sentido ausente ou inválido é erro, sem gravar', async () => {
    for (const sentido of [undefined, 'receita', '', 'SAIDA']) {
      const f = repoFalso();
      const r = await fonteComFalso(f).criarLancamento(comCampo({ sentido }));
      expect(r).toMatchObject({ ok: false });
      expect(f.gravados).toHaveLength(0);
    }
  });
});

describe('QA A5: datas', () => {
  const invalidas = [
    '2026-11-31',
    '2026-02-30',
    '2026-02-29',
    '07/12/2026',
    '2026-12-7',
    '2026-13-01',
    '',
    '2026-12-07T10:00',
    'abc',
  ];
  for (const data of invalidas) {
    it(`data ${JSON.stringify(data)} é recusada com campo data`, async () => {
      const f = repoFalso();
      const r = await fonteComFalso(f).criarLancamento(comCampo({ data }));
      expect(r).toMatchObject({ ok: false, campos: { data: QUALQUER_TEXTO } });
      expect(f.gravados).toHaveLength(0);
    });
  }

  it('2028-02-29 (bissexto) é aceita', async () => {
    const f = repoFalso();
    const r = await fonteComFalso(f).criarLancamento(comCampo({ data: '2028-02-29' }));
    expect(r).toMatchObject({ ok: true });
    expect(f.gravados[0]?.tx.date).toBe('2028-02-29');
  });
});

describe('QA A5: texto, conta, categoria e entradas quebradas', () => {
  it('descrição vazia ou só espaços é recusada com campo descricao', async () => {
    for (const descricao of ['', '   ', '\t\n']) {
      const f = repoFalso();
      const r = await fonteComFalso(f).criarLancamento(comCampo({ descricao }));
      expect(r).toMatchObject({ ok: false, campos: { descricao: QUALQUER_TEXTO } });
      expect(f.gravados).toHaveLength(0);
    }
  });

  it('conta inexistente e categoria inexistente viram erro de campo', async () => {
    const f = repoFalso();
    const fonte = fonteComFalso(f);
    expect(await fonte.criarLancamento(comCampo({ contaId: CONTA_B }))).toMatchObject({
      ok: false,
      campos: { contaId: QUALQUER_TEXTO },
    });
    expect(await fonte.criarLancamento(comCampo({ contaId: 'nao-e-uuid' }))).toMatchObject({
      ok: false,
      campos: { contaId: QUALQUER_TEXTO },
    });
    expect(await fonte.criarLancamento(comCampo({ categoriaId: CONTA_B }))).toMatchObject({
      ok: false,
      campos: { categoriaId: QUALQUER_TEXTO },
    });
    expect(f.gravados).toHaveLength(0);
  });

  it('entradas com tipo errado (undefined, null, número, objeto) resolvem com erro, nunca rejeitam', async () => {
    const f = repoFalso();
    const fonte = fonteComFalso(f);
    const lixo: unknown[] = [undefined, null, 0, 'texto', [], { valor: 5 }];
    for (const entrada of lixo) {
      await expect(fonte.criarLancamento(entrada as NovoLancamentoEntrada)).resolves.toMatchObject({
        ok: false,
      });
    }
    await expect(
      fonte.criarLancamento({ ...base, valor: 12 as unknown as string }),
    ).resolves.toMatchObject({ ok: false });
    await expect(
      fonte.criarLancamento({ ...base, data: null as unknown as string }),
    ).resolves.toMatchObject({ ok: false });
    expect(f.gravados).toHaveLength(0);
  });

  it('espaços nas bordas de conta, data e descrição são aparados', async () => {
    const f = repoFalso();
    const r = await fonteComFalso(f).criarLancamento(
      comCampo({ contaId: `  ${CONTA}  `, data: ' 2026-12-07 ', descricao: '  Padaria  ' }),
    );
    expect(r).toMatchObject({ ok: true });
    expect(f.gravados[0]?.tx.description).toBe('Padaria');
    expect(f.gravados[0]?.tx.date).toBe('2026-12-07');
  });
});

describe('QA A5: reenvio não duplica', () => {
  // #278 opção (a): a expectativa antiga (uma linha e "já existe") foi revogada pelo dono.
  it('mesmo lançamento enviado duas vezes grava 2 linhas; a segunda vem com o aviso de igual (#278 opção (a))', async () => {
    const f = repoFalso();
    const fonte = fonteComFalso(f);
    const r1 = await fonte.criarLancamento(base);
    const r2 = await fonte.criarLancamento(base);
    expect(r1).toEqual({
      ok: true,
      mensagem: 'Lançamento salvo.',
      redirecionarPara: '/transacoes',
    });
    expect(r2).toEqual({ ok: true, mensagem: MENSAGEM_HAVIA_IGUAL });
    expect(f.gravados).toHaveLength(2);
  });

  // #278 opção (a): variação de caixa/espaço conta como igual, então vira a ocorrência 2.
  it('reenvio com variação de caixa/espaço na descrição grava 2 linhas, porque conta como igual (#278 opção (a))', async () => {
    const f = repoFalso();
    const fonte = fonteComFalso(f);
    await fonte.criarLancamento(base);
    const r2 = await fonte.criarLancamento({ ...base, descricao: '  padaria ' });
    expect(r2).toEqual({ ok: true, mensagem: MENSAGEM_HAVIA_IGUAL });
    expect(f.gravados).toHaveLength(2);
    expect(f.gravados[0]?.baseKey).toBe(f.gravados[1]?.baseKey);
  });

  it('lançamentos diferentes (valor, data, conta ou sinal) não são confundidos', async () => {
    const f = repoFalso();
    const fonte = fonteComFalso(f);
    await fonte.criarLancamento(base);
    await fonte.criarLancamento({ ...base, valor: '1.234,57' });
    await fonte.criarLancamento({ ...base, data: '2026-12-06' });
    await fonte.criarLancamento({ ...base, sentido: 'entrada' });
    expect(f.gravados).toHaveLength(4);
    const amounts = f.gravados.map((g) => g.tx.amount).sort((a, b) => a - b);
    expect(amounts).toEqual([-123457, -123456, -123456, 123456]);
  });

  // #278 opção (a): a corrida na chave única agora é ok:false, com a mensagem nova, e nada é gravado.
  it('se a mesma identidade já existe no banco (corrida), o repositório devolve ja_existia: ok:false, mensagem de corrida, nada gravado (#278 opção (a))', async () => {
    const f = repoFalso();
    const fonte = fonteComFalso(f);
    // Simula o repositório que não enxergou a linha (contagem 0), mas a chave única já a tem.
    const repoCego: RepositorioLancamentos = {
      ...f.repo,
      contarPorBaseKey: () => Promise.resolve(new Map()),
    };
    await fonte.criarLancamento(base);
    const f2 = { ...f, repo: repoCego };
    const fonte2 = fonteComFalso(f2);
    const r = await fonte2.criarLancamento(base);
    expect(r).toEqual({ ok: false, mensagem: MENSAGEM_CORRIDA, campos: {} });
    expect(f.gravados).toHaveLength(1);
  });
});

describe('QA A5: identidade com ocorrência (domínio)', () => {
  const tx: NormalizedTransaction = {
    source: 'manual',
    accountRef: CONTA,
    date: '2026-12-07',
    description: 'Padaria',
    amount: -123456,
    currency: 'BRL',
    type: 'expense',
    status: 'posted',
  } as NormalizedTransaction;

  it('complete: com uma linha já gravada, o mesmo item não é novo', () => {
    const bk = assignIdentities([tx], new Map(), 'complete', hashFalso)[0]!.baseKey;
    const [r] = assignIdentities([tx], new Map([[bk, 1]]), 'complete', hashFalso);
    expect(r?.isNew).toBe(false);
  });

  it('incremental: o lote traz só o que é novo, então a contagem continua após a já gravada', () => {
    const bk = assignIdentities([tx], new Map(), 'complete', hashFalso)[0]!.baseKey;
    const r = assignIdentities([tx, tx], new Map([[bk, 1]]), 'incremental', hashFalso);
    expect(r.map((x) => x.occurrence)).toEqual([2, 3]);
    expect(r.map((x) => x.isNew)).toEqual([true, true]);
  });

  it('complete: duas ocorrências no lote com uma já gravada geram só a segunda como nova', () => {
    const bk = assignIdentities([tx], new Map(), 'complete', hashFalso)[0]!.baseKey;
    const r = assignIdentities([tx, tx], new Map([[bk, 1]]), 'complete', hashFalso);
    expect(r.map((x) => x.occurrence)).toEqual([1, 2]);
    expect(r.map((x) => x.isNew)).toEqual([false, true]);
  });
});

describe('QA A5: validação de domínio usada pelo caso de uso', () => {
  const tx = (over: Partial<NormalizedTransaction>): NormalizedTransaction =>
    ({
      source: 'manual',
      accountRef: CONTA,
      date: '2026-12-07',
      description: 'Padaria',
      amount: -1,
      currency: 'BRL',
      type: 'expense',
      status: 'posted',
      ...over,
    }) as NormalizedTransaction;

  it('data 2026-11-31 e 2026-02-30 são problemas de validação', () => {
    expect(validateTransaction(tx({ date: '2026-11-31' })).problems.map((p) => p.code)).toContain(
      'invalid_date',
    );
    expect(validateTransaction(tx({ date: '2026-02-30' })).problems.map((p) => p.code)).toContain(
      'invalid_date',
    );
  });

  it('descrição só com espaços é problema de validação', () => {
    expect(validateTransaction(tx({ description: '   ' })).problems.map((p) => p.code)).toContain(
      'empty_description',
    );
  });
});

describe('QA A5: formulário e contrato da fonte real', () => {
  it('formularioLancamento devolve contas, categorias e data de hoje em America/Sao_Paulo', async () => {
    const f = repoFalso();
    const form = await fonteComFalso(f).formularioLancamento();
    expect(form.contas).toEqual([{ valor: CONTA, rotulo: 'Conta teste' }]);
    expect(form.categorias).toEqual([{ valor: CAT, rotulo: 'Mercado' }]);
    // 2026-12-08T01:30Z é 2026-12-07 22:30 em São Paulo.
    expect(form.dataPadrao).toBe('2026-12-07');
    expect(form.ultimosLancamentos).toEqual([]);
  });

  it('a fonte real tem o modo real e métodos fora da A5 continuam lançando ErroNaoImplementado (não quebram a tipagem)', async () => {
    const f = repoFalso();
    const fonte = fonteComFalso(f);
    expect(fonte.modo).toBe('real');
    await expect(fonte.cabecalho()).rejects.toMatchObject({ name: 'ErroNaoImplementado' });
  });
});
