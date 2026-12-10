import { describe, expect, it } from 'vitest';
import {
  formatStructureReportMarkdown,
  generateStructureReport,
  sanitizeSchemaKey,
} from '../../scripts/probe/structure-report';
import type { ProbeRawData } from '../../scripts/probe/pluggy-client';

// Dados sintéticos: nenhum valor real. Cobre a 2ª rodada de QA do A15 (#148).

const DYNAMIC = '<dynamic_key>';

describe('QA rodada 2 — A15: chaves dinâmicas com dados pessoais e financeiros', () => {
  const sensitiveShapes: Record<string, string> = {
    email: 'joao.silva@exemplo.com.br',
    cpfFormatado: '123.456.789-09',
    cpfSemPontuacao: 'cpf12345678909',
    cpfEmSegmentos: 'cpf_123_456_789_09',
    cartao: '4111111111111111',
    cartaoPrefixado: 'cartao_4111111111111111',
    uuidSemUnderscore: 'a1b2c3d4e5f67890abcdef1234567890',
    uuidComHifen: 'a1b2c3d4-e5f6-4789-8abc-0123456789ef',
    chaveComEspacos: 'conta 0001 12345-6',
    acentuado: 'Conta João',
    muitoLonga: 'x'.repeat(41),
    tokenComDigito: 'tok_live_9f8e7d6c5b4a3210',
    hexLongoSemDigito: 'deadbeefcafebabe',
  };

  for (const [label, key] of Object.entries(sensitiveShapes)) {
    it(`sanitizeSchemaKey substitui chave "${label}" (${key})`, () => {
      expect(sanitizeSchemaKey(key)).toBe(DYNAMIC);
    });
  }

  it('preserva campos legítimos da API (camelCase/snake_case curtos)', () => {
    for (const key of ['itemId', 'accountId', 'taxes2', 'issuerCNPJ', 'currencyCode']) {
      expect(sanitizeSchemaKey(key)).toBe(key);
    }
  });

  // Brecha: chave alfabética (nome de pessoa, estabelecimento, apelido) passa intacta.
  // O relatório é público (docs/probe-report.md), então um nome vazado é dado pessoal.
  it('BRECHA: chave só com letras que é nome de pessoa não deve sair no relatório', () => {
    expect(sanitizeSchemaKey('MariaSilva')).toBe(DYNAMIC);
    expect(sanitizeSchemaKey('joaodasilva')).toBe(DYNAMIC);
  });

  it('BRECHA (ponta a ponta): nome de pessoa em chave dinâmica não aparece no JSON nem no Markdown', () => {
    const nome = 'MariaSilvaOliveira';
    const raw: ProbeRawData = {
      collectedAt: '2026-12-08T12:00:00.000Z',
      endpoints: [],
      items: [
        {
          item: {
            status: 'UPDATED',
            statusDetail: { [nome]: { ok: true } },
          },
          resources: { available: false, httpStatus: 404, payload: null },
          accountsPagesFetched: 1,
          investments: { available: false, httpStatus: 404, payload: null, results: [] },
          accounts: [],
        },
      ],
    };
    const report = generateStructureReport(raw, { generatedAt: '2026-12-08T12:00:00.000Z' });
    expect(JSON.stringify(report)).not.toContain(nome);
    expect(formatStructureReportMarkdown(report)).not.toContain(nome);
  });

  it('valores em centavos e saldos não aparecem no relatório de estrutura', () => {
    const valores = ['1234567', '-98765', '4500'];
    const raw: ProbeRawData = {
      collectedAt: '2026-12-08T12:00:00.000Z',
      endpoints: [],
      items: [
        {
          item: { status: 'UPDATED' },
          resources: { available: false, httpStatus: 404, payload: null },
          accountsPagesFetched: 1,
          investments: { available: false, httpStatus: 404, payload: null, results: [] },
          accounts: [
            {
              account: { type: 'BANK', subtype: 'CHECKING_ACCOUNT', balance: 1234567.89 },
              transactionsPagesFetched: 1,
              transactions: [
                { amount: -98765, description: 'Mercado sintetico', date: '2026-12-01' },
                { amount: 4500, description: 'Salario sintetico', date: '2026-12-02' },
              ],
              bills: { queried: false, available: false, httpStatus: null, results: [] },
            },
          ],
        },
      ],
    };
    const report = generateStructureReport(raw, { generatedAt: '2026-12-08T12:00:00.000Z' });
    const json = JSON.stringify(report);
    const md = formatStructureReportMarkdown(report);
    for (const v of valores) {
      expect(json).not.toContain(v);
      expect(md).not.toContain(v);
    }
    expect(json).not.toContain('Mercado sintetico');
    expect(md).not.toContain('Salario sintetico');
  });
});
