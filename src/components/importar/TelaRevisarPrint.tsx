import Link from 'next/link';
import { hrefImportar, hrefPainel, type RevisarPrintVM } from '../../contrato';
import { CardConferenciaSaldo } from './CardConferenciaSaldo';
import { TabelaLinhasExtraidas } from './TabelaLinhasExtraidas';

// Larguras das barras do recorte ilustrativo (decoração da tela; não são dados do print).
const BARRAS_RECORTE = ['62%', '48%', '70%', '54%', '66%', '44%', '58%', '72%', '50%'] as const;

/** Uma opção do seletor de cenários de demonstração (só da prévia; fora do contrato). */
export interface EstadoPreviaTela {
  href: string;
  rotulo: string;
  ativo: boolean;
}

interface TelaRevisarPrintProps {
  vm: RevisarPrintVM;
  /** Seletor de cenários de demonstração; só a página passa, e só com a fonte de prévia. */
  estadosPrevia?: readonly EstadoPreviaTela[];
}

export function TelaRevisarPrint({ vm, estadosPrevia }: TelaRevisarPrintProps) {
  return (
    <section aria-labelledby="titulo-revisar">
      <Link
        href={hrefImportar()}
        className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-destaque no-underline hover:underline"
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

      {estadosPrevia && estadosPrevia.length > 0 ? (
        <nav
          aria-label="Estados da prévia"
          className="mt-4 flex flex-wrap items-center gap-2 rounded-[10px] border border-borda bg-superficie-sutil px-3 py-1.5 text-[13px]"
        >
          <span className="mr-1 font-medium text-texto-suave">Prévia dos estados:</span>
          {estadosPrevia.map((opcao) => (
            <Link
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

          <TabelaLinhasExtraidas linhas={vm.linhas} />

          <p className="mt-2 mb-0 text-[13px] text-texto-suave">{vm.textoAjudaDestaque}</p>

          <div className="mt-7 border-t-2 border-texto pt-6">
            {vm.confirmacao.status === 'confirmado' ? (
              <div>
                <p className="m-0 font-semibold text-confere">{vm.confirmacao.mensagem}</p>
                <p className="mt-1 mb-0">
                  <Link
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
                  type="button"
                  disabled={!vm.confirmacao.podeConfirmar}
                  className={`min-h-[48px] rounded-[8px] border-0 px-6 text-[16px] font-semibold ${
                    vm.confirmacao.podeConfirmar
                      ? 'cursor-pointer bg-primaria text-sobre-primaria transition-opacity hover:opacity-95'
                      : 'cursor-not-allowed bg-primaria-desabilitada text-primaria-desabilitada-texto'
                  }`}
                >
                  {vm.confirmacao.rotuloBotao}
                </button>
                <button
                  type="button"
                  className="min-h-[48px] cursor-pointer rounded-[8px] border-[1.5px] border-borda-campo bg-transparent px-5 text-[15px] font-medium text-texto transition-colors hover:bg-superficie-sutil"
                >
                  Descartar print
                </button>
                {!vm.confirmacao.podeConfirmar && vm.confirmacao.mensagemBloqueio ? (
                  <span className="text-aviso-texto">{vm.confirmacao.mensagemBloqueio}</span>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
