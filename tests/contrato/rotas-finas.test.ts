import { describe, expect, it } from 'vitest';
import { GET } from '../../src/app/api/exportar/route';
import { POST } from '../../src/app/api/importar/print/route';

// ADR-0031: as rotas do contrato só repassam para a fonte (aqui, a de prévia).

describe('rota de exportação', () => {
  it('recusa formato desconhecido', async () => {
    const r = await GET(new Request('http://x/api/exportar?formato=pdf'));
    expect(r.status).toBe(400);
  });

  it('baixa o CSV da fonte como anexo', async () => {
    const r = await GET(new Request('http://x/api/exportar?formato=csv'));
    expect(r.status).toBe(200);
    expect(r.headers.get('content-disposition')).toMatch(/attachment; filename=".+\.csv"/);
  });
});

describe('rota de envio de print', () => {
  it('recusa requisição sem imagem', async () => {
    const r = await POST(
      new Request('http://x/api/importar/print', { method: 'POST', body: new FormData() }),
    );
    expect(r.status).toBe(400);
  });

  it('recusa imagem acima do limite', async () => {
    const form = new FormData();
    form.set('imagem', new Blob([new Uint8Array(4_500_001)], { type: 'image/jpeg' }));
    form.set('capturadoEm', '2026-10-28');
    const r = await POST(
      new Request('http://x/api/importar/print', { method: 'POST', body: form }),
    );
    expect(r.status).toBe(413);
  });

  it('repassa para a fonte e devolve o resultado', async () => {
    const form = new FormData();
    form.set('imagem', new Blob([new Uint8Array(10)], { type: 'image/jpeg' }));
    form.set('capturadoEm', '2026-10-28');
    const r = await POST(
      new Request('http://x/api/importar/print', { method: 'POST', body: form }),
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true });
  });
});
