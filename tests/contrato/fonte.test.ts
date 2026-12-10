import { describe, expect, it } from 'vitest';
import { modoDaFonte, obterFonte } from '../../src/composicao/fonte';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { ErroNaoImplementado, criarFonteReal } from '../../src/infrastructure/fonte-real';

// ADR-0031: as duas fontes cumprem o mesmo contrato (o TypeScript confere os métodos)
// e a composição escolhe pela FONTE_DADOS.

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

describe('fonte de prévia', () => {
  it('entrega os ViewModels das telas', async () => {
    expect((await fontePrevia.painel()).mesTitulo).toBeTruthy();
    expect((await fontePrevia.transacoes({})).linhas.length).toBeGreaterThan(0);
    expect((await fontePrevia.contas()).contas.length).toBeGreaterThan(0);
    expect((await fontePrevia.revisarPrint({ importId: 'confere' })).estado).toBe('confere');
    expect((await fontePrevia.formularioLancamento()).contas.length).toBeGreaterThan(0);
    expect((await fontePrevia.cabecalho()).rotuloStatus).toBeTruthy();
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
  it('método ainda não implementado lança ErroNaoImplementado', async () => {
    await expect(criarFonteReal().painel()).rejects.toThrow(ErroNaoImplementado);
  });
});
