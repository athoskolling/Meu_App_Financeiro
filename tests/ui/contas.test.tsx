import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PaginaContas, { metadata } from '../../src/app/(app)/contas/page';
import { ListaContas } from '../../src/components/contas/ListaContas';
import { ListaCaixinhas } from '../../src/components/contas/ListaCaixinhas';
import { CardConexoes } from '../../src/components/contas/CardConexoes';
import { CardBackup } from '../../src/components/contas/CardBackup';
import { CONTAS_PREVIA } from '../../src/components/previa/contas';
import { FORMATOS_EXPORTACAO, ROTAS } from '../../src/contrato';
import {
  extrairClasses,
  extrairLinks,
  extrairTags,
  obterAtributo,
  temAtributo,
  textoLimpo,
} from './html';

describe('T3.7a: Tela Contas e patrimônio (/contas) e componentes puros', () => {
  it('1. renderiza a página Contas com fixture padrão, h1, BlocoPatrimonio e barra segmentada', async () => {
    expect(metadata.title).toBe('Contas · Meu Financeiro');

    const html = renderToStaticMarkup(await PaginaContas());
    const h1 = extrairTags(html, 'h1')[0];
    const secaoPatrimonio = extrairTags(html, 'section').find(
      (s) => obterAtributo(s.attrs, 'aria-label') === 'Patrimônio',
    );
    const barra = extrairTags(html, 'div').find((d) => obterAtributo(d.attrs, 'role') === 'img');

    expect(textoLimpo(h1?.conteudo ?? '')).toBe('Contas e patrimônio');
    expect(secaoPatrimonio).toBeDefined();
    expect(html).toContain('Patrimônio hoje');
    expect(html).toContain('R$ 8.050,40');
    expect(barra).toBeDefined();
    expect(obterAtributo(barra!.attrs, 'aria-label')).toBe(CONTAS_PREVIA.descricaoBarra);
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
    expect(extrairTags(html, 'li')).toHaveLength(4);

    for (const conta of CONTAS_PREVIA.contas) {
      expect(html).toContain(conta.nome);
      expect(html).toContain(conta.nota);
      expect(html).toContain(conta.saldoFormatado);
    }

    expect(html).toContain('Confere');
    expect(html).toContain('Verificar');

    const htmlVazio = renderToStaticMarkup(<ListaContas contas={[]} />);
    expect(htmlVazio).toContain('Nenhuma conta cadastrada.');
    expect(extrairTags(htmlVazio, 'ul')).toHaveLength(0);
  });

  it('3. ListaCaixinhas renderiza 3 caixinhas e frase explicativa', () => {
    const html = renderToStaticMarkup(<ListaCaixinhas caixinhas={CONTAS_PREVIA.caixinhas} />);

    expect(html).toContain('Caixinhas e investimentos');
    expect(html).toContain('Mover dinheiro para elas não conta como gasto.');
    expect(extrairTags(html, 'li')).toHaveLength(3);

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
    expect(extrairTags(htmlVazio, 'ul')).toHaveLength(0);
  });

  it('4. CardConexoes renderiza Conexões, botão Sincronizar agora e link Reconectar só quando expirada com href', () => {
    const html = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes={CONTAS_PREVIA.resumoConexoes}
        conexoes={CONTAS_PREVIA.conexoes}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
      />,
    );
    const secao = extrairTags(html, 'section').find(
      (s) => obterAtributo(s.attrs, 'aria-label') === 'Conexões',
    );
    const linksReconectar = extrairLinks(html).filter((l) => l.texto === 'Reconectar');
    const botaoSincronizar = extrairTags(html, 'button').find(
      (b) => textoLimpo(b.conteudo) === 'Sincronizar agora',
    );

    expect(secao).toBeDefined();
    expect(html).toContain('Conexões com os bancos');
    expect(html).toContain('2 de 5 conexões do MeuPluggy em uso.');
    expect(html).toContain('Santander');
    expect(html).toContain('Nubank');
    expect(html).toContain(CONTAS_PREVIA.notaConexoes);
    expect(linksReconectar).toHaveLength(0);
    expect(botaoSincronizar).toBeDefined();
    expect(obterAtributo(botaoSincronizar!.attrs, 'type')).toBe('submit');
    expect(extrairTags(html, 'form')).toHaveLength(1);
    expect(html).not.toContain('E3');

    const htmlExpirada = renderToStaticMarkup(
      <CardConexoes
        resumoConexoes="3 de 5 conexões do MeuPluggy em uso."
        conexoes={[
          {
            id: 'santander',
            instituicao: 'Santander',
            statusTexto: 'Ativa, atualizada hoje 06:12',
            expirada: false,
            hrefReconectar: 'https://connect.pluggy.ai/nao-deve-aparecer',
          },
          {
            id: 'nubank',
            instituicao: 'Nubank',
            statusTexto: 'Expirada, reconecte para atualizar',
            expirada: true,
            hrefReconectar: 'https://connect.pluggy.ai/reconectar-nubank',
          },
          {
            id: 'nubank-sem-href',
            instituicao: 'Outro Banco',
            statusTexto: 'Expirada, aguardando link',
            expirada: true,
          },
        ]}
        notaConexoes={CONTAS_PREVIA.notaConexoes}
      />,
    );

    expect(htmlExpirada).toContain('Expirada, reconecte para atualizar');
    expect(htmlExpirada).toContain('text-aviso');

    const linksExpirada = extrairTags(htmlExpirada, 'a').filter(
      (a) => textoLimpo(a.conteudo) === 'Reconectar',
    );
    expect(linksExpirada).toHaveLength(1);
    expect(obterAtributo(linksExpirada[0]!.attrs, 'href')).toBe(
      'https://connect.pluggy.ai/reconectar-nubank',
    );
    expect(extrairClasses(linksExpirada[0]!.attrs)).not.toContain('opacity-75');
    expect(extrairClasses(linksExpirada[0]!.attrs)).not.toContain('cursor-not-allowed');
    expect(obterAtributo(linksExpirada[0]!.attrs, 'aria-disabled')).toBeNull();
  });

  it('5. CardBackup renderiza Backup e links de download Exportar JSON e Exportar CSV pelo contrato', () => {
    const html = renderToStaticMarkup(<CardBackup mensagem={CONTAS_PREVIA.backupMensagem} />);
    const secao = extrairTags(html, 'section').find(
      (s) => obterAtributo(s.attrs, 'aria-label') === 'Backup',
    );
    const links = extrairTags(html, 'a');
    const linkJson = links.find((a) => textoLimpo(a.conteudo) === 'Exportar JSON');
    const linkCsv = links.find((a) => textoLimpo(a.conteudo) === 'Exportar CSV');

    expect(secao).toBeDefined();
    expect(html).toContain('Backup');
    expect(html).toContain('Último dump do banco: 18 set. Hora de fazer o próximo em 18 out.');
    expect(extrairTags(html, 'button')).toHaveLength(0);
    expect(html).not.toContain('T6.1');
    expect(FORMATOS_EXPORTACAO).toEqual(['json', 'csv']);

    expect(linkJson).toBeDefined();
    expect(obterAtributo(linkJson!.attrs, 'href')).toBe(`${ROTAS.exportar}?formato=json`);
    expect(temAtributo(linkJson!.attrs, 'download')).toBe(true);
    expect(extrairClasses(linkJson!.attrs)).toContain('bg-primaria');
    expect(extrairClasses(linkJson!.attrs)).toContain('text-sobre-primaria');
    expect(extrairClasses(linkJson!.attrs)).not.toContain('opacity-75');
    expect(extrairClasses(linkJson!.attrs)).not.toContain('cursor-not-allowed');

    expect(linkCsv).toBeDefined();
    expect(obterAtributo(linkCsv!.attrs, 'href')).toBe(`${ROTAS.exportar}?formato=csv`);
    expect(temAtributo(linkCsv!.attrs, 'download')).toBe(true);
    expect(extrairClasses(linkCsv!.attrs)).toContain('border-primaria');
    expect(extrairClasses(linkCsv!.attrs)).toContain('text-primaria');
    expect(extrairClasses(linkCsv!.attrs)).not.toContain('opacity-75');
    expect(extrairClasses(linkCsv!.attrs)).not.toContain('cursor-not-allowed');
  });
});
