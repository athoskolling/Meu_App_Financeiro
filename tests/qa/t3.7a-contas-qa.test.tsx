import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaContas, { metadata } from '../../src/app/(app)/contas/page';
import { BlocoPatrimonio } from '../../src/components/contas/BlocoPatrimonio';
import { ListaContas } from '../../src/components/contas/ListaContas';
import { ListaCaixinhas } from '../../src/components/contas/ListaCaixinhas';
import { CardConexoes } from '../../src/components/contas/CardConexoes';
import { CardBackup } from '../../src/components/contas/CardBackup';
import { CONTAS_PREVIA } from '../../src/components/previa/contas';
import type { ContasPatrimonioVM, EstadoSelo } from '../../src/components/contratos/ui';

function criarVmPatrimonio(parcial: Partial<ContasPatrimonioVM>): ContasPatrimonioVM {
  return {
    ...CONTAS_PREVIA,
    ...parcial,
  };
}

describe('QA T3.7a: BlocoPatrimonio (bordas de percentuais e acessibilidade)', () => {
  it('renderiza percentuais extremos 0% / 100% mantendo role="img" e aria-label', () => {
    const vm = criarVmPatrimonio({
      patrimonioFormatado: 'R$ 5.000,00',
      percentualContas: 0,
      percentualCaixinhas: 100,
      totalContasFormatado: 'R$ 0,00',
      totalCaixinhasFormatado: 'R$ 5.000,00',
      descricaoBarra: 'Contas: R$ 0,00, 0 por cento. Caixinhas: R$ 5.000,00, 100 por cento.',
    });

    const html = renderToStaticMarkup(<BlocoPatrimonio vm={vm} />);

    expect(html).toContain('role="img"');
    expect(html).toContain(`aria-label="${vm.descricaoBarra}"`);
    expect(html).toContain('width:0%');
    expect(html).toContain('width:100%');
    expect(html).toContain('Contas, R$ 0,00');
    expect(html).toContain('Caixinhas, R$ 5.000,00');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('renderiza percentuais extremos 100% / 0% mantendo role="img" e aria-label', () => {
    const vm = criarVmPatrimonio({
      patrimonioFormatado: 'R$ 3.300,40',
      percentualContas: 100,
      percentualCaixinhas: 0,
      totalContasFormatado: 'R$ 3.300,40',
      totalCaixinhasFormatado: 'R$ 0,00',
      descricaoBarra: 'Contas: R$ 3.300,40, 100 por cento. Caixinhas: R$ 0,00, 0 por cento.',
    });

    const html = renderToStaticMarkup(<BlocoPatrimonio vm={vm} />);

    expect(html).toContain('role="img"');
    expect(html).toContain(`aria-label="${vm.descricaoBarra}"`);
    expect(html).toContain('width:100%');
    expect(html).toContain('width:0%');
    expect(html).toContain('Contas, R$ 3.300,40');
    expect(html).toContain('Caixinhas, R$ 0,00');
  });

  it('renderiza patrimônio zerado (0% / 0%) sem NaN ou erro', () => {
    const vm = criarVmPatrimonio({
      patrimonioFormatado: 'R$ 0,00',
      percentualContas: 0,
      percentualCaixinhas: 0,
      totalContasFormatado: 'R$ 0,00',
      totalCaixinhasFormatado: 'R$ 0,00',
      descricaoBarra: 'Contas: R$ 0,00, 0 por cento. Caixinhas: R$ 0,00, 0 por cento.',
    });

    const html = renderToStaticMarkup(<BlocoPatrimonio vm={vm} />);

    expect(html).toContain('R$ 0,00');
    expect(html).not.toContain('NaN');
    expect(html).toContain('role="img"');
    expect(html).toContain(`aria-label="${vm.descricaoBarra}"`);
  });
});

describe('QA T3.7a: ListaContas (lista vazia e todos os 4 estados de SeloConferencia)', () => {
  it('exibe mensagem limpa quando a lista está vazia e não renderiza <ul>', () => {
    const html = renderToStaticMarkup(<ListaContas contas={[]} />);

    expect(html).toContain('Contas');
    expect(html).toContain('Nenhuma conta cadastrada.');
    expect(html).not.toContain('<ul');
    expect(html).not.toContain('<li');
  });

  it('renderiza todos os 4 estados de SeloConferencia (confere, verificar, nao_confere, aguardando)', () => {
    const estados: { estado: EstadoSelo; rotulo: string }[] = [
      { estado: 'confere', rotulo: 'Confere' },
      { estado: 'verificar', rotulo: 'Verificar' },
      { estado: 'nao_confere', rotulo: 'Não confere' },
      { estado: 'aguardando', rotulo: 'Aguardando' },
    ];

    const html = renderToStaticMarkup(
      <ListaContas
        contas={estados.map((item, idx) => ({
          id: `conta-${idx}`,
          nome: `Conta sintética ${idx + 1}`,
          nota: `Nota ${item.estado}`,
          saldoFormatado: 'R$ 100,00',
          estadoSelo: item.estado,
        }))}
      />,
    );

    const itens = html.match(/<li\b/g) ?? [];
    expect(itens).toHaveLength(4);

    for (const item of estados) {
      expect(html).toContain(item.rotulo);
    }

    expect(html).toContain('border-confere');
    expect(html).toContain('bg-aviso-fundo');
    expect(html).toContain('border-dashed');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

describe('QA T3.7a: ListaCaixinhas (lista vazia e nota explicativa)', () => {
  it('exibe mensagem limpa quando vazia e mantém subtítulo e nota explicativa', () => {
    const html = renderToStaticMarkup(<ListaCaixinhas caixinhas={[]} />);

    expect(html).toContain('Caixinhas e investimentos');
    expect(html).toContain(
      'Lidas do banco como investimentos. Mover dinheiro para elas não conta como gasto.',
    );
    expect(html).toContain('Nenhuma caixinha cadastrada.');
    expect(html).toContain(
      'Alguma caixinha não apareceu? Ela ainda não é enviada pela conexão. Os saldos continuam certos nas contas.',
    );
    expect(html).not.toContain('<ul');
  });
});

describe('QA T3.7a: CardConexoes (vazia, ativa vs expirada, acessibilidade dos botões)', () => {
  it('exibe mensagem limpa quando não há conexões configuradas', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="0 de 5 conexões do MeuPluggy em uso."
        conexoes={[]}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
      />,
    );

    expect(html).toMatch(/<section\b[^>]*aria-label="Conexões"[^>]*>/);
    expect(html).toContain('Nenhuma conexão configurada.');
    expect(html).toContain('0 de 5 conexões do MeuPluggy em uso.');
    expect(html).toContain(CONTAS_PREVIA.notaConexoes);
    expect(html).not.toContain('<ul');
    expect(html).not.toContain('<button');
  });

  it('diferencia conexão ativa (sem text-aviso) de conexão expirada (com text-aviso)', () => {
    const htmlAtiva = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="1 de 5 conexões do MeuPluggy em uso."
        conexoes={[
          {
            id: 'banco-a',
            instituicao: 'Banco Alfa',
            statusTexto: 'Ativa, atualizada hoje 06:12',
            expirada: false,
          },
        ]}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
      />,
    );

    expect(htmlAtiva).toContain('Banco Alfa');
    expect(htmlAtiva).toContain('Ativa, atualizada hoje 06:12');
    expect(htmlAtiva).toContain('text-texto-suave');
    expect(htmlAtiva).not.toContain('text-aviso');

    const htmlExpirada = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="1 de 5 conexões do MeuPluggy em uso."
        conexoes={[
          {
            id: 'banco-b',
            instituicao: 'Banco Beta',
            statusTexto: 'Expirada, reconecte para atualizar',
            expirada: true,
          },
        ]}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
      />,
    );

    expect(htmlExpirada).toContain('Banco Beta');
    expect(htmlExpirada).toContain('Expirada, reconecte para atualizar');
    expect(htmlExpirada).toContain('text-aviso');
  });

  it('renderiza botões Reconectar com type="button", min-h-[44px] e aria-disabled="true"', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes={CONTAS_PREVIA.resumoConexoes}
        conexoes={CONTAS_PREVIA.conexoes}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
      />,
    );

    const botoes = [...html.matchAll(/<button\b([^>]*)>Reconectar<\/button>/g)];
    expect(botoes).toHaveLength(2);

    for (const match of botoes) {
      const attrs = match[1] ?? '';
      expect(attrs).toContain('type="button"');
      expect(attrs).toContain('aria-disabled="true"');
      expect(attrs).toContain('min-h-[44px]');
    }
  });
});

describe('QA T3.7a: CardBackup (botões com área de toque e aria-disabled)', () => {
  it('renderiza Exportar JSON e Exportar CSV com type="button", min-h-[44px] e aria-disabled="true"', () => {
    const html = renderToStaticMarkup(<CardBackup mensagem={CONTAS_PREVIA.backupMensagem} />);

    const matchJson = html.match(/<button\b([^>]*)>Exportar JSON<\/button>/);
    const matchCsv = html.match(/<button\b([^>]*)>Exportar CSV<\/button>/);

    expect(matchJson).not.toBeNull();
    expect(matchCsv).not.toBeNull();

    expect(matchJson?.[1]).toContain('type="button"');
    expect(matchJson?.[1]).toContain('aria-disabled="true"');
    expect(matchJson?.[1]).toContain('min-h-[44px]');

    expect(matchCsv?.[1]).toContain('type="button"');
    expect(matchCsv?.[1]).toContain('aria-disabled="true"');
    expect(matchCsv?.[1]).toContain('min-h-[44px]');
  });
});

describe('QA T3.7a: PaginaContas (metadata e estrutura)', () => {
  it('exporta metadata.title igual a "Contas · Meu Financeiro" e renderiza sem cores hex', () => {
    expect(metadata.title).toBe('Contas · Meu Financeiro');

    const html = renderToStaticMarkup(<PaginaContas />);
    expect(html).toContain('flex-[999_1_580px]');
    expect(html).toContain('flex-[1_1_320px]');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
