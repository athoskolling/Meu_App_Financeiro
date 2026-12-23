'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  hrefImportar,
  hrefPainel,
  type AdicionarLinhaImportadaEntrada,
  type RevisarPrintVM,
} from '../../contrato';
import { TituloPagina } from '../ui/TituloPagina';
import { CardConferenciaSaldo } from './CardConferenciaSaldo';
import type { EstadoPreviaTela } from './cenario-demonstracao';
import { FormularioNovaLinha } from './FormularioNovaLinha';
import { TabelaLinhasExtraidas } from './TabelaLinhasExtraidas';
import {
  alvoDoFocoDescarte,
  executarAcaoRevisao,
  idsParaDescartar,
  validarValorEditado,
} from './revisao-acoes';
import type { ResultadoRevisao } from './revisao-acoes';

// Larguras das barras do recorte ilustrativo (decoração da tela; não são dados do print).
const BARRAS_RECORTE = ['62%', '48%', '70%', '54%', '66%', '44%', '58%', '72%', '50%'] as const;

export type { EstadoPreviaTela };

/** As ações da tela: a página passa as Server Actions; os testes passam funções falsas. */
export interface AcoesRevisao {
  editarLinha: (entrada: {
    importId: string;
    linhaId: string;
    valor: string;
  }) => Promise<ResultadoRevisao>;
  adicionarLinha: (entrada: AdicionarLinhaImportadaEntrada) => Promise<ResultadoRevisao>;
  descartarLinha: (entrada: { importId: string; linhaId: string }) => Promise<ResultadoRevisao>;
  descartarLinhas: (entrada: {
    importId: string;
    linhaIds: readonly string[];
  }) => Promise<ResultadoRevisao>;
  confirmar: (entrada: { importId: string }) => Promise<ResultadoRevisao>;
  /** Relê o estado real da tela (depois de um erro de transporte). */
  atualizar?: () => Promise<ResultadoRevisao>;
}

interface TelaRevisarPrintProps {
  vm: RevisarPrintVM;
  acoes?: AcoesRevisao;
  /** Seletor de cenários de demonstração; só a página passa, e só com a fonte de prévia. */
  estadosPrevia?: readonly EstadoPreviaTela[];
}

export function TelaRevisarPrint({ vm, estadosPrevia, acoes }: TelaRevisarPrintProps) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [perdeuResposta, setPerdeuResposta] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pedindoDescarte, setPedindoDescarte] = useState(false);
  const confirmado = vm.confirmacao.status === 'confirmado';
  // Quantas linhas são novas vem do VM; a tela não conta.
  const qtdNovas = vm.totalNovas;
  const textoNovas = `${qtdNovas} ${qtdNovas === 1 ? 'linha nova' : 'linhas novas'}`;
  const botaoOrigem = useRef<HTMLButtonElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const botaoCancelar = useRef<HTMLButtonElement>(null);
  const perguntaAntes = useRef(false);
  const perguntaAberta = pedindoDescarte && qtdNovas > 0;
  useEffect(() => {
    const alvo = alvoDoFocoDescarte(perguntaAntes.current, perguntaAberta);
    perguntaAntes.current = perguntaAberta;
    if (alvo === 'cancelar') botaoCancelar.current?.focus();
    // Botão desabilitado não recebe foco: cai no título, que sempre existe.
    if (alvo === 'origem') {
      const origem = botaoOrigem.current;
      if (origem && !origem.disabled) origem.focus();
      else tituloRef.current?.focus();
    }
  }, [perguntaAberta]);
  const interativa = acoes !== undefined && !confirmado;

  async function rodar(chamada: () => Promise<ResultadoRevisao>): Promise<boolean> {
    setOcupado(true);
    setErro(null);
    setAviso(null);
    setPerdeuResposta(false);
    const resultado = await executarAcaoRevisao(chamada);
    if (!resultado.ok) {
      setErro(resultado.mensagem);
      if (resultado.precisaAtualizar) {
        setPerdeuResposta(true);
        void acoes?.atualizar?.().catch(() => undefined);
      }
      setOcupado(false);
      return false;
    }
    if (resultado.redirecionarPara) {
      window.location.assign(resultado.redirecionarPara);
      return true;
    }
    if (resultado.mensagem) setAviso(resultado.mensagem);
    setPedindoDescarte(false);
    setOcupado(false);
    return true;
  }

  function salvarValor(linhaId: string, valor: string) {
    const validacao = validarValorEditado(valor);
    if (!validacao.ok) {
      setErro(validacao.mensagem);
      return;
    }
    void rodar(() =>
      acoes!.editarLinha({ importId: vm.importId, linhaId, valor: validacao.valor }),
    );
  }

  return (
    <section aria-labelledby="titulo-revisar">
      <Link
        data-alvo="44"
        href={hrefImportar()}
        className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-destaque no-underline hover:underline"
      >
        ← Voltar para enviar
      </Link>

      <TituloPagina
        id="titulo-revisar"
        tituloRef={tituloRef}
        tabIndex={-1}
        className="mt-1 mb-0 outline-none"
      >
        Revisar print do Caju
      </TituloPagina>
      <p className="mt-1.5 mb-0 text-texto-suave">{vm.subtitulo}</p>

      {estadosPrevia && estadosPrevia.length > 0 ? (
        <nav
          aria-label="Estados da prévia"
          className="mt-4 flex flex-wrap items-center gap-2 rounded-[10px] border border-borda bg-superficie-sutil px-3 py-1.5 text-[13px]"
        >
          <span className="mr-1 font-medium text-texto-suave">Prévia dos estados:</span>
          {estadosPrevia.map((opcao) => (
            <Link
              data-alvo="44"
              key={opcao.href}
              href={opcao.href}
              aria-current={opcao.ativo ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-[8px] px-3 font-semibold no-underline transition-colors ${
                opcao.ativo
                  ? 'bg-primaria-fundo text-primaria'
                  : 'text-texto-medio hover:bg-superficie-recorte'
              }`}
            >
              {opcao.rotulo}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="mt-8 flex flex-wrap items-start gap-x-12 gap-y-10">
        <figure className="m-0 w-full flex-[0_1_280px]">
          {vm.imagens && vm.imagens.length > 0 ? (
            <div className="flex flex-col gap-3">
              {vm.imagens.map((imagem) => (
                <img
                  key={imagem.href}
                  src={imagem.href}
                  alt={imagem.alt}
                  className="block h-auto w-full rounded-[14px] border border-borda bg-superficie-recorte"
                />
              ))}
            </div>
          ) : (
            <div
              role="img"
              aria-label="Prévia recortada do print: lista de lançamentos, sem nome nem número do cartão"
              className="flex flex-col gap-3.5 rounded-[14px] border border-borda bg-superficie-recorte px-4 py-[18px]"
            >
              {BARRAS_RECORTE.map((largura, i) => (
                <div key={`${i}-${largura}`} className="flex justify-between gap-3">
                  <span
                    className="block h-2.5 rounded-[3px] bg-esqueleto"
                    style={{ width: largura }}
                  />
                  <span className="block h-2.5 w-[52px] shrink-0 rounded-[3px] bg-esqueleto-forte" />
                </div>
              ))}
            </div>
          )}
          <figcaption className="mt-2.5 text-[13px] text-texto-suave">
            Recorte feito no seu navegador. O app não guarda a imagem, só as linhas lidas e uma
            assinatura do arquivo.
          </figcaption>
        </figure>

        <div className="min-w-0 flex-[999_1_560px]">
          <div className="flex flex-wrap gap-x-8 gap-y-2 text-[14px] text-texto-suave">
            <span>
              <strong className="font-semibold text-texto">{vm.totalLidas}</strong> linhas lidas
            </span>
            <span>
              <strong className="font-semibold text-texto">{vm.totalNovas}</strong> novas
            </span>
            <span>
              <strong className="font-semibold text-texto">{vm.totalIgnoradas}</strong> já
              importadas, ignoradas
            </span>
            <span>{vm.textoCobertura}</span>
          </div>

          {vm.avisoLacuna ? (
            <p
              role="note"
              data-destaque="lacuna"
              className="mt-3 mb-0 rounded-[8px] bg-aviso-fundo px-3 py-2 font-medium text-aviso-texto"
            >
              {vm.avisoLacuna}
            </p>
          ) : null}

          <CardConferenciaSaldo estadoSelo={vm.estadoSelo} mensagem={vm.mensagemConferencia} />

          {erro ? (
            <p
              role="alert"
              className="mt-4 mb-0 rounded-[8px] border border-erro-borda bg-erro-fundo px-3 py-2 text-texto"
            >
              {erro}
            </p>
          ) : null}
          {perdeuResposta ? (
            <button
              data-alvo="44"
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 min-h-[44px] cursor-pointer rounded-[8px] border border-borda-campo bg-transparent px-4 text-[15px] font-semibold text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque"
            >
              Atualizar
            </button>
          ) : null}
          {aviso ? (
            <p role="status" className="mt-4 mb-0 font-medium text-confere">
              {aviso}
            </p>
          ) : null}

          <TabelaLinhasExtraidas
            linhas={vm.linhas}
            ocupado={ocupado}
            aoSalvarValor={interativa ? salvarValor : undefined}
            aoDescartar={
              interativa
                ? (linhaId) =>
                    void rodar(() => acoes.descartarLinha({ importId: vm.importId, linhaId }))
                : undefined
            }
          />

          {interativa ? (
            <FormularioNovaLinha
              ocupado={ocupado}
              aoAdicionar={(entrada) =>
                rodar(() => acoes.adicionarLinha({ importId: vm.importId, ...entrada }))
              }
            />
          ) : null}

          <p className="mt-2 mb-0 text-[13px] text-texto-suave">{vm.textoAjudaDestaque}</p>

          <div className="mt-7 border-t-2 border-texto pt-6">
            {vm.confirmacao.status === 'confirmado' ? (
              <div>
                <p role="status" className="m-0 font-semibold text-confere">
                  {vm.confirmacao.mensagem}
                </p>
                {vm.resumoFinal ? (
                  <p data-resumo-final className="mt-1 mb-0 text-texto">
                    {vm.resumoFinal}
                  </p>
                ) : null}
                <p className="mt-1 mb-0">
                  <Link
                    data-alvo="44"
                    href={hrefPainel()}
                    className="inline-flex min-h-[44px] items-center font-medium text-destaque underline-offset-2 hover:underline"
                  >
                    Ver no painel
                  </Link>
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <button
                  data-alvo="48"
                  type="button"
                  disabled={!vm.confirmacao.podeConfirmar || ocupado}
                  aria-describedby={
                    !vm.confirmacao.podeConfirmar && vm.confirmacao.mensagemBloqueio
                      ? 'ajuda-confirmar'
                      : undefined
                  }
                  onClick={
                    acoes
                      ? () => void rodar(() => acoes.confirmar({ importId: vm.importId }))
                      : undefined
                  }
                  className={`min-h-[48px] rounded-[8px] border-0 px-6 text-[16px] font-semibold ${
                    vm.confirmacao.podeConfirmar
                      ? 'cursor-pointer bg-primaria text-sobre-primaria transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque'
                      : 'cursor-not-allowed bg-primaria-desabilitada text-primaria-desabilitada-texto'
                  }`}
                >
                  {vm.confirmacao.rotuloBotao}
                </button>
                {perguntaAberta ? (
                  <span className="inline-flex flex-wrap items-center gap-3">
                    <span className="text-[14px] text-texto">
                      Descartar {textoNovas}? As linhas já importadas não mudam.
                    </span>
                    <button
                      data-alvo="48"
                      type="button"
                      disabled={ocupado || !acoes}
                      onClick={() =>
                        acoes
                          ? void rodar(() =>
                              acoes.descartarLinhas({
                                importId: vm.importId,
                                linhaIds: idsParaDescartar(vm.linhas),
                              }),
                            )
                          : undefined
                      }
                      className="min-h-[48px] cursor-pointer rounded-[8px] border-[1.5px] border-erro-borda bg-erro-fundo px-5 text-[15px] font-semibold text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Sim, descartar {textoNovas}
                    </button>
                    <button
                      data-alvo="48"
                      ref={botaoCancelar}
                      type="button"
                      onClick={() => setPedindoDescarte(false)}
                      className="min-h-[48px] cursor-pointer rounded-[8px] border-0 bg-transparent px-3 text-[15px] font-medium text-destaque underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque"
                    >
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <button
                    data-alvo="48"
                    ref={botaoOrigem}
                    type="button"
                    disabled={ocupado || !acoes || qtdNovas === 0}
                    aria-describedby={qtdNovas === 0 ? 'ajuda-descartar' : undefined}
                    onClick={() => setPedindoDescarte(true)}
                    className="min-h-[48px] cursor-pointer rounded-[8px] border-[1.5px] border-borda-campo bg-transparent px-5 text-[15px] font-medium text-texto transition-colors hover:bg-superficie-sutil focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Descartar linhas novas
                  </button>
                )}
                {qtdNovas === 0 ? (
                  <span id="ajuda-descartar" className="text-[14px] text-texto-suave">
                    Não há linhas novas para descartar.
                  </span>
                ) : null}
                {!vm.confirmacao.podeConfirmar && vm.confirmacao.mensagemBloqueio ? (
                  <span id="ajuda-confirmar" className="text-aviso-texto">
                    {vm.confirmacao.mensagemBloqueio}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
