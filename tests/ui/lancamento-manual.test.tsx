import { describe, expect, it } from 'vitest';
import { redirect, unstable_rethrow } from 'next/navigation';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import { FormularioLancamento } from '../../src/components/lancamento/FormularioLancamento';
import {
  alvoDoFocoErro,
  destinoSeguro,
  montarEntradaLancamento,
} from '../../src/components/lancamento/lancamento-form';
import { enviarLancamento } from '../../src/components/lancamento/enviar-lancamento';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { extrairTags, obterAtributo, textoLimpo } from './html';

describe('B4: lançamento manual', () => {
  it('a página Transações mostra a seção Novo lançamento com o formulário', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('Novo lançamento');
    expect(html).toContain('Salvar lançamento');
    expect(extrairTags(html, 'h1').length).toBe(1);
  });

  it('o formulário tem rótulos ligados, data padrão e contas da fonte', async () => {
    const vm = await fontePrevia.formularioLancamento();
    const html = renderToStaticMarkup(<FormularioLancamento vm={vm} />);
    const labels = extrairTags(html, 'label').map((l) => obterAtributo(l.attrs, 'for'));
    for (const id of [
      'lancamento-conta',
      'lancamento-data',
      'lancamento-descricao',
      'lancamento-valor',
      'lancamento-categoria',
    ]) {
      expect(labels).toContain(id);
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain(`value="${vm.dataPadrao}"`);
    for (const c of vm.contas) expect(html).toContain(c.rotulo);
    expect(textoLimpo(extrairTags(html, 'legend')[0]?.conteudo ?? '')).toBe('Tipo');
  });

  it('monta a entrada com o valor como digitado e categoria vazia ausente', () => {
    const dados = new FormData();
    dados.set('contaId', 'c1');
    dados.set('data', '2026-10-05');
    dados.set('descricao', 'Padaria');
    dados.set('valor', '1.234,56');
    dados.set('sentido', 'entrada');
    dados.set('categoriaId', '');
    expect(montarEntradaLancamento(dados)).toEqual({
      contaId: 'c1',
      data: '2026-10-05',
      descricao: 'Padaria',
      valor: '1.234,56',
      sentido: 'entrada',
    });
    dados.set('categoriaId', 'mercado');
    dados.set('sentido', 'x');
    const e = montarEntradaLancamento(dados);
    expect(e.categoriaId).toBe('mercado');
    expect(e.sentido).toBe('saida');
  });

  it('só aceita destino interno', () => {
    expect(destinoSeguro('/transacoes')).toBe('/transacoes');
    expect(destinoSeguro('//evil.com')).toBeUndefined();
    expect(destinoSeguro('https://evil.com')).toBeUndefined();
    expect(destinoSeguro(undefined)).toBeUndefined();
  });

  it('a prévia aceita o lançamento e manda voltar para as transações', async () => {
    const r = await fontePrevia.criarLancamento({
      contaId: 'x',
      data: '2026-10-05',
      descricao: 'a',
      valor: '1,00',
      sentido: 'saida',
    });
    expect(r).toMatchObject({ ok: true, redirecionarPara: '/transacoes' });
  });

  it('recusa barra invertida e controle, e normaliza o destino', () => {
    expect(destinoSeguro('/\\evil.com')).toBeUndefined();
    expect(destinoSeguro('/\t/evil.com')).toBeUndefined();
    expect(destinoSeguro('/a/../transacoes?mes=2026-10')).toBe('/transacoes?mes=2026-10');
  });

  it('o formulário usa method=post e o grupo de rádios tem rótulo', async () => {
    const vm = await fontePrevia.formularioLancamento();
    const html = renderToStaticMarkup(<FormularioLancamento vm={vm} />);
    expect(obterAtributo(extrairTags(html, 'form')[0]?.attrs ?? '', 'method')).toBe('post');
    expect(html).toContain('role="radiogroup"');
  });

  it('o foco do erro vai para o primeiro campo inválido na ordem da tela', () => {
    expect(alvoDoFocoErro(undefined)).toBeUndefined();
    expect(alvoDoFocoErro({})).toBeUndefined();
    expect(alvoDoFocoErro({ valor: 'x', data: 'y' })).toBe('data');
    expect(alvoDoFocoErro({ categoriaId: 'x', sentido: 'y' })).toBe('sentido');
    expect(alvoDoFocoErro({ outro: 'x' })).toBeUndefined();
  });

  it('o redirecionamento da ação não vira mensagem de falha', async () => {
    const envio = enviarLancamento(() => Promise.resolve().then(() => redirect('/transacoes')));
    await expect(envio).rejects.toMatchObject({
      digest: expect.stringContaining('NEXT_REDIRECT') as string,
    });
  });

  it('a falha de transporte vira mensagem e o resultado da ação passa sem mudança', async () => {
    const falha = await enviarLancamento(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(falha).toMatchObject({ ok: false });
    expect(falha.mensagem).toContain('Não foi possível confirmar');
    const ok = { ok: true, mensagem: 'Salvo.' } as const;
    expect(await enviarLancamento(() => Promise.resolve(ok))).toBe(ok);
  });

  it('erro de redirecionamento do Next segue adiante; erro comum não', () => {
    const redirecionamento = Object.assign(new Error('NEXT_REDIRECT'), {
      digest: 'NEXT_REDIRECT;push;/transacoes;307;',
    });
    expect(() => unstable_rethrow(redirecionamento)).toThrow(redirecionamento);
    expect(() => unstable_rethrow(new Error('rede caiu'))).not.toThrow();
  });
});
