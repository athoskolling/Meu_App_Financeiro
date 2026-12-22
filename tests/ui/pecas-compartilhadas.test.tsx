import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { obterTransacoesPrevia } from '../../src/components/previa/transacoes';
import { tirarCamposVazios } from '../../src/components/transacoes/BarraFiltros';
import { BotaoIndisponivel, BotaoSecundario } from '../../src/components/ui/Botao';
import { TituloPagina } from '../../src/components/ui/TituloPagina';
import { extrairTags, obterAtributo, textoLimpo } from './html';

function arquivosTsx(pasta: string): string[] {
  return readdirSync(pasta, { recursive: true, encoding: 'utf8' })
    .filter((nome) => /\.tsx?$/.test(nome))
    .map((nome) => join(pasta, nome));
}

describe('B12: peças compartilhadas', () => {
  it('nenhum arquivo de tela cita código de tarefa entre parênteses', () => {
    const comCodigo = [...arquivosTsx('src/components'), ...arquivosTsx('src/app')].filter((a) =>
      /\((E\d|T\d+\.\d+)\)/.test(readFileSync(a, 'utf8')),
    );
    expect(comCodigo).toEqual([]);
  });

  it('o título é um h1 e repassa id e tabIndex', () => {
    const [h1] = extrairTags(
      renderToStaticMarkup(
        <TituloPagina id="t" tabIndex={-1}>
          Contas
        </TituloPagina>,
      ),
      'h1',
    );
    expect(textoLimpo(h1!.conteudo)).toBe('Contas');
    expect(obterAtributo(h1!.attrs, 'id')).toBe('t');
    expect(obterAtributo(h1!.attrs, 'tabindex')).toBe('-1');
  });

  it('o botão indisponível explica o motivo e segue alcançável pelo teclado', () => {
    const [botao] = extrairTags(
      renderToStaticMarkup(
        <BotaoIndisponivel motivo="Falta ligar o banco">Ação</BotaoIndisponivel>,
      ),
      'button',
    );
    expect(obterAtributo(botao!.attrs, 'aria-disabled')).toBe('true');
    expect(obterAtributo(botao!.attrs, 'title')).toBe('Falta ligar o banco');
    expect(obterAtributo(botao!.attrs, 'disabled')).toBeNull();
  });

  it('o botão secundário só envia formulário quando pedido', () => {
    const html = renderToStaticMarkup(
      <>
        <BotaoSecundario>A</BotaoSecundario>
        <BotaoSecundario type="submit">B</BotaoSecundario>
      </>,
    );
    expect(extrairTags(html, 'button').map((b) => obterAtributo(b.attrs, 'type'))).toEqual([
      'button',
      'submit',
    ]);
  });

  it('o filtro deixa os campos em branco fora da URL', () => {
    const dados = new FormData();
    dados.set('conta', '');
    dados.set('busca', 'uber');
    tirarCamposVazios(dados);
    expect([...dados]).toEqual([['busca', 'uber']]);
  });

  it('a busca da prévia ignora acento e maiúscula, como a fonte real', () => {
    const comAcento = obterTransacoesPrevia().linhas.find((l) => /[à-ú]/i.test(l.descricao))!;
    const semAcento = comAcento.descricao.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
    const ids = obterTransacoesPrevia({ busca: semAcento }).linhas.map((l) => l.id);
    expect(ids).toContain(comAcento.id);
  });
});
