// Rota fina do contrato (ADR-0031): só repassa para a FonteDeDados. A regra fica na fonte.
import { obterFonte } from '../../../../composicao/fonte';
import { LIMITES_UPLOAD } from '../../../../contrato';

export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const imagem = form?.get('imagem');
  const capturadoEm = form?.get('capturadoEm');
  if (!(imagem instanceof Blob) || typeof capturadoEm !== 'string') {
    return Response.json(
      { ok: false, mensagem: 'Envie uma imagem do extrato e a data em que ela foi capturada.' },
      { status: 400 },
    );
  }
  if (imagem.size > LIMITES_UPLOAD.bytesMaximo) {
    return Response.json(
      { ok: false, mensagem: 'A imagem é grande demais. Recorte a lista e tente de novo.' },
      { status: 413 },
    );
  }
  const fonte = await obterFonte();
  const resultado = await fonte.receberPrint({ imagem, capturadoEm });
  return Response.json(resultado, { status: resultado.ok ? 200 : 422 });
}
