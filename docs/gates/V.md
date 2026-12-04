# Gate V — Integração e v1.0

> ADR-0031. Índice de todos os gates: `docs/gates/README.md`. Estado do projeto: `docs/ESTADO.md`.

- **Parte:** V — Integração
- **Entrega:** Fonte real em produção, conferências com dados reais, backup, README, licença e critérios da spec 19.
- **Depende de:** A5 e B3
- **Tag:** `v1.0`
- **Milestone:** `V — Integração e v1.0`
- **Estado:** aberto

## Issues

- [ ] #186 `V1` — Ligar `FONTE_DADOS=real` em produção e fazer o teste de fumaça ponta a ponta · **Claude**
- [ ] #187 `V2` — [DONO] Primeira sincronização real (Santander e Nubank) e conferência dos saldos · **dono**
- [ ] #188 `V3` — [DONO] Conferir um mês fechado ao centavo contra o app do banco · **dono**
- [ ] #189 `V4` — [DONO] Medir a taxa de correção manual sobre ≥ 4 semanas de prints reais do Caju · **dono**
- [ ] #190 `V5` — Backup: dump manual e restauração num banco vazio · **dono**
- [ ] #191 `V6` — README de instalação do zero, validado num ambiente limpo · **Gemini**
- [ ] #192 `V7` — Varredura gitleaks no histórico, arquivo LICENSE e licença das skills copiadas · **Claude**
- [ ] #193 `V8` — Gate V: critérios de sucesso do MVP (spec 19), CHANGELOG e release v1.0 · **Claude**

## Para o dono explicar (sem olhar o código)

- [ ] Os 9 critérios de sucesso da spec 19, um a um, com a evidência de cada.

(Dúvida de conceito? Pergunte ao `tutor`. A explicação final tem de ser sua.)

## Padrão (vale para todo gate)

- [ ] Todas as issues acima fechadas, cada uma com QA PASS, parecer do revisor cruzado e merge pelo `cto` (ou pelo dono, nas branches `cto/`, `estrutura/` e `integracao/`).
- [ ] CI verde (typecheck, lint, testes, formatação, gitleaks, limites); nenhum dado real, print ou dump no repositório.
- [ ] Contrato (`src/contrato/`) intacto, ou mudado só por ADR.
- [ ] Spec e ADRs atualizados.
- [ ] `CHANGELOG` com a entrada do gate e tag `v1.0` (`git tag v1.0` e `git push --tags`).
