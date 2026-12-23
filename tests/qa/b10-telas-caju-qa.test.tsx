// QA B10 (ADR-0031): verificação independente das telas Enviar print (B8, B15) e Revisar print
// (B9, B16) contra a fonte de prévia. Renderização em string (sem jsdom). A lógica de
// envio-print.ts fica em tests/ui/envio-print.test.ts.
// A verificação de navegador (Chromium, 1280 px e 360 px, upload real, screenshots) fica fora do
// repositório e está descrita no relatório da issue #184.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TelaRevisarPrint } from '../../src/components/importar/TelaRevisarPrint';
import type {
  AcoesRevisao,
  EstadoPreviaTela,
} from '../../src/components/importar/TelaRevisarPrint';
import { obterEstadosPreviaRevisao } from '../../src/components/previa/importar';
import {
  CONFERENCIA_PRINT_DADOS,
  CONTAS_DADOS_PREVIA,
  LANCAMENTO_PADARIA_PREVIA,
  LANCAMENTO_RESTAURANTE_PREVIA,
  PRINT_CAJU_DADOS_PREVIA,
} from '../../src/components/previa/dados';
import { ROTAS } from '../../src/contrato';
import { extrairTags, obterAtributo, textoLimpo } from '../ui/html';
import { revisaoSintetica } from '../ui/vm-sinteticos';

const RAIZ = process.cwd();

/** Ações falsas para a tela de revisão: nenhuma grava nada. */
const respostaOk = () => Promise.resolve({ ok: true as const });
const ACOES_FALSAS: AcoesRevisao = {
  editarLinha: respostaOk,
  adicionarLinha: respostaOk,
  descartarLinha: respostaOk,
  descartarLinhas: respostaOk,
  confirmar: respostaOk,
};

// ---------------------------------------------------------------------------------------------
// Critério 2: saldo divergente bloqueia a confirmação
// ---------------------------------------------------------------------------------------------

describe('B10 QA critério 2: saldo divergente bloqueia a confirmação', () => {
  const novasDaPrevia = [
    LANCAMENTO_PADARIA_PREVIA.valorCentavos,
    LANCAMENTO_RESTAURANTE_PREVIA.valorCentavos,
    ...PRINT_CAJU_DADOS_PREVIA.linhasNovasExtra.map((l) => l.valorCentavos),
  ];
  const totalNovas = novasDaPrevia.reduce((s, v) => s + Math.abs(v), 0);
  const saldoAnterior = CONTAS_DADOS_PREVIA.caju.saldoSetembroCentavos;
  const saldoDoPrint = CONTAS_DADOS_PREVIA.caju.saldoCentavos;

  it('dados da prévia fecham a conta: saldo anterior - novas = saldo do print (cenário confere)', () => {
    expect(totalNovas).toBe(CONFERENCIA_PRINT_DADOS.totalNovasCentavos);
    expect(saldoAnterior - totalNovas).toBe(saldoDoPrint);
    expect(CONFERENCIA_PRINT_DADOS.saldoConfereCentavos).toBe(saldoDoPrint);
  });

  it('dados da prévia: no cenário erro (valor digitado 30,50 em vez de 31,50) a conta diverge pela diferença declarada', () => {
    const valorCorreto = -LANCAMENTO_RESTAURANTE_PREVIA.valorCentavos; // 3150 = 31,50
    const valorDigitadoErrado = PRINT_CAJU_DADOS_PREVIA.valorDestaqueErroCentavos; // 3050 = 30,50
    expect(valorDigitadoErrado).toBe(3050);
    const diferencaNasLinhas = valorCorreto - valorDigitadoErrado; // 100
    const totalComErro = totalNovas - diferencaNasLinhas;
    expect(saldoAnterior - totalComErro).toBe(CONFERENCIA_PRINT_DADOS.saldoErroCentavos);
    expect(CONFERENCIA_PRINT_DADOS.saldoErroCentavos - saldoDoPrint).toBe(
      CONFERENCIA_PRINT_DADOS.diferencaErroCentavos,
    );
    expect(CONFERENCIA_PRINT_DADOS.diferencaErroCentavos).toBe(diferencaNasLinhas);
  });

  it('a prévia de revisão tem os quatro cenários com o rótulo esperado', () => {
    const rotulos = obterEstadosPreviaRevisao('erro').map((o: EstadoPreviaTela) => [
      o.rotulo,
      o.ativo,
    ]);
    expect(rotulos).toEqual([
      ['Aguardando', false],
      ['Saldo diverge', true],
      ['Saldo confere', false],
      ['Confirmado', false],
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// Critério 3 (estrutural): layout em 360 px e foco
// ---------------------------------------------------------------------------------------------

describe('B10 QA critério 3: layout em 360 px', () => {
  // [BUG B10-1] A 360 px a página alargava: os textos só para leitor de tela dos botões são
  // `position: absolute` e escapavam da rolagem da tabela. `data-rolagem="lateral-contida"` marca o
  // wrapper que rola de lado e contém os filhos absolutos.
  it('[BUG B10-1] a tabela rola de lado dentro de um wrapper que contém os filhos absolutos', () => {
    const html = renderToStaticMarkup(
      <TelaRevisarPrint vm={revisaoSintetica('erro')} acoes={ACOES_FALSAS} />,
    );
    const wrappers = extrairTags(html, 'div').filter(
      (d) => obterAtributo(d.attrs, 'data-rolagem') === 'lateral-contida',
    );
    expect(wrappers).toHaveLength(1);
    expect(extrairTags(wrappers[0]!.conteudo, 'table')).toHaveLength(1);
  });

  it('os botões "Descartar" e "Salvar" da tabela têm texto só para leitor de tela', () => {
    const vm = revisaoSintetica('erro');
    const html = renderToStaticMarkup(<TelaRevisarPrint vm={vm} acoes={ACOES_FALSAS} />);
    const ocultos = extrairTags(html, 'button').flatMap((b) =>
      extrairTags(b.conteudo, 'span')
        .filter((s) => obterAtributo(s.attrs, 'data-leitor') === 'apenas')
        .map((s) => `${textoLimpo(b.conteudo.replace(s.raw, ''))}|${textoLimpo(s.conteudo)}`),
    );
    const linha = vm.linhas.find((l) => l.edicao && !l.duplicada)!;
    expect(ocultos).toContain(`Salvar|valor de ${linha.descricao}`);
    expect(ocultos).toContain(`Descartar|linha ${linha.descricao}`);
  });
});

const LADOS = ['topo', 'base', 'esquerda', 'direita'] as const;

// Sanidade: os lados do recorte são os mesmos nos testes e na tela (evita nome diferente).
describe('B10 QA: nomes dos controles de recorte', () => {
  it('os 4 controles usam os mesmos lados do tipo LadoRecorte', () => {
    const fonte = readFileSync(
      path.join(RAIZ, 'src/components/importar/ConteudoEnviarPrint.tsx'),
      'utf8',
    );
    for (const lado of LADOS) expect(fonte).toContain(`lado: '${lado}'`);
  });
});

// Rota do envio: a constante do contrato é a que o navegador chama.
describe('B10 QA: rota do envio', () => {
  it('a rota de envio do contrato é /api/importar/print', () => {
    expect(ROTAS.enviarPrint).toBe('/api/importar/print');
  });
});
