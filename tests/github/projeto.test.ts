import { describe, expect, it } from 'vitest';
import {
  entraNoQuadro,
  statusDesejado,
  valoresDosRotulos,
  type Issue,
} from '../../tools/github/projeto';

function issue(parcial: Partial<Omit<Issue, 'labels'>> & { labels?: string[] }): Issue {
  return {
    number: 1,
    url: 'https://github.com/exemplo/repo/issues/1',
    state: 'OPEN',
    milestone: null,
    ...parcial,
    labels: (parcial.labels ?? []).map((name) => ({ name })),
  };
}

const STATUS_PADRAO = ['Todo', 'In Progress', 'Done'];

describe('quadro do GitHub Projects', () => {
  it('entram as abertas e as fechadas dos gates atuais', () => {
    expect(entraNoQuadro(issue({ state: 'OPEN' }))).toBe(true);
    expect(
      entraNoQuadro(issue({ state: 'CLOSED', milestone: { title: 'A1 — Banco, acesso' } })),
    ).toBe(true);
    expect(
      entraNoQuadro(issue({ state: 'CLOSED', milestone: { title: 'V — Integração e v1.0' } })),
    ).toBe(true);
    expect(entraNoQuadro(issue({ state: 'CLOSED', milestone: { title: 'Base — fundação' } }))).toBe(
      true,
    );
  });

  it('ficam de fora as fechadas antigas, as sem milestone e as substituídas', () => {
    expect(
      entraNoQuadro(issue({ state: 'CLOSED', milestone: { title: 'G3 — Esqueleto (v0.3)' } })),
    ).toBe(false);
    expect(entraNoQuadro(issue({ state: 'CLOSED' }))).toBe(false);
    expect(entraNoQuadro(issue({ state: 'OPEN', labels: ['substituida'] }))).toBe(false);
  });

  it('Parte e Equipe saem dos rótulos', () => {
    expect(valoresDosRotulos(issue({ labels: ['parte:A', 'equipe:gemini'] }))).toEqual({
      Parte: 'A — Motor',
      Equipe: 'Gemini',
    });
    expect(valoresDosRotulos(issue({ labels: ['parte:V', 'equipe:dono'] }))).toEqual({
      Parte: 'V — Integração',
      Equipe: 'Dono',
    });
    expect(valoresDosRotulos(issue({ labels: ['bug'] }))).toEqual({
      Parte: undefined,
      Equipe: undefined,
    });
  });

  it('fechada vai para Feito; aberta nova vai para A fazer', () => {
    expect(statusDesejado(issue({ state: 'CLOSED' }), 'Todo', STATUS_PADRAO)).toBe('Done');
    expect(statusDesejado(issue({ state: 'OPEN' }), undefined, STATUS_PADRAO)).toBe('Todo');
  });

  it('não mexe em cartão aberto já movido nem em fechado já em Feito', () => {
    expect(statusDesejado(issue({ state: 'OPEN' }), 'In Progress', STATUS_PADRAO)).toBeUndefined();
    expect(statusDesejado(issue({ state: 'CLOSED' }), 'Done', STATUS_PADRAO)).toBeUndefined();
  });

  it('aceita as colunas já traduzidas', () => {
    const pt = ['A fazer', 'Em andamento', 'Em revisão', 'Feito'];
    expect(statusDesejado(issue({ state: 'CLOSED' }), 'Em revisão', pt)).toBe('Feito');
    expect(statusDesejado(issue({ state: 'OPEN' }), undefined, pt)).toBe('A fazer');
  });
});
