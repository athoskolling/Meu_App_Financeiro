// QA independente da B6 (#179): Contas — sincronizar agora, reconectar, exportar JSON/CSV e backup.
// Dados sintéticos apenas. Não altera código de produção nem testes existentes.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ContasPatrimonioVM, FonteDeDados, ResultadoAcao } from '../../src/contrato';
import { FORMATOS_EXPORTACAO, ROTAS } from '../../src/contrato';

const { mockUseActionState, mockObterFonte } = vi.hoisted(() => ({
  mockUseActionState: vi.fn(),
  mockObterFonte: vi.fn<() => Promise<FonteDeDados>>(),
}));

vi.mock('react', async (importOriginal) => {
  const original = await importOriginal<typeof import('react')>();
  return {
    ...original,
    useActionState: mockUseActionState,
  };
});

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: mockObterFonte,
}));

import PaginaContas from '../../src/app/(app)/contas/page';
import { sincronizarAgoraAcao } from '../../src/app/(app)/contas/acoes';
import { CardBackup } from '../../src/components/contas/CardBackup';
import { CardConexoes } from '../../src/components/contas/CardConexoes';
import { FormSincronizar } from '../../src/components/contas/FormSincronizar';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import {
  extrairClasses,
  extrairLinks,
  extrairTags,
  obterAtributo,
  temAtributo,
  textoLimpo,
} from '../ui/html';

const ARQUIVOS_ENTREGA_B6 = [
  'src/app/(app)/contas/acoes.ts',
  'src/app/(app)/contas/page.tsx',
  'src/components/contas/CardConexoes.tsx',
  'src/components/contas/FormSincronizar.tsx',
  'src/components/contas/CardBackup.tsx',
] as const;

const HEX_SOLTO = /#[0-9a-fA-F]{3,8}\b/;
const REFERENCIA_PREVIA =
  /(?:from\s+['"][^'"]*previa[^'"]*['"]|import\s*\(\s*['"][^'"]*previa[^'"]*['"]\s*\)|require\s*\(\s*['"][^'"]*previa[^'"]*['"]\s*\)|import\s+['"][^'"]*previa[^'"]*['"])/;

function criarContasRealSintetica(parcial: Partial<ContasPatrimonioVM> = {}): ContasPatrimonioVM {
  return {
    patrimonioFormatado: 'R$ 12.400,00',
    percentualContas: 60,
    percentualCaixinhas: 40,
    descricaoBarra: 'Contas: R$ 7.440,00, 60 por cento. Caixinhas: R$ 4.960,00, 40 por cento.',
    totalContasFormatado: 'R$ 7.440,00',
    totalCaixinhasFormatado: 'R$ 4.960,00',
    ressalva: 'Ressalva sintética da fonte real.',
    contas: [
      {
        id: 'conta-sintetica-1',
        nome: 'Banco Alfa · Conta Corrente',
        nota: 'Atualizada hoje, 08:00',
        saldoFormatado: 'R$ 7.440,00',
        estadoSelo: 'confere',
      },
    ],
    caixinhas: [
      {
        id: 'caixinha-sintetica-1',
        nome: 'Reserva Sintética',
        detalhe: 'Banco Alfa · Renda fixa',
        valorFormatado: 'R$ 4.960,00',
      },
    ],
    resumoConexoes: '2 de 5 conexões do MeuPluggy em uso.',
    conexoes: [
      {
        id: 'cx-ativa',
        instituicao: 'Banco Alfa',
        statusTexto: 'Ativa, atualizada hoje 08:00',
        expirada: false,
      },
      {
        id: 'cx-expirada',
        instituicao: 'Banco Beta',
        statusTexto: 'Expirada, reconecte para atualizar',
        expirada: true,
        hrefReconectar: 'https://connect.pluggy.ai/sintetico-beta',
      },
    ],
    notaConexoes: 'Nota sintética de conexões.',
    backupMensagem: 'Último dump sintético: 01 out.',
    ...parcial,
  };
}

describe('QA B6: inspeção estática dos arquivos da entrega', () => {
  it('arquivos da entrega não contêm E3, T6.1, /api/ literal, hex solto nem import de previa/', () => {
    for (const relativo of ARQUIVOS_ENTREGA_B6) {
      const conteudo = readFileSync(path.join(process.cwd(), relativo), 'utf8');

      expect(conteudo, `${relativo}: código E3`).not.toMatch(/\bE3\b/);
      expect(conteudo, `${relativo}: código T6.1`).not.toContain('T6.1');
      expect(conteudo, `${relativo}: caminho /api/ literal`).not.toContain('/api/');
      expect(conteudo, `${relativo}: cor hex hardcoded`).not.toMatch(HEX_SOLTO);
      expect(conteudo, `${relativo}: import de previa/`).not.toMatch(REFERENCIA_PREVIA);
    }
  });

  it('acoes.ts começa com "use server" e FormSincronizar.tsx começa com "use client"', () => {
    const acoes = readFileSync(path.join(process.cwd(), 'src/app/(app)/contas/acoes.ts'), 'utf8');
    const form = readFileSync(
      path.join(process.cwd(), 'src/components/contas/FormSincronizar.tsx'),
      'utf8',
    );

    expect(acoes.trimStart().startsWith("'use server';")).toBe(true);
    expect(form.trimStart().startsWith("'use client';")).toBe(true);
  });

  it('CardConexoes e CardBackup não têm classes ou atributos de placeholder desabilitado', () => {
    for (const relativo of [
      'src/components/contas/CardConexoes.tsx',
      'src/components/contas/CardBackup.tsx',
    ]) {
      const conteudo = readFileSync(path.join(process.cwd(), relativo), 'utf8');
      expect(conteudo, `${relativo}: opacity-75`).not.toContain('opacity-75');
      expect(conteudo, `${relativo}: cursor-not-allowed`).not.toContain('cursor-not-allowed');
      expect(conteudo, `${relativo}: aria-disabled`).not.toContain('aria-disabled');
    }
  });
});

describe('QA B6: CardConexoes — bordas de Reconectar e estado vazio', () => {
  beforeEach(() => {
    mockUseActionState.mockReset();
    mockUseActionState.mockReturnValue([null, vi.fn(), false]);
  });

  it('não renderiza Reconectar quando expirada: true com hrefReconectar vazio ("") ou ausente', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="2 de 5 conexões do MeuPluggy em uso."
        conexoes={[
          {
            id: 'exp-vazio',
            instituicao: 'Banco Vazio',
            statusTexto: 'Expirada, sem URL',
            expirada: true,
            hrefReconectar: '',
          },
          {
            id: 'exp-undef',
            instituicao: 'Banco Indefinido',
            statusTexto: 'Expirada, aguardando URL',
            expirada: true,
          },
        ]}
        notaConexoes="Nota sintética."
      />,
    );

    const linksReconectar = extrairLinks(html).filter((l) => l.texto === 'Reconectar');
    expect(linksReconectar).toHaveLength(0);
    expect(html).not.toContain('opacity-75');
    expect(html).not.toContain('cursor-not-allowed');
    expect(html).not.toContain('aria-disabled');
  });

  it('não renderiza Reconectar quando expirada: false mesmo que hrefReconectar esteja preenchido', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="1 de 5 conexões do MeuPluggy em uso."
        conexoes={[
          {
            id: 'ativa-com-href',
            instituicao: 'Banco Ativo',
            statusTexto: 'Ativa, atualizada hoje 07:00',
            expirada: false,
            hrefReconectar: 'https://connect.pluggy.ai/nao-mostrar',
          },
        ]}
        notaConexoes="Nota sintética."
      />,
    );

    expect(extrairLinks(html)).toHaveLength(0);
    expect(html).not.toContain('nao-mostrar');
  });

  it('escapa query params do hrefReconectar e garante área de toque >= 44px sem atributos de bloqueio', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="1 de 5 conexões do MeuPluggy em uso."
        conexoes={[
          {
            id: 'exp-valida',
            instituicao: 'Banco Gama',
            statusTexto: 'Expirada, reconecte para atualizar',
            expirada: true,
            hrefReconectar: 'https://connect.pluggy.ai/reconectar?item=abc&lang=pt-BR',
          },
        ]}
        notaConexoes="Nota sintética."
      />,
    );

    const links = extrairTags(html, 'a').filter((a) => textoLimpo(a.conteudo) === 'Reconectar');
    expect(links).toHaveLength(1);
    expect(obterAtributo(links[0]!.attrs, 'href')).toBe(
      'https://connect.pluggy.ai/reconectar?item=abc&amp;lang=pt-BR',
    );
    expect(extrairClasses(links[0]!.attrs)).toContain('min-h-[44px]');
    expect(extrairClasses(links[0]!.attrs)).not.toContain('opacity-75');
    expect(extrairClasses(links[0]!.attrs)).not.toContain('cursor-not-allowed');
    expect(obterAtributo(links[0]!.attrs, 'aria-disabled')).toBeNull();
  });

  it('quando conexoes está vazio, não exibe lista, links Reconectar nem formulário Sincronizar agora', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="0 de 5 conexões do MeuPluggy em uso."
        conexoes={[]}
        notaConexoes="Nota sintética."
      />,
    );

    expect(html).toContain('Nenhuma conexão configurada.');
    expect(extrairTags(html, 'ul')).toHaveLength(0);
    expect(extrairTags(html, 'a')).toHaveLength(0);
    expect(extrairTags(html, 'form')).toHaveLength(0);
    expect(extrairTags(html, 'button')).toHaveLength(0);
  });
});

describe('QA B6: sincronizarAgoraAcao — delegação e bordas', () => {
  beforeEach(() => {
    mockObterFonte.mockReset();
  });

  it('repassa resultados variados (ok com mensagem, ok sem mensagem, ok: false) em reexecuções', async () => {
    const sincronizarAgora = vi
      .fn<FonteDeDados['sincronizarAgora']>()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, mensagem: 'Sincronização concluída.' })
      .mockResolvedValueOnce({ ok: false, mensagem: 'Limite temporário atingido.' });

    mockObterFonte.mockResolvedValue({
      ...fontePrevia,
      sincronizarAgora,
    });

    const r1 = await sincronizarAgoraAcao();
    const r2 = await sincronizarAgoraAcao();
    const r3 = await sincronizarAgoraAcao();

    expect(mockObterFonte).toHaveBeenCalledTimes(3);
    expect(sincronizarAgora).toHaveBeenNthCalledWith(1, {});
    expect(sincronizarAgora).toHaveBeenNthCalledWith(2, {});
    expect(sincronizarAgora).toHaveBeenNthCalledWith(3, {});
    expect(r1).toEqual({ ok: true });
    expect(r2).toEqual({ ok: true, mensagem: 'Sincronização concluída.' });
    expect(r3).toEqual({ ok: false, mensagem: 'Limite temporário atingido.' });
  });

  it('exceção da fonte vira mensagem sem detalhe técnico (o botão está no cabeçalho de toda tela)', async () => {
    const sincronizarAgora = vi
      .fn<FonteDeDados['sincronizarAgora']>()
      .mockRejectedValueOnce(new Error('Falha de rede sintética'));

    mockObterFonte.mockResolvedValue({
      ...fontePrevia,
      sincronizarAgora,
    });

    const resultado = await sincronizarAgoraAcao();
    expect(resultado.ok).toBe(false);
    expect(resultado.mensagem).not.toContain('Falha de rede sintética');
  });
});

describe('QA B6: FormSincronizar — estados e bordas de feedback', () => {
  beforeEach(() => {
    mockUseActionState.mockReset();
  });

  it('usa sincronizarAgoraAcao como ação padrão quando acao não é informada', () => {
    mockUseActionState.mockReturnValue([null, vi.fn(), false]);

    renderToStaticMarkup(<FormSincronizar />);

    expect(mockUseActionState).toHaveBeenCalledWith(sincronizarAgoraAcao, null);
  });

  it('não mostra texto nem role="alert" quando ok: true com mensagem undefined ou vazia', () => {
    mockUseActionState.mockReturnValue([{ ok: true } satisfies ResultadoAcao, vi.fn(), false]);
    const htmlSemMensagem = renderToStaticMarkup(<FormSincronizar />);
    expect(extrairTags(htmlSemMensagem, 'p').map((p) => p.conteudo)).toEqual(['']);
    expect(htmlSemMensagem).not.toContain('role="alert"');

    mockUseActionState.mockReturnValue([
      { ok: true, mensagem: '' } satisfies ResultadoAcao,
      vi.fn(),
      false,
    ]);
    const htmlMensagemVazia = renderToStaticMarkup(<FormSincronizar />);
    expect(extrairTags(htmlMensagemVazia, 'p').map((p) => p.conteudo)).toEqual(['']);
    expect(htmlMensagemVazia).not.toContain('role="alert"');
  });

  it('escapa caracteres HTML especiais na mensagem normal (ok: true) e no alerta (ok: false)', () => {
    const payload = '<script>alert(1)</script> & "aspas"';

    mockUseActionState.mockReturnValue([{ ok: true, mensagem: payload }, vi.fn(), false]);
    const htmlOk = renderToStaticMarkup(<FormSincronizar />);
    const paragrafo = extrairTags(htmlOk, 'p')[0];
    expect(paragrafo).toBeDefined();
    expect(htmlOk).not.toContain('<script>alert(1)</script>');
    expect(htmlOk).not.toContain('role="alert"');
    expect(paragrafo!.conteudo).toBe(
      '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;aspas&quot;',
    );

    mockUseActionState.mockReturnValue([{ ok: false, mensagem: payload }, vi.fn(), false]);
    const htmlErro = renderToStaticMarkup(<FormSincronizar />);
    const alerta = extrairTags(htmlErro, 'p').find(
      (p) => obterAtributo(p.attrs, 'role') === 'alert',
    );
    expect(alerta).toBeDefined();
    expect(htmlErro).not.toContain('<script>alert(1)</script>');
    expect(alerta!.conteudo).toBe('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;aspas&quot;');
  });

  it('em estado pendente mesmo após erro anterior, desabilita o botão e exibe "Sincronizando…"', () => {
    mockUseActionState.mockReturnValue([{ ok: false, mensagem: 'Erro prévio.' }, vi.fn(), true]);

    const html = renderToStaticMarkup(<FormSincronizar />);
    const botao = extrairTags(html, 'button')[0];

    expect(botao).toBeDefined();
    expect(temAtributo(botao!.attrs, 'disabled')).toBe(true);
    expect(textoLimpo(botao!.conteudo)).toBe('Sincronizando…');
    expect(extrairClasses(botao!.attrs)).toContain('cursor-not-allowed');
    expect(extrairClasses(botao!.attrs)).toContain('bg-primaria-desabilitada');
    expect(extrairClasses(botao!.attrs)).toContain('text-primaria-desabilitada-texto');
  });
});

describe('QA B6: CardBackup — bordas de rota, download e escape', () => {
  it('gera links com ROTAS.exportar, download e min-h-[44px] para todos os FORMATOS_EXPORTACAO', () => {
    const html = renderToStaticMarkup(<CardBackup mensagem="Backup sintético." />);
    const links = extrairTags(html, 'a');

    expect(links).toHaveLength(FORMATOS_EXPORTACAO.length);
    for (const formato of FORMATOS_EXPORTACAO) {
      const link = links.find(
        (a) => obterAtributo(a.attrs, 'href') === `${ROTAS.exportar}?formato=${formato}`,
      );
      expect(link, `link para ${formato}`).toBeDefined();
      expect(temAtributo(link!.attrs, 'download')).toBe(true);
      expect(extrairClasses(link!.attrs)).toContain('min-h-[44px]');
      expect(extrairClasses(link!.attrs)).not.toContain('opacity-75');
      expect(extrairClasses(link!.attrs)).not.toContain('cursor-not-allowed');
      expect(obterAtributo(link!.attrs, 'aria-disabled')).toBeNull();
    }
    expect(extrairTags(html, 'button')).toHaveLength(0);
  });

  it('escapa marcação HTML em mensagem e suporta mensagem vazia sem quebrar', () => {
    const htmlEscapado = renderToStaticMarkup(
      <CardBackup mensagem='Último dump: <b>10 out</b> & "verificado"' />,
    );
    expect(htmlEscapado).not.toContain('<b>10 out</b>');
    expect(htmlEscapado).toContain('&lt;b&gt;10 out&lt;/b&gt; &amp; &quot;verificado&quot;');

    const htmlVazio = renderToStaticMarkup(<CardBackup mensagem="" />);
    expect(extrairTags(htmlVazio, 'a')).toHaveLength(FORMATOS_EXPORTACAO.length);
  });
});

describe('QA B6: integração de PaginaContas com fontePrevia e fonte real mockada', () => {
  beforeEach(() => {
    mockObterFonte.mockReset();
    mockUseActionState.mockReset();
    mockUseActionState.mockReturnValue([null, vi.fn(), false]);
  });

  it('renderiza PaginaContas com fontePrevia ligando Sincronizar agora e links de backup', async () => {
    mockObterFonte.mockResolvedValue(fontePrevia);

    const html = renderToStaticMarkup(await PaginaContas());

    expect(mockObterFonte).toHaveBeenCalledTimes(1);
    expect(mockUseActionState).toHaveBeenCalledWith(sincronizarAgoraAcao, null);
    expect(extrairLinks(html).filter((l) => l.texto === 'Reconectar')).toHaveLength(0);
    expect(html).toContain('Sincronizar agora');
    expect(html).toContain(`${ROTAS.exportar}?formato=json`);
    expect(html).toContain(`${ROTAS.exportar}?formato=csv`);
    expect(html).not.toMatch(HEX_SOLTO);
    expect(html).not.toMatch(/\bE3\b/);
    expect(html).not.toContain('T6.1');
  });

  it('renderiza PaginaContas com fonte real mockada exibindo Reconectar expirado e backup', async () => {
    const vmReal = criarContasRealSintetica();
    mockObterFonte.mockResolvedValue({
      ...fontePrevia,
      modo: 'real',
      contas: () => Promise.resolve(vmReal),
    });

    const html = renderToStaticMarkup(await PaginaContas());
    const linksReconectar = extrairLinks(html).filter((l) => l.texto === 'Reconectar');

    expect(html).toContain('R$ 12.400,00');
    expect(html).toContain('Banco Alfa');
    expect(html).toContain('Banco Beta');
    expect(html).toContain('Último dump sintético: 01 out.');
    expect(html).not.toContain('Santander');
    expect(linksReconectar).toHaveLength(1);
    expect(linksReconectar[0]!.href).toBe('https://connect.pluggy.ai/sintetico-beta');
    expect(mockUseActionState).toHaveBeenCalledWith(sincronizarAgoraAcao, null);
    expect(html).toContain(`${ROTAS.exportar}?formato=json`);
    expect(html).toContain(`${ROTAS.exportar}?formato=csv`);
    expect(html).not.toMatch(HEX_SOLTO);
  });
});
