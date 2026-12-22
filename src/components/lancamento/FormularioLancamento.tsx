'use client';

import { unstable_rethrow } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { criarLancamentoAcao } from '../../app/(app)/transacoes/acoes';
import type { FormularioLancamentoVM, ResultadoAcao } from '../../contrato';
import { alvoDoFocoErro, lerValoresLancamento, type ValoresLancamento } from './lancamento-form';

export type AcaoCriarLancamento = (
  anterior: ResultadoAcao | null,
  formData: FormData,
) => Promise<ResultadoAcao>;

interface Estado {
  resultado: ResultadoAcao;
  valores: ValoresLancamento;
}

const CLASSE_CAMPO =
  'mt-1 min-h-[44px] w-full rounded-[8px] border border-borda-campo bg-superficie px-3 text-[16px] text-texto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque';
const CLASSE_ROTULO = 'block text-[14px] font-semibold text-texto';

function Erro({ id, texto }: { id: string; texto?: string }) {
  if (!texto) return null;
  return (
    <p id={id} className="m-0 mt-1 text-[14px] font-medium text-erro">
      {texto}
    </p>
  );
}

export function FormularioLancamento({
  vm,
  acao = criarLancamentoAcao,
}: {
  vm: FormularioLancamentoVM;
  acao?: AcaoCriarLancamento;
}) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [versao, setVersao] = useState(0);
  const [pendente, iniciar] = useTransition();
  const formulario = useRef<HTMLFormElement>(null);

  function enviar(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    iniciar(async () => {
      const valores = lerValoresLancamento(formData);
      try {
        const resultado = await acao(null, formData);
        if (resultado.ok) {
          // Sucesso sem redirecionar: limpa valor e descrição, mantém conta, data e tipo.
          setEstado({ resultado, valores: { ...valores, valor: '', descricao: '' } });
          setVersao((n) => n + 1);
        } else {
          setEstado({ resultado, valores });
        }
      } catch (erro) {
        // Redirecionamento e outros erros de fluxo do Next seguem adiante.
        unstable_rethrow(erro);
        setEstado({
          resultado: {
            ok: false,
            mensagem:
              'Não foi possível confirmar o resultado. Atualize a página para ver o que foi gravado.',
          },
          valores,
        });
      }
    });
  }

  // Depois de um erro, leva o foco ao primeiro campo inválido, uma vez por resposta.
  // Espera a transição acabar: enquanto pendente, os campos estão desabilitados.
  const jaFocou = useRef<Estado | null>(null);
  useEffect(() => {
    if (pendente || !estado || estado.resultado.ok || jaFocou.current === estado) return;
    jaFocou.current = estado;
    const nome = alvoDoFocoErro(estado.resultado.campos);
    if (!nome) return;
    const invalido = formulario.current?.querySelector<HTMLElement>(
      `[name="${nome}"][aria-invalid="true"], [role="radiogroup"][aria-invalid="true"]`,
    );
    if (!invalido) return;
    const alvo =
      invalido.getAttribute('role') === 'radiogroup'
        ? (invalido.querySelector<HTMLElement>('input:checked') ??
          invalido.querySelector<HTMLElement>('input') ??
          invalido)
        : invalido;
    alvo.focus();
  }, [estado, pendente]);

  const falha = estado && !estado.resultado.ok ? estado.resultado : null;
  const campos = falha?.campos ?? {};
  const v = estado?.valores;
  const sentido = v?.sentido ?? 'saida';

  const atributos = (nome: string) => ({
    'aria-invalid': campos[nome] ? true : undefined,
    'aria-describedby': campos[nome] ? `erro-lancamento-${nome}` : undefined,
  });

  return (
    <form
      key={versao}
      ref={formulario}
      method="post"
      onSubmit={enviar}
      noValidate
      className="grid gap-4 pt-2 pb-3 sm:grid-cols-2"
    >
      <fieldset className="m-0 border-0 p-0 sm:col-span-2">
        <legend id="rotulo-lancamento-sentido" className={CLASSE_ROTULO}>
          Tipo
        </legend>
        <div
          role="radiogroup"
          aria-labelledby="rotulo-lancamento-sentido"
          className="mt-1 flex flex-wrap gap-x-6"
          {...atributos('sentido')}
        >
          {(
            [
              ['saida', 'Saída'],
              ['entrada', 'Entrada'],
            ] as const
          ).map(([valor, rotulo]) => (
            <label key={valor} className="flex min-h-[44px] items-center gap-2 text-texto">
              <input
                type="radio"
                name="sentido"
                value={valor}
                defaultChecked={sentido === valor}
                disabled={pendente}
                className="h-5 w-5"
              />
              {rotulo}
            </label>
          ))}
        </div>
        <Erro id="erro-lancamento-sentido" texto={campos.sentido} />
      </fieldset>

      <div>
        <label htmlFor="lancamento-conta" className={CLASSE_ROTULO}>
          Conta
        </label>
        <select
          id="lancamento-conta"
          name="contaId"
          defaultValue={v?.contaId || undefined}
          disabled={pendente}
          className={CLASSE_CAMPO}
          {...atributos('contaId')}
        >
          <option value="">Escolha a conta</option>
          {vm.contas.map((c) => (
            <option key={c.valor} value={c.valor}>
              {c.rotulo}
            </option>
          ))}
        </select>
        <Erro id="erro-lancamento-contaId" texto={campos.contaId} />
      </div>

      <div>
        <label htmlFor="lancamento-data" className={CLASSE_ROTULO}>
          Data
        </label>
        <input
          id="lancamento-data"
          name="data"
          type="date"
          defaultValue={v?.data ?? vm.dataPadrao}
          disabled={pendente}
          className={CLASSE_CAMPO}
          {...atributos('data')}
        />
        <Erro id="erro-lancamento-data" texto={campos.data} />
      </div>

      <div>
        <label htmlFor="lancamento-descricao" className={CLASSE_ROTULO}>
          Descrição
        </label>
        <input
          id="lancamento-descricao"
          name="descricao"
          type="text"
          defaultValue={v?.descricao ?? ''}
          disabled={pendente}
          className={CLASSE_CAMPO}
          {...atributos('descricao')}
        />
        <Erro id="erro-lancamento-descricao" texto={campos.descricao} />
      </div>

      <div>
        <label htmlFor="lancamento-valor" className={CLASSE_ROTULO}>
          Valor (R$)
        </label>
        <input
          id="lancamento-valor"
          name="valor"
          type="text"
          inputMode="decimal"
          placeholder="12,50"
          defaultValue={v?.valor ?? ''}
          disabled={pendente}
          className={CLASSE_CAMPO}
          {...atributos('valor')}
        />
        <Erro id="erro-lancamento-valor" texto={campos.valor} />
      </div>

      <div className="sm:col-span-2">
        <label htmlFor="lancamento-categoria" className={CLASSE_ROTULO}>
          Categoria (opcional)
        </label>
        <select
          id="lancamento-categoria"
          name="categoriaId"
          defaultValue={v?.categoriaId || undefined}
          disabled={pendente}
          className={CLASSE_CAMPO}
          {...atributos('categoriaId')}
        >
          <option value="">Sem categoria</option>
          {vm.categorias.map((c) => (
            <option key={c.valor} value={c.valor}>
              {c.rotulo}
            </option>
          ))}
        </select>
        <Erro id="erro-lancamento-categoriaId" texto={campos.categoriaId} />
      </div>

      {falha ? (
        <p
          role="alert"
          className="m-0 rounded-[8px] border border-erro-borda bg-erro-fundo px-3 py-2 text-texto sm:col-span-2"
        >
          {falha.mensagem}
        </p>
      ) : null}
      {estado?.resultado.ok ? (
        <p role="status" className="m-0 text-texto-suave sm:col-span-2">
          {estado.resultado.mensagem ?? 'Lançamento salvo.'}
        </p>
      ) : null}

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pendente}
          className="min-h-[44px] w-full cursor-pointer rounded-[8px] border-[1.5px] border-primaria bg-primaria px-6 text-[15px] font-semibold text-sobre-primaria transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destaque disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {pendente ? 'Salvando…' : 'Salvar lançamento'}
        </button>
      </div>
    </form>
  );
}
