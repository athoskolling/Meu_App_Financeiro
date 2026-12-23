import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Varredura única (B13, issue #206): nenhuma cor hexadecimal literal em componentes e páginas.
// As cores ficam como tokens em src/app/globals.css (fora da varredura, que lê só .ts e .tsx).
// Cores vêm de classes semânticas (bg-primaria, text-aviso...), nunca de #rrggbb escrito à mão.

const PASTAS = ['src/components', 'src/app'];

// Cor literal: `#` seguido de 3, 4, 6 ou 8 dígitos hexadecimais, num trecho de código, de atributo
// ou de classe arbitrária do Tailwind (aspas, espaço, parêntese, dois-pontos, vírgula, chave,
// colchete, sublinhado ou igual antes). Assim `#278` colado a uma letra não conta, e as linhas
// de comentário são ignoradas.
const COR_HEXADECIMAL = /(?<=['"`\s(:,{[_=])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/;

function arquivosDeCodigo(pasta: string): string[] {
  return readdirSync(pasta, { recursive: true, encoding: 'utf8' })
    .filter((nome) => /\.tsx?$/.test(nome))
    .map((nome) => join(pasta, nome));
}

function linhasComCorLiteral(arquivo: string): string[] {
  return readFileSync(arquivo, 'utf8')
    .split('\n')
    .filter((linha) => !/^\s*(\/\/|\/\*|\*)/.test(linha))
    .filter((linha) => COR_HEXADECIMAL.test(linha))
    .map((linha) => linha.trim());
}

describe('B7/B12: sem cor hexadecimal em componentes e páginas (varredura única)', () => {
  it('nenhum arquivo .ts ou .tsx de src/components e src/app escreve cor #rrggbb à mão', () => {
    const achados = PASTAS.flatMap((pasta) => arquivosDeCodigo(pasta)).flatMap((arquivo) =>
      linhasComCorLiteral(arquivo).map((linha) => `${arquivo}: ${linha}`),
    );

    expect(achados).toEqual([]);
  });

  it('o padrão pega cor literal em estilo ou atributo e não pega classe semântica', () => {
    expect(COR_HEXADECIMAL.test("style={{ color: '#1a2b3c' }}")).toBe(true);
    expect(COR_HEXADECIMAL.test('fill="#fff"')).toBe(true);
    expect(COR_HEXADECIMAL.test('className="bg-[#ff0000]"')).toBe(true);
    expect(COR_HEXADECIMAL.test('className="bg-[#fff]"')).toBe(true);
    expect(COR_HEXADECIMAL.test('className="text-[#abcd]"')).toBe(true);
    expect(COR_HEXADECIMAL.test('className="shadow-[0_0_0_#000]"')).toBe(true);
    expect(COR_HEXADECIMAL.test('fill=#123456')).toBe(true);
    expect(COR_HEXADECIMAL.test('className="bg-primaria text-texto"')).toBe(false);
  });
});
