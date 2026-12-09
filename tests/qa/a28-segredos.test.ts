// QA da A28 (independente do dev): vazamento de segredo na exportação.
// Todos os valores são sintéticos. `it.fails` = bug real conhecido: a suíte passa enquanto o
// bug existe, e quebra quando ele for corrigido (aí o teste vira `it` comum).
import { describe, expect, it } from 'vitest';
import {
  exportarDados,
  type RepositorioExportacao,
  type TabelaBruta,
  type ValorBruto,
} from '../../src/application/exportar';

const agora = () => new Date('2026-12-08T12:00:00Z');
const S = 'QA-SEGREDO-ABC123';

async function exportar(tabelas: TabelaBruta[], formato: 'json' | 'csv') {
  const repo: RepositorioExportacao = { lerTudo: () => Promise.resolve(tabelas) };
  return (await exportarDados({ repositorio: repo, agora }, formato)).conteudo;
}

const tabelaTx = (metadata: ValorBruto): TabelaBruta[] => [
  {
    nome: 'transactions',
    colunas: ['id', 'description', 'amount', 'metadata'],
    linhas: [{ id: 't1', description: 'Teste sintético', amount: -100n, metadata }],
  },
];

/** Todas as chaves de um JSON, em qualquer profundidade. */
function chavesProfundas(v: unknown, acc: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => chavesProfundas(x, acc));
  else if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      acc.push(k);
      chavesProfundas(x, acc);
    }
  }
  return acc;
}

describe('segredos em metadata: variações de nome de campo', () => {
  const chaves = [
    'itemId',
    'ItemID',
    'ITEMID',
    'item_id',
    'Item-Id',
    'item id',
    'externalItemId',
    'external_item_id',
    'accessToken',
    'access_token',
    'API_KEY',
    'apiKey',
    'x-api-key',
    'client-secret',
    'Authorization',
    'Cookie',
    'senha',
    'Password',
  ];

  it.each(chaves)('chave %s é removida em qualquer profundidade (JSON e CSV)', async (chave) => {
    const meta = {
      externo: { lista: [[{ [chave]: S, ok: 1 }]] },
      topo: [{ [chave]: { valor: S } }],
    };
    const json = await exportar(tabelaTx(meta), 'json');
    const csv = await exportar(tabelaTx(meta), 'csv');
    expect(json).not.toContain(S);
    expect(csv).not.toContain(S);
    const nomes = chavesProfundas(JSON.parse(json)).map((k) => k.toLowerCase());
    expect(nomes).not.toContain(chave.toLowerCase());
    // o que não é segredo continua
    expect(json).toContain('"ok": 1');
  });

  it('não remove chaves legítimas parecidas (identityKey, external_account_id)', async () => {
    const meta = { identityKey: 'k#1', external_account_id: 'CONTA-QA', itemsCount: 2 };
    const json = JSON.parse(await exportar(tabelaTx(meta), 'json')) as {
      tabelas: { transactions: { metadata: Record<string, unknown> }[] };
    };
    expect(json.tabelas.transactions[0]!.metadata).toEqual(meta);
  });

  it('coluna cujo nome contém item_id é cortada mesmo que a porta a entregue', async () => {
    const tabelas: TabelaBruta[] = [
      {
        nome: 'x',
        colunas: ['id', 'item_id', 'token_hint'],
        linhas: [{ id: 1, item_id: S, token_hint: S }],
      },
    ];
    const csv = await exportar(tabelas, 'csv');
    expect(csv).not.toContain(S);
    expect(csv).not.toContain('item_id');
  });
});

describe('segredos por valor, não por nome (lacunas conhecidas)', () => {
  // Leitura do código: `paraJsonFinal` faz JSON.parse em todo texto que começa com { ou [,
  // DEPOIS da limpeza. Um texto que é JSON com chave proibida volta com a chave.
  it.fails(
    'BUG: texto (sync_logs.error_message) que é JSON com itemId não pode sair com itemId (JSON e CSV)',
    async () => {
      const tabelas: TabelaBruta[] = [
        {
          nome: 'sync_logs',
          colunas: ['id', 'error_message'],
          linhas: [{ id: 's1', error_message: `{"itemId":"${S}","mensagem":"falhou"}` }],
        },
      ];
      expect(await exportar(tabelas, 'json')).not.toContain(S);
      expect(await exportar(tabelas, 'csv')).not.toContain(S);
    },
  );

  it.fails('BUG: jsonb cujo valor é string JSON com itemId não pode sair com itemId', async () => {
    const meta = { bruto: `{"itemId":"${S}"}` };
    expect(await exportar(tabelaTx(meta), 'json')).not.toContain(S);
  });

  it.fails('BUG: itemId aninhado como item.id (sem o nome "itemId") não pode sair', async () => {
    // [VERIFICAR] se o payload real da Pluggy tem esse formato; o teste fixa o risco.
    const meta = { item: { id: S, status: 'UPDATED' } };
    expect(await exportar(tabelaTx(meta), 'json')).not.toContain(S);
  });
});
