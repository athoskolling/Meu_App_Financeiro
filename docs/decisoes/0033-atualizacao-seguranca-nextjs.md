# 0033 — Atualização de segurança do Next.js (`16.4.1` → `^16.5.0`)

- **Status:** proposta (aguarda aprovação do dono — Issue #132 `A1`)
- **Gate / Parte:** Parte A — Gate A1 (`#132 A1`, substitui `#123`)
- **Spec:** `docs/spec/Meu_financeiro.md`, seções 6 e 14
- **Complementa:** ADR-0019 (dependências do app exigem aprovação explícita do dono antes da alteração em `package.json` / `pnpm-lock.yaml`)

## Contexto

O `package.json` atual fixa `"next": "^16.4.1"` e o `pnpm-lock.yaml` resolve exatamente `next@16.4.1`. Conforme registrado na issue `#123` (substituída pela `#132 A1`) e confirmado em **02/12/2026** via `pnpm audit --json`, existem **7 avisos oficiais de segurança (GitHub Security Advisories)** afetando `next` até `16.4.4`, todos corrigidos a partir da versão **`16.4.5`**:

| Advisory | Severidade | Versões afetadas | Corrigida em | Resumo |
| --- | --- | --- | --- | --- |
| `GHSA-f3mh-rxg3-f5g2` | moderate | `>=16.0.0 <=16.4.4` | `>=16.4.5` | Exposição de cookie `HttpOnly` via header interno de resposta em rotas Edge runtime |
| `GHSA-pc58-hwjq-p385` | moderate | `>=16.0.0 <=16.4.4` | `>=16.4.5` | Injeção e exposição de resposta entre clientes em apps self-hosted que repassam respostas `fetch` |
| `GHSA-7qx7-33qx-rqx2` | moderate | `>=16.0.0 <=16.4.4` | `>=16.4.5` | Contorno de rejeição de SVG na otimização de imagens |
| `GHSA-rhh4-g77r-r9qj` | moderate | `>=16.0.0 <=16.4.4` | `>=16.4.5` | Vazamento e envenenamento de cache entre usuários em `use cache` com argumentos binários |
| `GHSA-vc7v-qv4w-wrv8` | moderate | `>=16.2.0 <=16.4.4` | `>=16.4.5` | Vazamento de cache entre valores de root params em funções `use cache` aninhadas |
| `GHSA-mfr8-8qww-v76h` | moderate | `>=16.3.0 <=16.4.4` | `>=16.4.5` | Exposição de informações entre root params com `use cache` via `unstable_cache()` |
| `GHSA-vvgp-ww4w-46vf` | moderate | `>=16.4.0 <=16.4.4` | `>=16.4.5` | Envenenamento de cache de fallback shells em Cache Components via route params |

Em especial, `GHSA-f3mh-rxg3-f5g2` (exposição de cookie `HttpOnly`) impacta diretamente a superfície de autenticação que será construída na `#135 (A4)`, e a versão `16.4.1` aciona avisos de segurança no build/deploy.

## Decisão (proposta)

1. Atualizar `"next"` em `package.json` de `"^16.4.1"` para **`"^16.5.0"`** (versão estável mais recente da linha 16 conferida em 02/12/2026 via `pnpm view next version`, compatível com `react@^19.3.1` e `react-dom@^19.3.1` já instalados) e regenerar o `pnpm-lock.yaml` na branch `parte-a/A1` após aprovação desta ADR.
2. Confirmar na execução da `parte-a/A1` que:
   - `pnpm build` conclui sem erro nem aviso de vulnerabilidade;
   - `pnpm audit --prod` termina com **0 vulnerabilidades** nas dependências de produção;
   - `pnpm typecheck && pnpm lint && pnpm test && pnpm format:check` permanecem verdes.
3. **Fora de escopo desta ADR (transparência de `pnpm audit`):**
   - O `pnpm audit` completo reporta também 1 vulnerabilidade crítica em `cross-spawn@7.0.6` (`GHSA-ghv9-86vm-4v8m`, injeção em `.bat` no Windows) e 2 moderadas em `minimatch@10.2.6` (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`). Ambas são transitivas **somente de `devDependencies`** (`eslint@10.12.0` / `typescript-eslint@8.71.2`), não entram no bundle de produção e ficam fora da `#132 (A1)` para não adicionar overrides nem trocar toolchain sem necessidade; podem ser endereçadas numa atualização futura de `eslint` se os mantenedores subirem as dependências.

## Consequências

- Elimina todos os 7 advisories conhecidos do `next` antes de implementar autenticação (`A4`) e fazer o primeiro deploy na Vercel (`A8`).
- Nenhuma outra dependência de produção é alterada além do `next` (desta ADR) e dos pacotes aprovados na ADR-0027.
- A mudança no `package.json` e `pnpm-lock.yaml` só entra na branch `parte-a/A1` depois que o dono aprovar e mesclar este PR (`cto/a1-adr`).

## Aprovação do dono

- [ ] Aprovo atualizar `"next"` para `"^16.5.0"` na issue `#132 (A1)` para fechar os 7 advisories de segurança listados acima.
