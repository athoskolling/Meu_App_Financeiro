import { lstatSync, readdirSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Skills compartilhadas: uma pasta só, `Skills/`, para as duas equipes. O Claude Code lê
// `.claude/skills` e o Antigravity lê `.agents/skills`; as duas são links para `../Skills`.
// Se alguém trocar um link por uma pasta de cópias, este teste falha.
const PASTA = 'Skills';
const LINKS = ['.claude/skills', '.agents/skills'];

const skills = readdirSync(PASTA, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();

describe('skills compartilhadas entre Claude e Gemini', () => {
  it.each(LINKS)('%s é um link para ../Skills', (link) => {
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
    expect(readlinkSync(link)).toBe(`../${PASTA}`);
  });

  it('há pelo menos uma skill', () => {
    expect(skills.length).toBeGreaterThan(0);
  });

  it.each(skills)('%s: tem SKILL.md e FONTE.md', (skill) => {
    const arquivos = readdirSync(join(PASTA, skill));
    expect(arquivos).toContain('SKILL.md');
    expect(arquivos).toContain('FONTE.md');
  });
});
