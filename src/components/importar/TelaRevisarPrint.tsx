import Link from 'next/link';
import type { RevisarPrintVM } from '../contratos/ui';
import { CardConferenciaSaldo } from './CardConferenciaSaldo';
import { TabelaLinhasExtraidas } from './TabelaLinhasExtraidas';

export interface TelaRevisarPrintProps {
  vm: RevisarPrintVM;
}

const OPCOES_PREVIA = [
  { codigo: 'aguardando', estado: 'aguardando', rotulo: 'Aguardando' },
  { codigo: 'erro', estado: 'nao_confere', rotulo: 'Saldo diverge' },
  { codigo: 'confere', estado: 'confere', rotulo: 'Saldo confere' },
  { codigo: 'confirmado', estado: 'confirmado', rotulo: 'Confirmado' },
] as const;

export function TelaRevisarPrint({ vm }: TelaRevisarPrintProps) {
  return (
    <section aria-labelledby="titulo-revisar">
      <Link
        href="/importar"
        className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-primaria no-underline hover:underline"
      >
        ← Voltar para enviar
      </Link>

      <h1
        id="titulo-revisar"
        className="mt-1 mb-0 font-titulo text-[34px] font-semibold leading-[1.1] tracking-[-0.02em] text-texto sm:text-[44px]"
      >
        Revisar print do Caju
      </h1>
      <p className="mt-1.5 mb-0 text-texto-suave">{vm.subtitulo}</p>

      <nav
        aria-label="Estados da prévia"
        className="mt-4 flex flex-wrap items-center gap-2 rounded-[10px] border border-borda bg-superficie-sutil px-3 py-1.5 text-[13px]"
      >
        <span className="mr-1 font-medium text-texto-suave">Prévia dos estados:</span>
        {OPCOES_PREVIA.map((opcao) => {
          const ativo = vm.estado === opcao.estado;
          return (
            <Link
              key={opcao.codigo}
              href={`/importar/revisar?estado=${opcao.codigo}`}
              aria-current={ativo ? 'page' : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-[8px] px-3 font-semibold no-underline transition-colors ${
                ativo
                  ? 'bg-primaria-fundo text-primaria'
                  : 'text-texto-medio hover:bg-superficie-recorte'
              }`}
            >
              {opcao.rotulo}
            </Link>
          );
        })}
      </nav>

      <div className="mt-8 flex flex-wrap items-start gap-x-12 gap-y-10">
        <figure className="m-0 w-full flex-[0_1_280px]">
          <div
            role="img"
            aria-label="Prévia recortada do print: lista de lançamentos, sem nome nem número do cartão"
            className="flex flex-col gap-3.5 rounded-[14px] border border-borda bg-superficie-recorte px-4 py-[18px]"
          >
            {vm.barrasPrevia.map((largura, i) => (
              <div key={`${i}-${largura}`} className="flex justify-between gap-3">
                <span
                  className="block h-2.5 rounded-[3px] bg-esqueleto"
                  style={{ width: largura }}
                />
                <span className="block h-2.5 w-[52px] shrink-0 rounded-[3px] bg-esqueleto-forte" />
              </div>
            ))}
          </div>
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

          <CardConferenciaSaldo estadoSelo={vm.estadoSelo} mensagem={vm.mensagemConferencia} />

          <TabelaLinhasExtraidas
            linhas={vm.linhas}
            estado={vm.estado}
            valorDestaqueInicial={vm.valorDestaqueInicial}
            rotuloCampoDestaque={vm.rotuloCampoDestaque}
          />

          <p className="mt-2 mb-0 text-[13px] text-texto-suave">{vm.textoAjudaDestaque}</p>

          <div className="mt-7 border-t-2 border-texto pt-6">
            {vm.estado === 'confirmado' ? (
              <div>
                <p className="m-0 font-semibold text-confere">{vm.mensagemConfirmado}</p>
                <p className="mt-1 mb-0">
                  <Link
                    href="/"
                    className="inline-flex min-h-[44px] items-center font-medium text-primaria underline-offset-2 hover:underline"
                  >
                    Ver no painel
                  </Link>
                </p>
              </div>
            ) : vm.podeConfirmar ? (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <button
                  type="button"
                  className="min-h-[48px] cursor-pointer rounded-[8px] border-0 bg-primaria px-6 text-[16px] font-semibold text-sobre-primaria transition-opacity hover:opacity-95"
                >
                  {vm.rotuloBotaoConfirmar}
                </button>
                <button
                  type="button"
                  className="min-h-[48px] cursor-pointer rounded-[8px] border-[1.5px] border-borda-campo bg-transparent px-5 text-[15px] font-medium text-texto transition-colors hover:bg-superficie-sutil"
                >
                  Descartar print
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <button
                  type="button"
                  disabled
                  className="min-h-[48px] cursor-not-allowed rounded-[8px] border-0 bg-primaria-desabilitada px-6 text-[16px] font-semibold text-primaria-desabilitada-texto"
                >
                  {vm.rotuloBotaoConfirmar}
                </button>
                <button
                  type="button"
                  className="min-h-[48px] cursor-pointer rounded-[8px] border-[1.5px] border-borda-campo bg-transparent px-5 text-[15px] font-medium text-texto transition-colors hover:bg-superficie-sutil"
                >
                  Descartar print
                </button>
                {vm.mensagemBloqueio ? (
                  <span className="text-aviso-texto">{vm.mensagemBloqueio}</span>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
