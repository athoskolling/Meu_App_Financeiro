import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SeloConferencia } from '../../src/components/ui/SeloConferencia';
import { FaixaPrevia } from '../../src/components/ui/FaixaPrevia';
import { Logo } from '../../src/components/Logo';
import { Cabecalho } from '../../src/components/Cabecalho';
import { extrairLinks, extrairTags, obterAtributo, textoLimpo } from './html';

describe('SeloConferencia (selo de conferência, manter aqui: único teste do selo)', () => {
  it.each([
    { estado: 'confere' as const, texto: 'Confere' },
    { estado: 'verificar' as const, texto: 'Verificar' },
    { estado: 'nao_confere' as const, texto: 'Não confere' },
    { estado: 'aguardando' as const, texto: 'Aguardando' },
  ])(
    'estado "$estado" mostra o texto "$texto" num <span>, sem depender de classe',
    ({ estado, texto }) => {
      const html = renderToStaticMarkup(<SeloConferencia estado={estado} />);
      const span = extrairTags(html, 'span')[0];

      expect(span).toBeDefined();
      expect(textoLimpo(span!.conteudo)).toBe(texto);
      expect(obterAtributo(span!.attrs, 'data-estado')).toBe(estado);
    },
  );

  it('os quatro estados têm textos distintos, então a tela consegue dizer qual é qual', () => {
    const textos = (['confere', 'verificar', 'nao_confere', 'aguardando'] as const).map((estado) =>
      textoLimpo(renderToStaticMarkup(<SeloConferencia estado={estado} />)),
    );

    expect(new Set(textos).size).toBe(4);
  });
});

describe('FaixaPrevia', () => {
  it('renderiza role="status" com texto padrão de prévia fictícia', () => {
    const html = renderToStaticMarkup(<FaixaPrevia />);
    const status = extrairTags(html, 'div').find(
      (div) => obterAtributo(div.attrs, 'role') === 'status',
    );

    expect(status).toBeDefined();
    expect(html).toContain(
      'Prévia visual com dados fictícios. As regras financeiras e conexões reais entram nas próximas etapas.',
    );
  });
});

describe('Logo', () => {
  it('renderiza SVG decorativo com aria-hidden="true" e só o texto "Meu Financeiro"', () => {
    const html = renderToStaticMarkup(<Logo />);
    const svgs = extrairTags(html, 'svg');

    expect(svgs).toHaveLength(1);
    expect(obterAtributo(svgs[0]!.attrs, 'aria-hidden')).toBe('true');
    expect(textoLimpo(html)).toBe('Meu Financeiro');
  });
});

describe('Cabecalho', () => {
  it('mantém link para "/" sem bloco de sincronização quando statusSincronizacao não é passado', () => {
    const html = renderToStaticMarkup(<Cabecalho />);
    const linkHome = extrairLinks(html).find((link) => link.href === '/');

    expect(linkHome?.texto).toBe('Meu Financeiro');
    expect(extrairTags(html, 'button').map((b) => b.conteudo.trim())).toEqual(['Sair']);
    expect(html).not.toContain('Sincronizar');
    expect(html).not.toContain('Sincronizado');
  });

  it('exibe status de sincronização e botão desabilitado semanticamente em prévia', () => {
    const html = renderToStaticMarkup(
      <Cabecalho statusSincronizacao="Sincronizado hoje, 06:12" emPrevia />,
    );
    const botao = extrairTags(html, 'button').find(
      (btn) => textoLimpo(btn.conteudo) === 'Sincronizar agora',
    );

    expect(html).toContain('Sincronizado hoje, 06:12');
    expect(botao).toBeDefined();
    expect(obterAtributo(botao!.attrs, 'type')).toBe('button');
    expect(obterAtributo(botao!.attrs, 'aria-disabled')).toBe('true');
    expect(obterAtributo(botao!.attrs, 'title')).toBe(
      'Disponível quando a conexão com o banco estiver pronta',
    );
  });

  it('não define aria-disabled="true" quando emPrevia é falso', () => {
    const html = renderToStaticMarkup(<Cabecalho statusSincronizacao="Sincronizado hoje, 07:00" />);
    const botao = extrairTags(html, 'button').find(
      (btn) => textoLimpo(btn.conteudo) === 'Sincronizar agora',
    );

    expect(html).toContain('Sincronizado hoje, 07:00');
    expect(botao).toBeDefined();
    expect(obterAtributo(botao!.attrs, 'aria-disabled')).toBeNull();
  });
});
