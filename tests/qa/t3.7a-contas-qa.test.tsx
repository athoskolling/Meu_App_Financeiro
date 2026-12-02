import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BlocoPatrimonio } from '../../src/components/contas/BlocoPatrimonio';
import { ListaContas } from '../../src/components/contas/ListaContas';
import { CardConexoes } from '../../src/components/contas/CardConexoes';
import type { EstadoSelo, PatrimonioResumoVM } from '../../src/components/contratos/ui';
import { extrairClasses, extrairTags, obterAtributo } from '../ui/html';

function criarVmPatrimonio(parcial: Partial<PatrimonioResumoVM>): PatrimonioResumoVM {
  return {
    patrimonioFormatado: 'R$ 5.000,00',
    percentualContas: 50,
    percentualCaixinhas: 50,
    descricaoBarra: 'Contas: R$ 2.500,00, 50 por cento. Caixinhas: R$ 2.500,00, 50 por cento.',
    totalContasFormatado: 'R$ 2.500,00',
    totalCaixinhasFormatado: 'R$ 2.500,00',
    ressalva: 'Ressalva sintética.',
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
    const barra = extrairTags(html, 'div').find((d) => obterAtributo(d.attrs, 'role') === 'img');

    expect(barra).toBeDefined();
    expect(obterAtributo(barra!.attrs, 'aria-label')).toBe(vm.descricaoBarra);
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
    const barra = extrairTags(html, 'div').find((d) => obterAtributo(d.attrs, 'role') === 'img');

    expect(barra).toBeDefined();
    expect(obterAtributo(barra!.attrs, 'aria-label')).toBe(vm.descricaoBarra);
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
    const barra = extrairTags(html, 'div').find((d) => obterAtributo(d.attrs, 'role') === 'img');

    expect(html).toContain('R$ 0,00');
    expect(html).not.toContain('NaN');
    expect(barra).toBeDefined();
    expect(obterAtributo(barra!.attrs, 'aria-label')).toBe(vm.descricaoBarra);
  });
});

describe('QA T3.7a: ListaContas (todos os 4 estados de SeloConferencia)', () => {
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

    expect(extrairTags(html, 'li')).toHaveLength(4);
    for (const item of estados) {
      expect(html).toContain(item.rotulo);
    }

    expect(html).toContain('border-confere');
    expect(html).toContain('bg-aviso-fundo');
    expect(html).toContain('border-dashed');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

describe('QA T3.7a: CardConexoes (vazia e distinção ativa vs expirada)', () => {
  it('exibe mensagem limpa quando não há conexões configuradas', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="0 de 5 conexões do MeuPluggy em uso."
        conexoes={[]}
        notaConexoes="Nota sintética de conexões."
      />,
    );
    const secao = extrairTags(html, 'section').find(
      (s) => obterAtributo(s.attrs, 'aria-label') === 'Conexões',
    );

    expect(secao).toBeDefined();
    expect(html).toContain('Nenhuma conexão configurada.');
    expect(html).toContain('0 de 5 conexões do MeuPluggy em uso.');
    expect(html).toContain('Nota sintética de conexões.');
    expect(extrairTags(html, 'ul')).toHaveLength(0);
    expect(extrairTags(html, 'button')).toHaveLength(0);
  });

  it('diferencia conexão ativa (text-texto-suave, sem text-aviso) de conexão expirada (text-aviso)', () => {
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
        notaConexoes="Nota sintética."
      />,
    );
    const spanAtiva = extrairTags(htmlAtiva, 'span').find(
      (s) => s.conteudo === 'Ativa, atualizada hoje 06:12',
    );

    expect(htmlAtiva).toContain('Banco Alfa');
    expect(spanAtiva).toBeDefined();
    expect(extrairClasses(spanAtiva!.attrs)).toContain('text-texto-suave');
    expect(extrairClasses(spanAtiva!.attrs)).not.toContain('text-aviso');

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
        notaConexoes="Nota sintética."
      />,
    );
    const spanExpirada = extrairTags(htmlExpirada, 'span').find(
      (s) => s.conteudo === 'Expirada, reconecte para atualizar',
    );

    expect(htmlExpirada).toContain('Banco Beta');
    expect(spanExpirada).toBeDefined();
    expect(extrairClasses(spanExpirada!.attrs)).toContain('text-aviso');
  });
});
