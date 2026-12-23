// QA B17, achado [VERIFICAR] do dev: o bug B10-1 existe em Transações?
//
// Em B10-1 (revisão), um texto só para leitor de tela é `position: absolute` e escapa da rolagem
// quando o wrapper que rola de lado não tem posicionamento próprio. Em TabelaTransacoes, o wrapper
// `data-rolagem="lateral"` tem `overflow-x-auto` e, dentro de cada linha, AcoesTransacao põe o
// texto "Ações de <descrição>:" (sr-only) no resumo do painel.
//
// Este arquivo mostra a condição no HTML (teste que passa) e marca o estado desejado como
// `it.fails`: enquanto o bug existir, o teste falha como esperado; quando o wrapper ganhar
// posicionamento, ele passa a falhar e o `it.fails` deve virar `it`.
//
// NÃO verificado aqui: o efeito visível (página que alarga em 360 px). Isso exige navegador e a
// rota de Transações exige login, que este QA não cria (ADR-0039).
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { TelaTransacoes } from '../../src/components/transacoes/TelaTransacoes';
import { hrefTransacoes, type LinhaTransacaoVM, type TransacoesVM } from '../../src/contrato';
import { extrairTags, obterAtributo, textoLimpo } from '../ui/html';

const LINHA: LinhaTransacaoVM = {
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

const VM: TransacoesVM = {
  mesTitulo: 'Outubro de 2026',
  alertaDivergencia: {
    mensagem: 'Mensagem sintética de divergência.',
    rotuloAcao: 'Filtrar Nubank conta',
    hrefAcao: hrefTransacoes({ conta: 'nubank-conta' }),
  },
  opcoesConta: [{ valor: 'nubank-conta', rotulo: 'Nubank conta' }],
  opcoesCategoria: [{ valor: 'cat-mercado', rotulo: 'Mercado' }],
  filtroBusca: '',
  contagemTexto: '1 lançamento',
  gastosFiltroTexto: '−R$ 40,00',
  linhas: [LINHA],
  categoriasEditaveis: [{ valor: 'cat-mercado', rotulo: 'Mercado' }],
  hrefMesAnterior: hrefTransacoes({ mes: '2026-09' }),
  hrefMesSeguinte: hrefTransacoes({ mes: '2026-11' }),
};

function telaComAcoes(): string {
  return renderToStaticMarkup(
    <TelaTransacoes vm={VM} mes="2026-10" acoes={{ recategorizar: vi.fn(), excluir: vi.fn() }} />,
  );
}

function wrapperQueRolaDeLado(html: string) {
  const wrappers = extrairTags(html, 'div').filter(
    (d) => obterAtributo(d.attrs, 'data-rolagem') === 'lateral',
  );
  expect(wrappers).toHaveLength(1);
  return wrappers[0]!;
}

describe('[VERIFICAR] B10-1 em Transações (QA B17)', () => {
  it('a condição existe: o wrapper que rola de lado contém o texto só para leitor de tela das ações', () => {
    const wrapper = wrapperQueRolaDeLado(telaComAcoes());

    expect(textoLimpo(wrapper.conteudo)).toContain('Ações de Loja Sintética Um');
  });

  // Estado desejado: o filho absoluto fica contido pelo wrapper que rola (o wrapper é posicionado).
  // Hoje falha, de propósito: o bug existe. Quem corrigir troca `it.fails` por `it`.
  it.fails(
    '[BUG B10-1 em Transações] o wrapper que rola de lado é posicionado, para conter o filho absoluto',
    () => {
      const wrapper = wrapperQueRolaDeLado(telaComAcoes());
      const classes = (obterAtributo(wrapper.attrs, 'class') ?? '').split(/\s+/);

      expect(classes).toContain('relative');
    },
  );
});
