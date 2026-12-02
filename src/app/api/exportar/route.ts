// Rota fina do contrato (ADR-0031): só repassa para a FonteDeDados. A regra fica na fonte.
import { obterFonte } from '../../../composicao/fonte';
import { FORMATOS_EXPORTACAO, type FormatoExportacao } from '../../../contrato';

const ehFormato = (v: string | null): v is FormatoExportacao =>
  (FORMATOS_EXPORTACAO as readonly (string | null)[]).includes(v);

export async function GET(request: Request): Promise<Response> {
  const formato = new URL(request.url).searchParams.get('formato');
  if (!ehFormato(formato)) {
    return Response.json(
      { ok: false, mensagem: 'Escolha o formato: json ou csv.' },
      { status: 400 },
    );
  }
  const fonte = await obterFonte();
  const arquivo = await fonte.exportar(formato);
  return new Response(arquivo.conteudo, {
    headers: {
      'content-type': arquivo.tipoConteudo,
      'content-disposition': `attachment; filename="${arquivo.nomeArquivo}"`,
      'cache-control': 'no-store',
    },
  });
}
