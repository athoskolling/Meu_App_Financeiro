'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import type { LinhaTransacaoVM, OpcaoVM } from '../../contrato';
import {
  ERRO_ACAO_TRANSACAO,
  OPCOES_ALCANCE,
  TEXTO_EXCLUSAO,
  mensagemDoResultado,
  validarRecategorizacao,
  type AcoesTransacoes,
} from './acoes-transacao';
import { useDefinirAviso } from './AvisoAcoes';

interface Erro {
  em: 'categoria' | 'exclusao';
  texto: string;
}

const FOCO =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque';
const BOTAO = `inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[8px] border-[1.5px] border-texto bg-transparent px-4 text-[15px] font-semibold text-texto transition-colors hover:bg-superficie-sutil disabled:cursor-not-allowed disabled:opacity-60 ${FOCO}`;
const BOTAO_PERIGO = `inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[8px] border-[1.5px] border-destaque bg-destaque px-4 text-[15px] font-semibold text-sobre-primaria transition-colors hover:border-erro hover:bg-erro disabled:cursor-not-allowed disabled:opacity-60 ${FOCO}`;

interface AcoesTransacaoProps {
  linha: LinhaTransacaoVM;
  categorias: readonly OpcaoVM[];
  acoes: AcoesTransacoes;
}

/** Recebe o foco: o botão usado ficou desabilitado durante o envio e o perdeu. */
function ErroAcao({ erro }: { erro: Erro }) {
  const paragrafo = useRef<HTMLParagraphElement>(null);
  useEffect(() => paragrafo.current?.focus(), [erro]);
  return (
    <p
      ref={paragrafo}
      tabIndex={-1}
      role="alert"
      className="m-0 rounded-[8px] border border-erro-borda bg-erro-fundo px-3 py-2 text-texto"
    >
      {erro.texto}
    </p>
  );
}

export function AcoesTransacao({ linha, categorias, acoes }: AcoesTransacaoProps) {
  const id = useId();
  const { definir: definirAviso, limpar: limparAviso, focar: focarAviso } = useDefinirAviso();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState<Erro | null>(null);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const botaoConfirmar = useRef<HTMLButtonElement>(null);
  const botaoExcluir = useRef<HTMLButtonElement>(null);
  const detalhes = useRef<HTMLDetailsElement>(null);
  const resumo = useRef<HTMLElement>(null);
  const moverFoco = useRef<'confirmar' | 'excluir' | null>(null);

  function fechar() {
    recolher();
    resumo.current?.focus();
  }

  function recolher() {
    setConfirmandoExclusao(false);
    setErro(null);
    if (detalhes.current) detalhes.current.open = false;
  }

  // Foco (WCAG 2.4.3): o botão clicado some ao trocar de passo, então o foco vai para o novo.
  useEffect(() => {
    if (moverFoco.current === 'confirmar') botaoConfirmar.current?.focus();
    if (moverFoco.current === 'excluir') botaoExcluir.current?.focus();
    moverFoco.current = null;
  }, [confirmandoExclusao]);

  function enviar(
    chamada: () => ReturnType<AcoesTransacoes['excluir']>,
    padraoOk: string,
    em: Erro['em'],
  ) {
    // Fora da transição, para o resultado anterior sumir já no começo do envio.
    setErro(null);
    limparAviso();
    iniciar(() => executar(chamada, padraoOk, em));
  }

  async function executar(
    chamada: () => ReturnType<AcoesTransacoes['excluir']>,
    padraoOk: string,
    em: Erro['em'],
  ) {
    const resultado = await chamada().catch(() => null);
    if (!resultado?.ok) {
      const texto = resultado
        ? mensagemDoResultado(resultado, ERRO_ACAO_TRANSACAO)
        : ERRO_ACAO_TRANSACAO;
      // Folha aberta: o erro fica ao lado do botão usado, porque no celular ela cobre o aviso da
      // lista. Folha fechada durante o envio: só o aviso da lista está à vista.
      if (detalhes.current?.open) setErro({ em, texto });
      else definirAviso({ tipo: 'erro', texto: `${linha.descricao}: ${texto}` });
      return;
    }
    // O botão usado ficou desabilitado e perdeu o foco (ou a linha sumiu): o aviso o recebe.
    definirAviso({ tipo: 'sucesso', texto: mensagemDoResultado(resultado, padraoOk) });
    recolher();
    focarAviso();
  }

  return (
    <details
      ref={detalhes}
      name="acoes-transacao"
      className="mt-2"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && detalhes.current?.open) {
          e.stopPropagation();
          fechar();
        }
      }}
    >
      <summary
        data-alvo="44"
        ref={resumo}
        className={`inline-flex min-h-[44px] cursor-pointer items-center text-[14px] font-semibold text-primaria underline ${FOCO}`}
      >
        <span className="sr-only">Ações de {linha.descricao}: </span>
        Alterar ou excluir
      </summary>

      {/* No celular a folha fica acima da barra de navegação fixa (57 px + 16 px de folga). */}
      <div className="fixed inset-x-4 bottom-[73px] z-20 box-border grid max-h-[calc(100dvh-89px)] gap-5 overflow-y-auto rounded-[12px] border border-borda bg-superficie p-4 shadow-[0_8px_30px_rgba(0,0,0,0.25)] sm:static sm:z-auto sm:mt-2 sm:max-h-none sm:w-full sm:max-w-[26rem] sm:overflow-visible sm:shadow-none">
        <div className="flex items-start justify-between gap-3">
          <h2 className="m-0 text-[16px] font-semibold text-texto">{linha.descricao}</h2>
          <button data-alvo="44" type="button" className={BOTAO} onClick={fechar}>
            Fechar
          </button>
        </div>

        <form
          className="grid gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const dados = new FormData(e.currentTarget);
            const texto = (nome: string) => {
              const v = dados.get(nome);
              return typeof v === 'string' ? v : '';
            };
            const validacao = validarRecategorizacao({
              transacaoId: linha.id,
              categoriaId: texto('categoria'),
              categoriaAtualId: linha.categoriaId,
              alcance: texto('alcance'),
            });
            if (!validacao.ok) {
              setErro({ em: 'categoria', texto: validacao.mensagem });
              return;
            }
            enviar(
              () => acoes.recategorizar(validacao.entrada),
              'Categoria alterada.',
              'categoria',
            );
          }}
        >
          <div>
            <label htmlFor={`${id}-cat`} className="block text-[14px] font-semibold text-texto">
              Nova categoria
            </label>
            <select
              data-alvo="44"
              // `defaultValue` só vale ao montar: categoria mudada por outra linha remonta o campo.
              key={linha.categoriaId ?? ''}
              id={`${id}-cat`}
              name="categoria"
              defaultValue={linha.categoriaId ?? ''}
              disabled={pendente}
              className={`mt-1 min-h-[44px] w-full rounded-[8px] border border-borda-campo bg-superficie px-3 text-[16px] text-texto ${FOCO}`}
            >
              <option value="">Escolha uma categoria</option>
              {categorias.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {c.rotulo}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="m-0 grid gap-2 border-0 p-0">
            <legend className="mb-1 p-0 text-[14px] font-semibold text-texto">
              Onde vale a mudança
            </legend>
            {OPCOES_ALCANCE.map((o, i) => (
              <label
                data-alvo="44"
                key={o.valor}
                htmlFor={`${id}-${o.valor}`}
                className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[8px] border border-borda px-3 py-2"
              >
                <input
                  id={`${id}-${o.valor}`}
                  type="radio"
                  name="alcance"
                  value={o.valor}
                  defaultChecked={i === 0}
                  disabled={pendente}
                  className={`mt-1 size-5 shrink-0 ${FOCO}`}
                />
                <span>
                  <span className="block font-semibold text-texto">{o.rotulo}</span>
                  <span className="block text-[14px] text-texto-suave">{o.explicacao}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {erro?.em === 'categoria' ? <ErroAcao erro={erro} /> : null}

          <div>
            <button data-alvo="44" type="submit" disabled={pendente} className={BOTAO}>
              {pendente ? 'Salvando...' : 'Salvar categoria'}
            </button>
          </div>
        </form>

        {linha.podeExcluir ? (
          <div className="grid gap-3 border-t border-borda pt-4">
            {/* Fora da confirmação: a folha pode ter sido fechada e reaberta durante o envio. */}
            {erro?.em === 'exclusao' ? <ErroAcao erro={erro} /> : null}
            {confirmandoExclusao ? (
              <div className="grid gap-3">
                <p className="m-0 font-semibold text-texto">
                  Excluir &quot;{linha.descricao}&quot; ({linha.valorFormatado})?
                </p>
                <p className="m-0 text-[14px] text-texto-suave">{TEXTO_EXCLUSAO}</p>
                <div className="flex flex-wrap gap-3">
                  <button
                    data-alvo="44"
                    ref={botaoConfirmar}
                    type="button"
                    disabled={pendente}
                    className={BOTAO_PERIGO}
                    onClick={() =>
                      enviar(
                        () => acoes.excluir({ transacaoId: linha.id }),
                        'Lançamento excluído.',
                        'exclusao',
                      )
                    }
                  >
                    {pendente ? 'Excluindo...' : 'Confirmar exclusão'}
                  </button>
                  <button
                    data-alvo="44"
                    type="button"
                    disabled={pendente}
                    className={BOTAO}
                    onClick={() => {
                      moverFoco.current = 'excluir';
                      setErro(null);
                      setConfirmandoExclusao(false);
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                data-alvo="44"
                ref={botaoExcluir}
                type="button"
                className={`${BOTAO} justify-self-start`}
                onClick={() => {
                  moverFoco.current = 'confirmar';
                  setErro(null);
                  setConfirmandoExclusao(true);
                }}
              >
                Excluir lançamento
              </button>
            )}
          </div>
        ) : (
          <p className="m-0 border-t border-borda pt-4 text-[14px] text-texto-suave">
            Este lançamento veio do banco e não pode ser excluído por aqui.
          </p>
        )}
      </div>
    </details>
  );
}
