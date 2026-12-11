'use client';

import { useEffect, useRef, useState } from 'react';
import { ROTAS } from '../../contrato';
import type { EnviarPrintVM, ResultadoAcao } from '../../contrato';
import { ConteudoEnviarPrint } from './ConteudoEnviarPrint';
import type { EstadoEnviarPrint } from './ConteudoEnviarPrint';
import {
  MARGENS_INICIAIS,
  ajustarMargem,
  dataValida,
  hojeEmSaoPaulo,
  montarEnvio,
  validarTipoDoArquivo,
} from './envio-print';
import type { LadoRecorte } from './envio-print';
import { lerImagem, prepararParaEnvio } from './preparar-imagem';
import type { ImagemLida } from './preparar-imagem';

interface TelaEnviarPrintProps {
  vm: EnviarPrintVM;
}

const ERRO_ABRIR =
  'Não consegui abrir esta imagem. Tire o print de novo ou escolha um arquivo PNG ou JPEG.';
const ERRO_PREPARAR =
  'Não consegui preparar a imagem. Recorte só a lista de lançamentos e tente de novo.';
const ERRO_TAMANHO = 'O print ficou grande demais. Recorte só a lista e tente de novo.';
const ERRO_REDE = 'Não foi possível enviar agora. Confira sua conexão e toque em Enviar print.';

async function lerResultado(resposta: Response): Promise<ResultadoAcao> {
  try {
    return (await resposta.json()) as ResultadoAcao;
  } catch {
    return { ok: false, mensagem: ERRO_REDE };
  }
}

export function TelaEnviarPrint({ vm }: TelaEnviarPrintProps) {
  const [estado, setEstado] = useState<EstadoEnviarPrint>({ tipo: 'vazio' });
  const imagem = useRef<ImagemLida | null>(null);
  const previaAtual = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (previaAtual.current) URL.revokeObjectURL(previaAtual.current);
      imagem.current?.bitmap.close();
    },
    [],
  );

  function liberar() {
    if (previaAtual.current) URL.revokeObjectURL(previaAtual.current);
    previaAtual.current = null;
    imagem.current?.bitmap.close();
    imagem.current = null;
  }

  async function escolher(arquivo: File | null) {
    if (!arquivo) return;
    const validacao = validarTipoDoArquivo(arquivo);
    if (!validacao.ok) {
      liberar();
      setEstado({ tipo: 'vazio', erro: validacao.mensagem });
      return;
    }
    setEstado({ tipo: 'lendo' });
    liberar();
    try {
      imagem.current = await lerImagem(arquivo);
      previaAtual.current = URL.createObjectURL(arquivo);
      setEstado({
        tipo: 'recortando',
        previaUrl: previaAtual.current,
        margens: MARGENS_INICIAIS,
        capturadoEm: hojeEmSaoPaulo(),
      });
    } catch {
      setEstado({ tipo: 'vazio', erro: ERRO_ABRIR });
    }
  }

  function mudarMargem(lado: LadoRecorte, valor: number) {
    setEstado((atual) =>
      atual.tipo === 'recortando'
        ? { ...atual, erro: undefined, margens: ajustarMargem(atual.margens, lado, valor) }
        : atual,
    );
  }

  function mudarData(valor: string) {
    setEstado((atual) =>
      atual.tipo === 'recortando' ? { ...atual, erro: undefined, capturadoEm: valor } : atual,
    );
  }

  async function enviar() {
    if (estado.tipo !== 'recortando' || !imagem.current) return;
    const { previaUrl, margens, capturadoEm } = estado;
    const voltar = (erro: string) =>
      setEstado({ tipo: 'recortando', previaUrl, margens, capturadoEm, erro });

    if (!dataValida(capturadoEm) || capturadoEm > hojeEmSaoPaulo()) {
      voltar('Informe a data em que você tirou o print, sem datas futuras.');
      return;
    }
    setEstado({ tipo: 'enviando', previaUrl, margens, capturadoEm });
    let jpeg: Blob | null;
    try {
      jpeg = await prepararParaEnvio(imagem.current, margens);
    } catch {
      voltar(ERRO_PREPARAR);
      return;
    }
    if (!jpeg) {
      voltar(ERRO_PREPARAR);
      return;
    }
    try {
      const resposta = await fetch(ROTAS.enviarPrint, {
        method: 'POST',
        body: montarEnvio(jpeg, capturadoEm),
      });
      if (resposta.status === 413) {
        voltar(ERRO_TAMANHO);
        return;
      }
      const resultado = await lerResultado(resposta);
      if (!resultado.ok) {
        voltar(resultado.mensagem);
        return;
      }
      window.location.assign(resultado.redirecionarPara ?? vm.hrefDestino);
    } catch {
      voltar(ERRO_REDE);
    }
  }

  return (
    <ConteudoEnviarPrint
      vm={vm}
      estado={estado}
      aoEscolherArquivo={(arquivo) => void escolher(arquivo)}
      aoMudarMargem={mudarMargem}
      aoMudarData={mudarData}
      aoEnviar={() => void enviar()}
      aoTrocarImagem={() => document.getElementById('arquivo-print')?.click()}
    />
  );
}
