import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { obterTransacoesPrevia } from '../../src/components/previa/transacoes';
import { tirarCamposVazios } from '../../src/components/transacoes/BarraFiltros';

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
