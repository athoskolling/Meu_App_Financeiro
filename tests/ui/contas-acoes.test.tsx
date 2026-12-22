import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FonteDeDados, ResultadoAcao } from '../../src/contrato';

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

import { sincronizarAgoraAcao } from '../../src/app/(app)/contas/acoes';
import { CardConexoes } from '../../src/components/contas/CardConexoes';
import { FormSincronizar } from '../../src/components/contas/FormSincronizar';
import { CONTAS_PREVIA } from '../../src/components/previa/contas';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { extrairTags, obterAtributo, temAtributo, textoLimpo } from './html';

describe('B6: sincronizarAgoraAcao e FormSincronizar', () => {
  beforeEach(() => {
    mockUseActionState.mockReset();
    mockObterFonte.mockReset();
  });

  it('sincronizarAgoraAcao chama obterFonte().sincronizarAgora({}) e devolve ok e erro', async () => {
    const erroEsperado: ResultadoAcao = {
      ok: false,
      mensagem: 'A conexão com o Nubank expirou.',
    };
    const okEsperado: ResultadoAcao = {
      ok: true,
      mensagem: 'Prévia: nada foi gravado.',
    };
    const sincronizarAgora = vi
      .fn()
      .mockResolvedValueOnce(okEsperado)
      .mockResolvedValueOnce(erroEsperado);
    mockObterFonte.mockResolvedValue({
      ...fontePrevia,
      sincronizarAgora,
    });

    const resultadoOk = await sincronizarAgoraAcao();
    const resultadoErro = await sincronizarAgoraAcao();

    expect(mockObterFonte).toHaveBeenCalledTimes(2);
    expect(sincronizarAgora).toHaveBeenNthCalledWith(1, {});
    expect(sincronizarAgora).toHaveBeenNthCalledWith(2, {});
    expect(resultadoOk).toEqual(okEsperado);
    expect(resultadoErro).toEqual(erroEsperado);
  });

  it('CardConexoes repassa acaoSincronizar para o FormSincronizar', () => {
    mockUseActionState.mockReturnValue([null, vi.fn(), false]);
    const acaoCustomizada = vi.fn<() => Promise<ResultadoAcao>>();

    renderToStaticMarkup(
      <CardConexoes
        resumoConexoes={CONTAS_PREVIA.resumoConexoes}
        conexoes={CONTAS_PREVIA.conexoes}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
        acaoSincronizar={acaoCustomizada}
      />,
    );

    expect(mockUseActionState).toHaveBeenCalledWith(acaoCustomizada, null);
  });

  it('renderiza botão Sincronizar agora habilitado no estado inicial', () => {
    mockUseActionState.mockReturnValue([null, vi.fn(), false]);

    const html = renderToStaticMarkup(<FormSincronizar />);
    const botao = extrairTags(html, 'button')[0];

    expect(extrairTags(html, 'form')).toHaveLength(1);
    expect(botao).toBeDefined();
    expect(obterAtributo(botao!.attrs, 'type')).toBe('submit');
    expect(temAtributo(botao!.attrs, 'disabled')).toBe(false);
    expect(textoLimpo(botao!.conteudo)).toBe('Sincronizar agora');
    expect(html).not.toContain('role="alert"');
  });

  it('desabilita o botão e exibe "Sincronizando…" enquanto envia', () => {
    mockUseActionState.mockReturnValue([null, vi.fn(), true]);

    const html = renderToStaticMarkup(<FormSincronizar />);
    const botao = extrairTags(html, 'button')[0];

    expect(botao).toBeDefined();
    expect(temAtributo(botao!.attrs, 'disabled')).toBe(true);
    expect(textoLimpo(botao!.conteudo)).toBe('Sincronizando…');
  });

  it('anuncia a mensagem com role="status" (sem role="alert") quando ok: true', () => {
    mockUseActionState.mockReturnValue([
      { ok: true, mensagem: 'Prévia: nada foi gravado.' },
      vi.fn(),
      false,
    ]);

    const html = renderToStaticMarkup(<FormSincronizar />);
    const paragrafo = extrairTags(html, 'p')[0];

    expect(paragrafo).toBeDefined();
    expect(textoLimpo(paragrafo!.conteudo)).toBe('Prévia: nada foi gravado.');
    expect(obterAtributo(paragrafo!.attrs, 'role')).toBe('status');
    expect(html).not.toContain('role="alert"');
  });

  it('exibe mensagem em elemento com role="alert" quando ok: false', () => {
    mockUseActionState.mockReturnValue([
      { ok: false, mensagem: 'A conexão com o Nubank expirou.' },
      vi.fn(),
      false,
    ]);

    const html = renderToStaticMarkup(<FormSincronizar />);
    const alerta = extrairTags(html, 'p').find((p) => obterAtributo(p.attrs, 'role') === 'alert');

    expect(alerta).toBeDefined();
    expect(textoLimpo(alerta!.conteudo)).toBe('A conexão com o Nubank expirou.');
  });
});
