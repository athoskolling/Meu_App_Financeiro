// QA da B15, rodada 3 (#267): bordas de espaço em lerResultadoEnvio.
// Regra: texto só com espaços não é mensagem nem endereço, então vira ERRO_REDE.

import { describe, expect, it } from 'vitest';
import { ERRO_REDE, lerResultadoEnvio } from '../../src/components/importar/envio-print';

function respostaJson(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status });
}

describe('B15 QA r3: bordas de espaço em lerResultadoEnvio', () => {
  it("mensagem só com espaços ('   ', '\\n', '\\t', NBSP) vira ERRO_REDE", async () => {
    for (const mensagem of ['   ', '\n', '\t', ' ', ' \n\t ']) {
      const r = await lerResultadoEnvio(respostaJson({ ok: false, mensagem }, 422));
      expect(r, JSON.stringify(mensagem)).toEqual({ ok: false, mensagem: ERRO_REDE });
    }
  });

  it("redirecionarPara só com espaços ('  ', '\\n') vira ERRO_REDE", async () => {
    for (const redirecionarPara of ['  ', '\n', '\t', ' ']) {
      const r = await lerResultadoEnvio(respostaJson({ ok: true, redirecionarPara }));
      expect(r, JSON.stringify(redirecionarPara)).toEqual({ ok: false, mensagem: ERRO_REDE });
    }
  });

  it("redirecionarPara com espaços nas bordas (' /x ') passa sem alterar (comportamento fixado)", async () => {
    // Comportamento atual: o valor passa como veio. O navegador descarta espaços nas bordas
    // ao resolver a URL em location.assign, então o redirect chega a /x. Não normalizamos aqui.
    const r = await lerResultadoEnvio(respostaJson({ ok: true, redirecionarPara: ' /x ' }));
    expect(r).toEqual({ ok: true, redirecionarPara: ' /x ' });
  });

  it('mensagem com espaços nas bordas mas texto real é mantida como veio', async () => {
    const r = await lerResultadoEnvio(respostaJson({ ok: false, mensagem: '  Erro  ' }, 422));
    expect(r).toEqual({ ok: false, mensagem: '  Erro  ' });
  });

  it('ok:true sem redirect continua sucesso (espaços não afetam o ramo sem campo)', async () => {
    expect(await lerResultadoEnvio(respostaJson({ ok: true }))).toEqual({ ok: true });
  });
});
