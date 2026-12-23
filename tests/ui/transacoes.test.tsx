import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { criarDomFalso } from './mini-dom';
import PaginaTransacoes, { metadata } from '../../src/app/(app)/transacoes/page';
import { BarraFiltros } from '../../src/components/transacoes/BarraFiltros';
import { TelaTransacoes } from '../../src/components/transacoes/TelaTransacoes';
import { hrefTransacoes } from '../../src/contrato';
import type { LinhaTransacaoVM, TransacoesVM } from '../../src/contrato';
import {
  contarLinhasTbody,
  extrairLinks,
  extrairTags,
  extrairTbody,
  obterAtributo,
  renderPagina,
  temAtributo,
  textoLimpo,
} from './html';

// Dados sintéticos montados aqui, não copiados da prévia: a tela é testada com o que a fonte entrega.
const CONTA_SANTANDER = { valor: 'santander-conta', rotulo: 'Santander conta' };
const CONTA_NUBANK = { valor: 'nubank-conta', rotulo: 'Nubank conta' };
const CATEGORIA_MERCADO = { valor: 'cat-mercado', rotulo: 'Mercado' };

const LINHA_NUBANK_FATURA: LinhaTransacaoVM = {
  id: 'l-1',
  dataCurta: '03 out',
  descricao: 'Loja Sintética Um',
  categoria: 'Mercado',
  conta: 'Nubank conta',
  valorFormatado: '−R$ 40,00',
  tipo: 'despesa',
  badge: 'Na fatura aberta',
  categoriaId: 'cat-mercado',
  podeExcluir: true,
};

const LINHA_NUBANK_CAIXINHA: LinhaTransacaoVM = {
  id: 'l-2',
  dataCurta: '04 out',
  descricao: 'Para a caixinha Teste',
  categoria: 'Investimento',
  conta: 'Nubank conta',
  valorFormatado: 'R$ 0,00',
  tipo: 'fora_dos_gastos',
  badge: 'Guardado, fora dos gastos',
  podeExcluir: false,
};

const LINHA_SANTANDER_PARCELA: LinhaTransacaoVM = {
  id: 'l-3',
  dataCurta: '05 out',
  descricao: 'Loja Sintética Dois',
  categoria: 'Mercado',
  conta: 'Santander conta',
  valorFormatado: '−R$ 100,00',
  tipo: 'despesa',
  badge: 'Parcela 1 de 3',
  categoriaId: 'cat-mercado',
  podeExcluir: true,
};

const LINHA_SANTANDER_PAGAMENTO: LinhaTransacaoVM = {
  id: 'l-4',
  dataCurta: '06 out',
  descricao: 'Pagamento sintético de fatura',
  categoria: 'Pagamento de fatura',
  conta: 'Santander conta',
  valorFormatado: 'R$ 0,00',
  tipo: 'fora_dos_gastos',
  badge: 'Pagamento de fatura, fora dos gastos',
  podeExcluir: false,
};

function vmSintetico(extra: Partial<TransacoesVM> = {}): TransacoesVM {
  return {
    mesTitulo: 'Outubro de 2026',
    alertaDivergencia: {
      mensagem:
        'Nubank conta: a soma dos lançamentos está R$ 9,99 diferente do saldo do banco. O banco pode não ter enviado tudo.',
      rotuloAcao: 'Filtrar Nubank conta',
      hrefAcao: hrefTransacoes({ conta: 'nubank-conta' }),
    },
    opcoesConta: [CONTA_SANTANDER, CONTA_NUBANK],
    opcoesCategoria: [CATEGORIA_MERCADO],
    filtroBusca: '',
    contagemTexto: '4 lançamentos',
    gastosFiltroTexto: '−R$ 140,00',
    linhas: [
      LINHA_NUBANK_FATURA,
      LINHA_NUBANK_CAIXINHA,
      LINHA_SANTANDER_PARCELA,
      LINHA_SANTANDER_PAGAMENTO,
    ],
    categoriasEditaveis: [CATEGORIA_MERCADO],
    hrefMesAnterior: hrefTransacoes({ mes: '2026-09' }),
    hrefMesSeguinte: hrefTransacoes({ mes: '2026-11' }),
    ...extra,
  };
}

function renderTela(vm: TransacoesVM, mes = '2026-10') {
  return renderToStaticMarkup(<TelaTransacoes vm={vm} mes={mes} />);
}

describe('T4.4a: Tela Transações (/transacoes)', () => {
  it('smoke: a página Transações tem título e h1 "Transações" com a fonte padrão', async () => {
    expect(metadata.title).toBe('Transações · Meu Financeiro');

    const html = await renderPagina(PaginaTransacoes({ searchParams: Promise.resolve({}) }));
    const h1 = extrairTags(html, 'h1')[0];

    expect(textoLimpo(h1?.conteudo ?? '')).toBe('Transações');
  });

  it('1. mostra mês, contagem, total de gastos e uma linha por lançamento', () => {
    const html = renderTela(vmSintetico());

    expect(extrairTags(html, 'h1')).toHaveLength(1);
    expect(html).toContain('Outubro de 2026');
    expect(html).toContain('4 lançamentos');
    expect(html).toContain('−R$ 140,00');
    expect(contarLinhasTbody(html)).toBe(4);
    expect(extrairTbody(html)).toContain('Loja Sintética Um');
    expect(extrairTbody(html)).toContain('Loja Sintética Dois');
  });

  it('1b. mostra o badge de cada movimentação (fatura, caixinha, parcela e pagamento)', () => {
    const html = renderTela(vmSintetico());

    expect(html).toContain('Na fatura aberta');
    expect(html).toContain('Guardado, fora dos gastos');
    expect(html).toContain('Parcela 1 de 3');
    expect(html).toContain('Pagamento de fatura, fora dos gastos');
  });

  it('1c. banner de divergência aparece com a mensagem e um link que filtra pela conta', () => {
    const html = renderTela(vmSintetico());
    const linkDivergencia = extrairLinks(html).find(
      (l) => l.href === hrefTransacoes({ conta: 'nubank-conta' }),
    );

    expect(html).toContain(
      'Nubank conta: a soma dos lançamentos está R$ 9,99 diferente do saldo do banco. O banco pode não ter enviado tudo.',
    );
    expect(linkDivergencia?.texto).toBe('Filtrar Nubank conta');
  });

  it('2. filtro por conta: a tela mostra só as linhas entregues, marca a conta e a contagem bate', () => {
    const vm = vmSintetico({
      filtroConta: 'nubank-conta',
      contagemTexto: '2 lançamentos',
      gastosFiltroTexto: 'R$ 0,00',
      linhas: [LINHA_NUBANK_FATURA, LINHA_NUBANK_CAIXINHA],
    });
    const html = renderTela(vm);
    const corpoTabela = extrairTbody(html);
    const opcoesSelecionadas = extrairTags(html, 'option')
      .filter((o) => temAtributo(o.attrs, 'selected'))
      .map((o) => obterAtributo(o.attrs, 'value'));

    expect(contarLinhasTbody(html)).toBe(2);
    expect(html).toContain('2 lançamentos');
    expect(html).toContain('R$ 0,00');
    expect(corpoTabela).toContain('Para a caixinha Teste');
    expect(corpoTabela).toContain('Loja Sintética Um');
    expect(corpoTabela).not.toContain('Loja Sintética Dois');
    expect(opcoesSelecionadas).toContain('nubank-conta');
  });

  it('3. estado vazio: sem <table>, com contagem zero e link Limpar filtros que preserva o mês', () => {
    const vm = vmSintetico({
      contagemTexto: '0 lançamentos',
      gastosFiltroTexto: 'R$ 0,00',
      linhas: [],
      filtroBusca: 'inexistente-xyz',
    });
    const html = renderTela(vm, '2026-09');
    const linkLimpar = extrairLinks(html).find((l) => l.texto === 'Limpar filtros');

    expect(html).toContain('0 lançamentos');
    expect(html).toContain('R$ 0,00');
    expect(html).toContain('Nenhum lançamento com esses filtros.');
    expect(html).toContain('Apague a busca ou escolha outra conta ou categoria.');
    expect(linkLimpar?.href).toBe(hrefTransacoes({ mes: '2026-09' }));
    expect(extrairTags(html, 'table')).toHaveLength(0);
  });

  it('4. acessibilidade: cada label aponta para o campo certo (for/id) e o campo tem o name da URL', () => {
    const html = renderTela(vmSintetico());
    const labels = extrairTags(html, 'label');
    const selects = extrairTags(html, 'select');
    const inputs = extrairTags(html, 'input');

    const campo = (idCampo: string, tipo: 'select' | 'input') => {
      const lista = tipo === 'select' ? selects : inputs;
      return lista.find((c) => obterAtributo(c.attrs, 'id') === idCampo);
    };
    const rotuloDe = (idCampo: string) =>
      labels.find((l) => obterAtributo(l.attrs, 'for') === idCampo);

    expect(textoLimpo(rotuloDe('f-conta')?.conteudo ?? '')).toBe('Conta');
    expect(obterAtributo(campo('f-conta', 'select')?.attrs ?? '', 'name')).toBe('conta');
    expect(textoLimpo(rotuloDe('f-cat')?.conteudo ?? '')).toBe('Categoria');
    expect(obterAtributo(campo('f-cat', 'select')?.attrs ?? '', 'name')).toBe('categoria');
    expect(textoLimpo(rotuloDe('f-busca')?.conteudo ?? '')).toBe('Buscar na descrição');
    expect(obterAtributo(campo('f-busca', 'input')?.attrs ?? '', 'name')).toBe('busca');
  });

  it('5. segurança XSS: a busca com <script> sai escapada no HTML, sem tag crua', () => {
    const html = renderTela(vmSintetico({ filtroBusca: '<script>alert(1)</script>' }));

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('6. BarraFiltros reflete as opções selecionadas e a busca; sem filtro, "Todas" é a marcada', () => {
    const opcoes = {
      opcoesConta: [CONTA_NUBANK],
      opcoesCategoria: [CATEGORIA_MERCADO],
    };
    const htmlFiltrado = renderToStaticMarkup(
      <BarraFiltros
        {...opcoes}
        filtroConta="nubank-conta"
        filtroCategoria="cat-mercado"
        filtroBusca="uber"
      />,
    );
    const htmlLimpo = renderToStaticMarkup(<BarraFiltros {...opcoes} filtroBusca="" />);

    const selecionadas = (html: string) =>
      extrairTags(html, 'option')
        .filter((o) => temAtributo(o.attrs, 'selected'))
        .map((o) => obterAtributo(o.attrs, 'value'));
    const valorBusca = (html: string) =>
      obterAtributo(
        extrairTags(html, 'input').find((i) => obterAtributo(i.attrs, 'id') === 'f-busca')?.attrs ??
          '',
        'value',
      );

    expect(selecionadas(htmlFiltrado)).toEqual(['nubank-conta', 'cat-mercado']);
    expect(valorBusca(htmlFiltrado)).toBe('uber');
    expect(selecionadas(htmlLimpo)).toEqual(['', '']);
    expect(valorBusca(htmlLimpo)).toBe('');
  });

  it('7. navegação por mês: mes vai no formulário (hidden), link Próximo mês e Limpar filtros preservam o mês', () => {
    const vm = vmSintetico({
      hrefMesSeguinte: hrefTransacoes({ mes: '2026-10' }),
      hrefMesAnterior: hrefTransacoes({ mes: '2026-08' }),
    });
    const html = renderTela(vm, '2026-09');
    const inputMes = extrairTags(html, 'input').find(
      (i) => obterAtributo(i.attrs, 'name') === 'mes',
    );
    const linkProximo = extrairLinks(html).find((l) => l.texto === 'Próximo mês');

    expect(linkProximo?.href).toBe('/transacoes?mes=2026-10');
    expect(obterAtributo(inputMes?.attrs ?? '', 'type')).toBe('hidden');
    expect(obterAtributo(inputMes?.attrs ?? '', 'value')).toBe('2026-09');

    const htmlVazio = renderTela(
      vmSintetico({ linhas: [], filtroBusca: 'inexistente-xyz' }),
      '2026-09',
    );
    const linkLimpar = extrairLinks(htmlVazio).find((l) => l.texto === 'Limpar filtros');
    expect(linkLimpar?.href).toBe('/transacoes?mes=2026-09');
  });

  it('1d. o valor de cada linha diz o tipo: receita, despesa ou fora dos gastos', () => {
    const tipos = ['receita', 'despesa', 'fora_dos_gastos'] as const;
    const base = vmSintetico().linhas[0]!;
    const linhas = tipos.map((tipo) => ({ ...base, id: tipo, tipo, valorFormatado: `R$ ${tipo}` }));
    const html = renderTela(vmSintetico({ linhas }));
    const celulas = extrairTags(html, 'td').filter((td) => obterAtributo(td.attrs, 'data-estado'));

    expect(
      celulas.map((td) => [obterAtributo(td.attrs, 'data-estado'), textoLimpo(td.conteudo)]),
    ).toEqual(tipos.map((tipo) => [tipo, `R$ ${tipo}`]));
  });

  // Os campos são não controlados: sem a `key` do formulário, o que sobrou na tela continuaria
  // valendo depois de o filtro da URL mudar.
  it('8. ao trocar o filtro, o que foi digitado e não enviado é zerado; sem troca, fica', async () => {
    const { documento, janela, raiz } = criarDomFalso();
    vi.stubGlobal('window', janela);
    vi.stubGlobal('document', documento);
    try {
      const tela = createRoot(raiz as unknown as Element);
      const mostrar = (filtroConta?: string) =>
        flushSync(() =>
          tela.render(
            <BarraFiltros
              opcoesConta={[CONTA_NUBANK]}
              opcoesCategoria={[]}
              filtroConta={filtroConta}
              filtroBusca="uber"
            />,
          ),
        );
      const busca = () => raiz.porId('f-busca')!;

      mostrar();
      expect(busca().value).toBe('uber');
      busca().value = 'digitado sem enviar';
      mostrar();
      expect(busca().value).toBe('digitado sem enviar');
      mostrar('nubank-conta');
      expect(busca().value).toBe('uber');
      flushSync(() => tela.unmount());
      // O agendador do React ainda roda uma tarefa que lê `window`.
      await new Promise((ok) => setImmediate(ok));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Mês e busca vindas da URL também fazem parte da `key` do formulário (B17): o que foi digitado e
  // não enviado é zerado quando qualquer um deles muda. O teste 8 acima só cobre a conta.
  it('8b. ao mudar o mês da URL, o que foi digitado e não enviado é zerado; sem troca, fica', async () => {
    const { documento, janela, raiz } = criarDomFalso();
    vi.stubGlobal('window', janela);
    vi.stubGlobal('document', documento);
    try {
      const tela = createRoot(raiz as unknown as Element);
      const mostrar = (mes: string) =>
        flushSync(() =>
          tela.render(
            <BarraFiltros
              opcoesConta={[CONTA_NUBANK]}
              opcoesCategoria={[]}
              filtroBusca="uber"
              mes={mes}
            />,
          ),
        );
      const busca = () => raiz.porId('f-busca')!;

      mostrar('2026-09');
      expect(busca().value).toBe('uber');
      busca().value = 'digitado no mês 09';
      mostrar('2026-09');
      expect(busca().value).toBe('digitado no mês 09');
      mostrar('2026-10');
      expect(busca().value).toBe('uber');
      flushSync(() => tela.unmount());
      // O agendador do React ainda roda uma tarefa que lê `window`.
      await new Promise((ok) => setImmediate(ok));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('8c. ao mudar a busca vinda da URL, o que foi digitado e não enviado é zerado', async () => {
    const { documento, janela, raiz } = criarDomFalso();
    vi.stubGlobal('window', janela);
    vi.stubGlobal('document', documento);
    try {
      const tela = createRoot(raiz as unknown as Element);
      const mostrar = (filtroBusca: string) =>
        flushSync(() =>
          tela.render(
            <BarraFiltros
              opcoesConta={[CONTA_NUBANK]}
              opcoesCategoria={[]}
              filtroBusca={filtroBusca}
              mes="2026-10"
            />,
          ),
        );
      const busca = () => raiz.porId('f-busca')!;

      mostrar('uber');
      busca().value = 'digitado sem enviar';
      mostrar('uber');
      expect(busca().value).toBe('digitado sem enviar');
      mostrar('');
      expect(busca().value).toBe('');
      flushSync(() => tela.unmount());
      // O agendador do React ainda roda uma tarefa que lê `window`.
      await new Promise((ok) => setImmediate(ok));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('8d. ao mudar a categoria da URL, o que foi digitado e não enviado é zerado; sem troca, fica', async () => {
    const { documento, janela, raiz } = criarDomFalso();
    vi.stubGlobal('window', janela);
    vi.stubGlobal('document', documento);
    try {
      const tela = createRoot(raiz as unknown as Element);
      const mostrar = (filtroCategoria?: string) =>
        flushSync(() =>
          tela.render(
            <BarraFiltros
              opcoesConta={[CONTA_NUBANK]}
              opcoesCategoria={[CATEGORIA_MERCADO]}
              filtroCategoria={filtroCategoria}
              filtroBusca="uber"
              mes="2026-10"
            />,
          ),
        );
      const busca = () => raiz.porId('f-busca')!;

      mostrar();
      expect(busca().value).toBe('uber');
      busca().value = 'digitado sem enviar';
      mostrar();
      expect(busca().value).toBe('digitado sem enviar');
      mostrar('cat-mercado');
      expect(busca().value).toBe('uber');
      flushSync(() => tela.unmount());
      // O agendador do React ainda roda uma tarefa que lê `window`.
      await new Promise((ok) => setImmediate(ok));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
