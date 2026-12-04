import { describe, it } from 'vitest';

/**
 * Issue #141 (A9) — Casos de teste da Tarefa 5 (docs/spec/Fase0_roteiro.md; spec 5.5).
 *
 * Escritos ANTES do código para aprovação do dono; serão implementados na issue #143 (A11)
 * em `src/domain/transfers/`.
 *
 * Contrato alvo (TypeScript puro em `src/domain/transfers/`, usando `NormalizedTransaction` e `Cents`):
 * ```ts
 * export interface DetectTransfersOptions {
 *   // Janela máxima em dias corridos entre a data da saída e a data da entrada (>= 0).
 *   windowDays: number;
 * }
 *
 * export interface TransferMatch {
 *   outflowIndex: number;
 *   inflowIndex: number;
 *   confidence: 'high' | 'medium';
 * }
 *
 * export function detectTransfers(
 *   txs: readonly NormalizedTransaction[],
 *   opts: DetectTransfersOptions,
 * ): TransferMatch[];
 * ```
 *
 * Critério de desempate determinístico (quando há mais de um candidato válido na janela):
 * 1. Menor diferença absoluta de dias civis (`|dateIn - dateOut|`).
 * 2. Maior confiança: pares onde os dois lados têm sinal forte de transferência
 *    (`type === 'transfer'` ou descrição compatível com transferência/Pix entre contas próprias)
 *    têm `confidence: 'high'` e vencem candidatos `'medium'`.
 * 3. Empate restante: desempate determinístico por ordem canônica dos campos da transação
 *    (`date`, `time ?? ''`, `accountRef`, `description`), nunca pela ordem do array de entrada.
 */

describe('detectTransfers (A9 → implementação em A11)', () => {
  describe('pareamento básico e janela de datas', () => {
    it.todo(
      'casa par simples no mesmo dia: Santander -R$ 1.000,00 (2026-10-10) e Nubank +R$ 1.000,00 (2026-10-10) com confidence high',
    );
    it.todo(
      'casa dentro da janela: saída em 2026-10-10 e entrada em 2026-10-11 (1 dia de diferença) com windowDays = 2',
    );
    it.todo(
      'casa no limite exato da janela: saída em 2026-10-10 e entrada em 2026-10-12 (2 dias de diferença) com windowDays = 2',
    );
    it.todo(
      'casa em virada de mês e ano dentro da janela: 2026-12-31 e 2027-01-01 (1 dia de diferença) com windowDays = 2',
    );
    it.todo(
      'casa quando a data da entrada aparece 1 dia antes da saída por compensação bancária, dentro de |diff| <= windowDays',
    );
    it.todo(
      'não casa fora da janela: saída em 2026-10-10 e entrada em 2026-10-15 (5 dias) com windowDays = 2',
    );
    it.todo('com windowDays = 0, casa apenas transações na mesma data civil e rejeita 1 dia');
    it.todo(
      'rejeita windowDays negativo ou não inteiro seguro (lança erro com código estruturado)',
    );
  });

  describe('exclusividade 1:1 e proteção contra falsos pares', () => {
    it.todo(
      'pareia 1:1 sem reutilizar índice: duas saídas de -R$ 100,00 e duas entradas de +R$ 100,00 na mesma janela geram exatamente 2 pares disjuntos',
    );
    it.todo(
      'quando há duas saídas de -R$ 100,00 e apenas uma entrada de +R$ 100,00, gera exatamente 1 par e deixa a segunda saída sem par',
    );
    it.todo('não casa saída e entrada na mesma conta (mesmo accountRef nos dois lados)');
    it.todo(
      'saída sem par (ex.: transferência de -R$ 300,00 para conta não conectada como Caju) fica fora dos pares e não é reclassificada como despesa',
    );
    it.todo(
      'não casa quando valores têm mesmo módulo mas um lado é credit_card_purchase (compra no cartão não é transferência)',
    );
    it.todo(
      'não casa quando um lado é credit_card_payment (pagamento de fatura tem regra própria na Tarefa 6)',
    );
    it.todo(
      'não casa quando um lado é investment (movimento para caixinha ou resgate tem regra própria) ou refund',
    );
    it.todo(
      'não casa quando ambos têm mesmo sinal (duas saídas -R$ 100,00 ou duas entradas +R$ 100,00)',
    );
    it.todo('não casa quando há diferença de 1 centavo (-R$ 100,00 vs +R$ 100,01)');
    it.todo('não casa transações com valor zero (0 centavos)');
  });

  describe('desempate determinístico, confiança e imutabilidade', () => {
    it.todo(
      'desempate por proximidade: entre entrada no mesmo dia (0 dias) e entrada 2 dias depois, escolhe a de 0 dias',
    );
    it.todo(
      'desempate por confiança: na mesma data, par com type transfer / descrição de transferência (high) vence candidato genérico (medium)',
    );
    it.todo(
      'determinismo sob permutações: embaralhar a ordem do array de entrada produz exatamente o mesmo pareamento lógico',
    );
    it.todo(
      'não muta o array de entrada nem os objetos NormalizedTransaction; lista vazia retorna []',
    );
  });
});
