// QA r2 da A28: variações de segredo (itemId) na exportação, depois da correção d2a9878.
// Cobre texto JSON, jsonb aninhado, arrays de objetos, caixa variada, item.id e JSON inválido.
// Dados sintéticos. `it.fails` = bug real conhecido: a suíte passa enquanto o bug existir.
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

describe('texto JSON inválido: fica como está, sem quebrar (comportamento pedido)', () => {
  it('JSON inválido com itemId: não lança e o texto volta igual', () => {
    const texto = `{"itemId":"${S}",`;
    const { json } = exportar(tabelaTexto(texto));
    const lido = JSON.parse(json) as { tabelas: { sync_logs: { error_message: unknown }[] } };
    expect(lido.tabelas.sync_logs[0]!.error_message).toBe(texto);
  });
});

describe('BUG (alta, achado r2): JSON válido precedido de texto ainda vaza o segredo', () => {
  // Sonda com o código de d2a9878: `Erro: {"itemId":"..."}` sai com o id em JSON e em CSV.
  // A correção só olha texto que COMEÇA com { ou [; o prefixo faz o texto passar sem limpeza.
  it.fails('BUG (alta): error_message "Erro: {\\"itemId\\":...}" não pode sair com o id', () => {
    const { json, csv } = exportar(tabelaTexto(`Erro: {"itemId":"${S}"}`));
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
  });

  it.fails(
    'BUG (alta): jsonb com texto "Falhou: {\\"itemId\\":...}" não pode sair com o id',
    () => {
      const { json } = exportar(tabelaJsonb({ bruto: `Falhou: {"itemId":"${S}"}` }));
      expect(json).not.toContain(S);
    },
  );
});
