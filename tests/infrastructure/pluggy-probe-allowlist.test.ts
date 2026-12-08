import { describe, expect, it } from 'vitest';
import { generateStructureReport, sanitizeSchemaKey } from '../../scripts/probe/structure-report';
import { KNOWN_PLUGGY_KEYS } from '../../scripts/probe/pluggy-known-keys';
import type { ProbeRawData } from '../../scripts/probe/pluggy-client';

// Dados sintéticos. A15 (#148), rodada 2: allowlist fail-closed de chaves.
const DYNAMIC = '<dynamic_key>';

describe('A15: allowlist de chaves da API Pluggy', () => {
  it('chaves conhecidas passam; chaves só com letras fora da lista viram <dynamic_key>', () => {
    for (const key of ['id', 'itemId', 'statusDetail', 'creditCardMetadata', 'issuerCNPJ']) {
      expect(sanitizeSchemaKey(key)).toBe(key);
    }
    for (const key of ['MariaSilva', 'joaodasilva', 'Padaria', 'apelido', 'Itemid', 'ID']) {
      expect(sanitizeSchemaKey(key)).toBe(DYNAMIC);
    }
  });

  it('nenhuma chave da lista seria rejeitada pelas defesas estruturais', () => {
    for (const key of KNOWN_PLUGGY_KEYS) {
      expect(key).toMatch(/^[A-Za-z][A-Za-z0-9]{0,39}$/);
      expect(sanitizeSchemaKey(key)).toBe(key);
    }
  });

  it('no relatório, chave desconhecida some e a conhecida permanece', () => {
    const raw: ProbeRawData = {
      collectedAt: '2026-12-08T12:00:00.000Z',
      endpoints: [],
      items: [
        {
          item: { status: 'UPDATED', statusDetail: { PedroSouza: { isUpdated: true } } },
          resources: { available: false, httpStatus: 404, payload: null },
          accountsPagesFetched: 1,
          investments: { available: false, httpStatus: 404, payload: null, results: [] },
          accounts: [],
        },
      ],
    };
    const json = JSON.stringify(generateStructureReport(raw, { generatedAt: raw.collectedAt }));
    expect(json).not.toContain('PedroSouza');
    expect(json).toContain('statusDetail');
    expect(json).toContain(DYNAMIC);
  });
});
