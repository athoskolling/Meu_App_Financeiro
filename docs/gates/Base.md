# Gate Base — fundação, núcleo e telas com prévia

> ADR-0031. Índice de todos os gates: `docs/gates/README.md`. Estado do projeto: `docs/ESTADO.md`.

- **Parte:** Base
- **Entrega:** G0 (fechado, v0.0), G1 núcleo de domínio e G2 telas com prévia, já mesclados. Falta o dono assinar.
- **Depende de:** —
- **Tag:** `v0.2`
- **Milestone:** `Base — fundação, núcleo e telas com prévia`
- **Estado:** **fechado em 08/12/2026** pelo dono (tag `v0.2`)

## Issues

- [x] #130 `X1` — Merge dos PRs da reorganização (ADR-0031) e do contrato congelado · **dono**
- [x] #131 `X2` — Fechar o Gate Base (G1 núcleo + G2 telas com prévia) e criar a tag v0.2 · **dono**

## Já entregue (evidência a anexar pelo `cto`)

- G0 Fundação: fechado em 15/10/2026, tag `v0.0` (`docs/historico/gates-g0-g9/G0-fundacao.md`).
- G1 Núcleo de domínio: T1.0a (#13), T1.1 (#12, #16, #17), T1.2 (#18), T1.3 (#113) mesclados; QA em `tests/qa/money-qa.test.ts`, `transactions-qa.test.ts`, `identity-qa.test.ts`.
- G2 Telas com prévia: T2.5 (#30), T2.5b (#114), T4.3a (#115), T4.4a (#126), T3.7a (#127), T5.6a (#128), T5.6b (#129) mesclados, com QA e screenshots nos cartões (`docs/historico/cartoes/`).
- Checklist detalhado antigo: `docs/historico/gates-g0-g9/G1-nucleo-de-dominio.md` e `G2-telas-com-previa.md`.

## Para o dono explicar (sem olhar o código)

> **08/12/2026:** o dono aprovou o gate inteiro e as 6 telas, e dispensou as explicações escritas abaixo (decisão dele, registrada na #131). Elas continuam como roteiro de estudo com o `tutor`.

- [ ] Por que dinheiro é inteiro em centavos e o que muda na borda com o banco.
- [ ] Por que existem dois modos em `assignIdentities` (`complete` e `incremental`).
- [ ] Por que a tela nunca calcula regra financeira, mesmo na prévia.

(Dúvida de conceito? Pergunte ao `tutor`. A explicação final tem de ser sua.)

## Padrão (vale para todo gate)

- [x] Todas as issues acima fechadas, cada uma com QA PASS, parecer do revisor cruzado e merge pelo `cto` (ou pelo dono, nas branches `cto/`, `estrutura/` e `integracao/`).
- [x] CI verde (typecheck, lint, testes, formatação, gitleaks, limites); nenhum dado real, print ou dump no repositório.
- [x] Contrato (`src/contrato/`) intacto, ou mudado só por ADR.
- [x] Spec e ADRs atualizados.
- [x] `CHANGELOG` com a entrada do gate e tag `v0.2` (`git tag v0.2` e `git push --tags`).

## Fechamento

- Aprovação do dono: 08/12/2026, "sobre a Base aprovo tudo e pode criar a tag" (núcleo de domínio, 6 telas com prévia e ADR-0028).
- Evidência: os PRs listados em "Já entregue"; CI verde na `main` (typecheck, lint, 1300+ testes, formatação, gitleaks, limites).
- Tag: `v0.2`, criada pelo `cto` a pedido do dono.
