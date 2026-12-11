// Só navegador: decodifica, recorta, recodifica em JPEG (o que já descarta o EXIF), garante o
// limite de tamanho do contrato e limpa qualquer metadado que tenha sobrado.

import { LIMITES_UPLOAD } from '../../contrato';
import { cabeNoLimite, calcularAreaRecorte, removerMetadadosJpeg } from './envio-print';
import type { MargensRecorte } from './envio-print';

export interface ImagemLida {
  bitmap: ImageBitmap;
  largura: number;
  altura: number;
}

/** Abre a imagem já na orientação certa (a foto do celular pode vir girada no EXIF). */
export async function lerImagem(arquivo: Blob): Promise<ImagemLida> {
  const bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  return { bitmap, largura: bitmap.width, altura: bitmap.height };
}

function paraJpeg(canvas: HTMLCanvasElement, qualidade: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, LIMITES_UPLOAD.tipoEnviado, qualidade);
  });
}

const QUALIDADES = [0.9, 0.8, 0.7, 0.6, 0.5];
const ESCALAS = [1, 0.75, 0.5, 0.35];

/** Devolve o JPEG recortado, sem metadados e dentro do limite, ou `null` se não couber. */
export async function prepararParaEnvio(
  imagem: ImagemLida,
  margens: MargensRecorte,
): Promise<Blob | null> {
  try {
    return await prepararSemTratarErro(imagem, margens);
  } catch {
    // Falha ao preparar (por exemplo, toBlob devolveu PNG): a tela mostra o erro de preparo.
    return null;
  }
}

async function prepararSemTratarErro(
  imagem: ImagemLida,
  margens: MargensRecorte,
): Promise<Blob | null> {
  const area = calcularAreaRecorte(imagem.largura, imagem.altura, margens);
  for (const escala of ESCALAS) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(area.largura * escala));
    canvas.height = Math.max(1, Math.round(area.altura * escala));
    const contexto = canvas.getContext('2d');
    if (!contexto) return null;
    // Fundo branco: PNG com transparência viraria preto no JPEG.
    contexto.fillStyle = 'white';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.drawImage(
      imagem.bitmap,
      area.x,
      area.y,
      area.largura,
      area.altura,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    for (const qualidade of QUALIDADES) {
      const blob = await paraJpeg(canvas, qualidade);
      // `toBlob` sem resultado nesta escala: tenta a próxima escala, menor.
      if (!blob) break;
      const limpo = removerMetadadosJpeg(new Uint8Array(await blob.arrayBuffer()));
      if (cabeNoLimite(limpo.length)) {
        return new Blob([limpo as BlobPart], { type: LIMITES_UPLOAD.tipoEnviado });
      }
    }
  }
  return null;
}
