import { describe, expect, it, vi } from 'vitest';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { RepositorioLancamentos } from '../../src/application/lancamento-manual';
import { criarRepositorioLancamentos } from '../../src/infrastructure/database/repositorio-lancamentos';
import { criarFonteReal } from '../../src/infrastructure/fonte-real';

const DONO_ID = '44444444-4444-4444-8444-444444444444';

/** Banco falso: só o encadeamento usado para resolver o dono. */
function bancoFalso(opcoes: { falhasNoSelect?: number; semLinha?: boolean } = {}) {
  const chamadas = { insert: 0, select: 0, onConflict: 0, emails: [] as string[] };
  let falhas = opcoes.falhasNoSelect ?? 0;
  const db = {
    insert: () => {
      chamadas.insert++;
      return {
        values: (v: { email: string }) => {
          chamadas.emails.push(v.email);
          return {
            onConflictDoNothing: () => {
              chamadas.onConflict++;
              return Promise.resolve();
            },
          };
        },
      };
    },
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => {
            chamadas.select++;
            if (falhas > 0) {
              falhas--;
              return Promise.reject(new Error('banco indisponível'));
            }
            return Promise.resolve(opcoes.semLinha ? [] : [{ id: DONO_ID }]);
          },
        }),
        // listarContas: where() sem limit/orderBy encadeado não é usado aqui.
      }),
    }),
  };
  return { db: db as unknown as PostgresJsDatabase, chamadas };
}

// Para listarContas precisamos de where().orderBy(); montamos uma variante.
function bancoComListagem() {
  const base = bancoFalso();
  const select = () => ({
    from: () => ({
      where: () => ({
        limit: () => {
          base.chamadas.select++;
          return Promise.resolve([{ id: DONO_ID }]);
        },
        orderBy: () => Promise.resolve([{ id: 'c1', nome: 'Conta' }]),
      }),
    }),
  });
  const db = { ...(base.db as unknown as object), select } as unknown as PostgresJsDatabase;
  return { db, chamadas: base.chamadas };
}

describe('repositório: dono em banco novo', () => {
  it('insere o dono (e-mail em minúsculas, onConflictDoNothing) e lê o id uma vez só', async () => {
    const { db, chamadas } = bancoComListagem();
    const repo = criarRepositorioLancamentos(db, 'Dono@Exemplo.COM');
    await repo.listarContas();
    await repo.listarContas();
    expect(chamadas.emails).toEqual(['dono@exemplo.com']);
    expect(chamadas.onConflict).toBe(1);
    expect(chamadas.select).toBe(1);
  });

  it('falha transitória não fica em cache: a chamada seguinte tenta de novo', async () => {
    const { db, chamadas } = bancoFalso({ falhasNoSelect: 1 });
    const repo = criarRepositorioLancamentos(db, 'dono@exemplo.com');
    await expect(repo.listarContas()).rejects.toThrow('banco indisponível');
    // A segunda chamada refaz o insert e o select (e só depois falha na listagem do falso).
    await expect(repo.listarContas()).rejects.toThrow();
    expect(chamadas.insert).toBe(2);
    expect(chamadas.select).toBe(2);
  });

  it('dono ausente após o insert vira erro e também não fica em cache', async () => {
    const { db, chamadas } = bancoFalso({ semLinha: true });
    const repo = criarRepositorioLancamentos(db, 'dono@exemplo.com');
    await expect(repo.listarContas()).rejects.toThrow();
    await expect(repo.listarContas()).rejects.toThrow();
    expect(chamadas.insert).toBe(2);
  });
});

describe('fonte real: falha de infraestrutura', () => {
  const entrada = {
    contaId: '11111111-1111-4111-8111-111111111111',
    data: '2026-12-07',
    descricao: 'Padaria secreta',
    valor: '99,90',
    sentido: 'saida' as const,
  };
  const repoQuebrado = (): RepositorioLancamentos => {
    const erro = () => Promise.reject(Object.assign(new Error('senha=xyz'), { code: 'ECONN' }));
    return {
      listarContas: erro,
      listarCategorias: erro,
      ultimosLancamentos: erro,
      contarPorBaseKey: erro,
      inserir: erro,
    };
  };

  it('criarLancamento devolve ok:false genérico e loga sem dados', async () => {
    const espiao = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const fonte = criarFonteReal({ repositorio: repoQuebrado });
      const r = await fonte.criarLancamento(entrada);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.mensagem).toMatch(/Não foi possível salvar/);
      const saida = espiao.mock.calls.map((c) => String(c[0])).join('\n');
      expect(saida).toContain('criar_lancamento_falhou');
      expect(saida).toContain('ECONN');
      for (const proibido of ['senha=xyz', 'Padaria', '99,90', '11111111']) {
        expect(saida).not.toContain(proibido);
      }
    } finally {
      espiao.mockRestore();
    }
  });

  it('formularioLancamento registra a falha sem dados e propaga', async () => {
    const espiao = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const fonte = criarFonteReal({ repositorio: repoQuebrado });
      await expect(fonte.formularioLancamento()).rejects.toThrow();
      const saida = espiao.mock.calls.map((c) => String(c[0])).join('\n');
      expect(saida).toContain('formulario_lancamento_falhou');
      expect(saida).not.toContain('senha=xyz');
    } finally {
      espiao.mockRestore();
    }
  });
});
