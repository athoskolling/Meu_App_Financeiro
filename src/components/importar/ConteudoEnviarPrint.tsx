import { LIMITES_UPLOAD } from '../../contrato';
import type { EnviarPrintVM } from '../../contrato';
import { hojeEmSaoPaulo, maximoDaMargem } from './envio-print';
import type { LadoRecorte, MargensRecorte } from './envio-print';

/** Estados da tela: nada escolhido, lendo a imagem, recortando e enviando. O erro vai junto. */
export type EstadoEnviarPrint =
  | { tipo: 'vazio'; erro?: string }
  | { tipo: 'lendo' }
  | {
      tipo: 'recortando' | 'enviando';
      previaUrl: string;
      margens: MargensRecorte;
      capturadoEm: string;
      erro?: string;
    };

interface ConteudoEnviarPrintProps {
  vm: EnviarPrintVM;
  estado: EstadoEnviarPrint;
  aoEscolherArquivo: (arquivo: File | null) => void;
  aoMudarMargem: (lado: LadoRecorte, valor: number) => void;
  aoMudarData: (valor: string) => void;
  aoEnviar: () => void;
  aoTrocarImagem: () => void;
}

const CONTROLES: readonly { lado: LadoRecorte; rotulo: string }[] = [
  { lado: 'topo', rotulo: 'Cortar em cima' },
  { lado: 'base', rotulo: 'Cortar embaixo' },
  { lado: 'esquerda', rotulo: 'Cortar à esquerda' },
  { lado: 'direita', rotulo: 'Cortar à direita' },
];

const CLASSE_BOTAO_PRIMARIO =
  'flex min-h-[52px] w-full cursor-pointer items-center justify-center rounded-[10px] border-0 bg-primaria px-4 text-[16px] font-semibold text-sobre-primaria no-underline transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:bg-primaria-desabilitada disabled:text-primaria-desabilitada-texto';

export function ConteudoEnviarPrint({
  vm,
  estado,
  aoEscolherArquivo,
  aoMudarMargem,
  aoMudarData,
  aoEnviar,
  aoTrocarImagem,
}: ConteudoEnviarPrintProps) {
  const comImagem = estado.tipo === 'recortando' || estado.tipo === 'enviando';
  const enviando = estado.tipo === 'enviando';
  const erro = estado.tipo === 'lendo' ? undefined : estado.erro;

  return (
    <section className="mx-auto flex w-full max-w-[460px] flex-col">
      <h1 className="m-0 font-titulo text-[34px] font-semibold leading-[1.08] tracking-[-0.02em] text-texto sm:text-[40px]">
        Enviar print do Caju
      </h1>

      <p className="mt-2 mb-0 text-texto-medio">{vm.ultimoPrintTexto}</p>
      {vm.proximaAtualizacaoTexto ? (
        <p className="mt-1 mb-0 text-[14px] text-texto-suave">{vm.proximaAtualizacaoTexto}</p>
      ) : null}

      <ol className="mt-4 mb-0 flex list-decimal flex-col gap-1 pl-5 text-texto">
        {vm.passos.map((passo) => (
          <li key={passo}>{passo}</li>
        ))}
      </ol>

      {comImagem ? (
        <div className="mt-5">
          <div
            role="img"
            aria-label="Prévia do print com a área que será enviada"
            className="relative overflow-hidden rounded-[12px] border border-borda bg-superficie-recorte"
          >
            <img src={estado.previaUrl} alt="" className="block h-auto w-full select-none" />
            <div
              aria-hidden="true"
              data-recorte="moldura"
              className="pointer-events-none absolute rounded-[4px] border-2 border-dashed border-primaria"
              style={{
                top: `${estado.margens.topo}%`,
                bottom: `${estado.margens.base}%`,
                left: `${estado.margens.esquerda}%`,
                right: `${estado.margens.direita}%`,
              }}
            />
          </div>

          <fieldset className="mt-4 min-w-0 border-0 p-0" disabled={enviando}>
            <legend className="mb-1 p-0 font-semibold text-texto">Recorte só a lista</legend>
            <p className="mt-0 mb-2 text-[13px] text-texto-suave">
              Deixe de fora nome, número do cartão e o saldo do topo. Mantenha só os lançamentos.
            </p>
            {CONTROLES.map(({ lado, rotulo }) => (
              <div key={lado} className="mb-1 flex min-h-[44px] items-center gap-3">
                <label
                  htmlFor={`recorte-${lado}`}
                  className="w-[132px] shrink-0 text-[14px] text-texto"
                >
                  {rotulo}
                </label>
                <input
                  id={`recorte-${lado}`}
                  type="range"
                  min={0}
                  max={maximoDaMargem(estado.margens, lado)}
                  step={1}
                  value={estado.margens[lado]}
                  onChange={(e) => aoMudarMargem(lado, Number(e.currentTarget.value))}
                  className="h-11 min-w-0 flex-1 cursor-pointer accent-primaria"
                />
                <span aria-hidden="true" className="w-9 text-right text-[13px] text-texto-suave">
                  {estado.margens[lado]}%
                </span>
              </div>
            ))}
          </fieldset>

          <div className="mt-3">
            <label htmlFor="capturado-em" className="block text-[14px] font-semibold text-texto">
              Data do print
            </label>
            <input
              id="capturado-em"
              type="date"
              value={estado.capturadoEm}
              max={hojeEmSaoPaulo()}
              disabled={enviando}
              onChange={(e) => aoMudarData(e.currentTarget.value)}
              className="mt-1 min-h-[44px] w-full rounded-[8px] border border-borda-campo bg-superficie px-3 text-[16px] text-texto"
            />
          </div>
        </div>
      ) : (
        <div className="mt-5 flex min-h-[160px] items-center justify-center rounded-[12px] border border-dashed border-borda-campo bg-superficie-recorte px-4 text-center text-texto-medio sm:min-h-[200px]">
          {estado.tipo === 'lendo' ? (
            <p role="status" className="m-0">
              Abrindo a imagem…
            </p>
          ) : (
            <p className="m-0">Nenhum print escolhido ainda.</p>
          )}
        </div>
      )}

      <p className="mt-2.5 mb-0 text-[13px] text-texto-suave">{vm.avisoPrivacidade}</p>

      {erro ? (
        <p
          role="alert"
          className="mt-3 mb-0 rounded-[8px] border border-erro-borda bg-erro-fundo px-3 py-2 text-texto"
        >
          {erro}
        </p>
      ) : null}

      <input
        id="arquivo-print"
        type="file"
        accept={LIMITES_UPLOAD.tiposAceitos.join(',')}
        className="peer sr-only"
        disabled={enviando || estado.tipo === 'lendo'}
        onChange={(e) => {
          aoEscolherArquivo(e.currentTarget.files?.[0] ?? null);
          e.currentTarget.value = '';
        }}
      />

      {comImagem ? (
        <>
          <button
            type="button"
            onClick={aoEnviar}
            disabled={enviando}
            className={`mt-3.5 ${CLASSE_BOTAO_PRIMARIO}`}
          >
            {enviando ? 'Enviando…' : 'Enviar print'}
          </button>
          <button
            type="button"
            onClick={aoTrocarImagem}
            disabled={enviando}
            className="mt-2 min-h-[44px] w-full cursor-pointer rounded-[10px] border border-borda-campo bg-transparent px-4 text-[15px] font-semibold text-texto disabled:cursor-not-allowed disabled:opacity-60"
          >
            Escolher outro print
          </button>
        </>
      ) : (
        <label
          htmlFor="arquivo-print"
          className={`mt-3.5 ${CLASSE_BOTAO_PRIMARIO} peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-destaque`}
        >
          {vm.rotuloBotao}
        </label>
      )}
    </section>
  );
}
