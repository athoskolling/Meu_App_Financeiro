import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaContas, { metadata } from '../../src/app/(app)/contas/page';
import { ListaContas } from '../../src/components/contas/ListaContas';
import { ListaCaixinhas } from '../../src/components/contas/ListaCaixinhas';
import { CardConexoes } from '../../src/components/contas/CardConexoes';
import { CardBackup } from '../../src/components/contas/CardBackup';
import { CONTAS_PREVIA } from '../../src/components/previa/contas';

describe('T3.7a: Tela Contas e patrimônio (/contas) e componentes puros', () => {
  it('1. renderiza a página Contas com fixture padrão, h1, BlocoPatrimonio e barra segmentada', () => {
    expect(metadata.title).toBe('Contas · Meu Financeiro');

    const html = renderToStaticMarkup(<PaginaContas />);

    expect(html).toMatch(/<h1\b[^>]*>Contas e patrimônio<\/h1>/);
    expect(html).toMatch(/<section\b[^>]*aria-label="Patrimônio"[^>]*>/);
    expect(html).toContain('Patrimônio hoje');
    expect(html).toContain('R$ 8.050,40');
    expect(html).toContain('role="img"');
    expect(html).toContain(`aria-label="${CONTAS_PREVIA.descricaoBarra}"`);
    expect(html).toContain('width:41%');
    expect(html).toContain('width:59%');
    expect(html).toContain('bg-primaria');
    expect(html).toContain('bg-primaria-suave');
    expect(html).toContain('Contas, R$ 3.300,40');
    expect(html).toContain('Caixinhas, R$ 4.750,00');
    expect(html).toContain(CONTAS_PREVIA.ressalva);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('2. ListaContas renderiza as 4 contas da fixture com selos Confere e Verificar', () => {
    const html = renderToStaticMarkup(<ListaContas contas={CONTAS_PREVIA.contas} />);

    expect(html).toContain('Contas');
    const itens = html.match(/<li\b/g) ?? [];
    expect(itens).toHaveLength(4);

    for (const conta of CONTAS_PREVIA.contas) {
      expect(html).toContain(conta.nome);
      expect(html).toContain(conta.nota);
      expect(html).toContain(conta.saldoFormatado);
    }

    expect(html).toContain('Confere');
    expect(html).toContain('Verificar');

    const htmlVazio = renderToStaticMarkup(<ListaContas contas={[]} />);
    expect(htmlVazio).toContain('Nenhuma conta cadastrada.');
  });

  it('3. ListaCaixinhas renderiza 3 caixinhas e frase explicativa', () => {
    const html = renderToStaticMarkup(<ListaCaixinhas caixinhas={CONTAS_PREVIA.caixinhas} />);

    expect(html).toContain('Caixinhas e investimentos');
    expect(html).toContain('Mover dinheiro para elas não conta como gasto.');
    const itens = html.match(/<li\b/g) ?? [];
    expect(itens).toHaveLength(3);

    for (const caixinha of CONTAS_PREVIA.caixinhas) {
      expect(html).toContain(caixinha.nome);
      expect(html).toContain(caixinha.detalhe);
      expect(html).toContain(caixinha.valorFormatado);
    }

    expect(html).toContain(
      'Alguma caixinha não apareceu? Ela ainda não é enviada pela conexão. Os saldos continuam certos nas contas.',
    );

    const htmlVazio = renderToStaticMarkup(<ListaCaixinhas caixinhas={[]} />);
    expect(htmlVazio).toContain('Nenhuma caixinha cadastrada.');
  });

  it('4. CardConexoes renderiza Conexões, Santander, Nubank, botões Reconectar e estado expirado', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes={CONTAS_PREVIA.resumoConexoes}
        conexoes={CONTAS_PREVIA.conexoes}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
      />,
    );

    expect(html).toMatch(/<section\b[^>]*aria-label="Conexões"[^>]*>/);
    expect(html).toContain('Conexões com os bancos');
    expect(html).toContain('2 de 5 conexões do MeuPluggy em uso.');
    expect(html).toContain('Santander');
    expect(html).toContain('Nubank');
    expect(html).toContain(CONTAS_PREVIA.notaConexoes);

    const botoesReconectar = html.match(/<button\b[^>]*>Reconectar<\/button>/g) ?? [];
    expect(botoesReconectar).toHaveLength(2);
    expect(html).toContain('min-h-[44px]');

    const htmlExpirada = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="2 de 5 conexões do MeuPluggy em uso."
        conexoes={[
          {
            id: 'santander',
            instituicao: 'Santander',
            statusTexto: 'Ativa, atualizada hoje 06:12',
            expirada: false,
          },
          {
            id: 'nubank',
            instituicao: 'Nubank',
            statusTexto: 'Expirada, reconecte para atualizar',
            expirada: true,
          },
        ]}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
      />,
    );

    expect(htmlExpirada).toContain('Expirada, reconecte para atualizar');
    expect(htmlExpirada).toContain('text-aviso');
  });

  it('5. CardBackup renderiza Backup e botões Exportar JSON e Exportar CSV', () => {
    const html = renderToStaticMarkup(<CardBackup mensagem={CONTAS_PREVIA.backupMensagem} />);

    expect(html).toMatch(/<section\b[^>]*aria-label="Backup"[^>]*>/);
    expect(html).toContain('Backup');
    expect(html).toContain('Último dump do banco: 18 set. Hora de fazer o próximo em 18 out.');
    expect(html).toMatch(/<button\b[^>]*type="button"[^>]*>Exportar JSON<\/button>/);
    expect(html).toMatch(/<button\b[^>]*type="button"[^>]*>Exportar CSV<\/button>/);
    expect(html).toContain('bg-primaria');
    expect(html).toContain('text-sobre-primaria');
    expect(html).toContain('border-primaria');
    expect(html).toContain('text-primaria');
    expect(html).toContain('min-h-[44px]');
  });
});
