// QA da B15, rodada 2 (#267): validação do formato da resposta em lerResultadoEnvio.
// Regra: qualquer corpo fora do contrato vira ERRO_REDE, e a tela nunca fica sem alerta
// (`ok: false` sempre com `mensagem` não vazia).

import { describe, expect, it } from 'vitest';
import {
  ERRO_GRANDE,
  ERRO_REDE,
  lerResultadoEnvio,
} from '../../src/components/importar/envio-print';

function respostaJson(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status });
}

describe('B15 QA r2: lerResultadoEnvio valida o formato', () => {
  it('ok:true com redirecionarPara que não é string vira ERRO_REDE', async () => {
    for (const valor of [123, null, true, { a: 1 }, ['/x']]) {
      const r = await lerResultadoEnvio(respostaJson({ ok: true, redirecionarPara: valor }));
      expect(r, `redirecionarPara=${JSON.stringify(valor)}`).toEqual({
        ok: false,
        mensagem: ERRO_REDE,
      });
    }
  });

  it('ok:true sem redirecionarPara (ou com undefined) é sucesso sem redirect', async () => {
    expect(await lerResultadoEnvio(respostaJson({ ok: true }))).toEqual({ ok: true });
    expect(await lerResultadoEnvio(respostaJson({ ok: true, mensagem: 'ok' }))).toEqual({
      ok: true,
    });
  });

  it('ok:true com redirecionarPara válido passa adiante', async () => {
    expect(
      await lerResultadoEnvio(respostaJson({ ok: true, redirecionarPara: '/importar/revisar' })),
    ).toEqual({ ok: true, redirecionarPara: '/importar/revisar' });
  });

  it('ok:false sem mensagem vira ERRO_REDE', async () => {
    expect(await lerResultadoEnvio(respostaJson({ ok: false }, 422))).toEqual({
      ok: false,
      mensagem: ERRO_REDE,
    });
  });

  it('ok:false com mensagem que não é string vira ERRO_REDE', async () => {
    for (const valor of [42, null, { texto: 'x' }, ['x'], true]) {
      const r = await lerResultadoEnvio(respostaJson({ ok: false, mensagem: valor }, 422));
      expect(r, `mensagem=${JSON.stringify(valor)}`).toEqual({ ok: false, mensagem: ERRO_REDE });
    }
  });

  it('corpo null, array, número, string ou booleano vira ERRO_REDE', async () => {
    const corpos = [null, [], [{ ok: true }], 42, 'texto', true, false];
    for (const corpo of corpos) {
      const r = await lerResultadoEnvio(respostaJson(corpo));
      expect(r, `corpo=${JSON.stringify(corpo)}`).toEqual({ ok: false, mensagem: ERRO_REDE });
    }
  });

  it('200 com {error} (sem ok nem mensagem) vira ERRO_REDE', async () => {
    expect(await lerResultadoEnvio(respostaJson({ error: 'boom' }))).toEqual({
      ok: false,
      mensagem: ERRO_REDE,
    });
  });

  it('ok com valor que não é booleano (string "true", 1) vira ERRO_REDE', async () => {
    for (const ok of ['true', 1, 'false', 0]) {
      const r = await lerResultadoEnvio(
        respostaJson({ ok, mensagem: 'x', redirecionarPara: '/a' }),
      );
      expect(r, `ok=${JSON.stringify(ok)}`).toEqual({ ok: false, mensagem: ERRO_REDE });
    }
  });

  it('413 continua ERRO_GRANDE mesmo com corpo que parece sucesso', async () => {
    expect(
      await lerResultadoEnvio(respostaJson({ ok: true, redirecionarPara: '/a' }, 413)),
    ).toEqual({ ok: false, mensagem: ERRO_GRANDE });
  });

  it('corpo não JSON continua ERRO_REDE', async () => {
    expect(await lerResultadoEnvio(new Response('<html>', { status: 500 }))).toEqual({
      ok: false,
      mensagem: ERRO_REDE,
    });
  });

  it('[BUG B15-2] ok:false com mensagem vazia deve virar ERRO_REDE (hoje a tela fica sem alerta)', async () => {
    // Esperado: ERRO_REDE, porque '' não mostra alerta (ConteudoEnviarPrint usa `erro ? ... : null`).
    // Obtido: { ok: false, mensagem: '' }. Gravidade baixa: a rota não manda mensagem vazia.
    expect(await lerResultadoEnvio(respostaJson({ ok: false, mensagem: '' }, 422))).toEqual({
      ok: false,
      mensagem: ERRO_REDE,
    });
  });

  it('[BUG B15-3] ok:true com redirecionarPara vazio deve virar ERRO_REDE (hoje navega para a própria página)', async () => {
    // Esperado: ERRO_REDE, porque redirecionarPara é um endereço montado por paginas.ts.
    // Obtido: { ok: true, redirecionarPara: '' }. A tela faz `'' ?? vm.hrefDestino`, que dá '',
    // e window.location.assign('') recarrega a página e perde o recorte. Gravidade baixa.
    expect(await lerResultadoEnvio(respostaJson({ ok: true, redirecionarPara: '' }))).toEqual({
      ok: false,
      mensagem: ERRO_REDE,
    });
  });

  it('propriedade: para corpos variados, ok:false tem mensagem não vazia e ok:true tem redirect válido ou ausente', async () => {
    const corpos: unknown[] = [
      { ok: true },
      { ok: true, redirecionarPara: '/a' },
      { ok: true, redirecionarPara: 1 },
      { ok: false, mensagem: 'x' },
      { ok: false, mensagem: 1 },
      { ok: false },
      { error: 'x' },
      null,
      [],
      'ok',
      { ok: 'false', mensagem: 'x' },
    ];
    for (const corpo of corpos) {
      const r = await lerResultadoEnvio(respostaJson(corpo));
      if (r.ok) {
        expect(
          r.redirecionarPara === undefined || typeof r.redirecionarPara === 'string',
          JSON.stringify(corpo),
        ).toBe(true);
      } else {
        expect(typeof r.mensagem === 'string' && r.mensagem.length > 0, JSON.stringify(corpo)).toBe(
          true,
        );
      }
    }
  });

  it('ERRO_REDE e ERRO_GRANDE são textos não vazios', () => {
    expect(ERRO_REDE.trim().length).toBeGreaterThan(0);
    expect(ERRO_GRANDE.trim().length).toBeGreaterThan(0);
  });
});
