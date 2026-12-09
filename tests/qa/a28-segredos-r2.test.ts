// QA r2 da A28: variações de segredo (itemId) na exportação, depois da correção d2a9878.
// Cobre texto JSON, jsonb aninhado, arrays de objetos, caixa variada, item.id e JSON inválido.
// Dados sintéticos.
import { describe, expect, it } from 'vitest';
import {
  prepararTabelas,
  serializarCsv,
  serializarJson,
  type TabelaBruta,
} from '../../src/application/exportar';

const S = 'ITEM-SINTETICO-1';

function exportar(tabelas: TabelaBruta[]): { json: string; csv: string } {
  const p = prepararTabelas(tabelas);
  return { json: serializarJson(p, new Date(0)), csv: serializarCsv(p) };
}

const tabelaTexto = (texto: string): TabelaBruta[] => [
  {
    nome: 'sync_logs',
    colunas: ['id', 'error_message'],
    linhas: [{ id: 's1', error_message: texto }],
  },
];

const tabelaJsonb = (meta: unknown): TabelaBruta[] => [
  {
    nome: 'transactions',
    colunas: ['id', 'metadata'],
    linhas: [{ id: 't1', metadata: meta as object }],
  },
];

describe('texto JSON válido em coluna de texto: segredo não sai (JSON e CSV)', () => {
  it.each([
    ['itemId direto com mensagem', `{"itemId":"${S}","mensagem":"falhou"}`],
    ['ITEMID em caixa alta', `{"ITEMID":"${S}"}`],
    ['item_id com underline', `{"item_id":"${S}"}`],
    ['Item-Id com hífen', `{"Item-Id":"${S}"}`],
    ['item id com espaço', `{"item id":"${S}"}`],
    ['item.id aninhado', `{"item":{"id":"${S}","status":"UPDATED"}}`],
    ['Item com ID em caixa variada', `{"Item":{"ID":"${S}"}}`],
    ['item.id dentro de array', `[{"item":{"id":"${S}"}},{"x":1}]`],
    ['itemId em array de objetos', `[{"itemId":"${S}"},{"itemId":"${S}"}]`],
    ['itemId em dois níveis', `{"a":{"b":{"itemId":"${S}"}}}`],
    ['espaço e quebra antes do JSON', `  \n{"itemId":"${S}"}`],
    ['JSON como string dentro de array', `["{\\"itemId\\":\\"${S}\\"}"]`],
  ])('%s', (_nome, texto) => {
    const { json, csv } = exportar(tabelaTexto(texto));
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
  });
});

describe('segredo dentro de jsonb (em qualquer profundidade): não sai', () => {
  it.each([
    [
      'texto JSON com itemId em dois níveis dentro de jsonb',
      { bruto: `{"a":{"b":{"itemId":"${S}"}}}` },
    ],
    ['array de objetos com itemId', { lista: [{ itemId: S }, { itemId: S, n: 2 }] }],
    ['item.id profundo', { transacao: { item: { id: S } } }],
    ['item.id dentro de array', { x: [{ item: [{ id: S }] }] }],
    ['Item.ID em caixa variada', { Item: { ID: S } }],
    ['ITEMID em texto dentro de jsonb', { bruto: `{"ITEMID":"${S}"}` }],
    ['array de texto com JSON de segredo', { lista: [`{"itemId":"${S}"}`] }],
    ['texto com item.id dentro de jsonb', { bruto: `{"item":{"id":"${S}"}}` }],
  ])('%s', (_nome, meta) => {
    const { json, csv } = exportar(tabelaJsonb(meta));
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
  });
});

describe('texto JSON inválido: não quebra, segue string e sem o segredo', () => {
  it('JSON inválido com itemId: não lança, volta string sem o id', () => {
    const texto = `{"itemId":"${S}",`;
    const { json } = exportar(tabelaTexto(texto));
    const lido = JSON.parse(json) as { tabelas: { sync_logs: { error_message: unknown }[] } };
    const m = lido.tabelas.sync_logs[0]!.error_message;
    expect(typeof m).toBe('string');
    expect(m).not.toContain(S);
  });
});

describe('corrigido (alta, achado r2): JSON válido precedido de texto não vaza o segredo', () => {
  it('BUG (alta): error_message "Erro: {\\"itemId\\":...}" não pode sair com o id', () => {
    const { json, csv } = exportar(tabelaTexto(`Erro: {"itemId":"${S}"}`));
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
  });

  it('BUG (alta): jsonb com texto "Falhou: {\\"itemId\\":...}" não pode sair com o id', () => {
    const { json } = exportar(tabelaJsonb({ bruto: `Falhou: {"itemId":"${S}"}` }));
    expect(json).not.toContain(S);
  });
});

describe('barreira por padrão de chave em texto livre', () => {
  it.each([
    ['chave=valor', `falha itemId=${S} ao sincronizar`],
    ['chave: valor', `item_id: ${S}`],
    ['JSON inválido', `{"itemId":"${S}",`],
    ['valor sem aspas no JSON', `Erro {"itemId": ${S} }`],
    ['aspas escapadas', `x {\\"itemId\\":\\"${S}\\"}`],
    ['Item-Id em caixa variada', `ITEM-ID = ${S}`],
  ])('%s', (_n, texto) => {
    const { json, csv } = exportar(tabelaTexto(texto));
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
  });

  it('texto continua string e o resto da mensagem é preservado', () => {
    const { json } = exportar(tabelaTexto(`Erro: {"itemId":"${S}"} fim`));
    const lido = JSON.parse(json) as { tabelas: { sync_logs: { error_message: unknown }[] } };
    const m = lido.tabelas.sync_logs[0]!.error_message;
    expect(typeof m).toBe('string');
    expect(m).toContain('Erro:');
    expect(m).toContain('fim');
  });
});

describe('barreira por valor: o id secreto do servidor some de qualquer texto', () => {
  const ex = (tabelas: TabelaBruta[]) => {
    const p = prepararTabelas(tabelas, [S, 'curto']);
    return { json: serializarJson(p, new Date(0)), csv: serializarCsv(p) };
  };

  it('solto num texto qualquer', () => {
    const { json, csv } = ex(tabelaTexto(`conexão ${S} expirou`));
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
    expect(json).toContain('[removido]');
  });

  it('em descrição de transação', () => {
    const { json, csv } = ex([
      {
        nome: 'transactions',
        colunas: ['id', 'description'],
        linhas: [{ id: 't', description: `PIX ${S}` }],
      },
    ]);
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
  });

  it('em metadata (valor, array e chave)', () => {
    const { json, csv } = ex(tabelaJsonb({ obs: `ref ${S}`, lista: [S], [S]: 1 }));
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
  });

  it('valor curto (< 6) não apaga texto comum', () => {
    const { json } = ex(tabelaTexto('um texto curto aqui'));
    expect(json).toContain('um texto curto aqui');
  });
});
