import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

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
});
