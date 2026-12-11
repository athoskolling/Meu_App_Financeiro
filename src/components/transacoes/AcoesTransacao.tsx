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

const FOCO =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque';
const BOTAO = `inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[8px] border-[1.5px] border-texto bg-transparent px-4 text-[15px] font-semibold text-texto transition-colors hover:bg-superficie-sutil disabled:cursor-not-allowed disabled:opacity-60 ${FOCO}`;
const BOTAO_PERIGO = `inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-[8px] border-[1.5px] border-destaque bg-destaque px-4 text-[15px] font-semibold text-sobre-primaria transition-colors hover:bg-destaque-forte disabled:cursor-not-allowed disabled:opacity-60 ${FOCO}`;

interface AcoesTransacaoProps {
  linha: LinhaTransacaoVM;
  categorias: readonly OpcaoVM[];
  acoes: AcoesTransacoes;
}

export function AcoesTransacao({ linha, categorias, acoes }: AcoesTransacaoProps) {
  const id = useId();
  const { definir: definirAviso, focar: focarAviso } = useDefinirAviso();
  const [pendente, iniciar] = useTransition();
  const [erroCampo, setErroCampo] = useState<string | null>(null);
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const botaoConfirmar = useRef<HTMLButtonElement>(null);
  const botaoExcluir = useRef<HTMLButtonElement>(null);
  const detalhes = useRef<HTMLDetailsElement>(null);
  const resumo = useRef<HTMLElement>(null);
  const moverFoco = useRef<'confirmar' | 'excluir' | null>(null);

  function fechar() {
    setConfirmandoExclusao(false);
    setErroCampo(null);
    if (detalhes.current) detalhes.current.open = false;
    resumo.current?.focus();
  }

  // Foco (WCAG 2.4.3): o botão clicado some ao trocar de passo, então o foco vai para o novo.
  useEffect(() => {
    if (moverFoco.current === 'confirmar') botaoConfirmar.current?.focus();
    if (moverFoco.current === 'excluir') botaoExcluir.current?.focus();
    moverFoco.current = null;
  }, [confirmandoExclusao]);

  async function executar(
    chamada: () => ReturnType<AcoesTransacoes['excluir']>,
    padraoOk: string,
    excluindo = false,
  ) {
    try {
      const resultado = await chamada();
      definirAviso({
        tipo: resultado.ok ? 'sucesso' : 'erro',
        texto: mensagemDoResultado(resultado, padraoOk),
      });
      if (resultado.ok) {
        setConfirmandoExclusao(false);
        if (excluindo) focarAviso();
      }
    } catch {
      definirAviso({ tipo: 'erro', texto: ERRO_ACAO_TRANSACAO });
    }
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
        ref={resumo}
        className={`inline-flex min-h-[44px] cursor-pointer items-center text-[14px] font-semibold text-primaria underline ${FOCO}`}
      >
        <span className="sr-only">Ações de {linha.descricao}: </span>
        Alterar ou excluir
      </summary>

      <div className="fixed inset-x-4 bottom-4 z-20 box-border grid max-h-[80vh] gap-5 overflow-y-auto rounded-[12px] border border-borda bg-superficie p-4 shadow-[0_8px_30px_rgba(0,0,0,0.25)] sm:static sm:z-auto sm:mt-2 sm:max-h-none sm:w-full sm:max-w-[26rem] sm:overflow-visible sm:shadow-none">
        <div className="flex items-start justify-between gap-3">
          <h3 className="m-0 text-[16px] font-semibold text-texto">{linha.descricao}</h3>
          <button type="button" className={BOTAO} onClick={fechar}>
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
              setErroCampo(validacao.mensagem);
              return;
            }
            setErroCampo(null);
            iniciar(() =>
              executar(() => acoes.recategorizar(validacao.entrada), 'Categoria alterada.'),
            );
          }}
        >
          <div>
            <label htmlFor={`${id}-cat`} className="block text-[14px] font-semibold text-texto">
              Nova categoria
            </label>
            <select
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

          {erroCampo ? (
            <p
              role="alert"
              className="m-0 rounded-[8px] border border-erro-borda bg-erro-fundo px-3 py-2 text-texto"
            >
              {erroCampo}
            </p>
          ) : null}

          <div>
            <button type="submit" disabled={pendente} className={BOTAO}>
              {pendente ? 'Salvando...' : 'Salvar categoria'}
            </button>
          </div>
        </form>

        {linha.podeExcluir ? (
          <div className="border-t border-borda pt-4">
            {confirmandoExclusao ? (
              <div className="grid gap-3">
                <p className="m-0 font-semibold text-texto">
                  Excluir &quot;{linha.descricao}&quot; ({linha.valorFormatado})?
                </p>
                <p className="m-0 text-[14px] text-texto-suave">{TEXTO_EXCLUSAO}</p>
                <div className="flex flex-wrap gap-3">
                  <button
                    ref={botaoConfirmar}
                    type="button"
                    disabled={pendente}
                    className={BOTAO_PERIGO}
                    onClick={() =>
                      iniciar(() =>
                        executar(
                          () => acoes.excluir({ transacaoId: linha.id }),
                          'Lançamento excluído.',
                          true,
                        ),
                      )
                    }
                  >
                    {pendente ? 'Excluindo...' : 'Confirmar exclusão'}
                  </button>
                  <button
                    type="button"
                    disabled={pendente}
                    className={BOTAO}
                    onClick={() => {
                      moverFoco.current = 'excluir';
                      setConfirmandoExclusao(false);
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <button
                ref={botaoExcluir}
                type="button"
                className={BOTAO}
                onClick={() => {
                  moverFoco.current = 'confirmar';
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
