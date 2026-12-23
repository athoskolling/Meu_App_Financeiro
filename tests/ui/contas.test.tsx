import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FonteDeDados } from '../../src/contrato';

// O teste da página usa uma fonte simulada, para provar que a página monta todos os blocos com
// o VM que recebe (e não só que ela abre).
const pagina = vi.hoisted(() => ({ fonte: null as FonteDeDados | null }));
vi.mock('../../src/composicao/fonte', () => ({
  obterFonte: () => Promise.resolve(pagina.fonte!),
}));
import PaginaContas, { metadata } from '../../src/app/(app)/contas/page';
import { BlocoPatrimonio } from '../../src/components/contas/BlocoPatrimonio';
import { ListaContas } from '../../src/components/contas/ListaContas';
import { ListaCaixinhas } from '../../src/components/contas/ListaCaixinhas';
import { CardConexoes } from '../../src/components/contas/CardConexoes';
import { CardBackup } from '../../src/components/contas/CardBackup';
import { FORMATOS_EXPORTACAO, ROTAS } from '../../src/contrato';
import type {
  CaixinhaVM,
  ConexaoBancoVM,
  ContaResumoVM,
  PatrimonioResumoVM,
} from '../../src/contrato';
import {
  botaoPorTexto,
  extrairLinks,
  extrairTags,
  obterAtributo,
  renderPagina,
  temAtributo,
  textoLimpo,
} from './html';
import { contasSinteticas, fonteSintetica } from './vm-sinteticos';

// Dados sintéticos: a tela é testada com o que a fonte entrega, não com a prévia.
const PATRIMONIO: PatrimonioResumoVM = {
  patrimonioFormatado: 'R$ 1.000,00',
  percentualContas: 40,
  percentualCaixinhas: 60,
  descricaoBarra: 'Contas 40%, caixinhas 60% do patrimônio sintético.',
  totalContasFormatado: 'R$ 400,00',
  totalCaixinhasFormatado: 'R$ 600,00',
  ressalva: 'Ressalva sintética sobre o saldo.',
};

const CONTAS: ContaResumoVM[] = [
  {
    id: 'conta-a',
    nome: 'Conta Sintética A',
    nota: 'Conferida hoje',
    saldoFormatado: 'R$ 250,00',
    estadoSelo: 'confere',
  },
  {
    id: 'conta-b',
    nome: 'Conta Sintética B',
    nota: 'Falta conferir',
    saldoFormatado: 'R$ 150,00',
    estadoSelo: 'verificar',
  },
  {
    id: 'conta-c',
    nome: 'Conta Sintética C',
    nota: 'Conferida ontem',
    saldoFormatado: 'R$ 90,00',
    estadoSelo: 'confere',
  },
  {
    id: 'conta-d',
    nome: 'Conta Sintética D',
    nota: 'Falta conferir',
    saldoFormatado: 'R$ 10,00',
    estadoSelo: 'verificar',
  },
];

const CAIXINHAS: CaixinhaVM[] = [
  { id: 'cx-1', nome: 'Caixinha Sintética 1', detalhe: 'Detalhe 1', valorFormatado: 'R$ 100,00' },
  { id: 'cx-2', nome: 'Caixinha Sintética 2', detalhe: 'Detalhe 2', valorFormatado: 'R$ 200,00' },
  { id: 'cx-3', nome: 'Caixinha Sintética 3', detalhe: 'Detalhe 3', valorFormatado: 'R$ 300,00' },
];

const CONEXOES: ConexaoBancoVM[] = [
  {
    id: 'banco-a',
    instituicao: 'Banco Sintético A',
    statusTexto: 'Ativa, atualizada hoje 06:12',
    expirada: false,
  },
  {
    id: 'banco-b',
    instituicao: 'Banco Sintético B',
    statusTexto: 'Ativa, atualizada ontem 18:00',
    expirada: false,
  },
];

const NOTA_CONEXOES = 'Sincronizar atualiza as contas sintéticas.';

describe('T3.7a: Tela Contas e patrimônio (/contas) e componentes puros', () => {
  it('página: título, um único h1 e os blocos montados com o VM da fonte', async () => {
    expect(metadata.title).toBe('Contas · Meu Financeiro');
    pagina.fonte = fonteSintetica({
      contas: () =>
        Promise.resolve(
          contasSinteticas({
            ...PATRIMONIO,
            contas: CONTAS,
            caixinhas: CAIXINHAS,
            conexoes: CONEXOES,
            notaConexoes: NOTA_CONEXOES,
            backupMensagem: 'Backup sintético da página.',
          }),
        ),
    });

    const html = await renderPagina(PaginaContas());

    expect(extrairTags(html, 'h1')).toHaveLength(1);
    expect(html).toContain(PATRIMONIO.patrimonioFormatado);
    expect(html).toContain('Conta Sintética A');
    expect(html).toContain('Caixinha Sintética 1');
    expect(html).toContain('Banco Sintético A');
    expect(html).toContain('Backup sintético da página.');
  });

  it('1. BlocoPatrimonio: patrimônio, totais por tipo, barra com aria-label e ressalva', () => {
    const html = renderToStaticMarkup(<BlocoPatrimonio vm={PATRIMONIO} />);
    const secaoPatrimonio = extrairTags(html, 'section').find(
      (s) => obterAtributo(s.attrs, 'aria-label') === 'Patrimônio',
    );
    const barra = extrairTags(html, 'div').find((d) => obterAtributo(d.attrs, 'role') === 'img');

    expect(secaoPatrimonio).toBeDefined();
    expect(html).toContain('Patrimônio hoje');
    expect(html).toContain('R$ 1.000,00');
    expect(barra).toBeDefined();
    expect(obterAtributo(barra!.attrs, 'aria-label')).toBe(PATRIMONIO.descricaoBarra);
    expect(html).toContain('width:40%');
    expect(html).toContain('width:60%');
    expect(html).toContain('Contas, R$ 400,00');
    expect(html).toContain('Caixinhas, R$ 600,00');
    expect(html).toContain(PATRIMONIO.ressalva);
  });

  it('2. ListaContas renderiza uma linha por conta, com o selo do estado de cada conta e o saldo', () => {
    const html = renderToStaticMarkup(<ListaContas contas={CONTAS} />);

    expect(extrairTags(html, 'li')).toHaveLength(4);

    for (const conta of CONTAS) {
      expect(html).toContain(conta.nome);
      expect(html).toContain(conta.nota);
      expect(html).toContain(conta.saldoFormatado);
    }

    // Cada linha mostra o selo do estado da sua conta (o selo em si: design-system).
    const rotulo = { confere: 'Confere', verificar: 'Verificar' } as const;
    extrairTags(html, 'li').forEach((li, i) => {
      const conta = CONTAS[i]!;
      expect(textoLimpo(li.conteudo)).toContain(rotulo[conta.estadoSelo as keyof typeof rotulo]);
    });

    const htmlVazio = renderToStaticMarkup(<ListaContas contas={[]} />);
    expect(htmlVazio).toContain('Nenhuma conta cadastrada.');
    expect(htmlVazio).toContain('Quando uma conexão bancária for adicionada');
    expect(extrairTags(htmlVazio, 'ul')).toHaveLength(0);
  });

  it('3. ListaCaixinhas renderiza uma linha por caixinha e a frase explicativa', () => {
    const html = renderToStaticMarkup(<ListaCaixinhas caixinhas={CAIXINHAS} />);

    expect(html).toContain('Caixinhas e investimentos');
    expect(html).toContain('Mover dinheiro para elas não conta como gasto.');
    expect(extrairTags(html, 'li')).toHaveLength(3);

    for (const caixinha of CAIXINHAS) {
      expect(html).toContain(caixinha.nome);
      expect(html).toContain(caixinha.detalhe);
      expect(html).toContain(caixinha.valorFormatado);
    }

    expect(html).toContain(
      'Alguma caixinha não apareceu? Ela ainda não é enviada pela conexão. Os saldos continuam certos nas contas.',
    );

    const htmlVazio = renderToStaticMarkup(<ListaCaixinhas caixinhas={[]} />);
    expect(htmlVazio).toContain('Nenhuma caixinha cadastrada.');
    expect(extrairTags(htmlVazio, 'ul')).toHaveLength(0);
  });

  it('4. CardConexoes: seção Conexões, botão Sincronizar agora dentro de um form e nenhum Reconectar sem expiração', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="2 de 5 conexões do MeuPluggy em uso."
        conexoes={CONEXOES}
        notaConexoes={NOTA_CONEXOES}
      />,
    );
    const secao = extrairTags(html, 'section').find(
      (s) => obterAtributo(s.attrs, 'aria-label') === 'Conexões',
    );
    const botaoSincronizar = botaoPorTexto(html, 'Sincronizar agora');

    expect(secao).toBeDefined();
    expect(html).toContain('2 de 5 conexões do MeuPluggy em uso.');
    expect(html).toContain('Banco Sintético A');
    expect(html).toContain('Banco Sintético B');
    expect(html).toContain(NOTA_CONEXOES);
    expect(extrairLinks(html).filter((l) => l.texto === 'Reconectar')).toHaveLength(0);
    expect(botaoSincronizar).toBeDefined();
    expect(obterAtributo(botaoSincronizar!.attrs, 'type')).toBe('submit');
    expect(extrairTags(html, 'form')).toHaveLength(1);
    expect(html).not.toContain('E3');
  });

  it('4b. CardConexoes: a conexão expirada se distingue da ativa', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="x"
        conexoes={[
          { id: 'a', instituicao: 'Banco A', statusTexto: 'Em dia', expirada: false },
          { id: 'b', instituicao: 'Banco B', statusTexto: 'Expirou', expirada: true },
        ]}
        notaConexoes=""
      />,
    );
    const estados = extrairTags(html, 'span')
      .filter((s) => obterAtributo(s.attrs, 'data-estado'))
      .map((s) => [textoLimpo(s.conteudo), obterAtributo(s.attrs, 'data-estado')]);

    expect(estados).toEqual([
      ['Em dia', 'ativa'],
      ['Expirou', 'expirada'],
    ]);
  });

  it('5. CardBackup: seção Backup e links de download JSON e CSV pelo contrato, sem botão', () => {
    const html = renderToStaticMarkup(
      <CardBackup mensagem="Último dump sintético: 18 set. Próximo em 18 out." />,
    );
    const secao = extrairTags(html, 'section').find(
      (s) => obterAtributo(s.attrs, 'aria-label') === 'Backup',
    );
    const links = extrairTags(html, 'a');
    const linkJson = links.find((a) => textoLimpo(a.conteudo) === 'Exportar JSON');
    const linkCsv = links.find((a) => textoLimpo(a.conteudo) === 'Exportar CSV');

    expect(secao).toBeDefined();
    expect(html).toContain('Último dump sintético: 18 set. Próximo em 18 out.');
    expect(extrairTags(html, 'button')).toHaveLength(0);
    expect(html).not.toContain('T6.1');
    expect(FORMATOS_EXPORTACAO).toEqual(['json', 'csv']);

    expect(linkJson).toBeDefined();
    expect(obterAtributo(linkJson!.attrs, 'href')).toBe(`${ROTAS.exportar}?formato=json`);
    expect(temAtributo(linkJson!.attrs, 'download')).toBe(true);

    expect(linkCsv).toBeDefined();
    expect(obterAtributo(linkCsv!.attrs, 'href')).toBe(`${ROTAS.exportar}?formato=csv`);
    expect(temAtributo(linkCsv!.attrs, 'download')).toBe(true);
  });
});
