import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONFERENCIA_PRINT_DADOS,
  CONTAS_DADOS_PREVIA,
  CAIXINHAS_DADOS_PREVIA,
  LANCAMENTOS_OUTUBRO_DADOS,
  LANCAMENTOS_SETEMBRO_DADOS,
  PAINEL_OUTUBRO_DADOS,
  PAINEL_SETEMBRO_DADOS,
  PRINT_CAJU_DADOS_PREVIA,
  TOTAIS_CONTAS_PREVIA,
  LANCAMENTO_PADARIA_PREVIA,
  LANCAMENTO_RESTAURANTE_PREVIA,
} from '../../src/components/previa/dados';
import { fontePrevia } from '../../src/components/previa/fonte-previa';
import { formatarMoedaPrevia } from '../../src/components/previa/formatar';
import { obterEstadosPreviaRevisao } from '../../src/components/previa/importar';
import { hrefRevisao, hrefTransacoes } from '../../src/contrato';

const PASTA_PREVIA = path.resolve(process.cwd(), 'src/components/previa');

function lerArquivosPrevia(): { arquivo: string; conteudo: string }[] {
  return readdirSync(PASTA_PREVIA)
    .filter((nome) => nome.endsWith('.ts') || nome.endsWith('.tsx'))
    .sort()
    .map((nome) => ({
      arquivo: `src/components/previa/${nome}`,
      conteudo: readFileSync(path.join(PASTA_PREVIA, nome), 'utf8'),
    }));
}

function parsearCentavosExibidos(texto: string): number {
  const m = /^([+−-])?R\$\s([\d.]+),(\d{2})$/.exec(texto.trim());
  if (!m) throw new Error(`Valor monetário inesperado: ${texto}`);
  const sinal = m[1] === '−' || m[1] === '-' ? -1 : 1;
  const inteiro = Number(m[2]!.replaceAll('.', ''));
  const fracao = Number(m[3]!);
  return sinal * (inteiro * 100 + fracao);
}

describe('QA B11: Coerência entre telas da prévia a partir da fonte única', () => {
  it('alinha a data de hoje (2026-10-14) entre formulário, painel e revisão de print', async () => {
    const [formulario, painel, revisar] = await Promise.all([
      fontePrevia.formularioLancamento(),
      fontePrevia.painel(),
      fontePrevia.revisarPrint({}),
    ]);

    expect(formulario.dataPadrao).toBe('2026-10-14');
    expect(painel.subtitulo).toContain('Dia 14 de 31');
    expect(painel.diasGasto.find((d) => d.estado === 'hoje')?.dia).toBe(14);
    expect(revisar.subtitulo).toContain('Enviado hoje, 14 out.');
  });

  it('compartilha o horário de sincronização (06:12) em cabeçalho, painel e contas', async () => {
    const [cabecalho, painel, contas] = await Promise.all([
      fontePrevia.cabecalho(),
      fontePrevia.painel(),
      fontePrevia.contas(),
    ]);

    expect(cabecalho.rotuloStatus).toBe('Sincronizado hoje, 06:12');
    expect(painel.contasConferidas.find((c) => c.id === 'santander')?.nota).toContain('06:12');
    expect(contas.contas.find((c) => c.id === 'santander')?.nota).toContain('06:12');
    for (const conexao of contas.conexoes) {
      expect(conexao.statusTexto).toContain('06:12');
    }
  });

  it('mantém os mesmos saldos e divergência em contas, painel, transações e revisar print', async () => {
    const [contas, painel, transacoes, revisarConfere] = await Promise.all([
      fontePrevia.contas(),
      fontePrevia.painel(),
      fontePrevia.transacoes({}),
      fontePrevia.revisarPrint({ importId: 'confere' }),
    ]);

    for (const id of ['santander', 'nubank-conta', 'nubank-cartao', 'caju']) {
      const contaContas = contas.contas.find((c) => c.id === id);
      const contaPainel = painel.contasConferidas.find((c) => c.id === id);
      expect(contaContas).toBeDefined();
      expect(contaPainel).toBeDefined();
      expect(contaPainel?.saldoFormatado).toBe(contaContas?.saldoFormatado);
    }

    const saldoCartao = contas.contas.find((c) => c.id === 'nubank-cartao')!.saldoFormatado;
    const saldoCaju = contas.contas.find((c) => c.id === 'caju')!.saldoFormatado;
    expect(contas.ressalva).toContain(saldoCartao);
    expect(contas.ressalva).toContain(saldoCaju);
    expect(revisarConfere.mensagemConferencia).toContain(saldoCaju);

    expect(contas.contas.find((c) => c.id === 'nubank-conta')?.nota).toContain('R$ 23,90');
    expect(painel.contasConferidas.find((c) => c.id === 'nubank-conta')?.nota).toContain(
      'R$ 23,90',
    );
    expect(painel.pendencias.find((p) => p.id === 'pend-nubank')?.mensagem).toContain('R$ 23,90');
    expect(transacoes.alertaDivergencia?.mensagem).toContain('R$ 23,90');
  });

  it('monta últimas movimentações do painel (outubro e setembro) com os mesmos IDs de transações', async () => {
    for (const mes of ['2026-10', '2026-09']) {
      const [painel, transacoes] = await Promise.all([
        fontePrevia.painel(mes),
        fontePrevia.transacoes({ mes }),
      ]);
      const porId = new Map(transacoes.linhas.map((l) => [l.id, l]));

      expect(painel.ultimasMovimentacoes.length).toBeGreaterThan(0);
      for (const mov of painel.ultimasMovimentacoes) {
        expect(mov.id.startsWith('tx-')).toBe(true);
        const linha = porId.get(mov.id);
        expect(linha).toBeDefined();
        expect(mov.dataCurta).toBe(linha?.dataCurta);
        expect(mov.descricao).toBe(linha?.descricao);
        expect(mov.valorFormatado).toBe(linha?.valorFormatado);
        expect(mov.tipo).toBe(linha?.tipo);
      }
    }
  });

  it('confere que os totais prontos por filtro batem com as linhas de cada mês (só o teste soma)', async () => {
    for (const mes of ['2026-10', '2026-09']) {
      const base = await fontePrevia.transacoes({ mes });

      // Sem filtro = todas (o antigo "Todas"), mais cada conta pelo id.
      for (const conta of [undefined, ...base.opcoesConta.map((o) => o.valor)]) {
        const vm = await fontePrevia.transacoes({ mes, conta });
        const somaCentavos = vm.linhas
          .filter((l) => l.tipo === 'despesa')
          .reduce((acc, l) => acc + parsearCentavosExibidos(l.valorFormatado), 0);
        expect(vm.gastosFiltroTexto).toBe(formatarMoedaPrevia(somaCentavos, { comSinal: true }));
      }

      for (const categoria of [undefined, ...base.opcoesCategoria.map((o) => o.valor)]) {
        const vm = await fontePrevia.transacoes({ mes, categoria });
        const somaCentavos = vm.linhas
          .filter((l) => l.tipo === 'despesa')
          .reduce((acc, l) => acc + parsearCentavosExibidos(l.valorFormatado), 0);
        expect(vm.gastosFiltroTexto).toBe(formatarMoedaPrevia(somaCentavos, { comSinal: true }));
      }

      const combinado = await fontePrevia.transacoes({
        mes,
        conta: 'nubank-cartao',
        categoria: 'cat-mercado',
      });
      expect(combinado.gastosFiltroTexto).toBe('Prévia (total no servidor)');

      const vazio = await fontePrevia.transacoes({ mes, busca: 'nao-existe-b11' });
      expect(vazio.gastosFiltroTexto).toBe('R$ 0,00');
    }
  });

  it('usa os links gerados pelas funções do contrato nas ações e cartões da prévia', async () => {
    const [painel, transacoes, enviar, rCriar, rReceber, rConfirmar] = await Promise.all([
      fontePrevia.painel(),
      fontePrevia.transacoes({}),
      fontePrevia.enviarPrint(),
      fontePrevia.criarLancamento({
        contaId: 'Santander',
        data: '2026-10-14',
        descricao: 'Teste',
        valor: '10,00',
        sentido: 'saida',
      }),
      fontePrevia.receberPrint({
        imagem: new Blob(['previa'], { type: 'image/jpeg' }),
        capturadoEm: '2026-10-14',
      }),
      fontePrevia.confirmarImportacao({ importId: 'demo' }),
    ]);

    expect(painel.pendencias.find((p) => p.id === 'pend-nubank')?.href).toBe(
      hrefTransacoes({ conta: 'nubank-conta' }),
    );
    expect(transacoes.alertaDivergencia?.hrefAcao).toBe(hrefTransacoes({ conta: 'nubank-conta' }));
    expect(enviar.hrefDestino).toBe(hrefRevisao());
    expect(obterEstadosPreviaRevisao().map((e) => e.href)).toEqual([
      hrefRevisao({ importId: 'aguardando' }),
      hrefRevisao({ importId: 'erro' }),
      hrefRevisao({ importId: 'confere' }),
      hrefRevisao({ importId: 'confirmado' }),
    ]);
    expect(rCriar).toMatchObject({ ok: true, redirecionarPara: hrefTransacoes() });
    expect(rReceber).toMatchObject({
      ok: true,
      redirecionarPara: hrefRevisao({ importId: 'aguardando' }),
    });
    expect(rConfirmar).toMatchObject({
      ok: true,
      redirecionarPara: hrefRevisao({ importId: 'confirmado' }),
    });
  });
});

describe('QA B11: números fictícios prontos são coerentes entre si (a soma é só do teste)', () => {
  const soma = (v: readonly number[]) => v.reduce((a, b) => a + b, 0);

  it('contas, caixinhas e patrimônio', () => {
    const { santander, nubankConta } = CONTAS_DADOS_PREVIA;
    const totalContas = santander.saldoCentavos + nubankConta.saldoCentavos;
    const totalCaixinhas = soma(CAIXINHAS_DADOS_PREVIA.map((c) => c.valorCentavos));
    expect(TOTAIS_CONTAS_PREVIA.totalContasCentavos).toBe(totalContas);
    expect(TOTAIS_CONTAS_PREVIA.totalCaixinhasCentavos).toBe(totalCaixinhas);
    expect(TOTAIS_CONTAS_PREVIA.patrimonioCentavos).toBe(totalContas + totalCaixinhas);
    expect(TOTAIS_CONTAS_PREVIA.percentualContas + TOTAIS_CONTAS_PREVIA.percentualCaixinhas).toBe(
      100,
    );
    expect(TOTAIS_CONTAS_PREVIA.percentualContas).toBe(
      Math.round((totalContas * 100) / (totalContas + totalCaixinhas)),
    );
  });

  it('resumos do painel de outubro e setembro', () => {
    const casos = [
      [PAINEL_OUTUBRO_DADOS, LANCAMENTOS_OUTUBRO_DADOS],
      [PAINEL_SETEMBRO_DADOS, LANCAMENTOS_SETEMBRO_DADOS],
    ] as const;
    for (const [painel, lancamentos] of casos) {
      expect(painel.entrouCentavos).toBe(
        soma(lancamentos.filter((l) => l.tipo === 'receita').map((l) => l.valorCentavos)),
      );
      expect(painel.guardadoCentavos).toBe(
        -soma(lancamentos.filter((l) => l.categoria === 'Guardado').map((l) => l.valorCentavos)),
      );
      expect(painel.saiuCentavos).toBe(-soma(painel.categorias.map((c) => c.valorCentavos)));
      expect(painel.sobrouCentavos).toBe(painel.entrouCentavos + painel.saiuCentavos);
    }
  });

  it('conferência do print do Caju', () => {
    const { caju } = CONTAS_DADOS_PREVIA;
    const novas =
      -LANCAMENTO_PADARIA_PREVIA.valorCentavos -
      LANCAMENTO_RESTAURANTE_PREVIA.valorCentavos -
      soma(PRINT_CAJU_DADOS_PREVIA.linhasNovasExtra.map((l) => l.valorCentavos));
    expect(CONFERENCIA_PRINT_DADOS.totalNovasCentavos).toBe(novas);
    expect(caju.saldoSetembroCentavos - novas).toBe(CONFERENCIA_PRINT_DADOS.saldoConfereCentavos);
    const comErro =
      novas +
      LANCAMENTO_RESTAURANTE_PREVIA.valorCentavos +
      PRINT_CAJU_DADOS_PREVIA.valorDestaqueErroCentavos;
    expect(caju.saldoSetembroCentavos - comErro).toBe(CONFERENCIA_PRINT_DADOS.saldoErroCentavos);
    expect(CONFERENCIA_PRINT_DADOS.saldoErroCentavos - caju.saldoCentavos).toBe(
      CONFERENCIA_PRINT_DADOS.diferencaErroCentavos,
    );
  });
});

describe('QA B11: Auditoria estática de fonte única em src/components/previa/', () => {
  it('não repete horário, saldos formatados, data antiga, ids mov- nem rotas escritas à mão', () => {
    const arquivos = lerArquivosPrevia();

    const ocorrenciasHorario = arquivos.flatMap((a) => [...a.conteudo.matchAll(/06:12/g)]);
    expect(ocorrenciasHorario).toHaveLength(1);

    const proibidos = [
      '2026-10-28',
      'mov-',
      '/transacoes?conta=',
      '/importar/revisar?importId=',
      '1.284,07',
      '2.016,33',
      '612,30',
      '438,10',
      '23,90',
    ];

    for (const { arquivo, conteudo } of arquivos) {
      for (const literal of proibidos) {
        expect(conteudo, `${arquivo} não deve conter "${literal}"`).not.toContain(literal);
      }
      expect(conteudo, `${arquivo} não deve usar Intl`).not.toContain('Intl.');
      expect(conteudo, `${arquivo} não deve somar valores`).not.toMatch(
        /somarCentavos|percentualInteiroPrevia|\.reduce\(/,
      );
      if (!arquivo.endsWith('/dados.ts')) {
        expect(conteudo, `${arquivo} não deve repetir literais de dados.ts`).not.toMatch(
          /'Fechado em 30 set'|'Print de 30 set'/,
        );
      }
    }
  });
});
