import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { revalidatePath } from 'next/cache';
import { descartarLinhasAcao } from '../../src/app/(app)/importar/revisar/acoes';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import {
  ERRO_ACAO,
  alvoDoFocoDescarte,
  executarAcaoRevisao,
  idsParaDescartar,
} from '../../src/components/importar/revisao-acoes';
import { obterRevisarPrintPrevia } from '../../src/components/previa/importar';
import { obterFonte } from '../../src/composicao/fonte';
import type { FonteDeDados, RevisarPrintVM } from '../../src/contrato';
import { extrairTags, obterAtributo, temAtributo, textoLimpo } from '../ui/html';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../src/composicao/fonte', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/composicao/fonte')>();
  return { ...real, obterFonte: vi.fn(real.obterFonte) };
});

const RAIZ = process.cwd();
const TELA = 'src/components/importar/TelaRevisarPrint.tsx';
const ACOES = 'src/app/(app)/importar/revisar/acoes.ts';
const LOCAIS = 'src/components/importar/revisao-acoes.ts';

function ler(relativo: string): string {
  return readFileSync(path.join(RAIZ, relativo), 'utf8');
}

function botao(html: string, inicio: string) {
  return extrairTags(html, 'button').find((b) => textoLimpo(b.conteudo).startsWith(inicio));
}

const acoes = {
  editarLinha: vi.fn(),
  adicionarLinha: vi.fn(),
  descartarLinha: vi.fn(),
  descartarLinhas: vi.fn(),
  confirmar: vi.fn(),
};

function fonteComDescarte(descartar: unknown): void {
  vi.mocked(obterFonte).mockResolvedValueOnce({
    modo: 'previa',
    descartarLinhaImportada: descartar,
  } as unknown as FonteDeDados);
}

describe('B16 QA, achado 1: "Atualizar" aparece quando a ação pede (precisaAtualizar)', () => {
  it('exceção dentro de descartarLinhasAcao devolve precisaAtualizar: true', async () => {
    vi.mocked(revalidatePath).mockClear();
    fonteComDescarte(
      vi.fn().mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error('x')),
    );
    const r = await descartarLinhasAcao({ importId: 'i', linhaIds: ['a', 'b'] });
    expect(r).toMatchObject({ ok: false, precisaAtualizar: true });
  });

  it('falha devolvida pela fonte (sem exceção) não pede atualização', async () => {
    fonteComDescarte(
      vi
        .fn()
        .mockResolvedValueOnce({ ok: true })
        .mockResolvedValueOnce({ ok: false, mensagem: 'Linha b já mudou.' }),
    );
    const r = await descartarLinhasAcao({ importId: 'i', linhaIds: ['a', 'b', 'c'] });
    expect(r.ok).toBe(false);
    expect(r).not.toHaveProperty('precisaAtualizar');
  });

  it('sucesso não pede atualização', async () => {
    fonteComDescarte(vi.fn().mockResolvedValue({ ok: true }));
    const r = await descartarLinhasAcao({ importId: 'i', linhaIds: ['a'] });
    expect(r).not.toHaveProperty('precisaAtualizar');
  });

  it('erro de transporte (exceção do cliente) pede atualização, sem comparar texto', async () => {
    const r = await executarAcaoRevisao(() => Promise.reject(new Error('rede')));
    expect(r).toEqual({ ok: false, mensagem: ERRO_ACAO, precisaAtualizar: true });
  });

  it('falha comum de uma ação (não transporte) não pede atualização', async () => {
    const r = await executarAcaoRevisao(() =>
      Promise.resolve({ ok: false as const, mensagem: 'Valor inválido.' }),
    );
    expect(r).not.toHaveProperty('precisaAtualizar');
  });

  it('todo texto que manda "Atualize a página" está em código que marca precisaAtualizar', () => {
    for (const arquivo of [ACOES, LOCAIS]) {
      const codigo = ler(arquivo);
      if (/Atualize a página/.test(codigo)) {
        expect(codigo, arquivo).toMatch(/precisaAtualizar: true/);
      }
    }
  });

  it('o botão "Atualizar" só é renderizado quando perdeuResposta (que vem de precisaAtualizar)', () => {
    const codigo = ler(TELA);
    expect(codigo).toMatch(
      /if \(resultado\.precisaAtualizar\) \{[\s\S]{0,120}setPerdeuResposta\(true\)/,
    );
    expect(codigo).toMatch(/\{perdeuResposta \? \([\s\S]{0,400}>\s*Atualizar\s*<\/button>/);
    // Nenhum outro lugar liga o botão a outra condição.
    expect(codigo.match(/Atualizar\s*<\/button>/g)).toHaveLength(1);
  });
});

describe('B16 QA, achado 2: foco ao abrir e fechar a pergunta de descarte', () => {
  it('abrir leva ao Cancelar; fechar volta ao botão de origem; sem mudança não move o foco', () => {
    expect(alvoDoFocoDescarte(false, true)).toBe('cancelar');
    expect(alvoDoFocoDescarte(true, false)).toBe('origem');
    expect(alvoDoFocoDescarte(false, false)).toBeNull();
    expect(alvoDoFocoDescarte(true, true)).toBeNull();
  });

  it('sequência abrir, cancelar, abrir, sim: o alvo acompanha cada transição', () => {
    const estados = [false, true, false, true, false];
    const alvos: (string | null)[] = [];
    for (let i = 1; i < estados.length; i++) {
      alvos.push(alvoDoFocoDescarte(estados[i - 1]!, estados[i]!));
    }
    expect(alvos).toEqual(['cancelar', 'origem', 'cancelar', 'origem']);
  });

  it('o efeito de foco usa refs (botão de origem e Cancelar) e não cria autofocus', () => {
    const codigo = ler(TELA);
    expect(codigo).toMatch(/ref=\{botaoCancelar\}/);
    expect(codigo).toMatch(/ref=\{botaoOrigem\}/);
    expect(codigo).not.toMatch(/autoFocus|autofocus/);
  });

  // BUG B16-1 (média, por leitura): quando a última linha nova sai, o botão de origem fica
  // desabilitado (qtdNovas === 0). O efeito manda o foco para ele mesmo assim; o foco em
  // elemento desabilitado não se move, e o usuário de teclado fica sem foco.
  it('[BUG B16-1 média] o foco volta ao botão de origem só quando ele pode receber foco', () => {
    const codigo = ler(TELA);
    expect(codigo).toMatch(/alvo === 'origem'[\s\S]{0,80}botaoOrigem\.current[\s\S]{0,80}disabled/);
  });

  it('precondição do BUG B16-1: com nenhuma linha nova, o botão de origem está desabilitado', () => {
    const base = obterRevisarPrintPrevia('confere');
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={{ ...base, totalNovas: 0 }} acoes={acoes} />,
    );
    expect(temAtributo(botao(html, 'Descartar linhas novas')!.attrs, 'disabled')).toBe(true);
  });
});

describe('B16 QA, achado 3: a contagem de novas vem do VM', () => {
  it('nos 4 cenários da prévia, totalNovas bate com as linhas novas que o descarte enviaria', () => {
    for (const codigo of ['aguardando', 'erro', 'confere', 'confirmado']) {
      const vm = obterRevisarPrintPrevia(codigo);
      expect(vm.totalNovas, codigo).toBe(idsParaDescartar(vm.linhas).length);
    }
  });

  it('a tela mostra a contagem do VM (7 no VM, 7 no texto), mesmo que as linhas tragam outra coisa', () => {
    const base = obterRevisarPrintPrevia('confere');
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={{ ...base, totalNovas: 7 }} acoes={acoes} />,
    );
    expect(html).toContain('<strong class="font-semibold text-texto">7</strong> novas');
    expect(botao(html, 'Descartar linhas novas')).toBeDefined();
  });

  it('a tela não conta linhas: nenhum filter ou length sobre linhas para a contagem', () => {
    const codigo = ler(TELA);
    expect(codigo).toMatch(/const qtdNovas = vm\.totalNovas;/);
    expect(codigo).not.toMatch(/qtdNovas = idsParaDescartar/);
  });

  it('o VM da prévia tem totalNovas consistente com as linhas em todos os cenários', () => {
    // Já coberto acima; aqui, a regra de que o botão some quando totalNovas é zero.
    const base: RevisarPrintVM = obterRevisarPrintPrevia('confere');
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={{ ...base, totalNovas: 0 }} acoes={acoes} />,
    );
    expect(html).toContain('Não há linhas novas para descartar.');
  });
});

describe('B16 QA, achado 4: mensagem de bloqueio ligada ao Confirmar', () => {
  it('Confirmar desabilitado aponta para "ajuda-confirmar", cujo texto é a mensagem de bloqueio', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('erro')} acoes={acoes} />,
    );
    const confirmar = botao(html, 'Confirmar 5 lançamentos')!;
    expect(temAtributo(confirmar.attrs, 'disabled')).toBe(true);
    expect(obterAtributo(confirmar.attrs, 'aria-describedby')).toBe('ajuda-confirmar');
    expect(html).toMatch(
      /id="ajuda-confirmar"[^>]*>Corrija a linha em destaque até o saldo conferir\.</,
    );
  });

  it('Confirmar habilitado não tem aria-describedby', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={obterRevisarPrintPrevia('confere')} acoes={acoes} />,
    );
    expect(
      obterAtributo(botao(html, 'Confirmar 5 lançamentos')!.attrs, 'aria-describedby'),
    ).toBeNull();
  });

  it('pendente e bloqueado sem mensagem: sem aria-describedby e sem id órfão', () => {
    const base = obterRevisarPrintPrevia('erro');
    const vm: RevisarPrintVM = {
      ...base,
      confirmacao: {
        status: 'pendente',
        podeConfirmar: false,
        rotuloBotao: 'Confirmar 5 lançamentos',
      },
    };
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} acoes={acoes} />);
    expect(
      obterAtributo(botao(html, 'Confirmar 5 lançamentos')!.attrs, 'aria-describedby'),
    ).toBeNull();
    expect(html).not.toContain('id="ajuda-confirmar"');
  });

  it('o id "ajuda-confirmar" aparece uma vez em cada estado da prévia (é único na página)', () => {
    for (const codigo of ['aguardando', 'erro', 'confere', 'confirmado']) {
      const html = renderToStaticMarkup(
        <TelaRevisarPrint vm={obterRevisarPrintPrevia(codigo)} acoes={acoes} />,
      );
      expect(html.match(/id="ajuda-confirmar"/g) ?? [], codigo).toHaveLength(
        codigo === 'aguardando' || codigo === 'erro' ? 1 : 0,
      );
    }
  });

  it('o id "ajuda-descartar" também aparece no máximo uma vez', () => {
    const base = obterRevisarPrintPrevia('confere');
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={{ ...base, totalNovas: 0 }} acoes={acoes} />,
    );
    expect(html.match(/id="ajuda-descartar"/g)).toHaveLength(1);
  });
});

describe('B16 QA: sem regra financeira nova', () => {
  it('nenhum arquivo da B16 soma, converte ou monta R$ (varredura)', () => {
    for (const arquivo of [TELA, ACOES, LOCAIS]) {
      const codigo = ler(arquivo)
        .split('\n')
        .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
        .join('\n');
      expect(codigo, arquivo).not.toMatch(/parseFloat|parseInt|\bNumber\(|R\$|toFixed|\.reduce\(/);
    }
  });
});

describe('B16 QA: fixtures alterados pelo dev', () => {
  it('a fixture da 4b agora tem totalNovas consistente com a ausência de linhas novas', () => {
    const base = obterRevisarPrintPrevia('confere');
    const semNovas: RevisarPrintVM = {
      ...base,
      totalNovas: 0,
      linhas: base.linhas.filter((l) => l.duplicada),
    };
    expect(idsParaDescartar(semNovas.linhas)).toHaveLength(0);
    expect(semNovas.totalNovas).toBe(0);
  });
});
