import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  ERRO_ACAO_TRANSACAO,
  OPCOES_ALCANCE,
  TEXTO_EXCLUSAO,
  mensagemDoResultado,
  validarRecategorizacao,
} from '../../src/components/transacoes/acoes-transacao';

const mocks = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  recategorizar: vi.fn(),
  excluirTransacao: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: () =>
    Promise.resolve({
      recategorizar: mocks.recategorizar,
      excluirTransacao: mocks.excluirTransacao,
    }),
}));

/**
 * QA independente da B5 (issue #178). Dados sintéticos. Não altera testes do dev.
 * Rodada 2: os seis casos que eram `it.fails` (B5-QA-1 a 6) viraram testes normais, porque
 * o dev corrigiu os bugs em 02bf501 e c44b001. Um caso que volte a falhar é regressão.
 */

const BASE = { transacaoId: 'tx-sintetica-1', categoriaId: 'cat-lazer', alcance: 'so_esta' };

describe('QA B5: validação pura da recategorização', () => {
  it('categoria vazia é recusada antes de qualquer chamada', () => {
    const r = validarRecategorizacao({ ...BASE, categoriaId: '' });
    expect(r).toEqual({ ok: false, mensagem: 'Escolha a nova categoria.' });
  });

  it('alcance inválido ou ausente é recusado', () => {
    for (const alcance of [
      '',
      'todas',
      'SO_ESTA',
      'so esta',
      'sempre',
      'constructor',
      '__proto__',
    ]) {
      const r = validarRecategorizacao({ ...BASE, alcance });
      expect(r.ok, `alcance="${alcance}"`).toBe(false);
    }
  });

  it('mesma categoria com só esta é recusada; com sempre é aceita (a regra muda mesmo assim)', () => {
    const igual = { ...BASE, categoriaAtualId: 'cat-lazer' };
    expect(validarRecategorizacao(igual).ok).toBe(false);
    const sempre = validarRecategorizacao({ ...igual, alcance: 'sempre_estabelecimento' });
    expect(sempre.ok).toBe(true);
  });

  it('sem categoria atual conhecida, só esta não é bloqueado por engano', () => {
    expect(validarRecategorizacao({ ...BASE, categoriaAtualId: undefined }).ok).toBe(true);
  });

  it('propriedade: entradas válidas saem exatamente como entraram, sem mudar o id nem o alcance', () => {
    const alcances = ['so_esta', 'sempre_estabelecimento'] as const;
    for (let i = 0; i < 300; i++) {
      const categoriaId = `cat-${i}-${'x'.repeat(i % 7)}`;
      const alcance = alcances[i % 2]!;
      const r = validarRecategorizacao({
        transacaoId: `tx-${i}`,
        categoriaId,
        categoriaAtualId: `outra-${i}`,
        alcance,
      });
      expect(r).toEqual({ ok: true, entrada: { transacaoId: `tx-${i}`, categoriaId, alcance } });
    }
  });

  it('propriedade: a validação é determinística (mesma entrada, mesma saída)', () => {
    const campos = { ...BASE, categoriaAtualId: 'cat-x' };
    expect(validarRecategorizacao(campos)).toEqual(validarRecategorizacao(campos));
  });

  it('B5-QA-3 (corrigido na rodada 2): categoria só com espaços deveria ser recusada (hoje vai para a fonte)', () => {
    expect(validarRecategorizacao({ ...BASE, categoriaId: '   ' }).ok).toBe(false);
  });

  it('B5-QA-4 (corrigido na rodada 2): transação sem id deveria ser recusada antes da fonte', () => {
    expect(validarRecategorizacao({ ...BASE, transacaoId: '' }).ok).toBe(false);
  });
});

describe('QA B5: textos dos alcances e mensagens', () => {
  it('os dois alcances existem, nesta ordem, e o padrão é só esta', () => {
    expect(OPCOES_ALCANCE.map((o) => o.valor)).toEqual(['so_esta', 'sempre_estabelecimento']);
  });

  it('o texto de "só esta" diz que os outros lançamentos ficam como estão', () => {
    expect(OPCOES_ALCANCE[0]!.explicacao).toMatch(/Os outros ficam como estão/);
  });

  it('B5-QA-1 (rodada 3, decisão do cto): o texto de "sempre" avisa que as outras parecidas também mudam e que os próximos já chegam', () => {
    // A regra real (src/application/transacoes.ts, recategorizarTransacao) reaplica a categoria
    // também aos lançamentos antigos do estabelecimento que não foram categorizados à mão.
    const texto = OPCOES_ALCANCE[1]!.explicacao;
    expect(texto).toMatch(/parecidas/);
    expect(texto).toMatch(/do mesmo estabelecimento/);
    expect(texto).toMatch(/não alterou à mão/);
    expect(texto).toMatch(/próximos/);
  });

  it('nenhuma mensagem de erro expõe termos técnicos', () => {
    const textos = [
      ERRO_ACAO_TRANSACAO,
      TEXTO_EXCLUSAO,
      ...OPCOES_ALCANCE.map((o) => o.explicacao),
    ];
    for (const t of textos)
      expect(t).not.toMatch(/Error|stack|SQL|undefined|null|postgres|drizzle/i);
  });

  it('a exclusão deixa claro que é lógica', () => {
    expect(TEXTO_EXCLUSAO).toMatch(/lógica/);
  });

  it('usa a mensagem da fonte quando ela existe e a padrão quando não existe', () => {
    expect(mensagemDoResultado({ ok: true }, 'Padrão.')).toBe('Padrão.');
    expect(mensagemDoResultado({ ok: true, mensagem: 'Fonte.' }, 'Padrão.')).toBe('Fonte.');
    expect(mensagemDoResultado({ ok: false, mensagem: 'Erro.' }, 'Padrão.')).toBe('Erro.');
  });

  it('B5-QA-5 (corrigido na rodada 2): falha sem mensagem deveria devolver um texto para o usuário', () => {
    const texto = mensagemDoResultado(
      { ok: false } as unknown as { ok: false; mensagem: string },
      'Padrão.',
    );
    expect(typeof texto).toBe('string');
    expect(texto.length).toBeGreaterThan(0);
  });
});

describe('QA B5: server action src/app/(app)/transacoes/acoes.ts', () => {
  const { revalidatePath, recategorizar, excluirTransacao } = mocks;

  beforeEach(() => {
    revalidatePath.mockReset();
    recategorizar.mockReset();
    excluirTransacao.mockReset();
  });

  it('só exporta funções async (exigência do "use server")', async () => {
    const modulo = await import('../../src/app/(app)/transacoes/acoes');
    const nomes = Object.keys(modulo);
    expect(nomes.sort()).toEqual([
      'criarLancamentoAcao',
      'excluirTransacaoAcao',
      'recategorizarAcao',
    ]);
    for (const nome of nomes) {
      const fn: unknown = (modulo as Record<string, unknown>)[nome];
      expect(Object.prototype.toString.call(fn), nome).toBe('[object AsyncFunction]');
    }
  });

  it('sucesso: revalida o caminho vindo do contrato (paginas.ts), sem mudar a URL', async () => {
    recategorizar.mockResolvedValue({
      ok: true,
      mensagem: 'Categoria atualizada nesta transação.',
    });
    const { recategorizarAcao } = await import('../../src/app/(app)/transacoes/acoes');
    const r = await recategorizarAcao({ transacaoId: 't', categoriaId: 'c', alcance: 'so_esta' });
    expect(r.ok).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith('/transacoes');
  });

  it('falha da fonte: não revalida a tela', async () => {
    excluirTransacao.mockResolvedValue({ ok: false, mensagem: 'Não encontrada.' });
    const { excluirTransacaoAcao } = await import('../../src/app/(app)/transacoes/acoes');
    const r = await excluirTransacaoAcao({ transacaoId: 't' });
    expect(r).toEqual({ ok: false, mensagem: 'Não encontrada.' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('a entrada chega à fonte exatamente como veio (documenta o comportamento atual)', async () => {
    recategorizar.mockResolvedValue({ ok: true });
    const { recategorizarAcao } = await import('../../src/app/(app)/transacoes/acoes');
    const entrada = { transacaoId: 't', categoriaId: 'c', alcance: 'so_esta' } as const;
    await recategorizarAcao(entrada);
    expect(recategorizar).toHaveBeenCalledWith(entrada);
  });

  it('B5-QA-2 (corrigido na rodada 2): a server action deveria validar a entrada antes de chamar a fonte (hoje repassa alcance inválido)', async () => {
    recategorizar.mockResolvedValue({ ok: true });
    const { recategorizarAcao } = await import('../../src/app/(app)/transacoes/acoes');
    await recategorizarAcao({
      transacaoId: '',
      categoriaId: '',
      alcance: 'qualquer',
    } as unknown as Parameters<typeof recategorizarAcao>[0]);
    expect(recategorizar).not.toHaveBeenCalled();
  });

  it('B5-QA-6 (corrigido na rodada 2): a server action deveria tratar exceção da fonte e devolver mensagem genérica, sem propagar o erro', async () => {
    recategorizar.mockRejectedValue(new Error('detalhe interno de banco'));
    const { recategorizarAcao } = await import('../../src/app/(app)/transacoes/acoes');
    const r = await recategorizarAcao({ transacaoId: 't', categoriaId: 'c', alcance: 'so_esta' });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toMatch(/detalhe interno/);
  });
});

describe('QA B5: estáticos (sem window.confirm, caminhos do contrato, sem cálculo na tela)', () => {
  const pastasTela = ['src/components/transacoes', 'src/app/(app)/transacoes'].map((p) =>
    join(process.cwd(), p),
  );

  function arquivos(pasta: string): string[] {
    return readdirSync(pasta, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? arquivos(join(pasta, e.name))
        : e.name.match(/\.(ts|tsx)$/)
          ? [join(pasta, e.name)]
          : [],
    );
  }
  const fontes = pastasTela.flatMap(arquivos).map((f) => ({ f, t: readFileSync(f, 'utf8') }));

  it('nenhum window.confirm, alert ou prompt nas telas de transações', () => {
    for (const { f, t } of fontes)
      expect(t, f).not.toMatch(/\b(window\.)?(confirm|alert|prompt)\s*\(/);
  });

  it('nenhum caminho de página escrito à mão nas telas de transações (vem de paginas.ts)', () => {
    for (const { f, t } of fontes) expect(t, f).not.toMatch(/['"`]\/transacoes[?'"`/]/);
  });

  it('nenhum cálculo com valores na tela de ações (só exibe o que o servidor entrega)', () => {
    const ações = fontes.filter((x) => /AcoesTransacao|acoes-transacao|AvisoAcoes/.test(x.f));
    expect(ações.length).toBeGreaterThan(0);
    for (const { f, t } of ações)
      expect(t, f).not.toMatch(/valorCentavos|Cents|reduce\(|\bsoma\b/i);
  });
});

describe('QA B5 rodada 3: foco depois de excluir', () => {
  it('B5-R3-1 (corrigido na rodada 4): a exclusão com sucesso passa excluindo=true para levar o foco à região de aviso', () => {
    const fonte = readFileSync(
      join(process.cwd(), 'src/components/transacoes/AcoesTransacao.tsx'),
      'utf8',
    );
    // O chamado de excluir precisa passar `true` como terceiro argumento de executar().
    expect(fonte).toMatch(/'Lançamento excluído\.',\s*true,?\s*\)/);
  });
});
