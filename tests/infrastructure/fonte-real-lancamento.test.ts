import { describe, expect, it } from 'vitest';
import type { FonteDeDados } from '../../src/contrato';
import type {
  LancamentoGravado,
  LancamentoParaGravar,
  RepositorioLancamentos,
} from '../../src/application/lancamento-manual';
import { cents } from '../../src/domain/money';
import { criarFonteReal, ErroNaoImplementado, sha256 } from '../../src/infrastructure/fonte-real';

const CONTA = '11111111-1111-4111-8111-111111111111';
const CAT = '22222222-2222-4222-8222-222222222222';

function repoFalso() {
  const gravados: LancamentoParaGravar[] = [];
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
  return { repo, gravados, ultimos };
}

function nova(agora = new Date('2026-12-08T01:30:00Z')) {
  const f = repoFalso();
  const fonte: FonteDeDados = criarFonteReal({ repositorio: () => f.repo, agora: () => agora });
  return { fonte, ...f };
}

const base = {
  contaId: CONTA,
  data: '2026-12-07',
  descricao: 'Padaria',
  valor: '1.234,56',
  sentido: 'saida' as const,
};

describe('criarLancamento', () => {
  it('saída grava negativo, com milhar e vírgula', async () => {
    const { fonte, gravados } = nova();
    const r = await fonte.criarLancamento(base);
    expect(r).toMatchObject({ ok: true, redirecionarPara: '/transacoes' });
    expect(gravados).toHaveLength(1);
    expect(gravados[0]?.tx.amount).toBe(cents(-123456));
    expect(gravados[0]?.tx.source).toBe('manual');
    expect(gravados[0]?.tx.date).toBe('2026-12-07');
  });

  it('entrada grava positivo; valor sem centavos e com R$', async () => {
    const { fonte, gravados } = nova();
    await fonte.criarLancamento({ ...base, sentido: 'entrada', valor: 'R$ 50', categoriaId: CAT });
    expect(gravados[0]?.tx.amount).toBe(cents(5000));
    expect(gravados[0]?.categoriaId).toBe(CAT);
  });

  it('identidade é o SHA-256 em hex (64 caracteres)', async () => {
    const { fonte, gravados } = nova();
    await fonte.criarLancamento(base);
    expect(gravados[0]?.identityKey).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('reenvio idêntico não duplica', async () => {
    const { fonte, gravados } = nova();
    await fonte.criarLancamento(base);
    const r = await fonte.criarLancamento(base);
    expect(r.ok).toBe(true);
    expect(gravados).toHaveLength(1);
    expect(r.ok && r.mensagem).toMatch(/já existe/);
  });

  it('mesmo valor em outro dia ou outra descrição é outro lançamento', async () => {
    const { fonte, gravados } = nova();
    await fonte.criarLancamento(base);
    await fonte.criarLancamento({ ...base, data: '2026-12-06' });
    await fonte.criarLancamento({ ...base, descricao: 'Mercado' });
    expect(gravados).toHaveLength(3);
    expect(new Set(gravados.map((g) => g.identityKey)).size).toBe(3);
  });

  it('descrição com caixa e espaços diferentes cai na mesma identidade', async () => {
    const { fonte, gravados } = nova();
    await fonte.criarLancamento(base);
    await fonte.criarLancamento({ ...base, descricao: '  PADARIA ' });
    expect(gravados).toHaveLength(1);
  });

  it.each([
    ['', 'Informe'],
    ['abc', 'inválido'],
    ['12.34', 'inválido'],
    ['0', 'maior que zero'],
    ['-10,00', 'sem sinal'],
    ['(10,00)', 'sem sinal'],
    ['+10,00', 'sem sinal'],
    ['R$ +10,00', 'sem sinal'],
    ['+ 10,00', 'sem sinal'],
    ['\u221210,00', 'sem sinal'],
    ['\u201310,00', 'sem sinal'],
    ['\u201410,00', 'sem sinal'],
  ])('valor %j vira erro de campo', async (valor, trecho) => {
    const { fonte, gravados } = nova();
    const r = await fonte.criarLancamento({ ...base, valor });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.campos?.valor).toContain(trecho);
    expect(gravados).toHaveLength(0);
  });

  it.each(['2026-02-30', '07/12/2026', '', '2026-13-01'])('data %j é inválida', async (data) => {
    const { fonte, gravados } = nova();
    const r = await fonte.criarLancamento({ ...base, data });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.campos?.data).toBeDefined();
    expect(gravados).toHaveLength(0);
  });

  it('aceita 29/02 de ano bissexto', async () => {
    const { fonte } = nova();
    expect((await fonte.criarLancamento({ ...base, data: '2028-02-29' })).ok).toBe(true);
  });

  it('conta desconhecida, mal formada ou vazia; categoria desconhecida; descrição vazia', async () => {
    const { fonte, gravados } = nova();
    const outra = '33333333-3333-4333-8333-333333333333';
    const r1 = await fonte.criarLancamento({ ...base, contaId: outra });
    const r2 = await fonte.criarLancamento({ ...base, contaId: 'x' });
    const r3 = await fonte.criarLancamento({ ...base, contaId: '' });
    const r4 = await fonte.criarLancamento({ ...base, categoriaId: outra });
    const r5 = await fonte.criarLancamento({ ...base, descricao: '   ' });
    for (const r of [r1, r2, r3, r4, r5]) expect(r.ok).toBe(false);
    expect(!r1.ok && r1.campos?.contaId).toBeDefined();
    expect(!r2.ok && r2.campos?.contaId).toBeDefined();
    expect(!r3.ok && r3.campos?.contaId).toBeDefined();
    expect(!r4.ok && r4.campos?.categoriaId).toBeDefined();
    expect(!r5.ok && r5.campos?.descricao).toBeDefined();
    expect(gravados).toHaveLength(0);
  });

  it('entrada não confiável nunca lança por regra', async () => {
    const { fonte } = nova();
    const lixo = { contaId: 1, data: null, descricao: {}, valor: 5, sentido: 'x' };
    const r = await fonte.criarLancamento(lixo as never);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.campos ?? {}).length).toBeGreaterThan(0);
  });

  it('chave única como garantia final: "ja_existia" do repositório não é erro', async () => {
    const f = repoFalso();
    f.repo.contarPorBaseKey = () => Promise.resolve(new Map<string, number>());
    await f.repo.inserir({
      contaId: CONTA,
      identityKey: 'k',
      baseKey: 'b',
      tx: {} as never,
    });
    const fonte = criarFonteReal({
      repositorio: () => ({ ...f.repo, inserir: () => Promise.resolve('ja_existia' as const) }),
    });
    const r = await fonte.criarLancamento(base);
    expect(r).toMatchObject({ ok: true });
  });
});

describe('ocorrência da identidade (assignIdentities)', () => {
  it('a segunda ocorrência do mesmo dia, se já houver uma gravada, não é nova no modo completo', async () => {
    const { fonte, gravados } = nova();
    await fonte.criarLancamento(base);
    await fonte.criarLancamento(base);
    expect(gravados).toHaveLength(1);
    expect(gravados[0]?.baseKey).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('formularioLancamento', () => {
  it('lista contas, categorias, data de hoje em São Paulo e últimos lançamentos', async () => {
    const { fonte, ultimos } = nova(new Date('2026-12-08T01:30:00Z'));
    ultimos.push(
      {
        id: 'a',
        data: '2026-12-05',
        descricao: 'Padaria',
        valor: cents(-1280),
        contaNome: 'Conta teste',
        categoriaId: CAT,
        categoriaNome: 'Mercado',
      },
      {
        id: 'b',
        data: '2026-12-01',
        descricao: 'Salário',
        valor: cents(300000),
        contaNome: 'Conta teste',
      },
    );
    const vm = await fonte.formularioLancamento();
    expect(vm.contas).toEqual([{ valor: CONTA, rotulo: 'Conta teste' }]);
    expect(vm.categorias).toEqual([{ valor: CAT, rotulo: 'Mercado' }]);
    // 01:30 UTC de 08/12 ainda é 07/12 em São Paulo (UTC-3).
    expect(vm.dataPadrao).toBe('2026-12-07');
    expect(vm.ultimosLancamentos[0]).toMatchObject({
      id: 'a',
      dataCurta: '5 dez',
      valorFormatado: '−R$ 12,80',
      tipo: 'despesa',
      categoria: 'Mercado',
      conta: 'Conta teste',
      categoriaId: CAT,
    });
    expect(vm.ultimosLancamentos[1]).toMatchObject({
      valorFormatado: '+R$ 3.000,00',
      tipo: 'receita',
      categoria: 'Sem categoria',
    });
  });
});

describe('demais métodos', () => {
  it('continuam lançando ErroNaoImplementado', async () => {
    const { fonte } = nova();
    expect(fonte.modo).toBe('real');
    await expect(fonte.painel()).rejects.toBeInstanceOf(ErroNaoImplementado);
    await expect(fonte.exportar('csv')).rejects.toBeInstanceOf(ErroNaoImplementado);
  });
});
