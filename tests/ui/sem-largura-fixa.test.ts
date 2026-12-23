// A tela precisa caber em 360 px (B8): nenhum componente pode fixar largura igual ou maior que
// isso. É uma varredura de proibição, como a de cor hexadecimal; `min-w-` (tabelas que rolam de
// lado) e `max-w-` não contam.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const LARGURA_FIXA = /(?<![-\w])w-\[(3[6-9]\d|[4-9]\d\d|\d{4,})px\]/;

describe('largura fixa maior que a tela do celular', () => {
  it('a expressão pega w- e ignora min-w- e max-w-', () => {
    expect(LARGURA_FIXA.test('flex w-[400px]')).toBe(true);
    expect(LARGURA_FIXA.test('sm:w-[640px]')).toBe(true);
    expect(LARGURA_FIXA.test('max-w-[460px] min-w-[640px] w-[132px]')).toBe(false);
  });

  it('nenhum arquivo de src/app e src/components fixa largura de 360 px ou mais', () => {
    const arquivos = ['src/app', 'src/components'].flatMap((pasta) =>
      readdirSync(pasta, { recursive: true, encoding: 'utf8' })
        .filter((nome) => /\.tsx?$/.test(nome))
        .map((nome) => join(pasta, nome)),
    );

    expect(arquivos.length).toBeGreaterThan(20);
    expect(arquivos.filter((a) => LARGURA_FIXA.test(readFileSync(a, 'utf8')))).toEqual([]);
  });
});
