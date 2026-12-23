import { describe, expect, it } from 'vitest';
import { redirect } from 'next/navigation';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaTransacoes from '../../src/app/(app)/transacoes/page';
import { FormularioLancamento } from '../../src/components/lancamento/FormularioLancamento';
import { enviarLancamento } from '../../src/components/lancamento/enviar-lancamento';
import { extrairTags, obterAtributo, textoLimpo } from './html';
import { formularioSintetico } from './vm-sinteticos';

describe('B4: lançamento manual', () => {
  it('a página Transações mostra a seção Novo lançamento com o formulário', async () => {
    const html = renderToStaticMarkup(
      await PaginaTransacoes({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('Novo lançamento');
    expect(html).toContain('Salvar lançamento');
    expect(extrairTags(html, 'h1').length).toBe(1);
  });

  it('o formulário tem rótulos ligados, data padrão e contas da fonte', () => {
    const vm = formularioSintetico();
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

  it('o formulário usa method=post e o grupo de rádios tem rótulo', () => {
    const vm = formularioSintetico();
    const html = renderToStaticMarkup(<FormularioLancamento vm={vm} />);
    expect(obterAtributo(extrairTags(html, 'form')[0]?.attrs ?? '', 'method')).toBe('post');
    expect(html).toContain('role="radiogroup"');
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
});
