import { describe, expect, it } from 'vitest';
import { verificarLimites } from '../../tools/ci/limites';

describe('limites das branches (ADR-0025 e ADR-0031)', () => {
  it('parte-a aceita domínio, aplicação, infraestrutura, API, banco, scripts, QA e dependências', () => {
    const r = verificarLimites('parte-a/A4', [
      'src/domain/transactions/identity.ts',
      'src/application/lancamento-manual.ts',
      'src/infrastructure/database/schema.ts',
      'src/app/api/auth/login/route.ts',
      'src/proxy.ts',
      'src/instrumentation.ts',
      'drizzle/0000_inicio.sql',
      'config/drizzle.config.ts',
      'scripts/probe/sondar.ts',
      'vercel.json',
      'infra/.env.example',
      'tests/domain/identity.test.ts',
      'tests/integration/rls.test.ts',
      'tests/qa/a4-qa.test.ts',
      'package.json',
      'pnpm-lock.yaml',
    ]);
    expect(r.ok).toBe(true);
  });

  it('parte-a recusa telas, contrato, composição e configurações gerais', () => {
    const r = verificarLimites('parte-a/A4', [
      'src/infrastructure/manual.ts',
      'src/app/(app)/page.tsx',
      'src/components/x.tsx',
      'src/contrato/fonte.ts',
      'src/composicao/fonte.ts',
      '.github/workflows/ci.yml',
      'docs/decisoes/0031-x.md',
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.foraDaArea).toEqual([
        'src/app/(app)/page.tsx',
        'src/components/x.tsx',
        'src/contrato/fonte.ts',
        'src/composicao/fonte.ts',
        '.github/workflows/ci.yml',
        'docs/decisoes/0031-x.md',
      ]);
  });

  it('parte-b aceita páginas, componentes, estilos, README, testes de UI, QA e dependências', () => {
    const r = verificarLimites('parte-b/B8', [
      'src/app/(app)/importar/page.tsx',
      'src/app/(app)/importar/acoes.ts',
      'src/components/importar/Recorte.tsx',
      'src/app/globals.css',
      'public/icone.png',
      'README.md',
      'tests/ui/enviar.test.tsx',
      'tests/qa/b8-qa.test.tsx',
      'package.json',
      'pnpm-lock.yaml',
    ]);
    expect(r.ok).toBe(true);
  });

  it('parte-b recusa API, domínio, infraestrutura, banco e contrato', () => {
    const r = verificarLimites('parte-b/B8', [
      'src/components/importar/Recorte.tsx',
      'src/app/api/importar/print/route.ts',
      'src/domain/money/money.ts',
      'src/infrastructure/env.ts',
      'drizzle/0001.sql',
      'src/contrato/viewmodels.ts',
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.foraDaArea).toEqual([
        'src/app/api/importar/print/route.ts',
        'src/domain/money/money.ts',
        'src/infrastructure/env.ts',
        'drizzle/0001.sql',
        'src/contrato/viewmodels.ts',
      ]);
  });

  it('o código da branch precisa ser o código de uma issue da própria parte', () => {
    expect(verificarLimites('parte-a/B3', ['src/domain/a.ts']).ok).toBe(false);
    expect(verificarLimites('parte-b/A3', ['src/components/a.tsx']).ok).toBe(false);
    expect(verificarLimites('parte-a/A3-', ['src/domain/a.ts']).ok).toBe(false);
    expect(verificarLimites('parte-a/A3-Modelo', ['src/domain/a.ts']).ok).toBe(false);
    expect(verificarLimites('parte-a/A-gemini', ['src/domain/a.ts']).ok).toBe(false);
    expect(verificarLimites('parte-a/T2.6', ['src/domain/a.ts']).ok).toBe(false);
  });

  it('aceita o sufixo do modelo (ADR-0036) e continua aceitando o padrão antigo', () => {
    expect(verificarLimites('parte-a/A3', ['src/domain/a.ts']).ok).toBe(true);
    expect(verificarLimites('parte-a/A3-gemini-4-neon-xhigh', ['src/domain/a.ts']).ok).toBe(true);
    expect(verificarLimites('parte-b/B7-opencode-big-pickle', ['src/components/a.tsx']).ok).toBe(
      true,
    );
    expect(verificarLimites('parte-b/B7', ['src/components/a.tsx']).ok).toBe(true);
    // o sufixo não afrouxa a área da parte
    expect(verificarLimites('parte-a/A3-gemini-4-neon-xhigh', ['src/components/a.tsx']).ok).toBe(
      false,
    );
    expect(verificarLimites('integracao/V1', ['README.md']).ok).toBe(true);
    expect(verificarLimites('integracao/V1-gemini-4-neon', ['README.md']).ok).toBe(true);
    expect(verificarLimites('integracao/V1-gemini', ['src/contrato/fonte.ts']).ok).toBe(false);
    expect(verificarLimites('integracao/V1-', ['README.md']).ok).toBe(false);
    // sufixo com `--` ou terminando em `-` é recusado
    expect(verificarLimites('parte-a/A3--x', ['src/domain/a.ts']).ok).toBe(false);
    expect(verificarLimites('parte-b/B7-x-', ['src/components/a.tsx']).ok).toBe(false);
    expect(verificarLimites('parte-b/B7--', ['src/components/a.tsx']).ok).toBe(false);
    expect(verificarLimites('integracao/V1--x', ['README.md']).ok).toBe(false);
  });

  it('integracao/V{n} mexe em qualquer arquivo, menos no contrato', () => {
    expect(
      verificarLimites('integracao/V1', [
        'src/app/(app)/layout.tsx',
        'src/infrastructure/env.ts',
        '.github/workflows/ci.yml',
        'README.md',
      ]).ok,
    ).toBe(true);
    const r = verificarLimites('integracao/V1', ['src/contrato/fonte.ts']);
    expect(r.ok).toBe(false);
    expect(verificarLimites('integracao/x', ['README.md']).ok).toBe(false);
  });

  it('branch de processo (cto/, claude/) mexe em docs e configs, nunca em código', () => {
    expect(
      verificarLimites('cto/reorganizacao-v1', [
        'docs/ESTADO.md',
        'CLAUDE.md',
        '.github/workflows/limites.yml',
        'tools/ci/limites.ts',
        'tests/ci/limites.test.ts',
        '.claude/skills/x/SKILL.md',
      ]).ok,
    ).toBe(true);
    const r = verificarLimites('claude/sessao-x', [
      'docs/ESTADO.md',
      'src/infrastructure/env.ts',
      'src/contrato/fonte.ts',
      'tests/qa/x.test.ts',
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.foraDaArea).toEqual([
        'src/infrastructure/env.ts',
        'src/contrato/fonte.ts',
        'tests/qa/x.test.ts',
      ]);
  });

  it('estrutura/{slug} só vale para mudanças aprovadas em ADR', () => {
    expect(
      verificarLimites('estrutura/contrato-v1', [
        'src/contrato/viewmodels.ts',
        'src/components/painel/ResumoMes.tsx',
        'config/eslint.config.mjs',
      ]).ok,
    ).toBe(true);
    expect(verificarLimites('estrutura/src-camadas', ['src/domain/a.ts']).ok).toBe(true);
    expect(verificarLimites('estrutura/contrato-v2', ['src/contrato/fonte.ts']).ok).toBe(true);
    expect(verificarLimites('estrutura/ponte-modelos', ['tools/ponte/servidor.ts']).ok).toBe(true);
    expect(verificarLimites('estrutura/organizar-raiz', ['config/vitest.config.ts']).ok).toBe(true);
    expect(verificarLimites('estrutura/outra-coisa', ['README.md']).ok).toBe(false);
  });

  it('as branches antigas por equipe deixaram de valer (ADR-0031)', () => {
    expect(verificarLimites('equipe-claude/T2.6', ['src/domain/a.ts']).ok).toBe(false);
    expect(verificarLimites('equipe-gemini/T4.4a', ['src/components/a.tsx']).ok).toBe(false);
    expect(verificarLimites('feature/qualquer', ['README.md']).ok).toBe(false);
  });
});
