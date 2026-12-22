import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SeloConferencia } from '../../src/components/ui/SeloConferencia';
import { FaixaPrevia } from '../../src/components/ui/FaixaPrevia';
import { Logo } from '../../src/components/Logo';
import { Cabecalho } from '../../src/components/Cabecalho';
import { extrairClasses, extrairLinks, extrairTags, obterAtributo, textoLimpo } from './html';

describe('SeloConferencia', () => {
  it.each([
    {
      estado: 'confere' as const,
      texto: 'Confere',
      classesEsperadas: ['border-confere', 'text-confere'],
      deveRotacionar: true,
    },
    {
      estado: 'verificar' as const,
      texto: 'Verificar',
      classesEsperadas: ['border-aviso', 'bg-aviso-fundo', 'text-aviso'],
      deveRotacionar: true,
    },
    {
      estado: 'nao_confere' as const,
      texto: 'Não confere',
      classesEsperadas: ['border-aviso', 'text-aviso'],
      deveRotacionar: true,
    },
    {
      estado: 'aguardando' as const,
      texto: 'Aguardando',
      classesEsperadas: ['border-dashed', 'border-texto-suave', 'text-texto-medio'],
      deveRotacionar: false,
    },
  ])(
    'renderiza estado "$estado" com texto exato "$texto", tokens semânticos e sem hex',
    ({ estado, texto, classesEsperadas, deveRotacionar }) => {
      const html = renderToStaticMarkup(<SeloConferencia estado={estado} />);
      const span = extrairTags(html, 'span')[0];

      expect(span).toBeDefined();
      expect(textoLimpo(html)).toBe(texto);
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);

      const classes = extrairClasses(span!.attrs);
      for (const classe of classesEsperadas) {
        expect(classes).toContain(classe);
      }

      if (deveRotacionar) {
        expect(classes).toContain('-rotate-3');
        expect(classes).not.toContain('border-dashed');
      } else {
        expect(classes).not.toContain('-rotate-3');
        expect(classes).toContain('border-dashed');
      }
    },
  );
});

describe('FaixaPrevia', () => {
  it('renderiza role="status" com texto padrão de prévia fictícia e sem hex', () => {
    const html = renderToStaticMarkup(<FaixaPrevia />);
    const status = extrairTags(html, 'div').find(
      (div) => obterAtributo(div.attrs, 'role') === 'status',
    );

    expect(status).toBeDefined();
    expect(html).toContain(
      'Prévia visual com dados fictícios. As regras financeiras e conexões reais entram nas próximas etapas.',
    );
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});

describe('Logo', () => {
  it('renderiza SVG decorativo com aria-hidden="true" e texto "Meu Financeiro"', () => {
    const html = renderToStaticMarkup(<Logo />);
    const svgs = extrairTags(html, 'svg');

    expect(svgs).toHaveLength(1);
    expect(obterAtributo(svgs[0]!.attrs, 'aria-hidden')).toBe('true');
    expect(html).toContain('Meu Financeiro');
  });
});

describe('Cabecalho', () => {
  it('mantém link para "/" sem bloco de sincronização quando statusSincronizacao não é passado', () => {
    const html = renderToStaticMarkup(<Cabecalho />);
    const linkHome = extrairLinks(html).find((link) => link.href === '/');

    expect(linkHome?.texto).toContain('Meu Financeiro');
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

    expect(html).toContain('Meu Financeiro');
    expect(html).toContain('Sincronizado hoje, 06:12');
    expect(botao).toBeDefined();
    expect(obterAtributo(botao!.attrs, 'type')).toBe('button');
    expect(obterAtributo(botao!.attrs, 'aria-disabled')).toBe('true');
    expect(obterAtributo(botao!.attrs, 'title')).toBe(
      'Disponível quando o app estiver ligado aos seus bancos',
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
