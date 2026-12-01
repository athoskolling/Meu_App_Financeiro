import { describe, expect, it } from 'vitest';
import { modoDaFonte, obterFonte } from '../../src/composicao/fonte';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { ErroNaoImplementado, criarFonteReal } from '../../src/infrastructure/fonte-real';
import type { FonteDeDados } from '../../src/contrato';
import { LIMITES_UPLOAD, ROTAS } from '../../src/contrato';

// ADR-0031: as duas fontes cumprem o mesmo contrato e a composição escolhe pela FONTE_DADOS.

const METODOS = [
  'cabecalho',
  'painel',
  'transacoes',
  'contas',
  'formularioLancamento',
  'enviarPrint',
  'revisarPrint',
  'criarLancamento',
  'recategorizar',
  'excluirTransacao',
  'receberPrint',
  'editarLinhaImportada',
  'adicionarLinhaImportada',
  'descartarLinhaImportada',
  'confirmarImportacao',
  'sincronizarAgora',
  'exportar',
] as const satisfies readonly Exclude<keyof FonteDeDados, 'modo'>[];

describe('composição da fonte de dados', () => {
  it.each([
    [undefined, 'previa'],
    ['', 'previa'],
    ['previa', 'previa'],
    ['qualquer', 'previa'],
    ['real', 'real'],
    [' real ', 'real'],
  ] as const)('FONTE_DADOS=%j → %s', (valor, modo) => {
    expect(modoDaFonte(valor)).toBe(modo);
  });

  it('sem FONTE_DADOS, usa a prévia', async () => {
    expect((await obterFonte(undefined)).modo).toBe('previa');
  });

  it('com FONTE_DADOS=real, usa a fonte real', async () => {
    expect((await obterFonte('real')).modo).toBe('real');
  });
});

describe.each([
  ['prévia', fontePrevia],
  ['real', criarFonteReal()],
])('fonte %s', (_nome, fonte) => {
  it.each(METODOS)('implementa %s', (metodo) => {
    expect(typeof fonte[metodo]).toBe('function');
  });
});

describe('fonte de prévia', () => {
  it('entrega os ViewModels das telas', async () => {
    expect((await fontePrevia.painel()).mesTitulo).toBeTruthy();
    expect((await fontePrevia.transacoes({})).linhas.length).toBeGreaterThan(0);
    expect((await fontePrevia.contas()).contas.length).toBeGreaterThan(0);
    expect((await fontePrevia.revisarPrint({ demo: 'confere' })).estado).toBe('confere');
    expect((await fontePrevia.formularioLancamento()).contas.length).toBeGreaterThan(0);
    expect((await fontePrevia.cabecalho()).emPrevia).toBe(true);
  });

  it('nenhuma ação grava: todas avisam que é prévia', async () => {
    const r = await fontePrevia.criarLancamento({
      contaId: 'Santander',
      data: '2026-10-28',
      descricao: 'Teste',
      valor: '10,00',
      sentido: 'saida',
    });
    expect(r).toMatchObject({ ok: true, mensagem: 'Prévia: nada foi gravado.' });
  });

  it('exporta JSON e CSV fictícios', async () => {
    expect((await fontePrevia.exportar('json')).tipoConteudo).toBe('application/json');
    expect((await fontePrevia.exportar('csv')).nomeArquivo).toMatch(/\.csv$/);
  });
});

describe('fonte real (esqueleto até as issues da Parte A)', () => {
  it('cada método ainda não implementado diz qual issue o implementa', async () => {
    await expect(criarFonteReal().painel()).rejects.toThrow(ErroNaoImplementado);
    await expect(criarFonteReal().painel()).rejects.toThrow(/issue A25/);
  });
});

describe('rotas e limites do contrato', () => {
  it('rotas de API ficam em /api/', () => {
    for (const rota of Object.values(ROTAS)) expect(rota.startsWith('/api/')).toBe(true);
  });

  it('upload abaixo do limite da Vercel (4,5 MB)', () => {
    expect(LIMITES_UPLOAD.bytesMaximo).toBeLessThanOrEqual(4_500_000);
  });
});
