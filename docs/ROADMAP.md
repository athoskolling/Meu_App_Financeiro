# Meu Financeiro — Roadmap até a v1.0 (ADR-0031)

A spec (`docs/spec/Meu_financeiro.md`) diz **o que** construir. Este arquivo diz **em que ordem**. O estado do dia a dia está em `docs/ESTADO.md`; os gates, em `docs/gates/`. Cada linha abaixo é uma issue do GitHub, que é o cartão da tarefa: **fechadas todas, o projeto está pronto**.

O roteiro antigo (G0–G9, ids T1.x a T6.x) está em `docs/historico/ROADMAP-g0-g9.md`.

## Base — fundação, núcleo e telas com prévia

G0 (fechado, v0.0), G1 núcleo de domínio e G2 telas com prévia, já mesclados. Falta o dono assinar. Depende de: —. Tag: `v0.2`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| X1 | #130 | Merge dos PRs da reorganização (ADR-0031) e do contrato congelado | dono | dono | — |
| X2 | #131 | Fechar o Gate Base (G1 núcleo + G2 telas com prévia) e criar a tag v0.2 | dono | dono | X1 |

## A1 — Banco, acesso e lançamento manual

Banco com RLS, login Google só do dono, lançamento manual pela fonte real, deploy na Vercel. Depende de: Base. Tag: `gate-A1`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| A1 | #132 | Dependências do back-end e correção de segurança do Next.js (ADR-0027 + atualização) | dev-a | Claude | X1 |
| A2 | #133 | [DONO] Criar Supabase, Google OAuth e projeto Vercel; preencher as variáveis | dono | dono | X1 |
| A3 | #134 | Schema Drizzle e migrações do MVP, RLS sem políticas e índice único | dev-a | Claude | A1 |
| A4 | #135 | Autenticação Google (Supabase Auth), `proxy.ts`, rotas de login e guarda OWNER_EMAIL | dev-a | Claude | A1 |
| A5 | #136 | Lançamento manual na fonte real: hash SHA-256, repositório e caso de uso com `assignIdentities` | dev-a | Claude | A3, A4 |
| A6 | #137 | Testes de integração em Postgres (Docker): índice único, concorrência, RLS e auth | qa | Claude | A3, A4, A5 |
| A7 | #138 | CI: `pnpm build`, Postgres para os testes de integração e `.env.example` sincronizado | dev-a | Gemini | A1, A6 |
| A8 | #139 | Deploy na Vercel, migração pelo pooler 5432 e teste de fumaça | dev-a | Claude | A2, A5, A7 |
| GA1 | #140 | Gate A1: banco, acesso e lançamento manual (tag gate-A1) | cto | Claude | A1, A2, A3, A4, A5, A6, A7, A8 |

## A2 — Regras de relatório

Gastos do período, transferências internas e categorizador, no domínio, com testes antes do código. Depende de: A1. Tag: `gate-A2`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| A9 | #141 | Casos de teste das regras de relatório (Tarefas 5, 6 e 7 do roteiro), antes do código | cto | Claude | X1 |
| A10 | #142 | Gastos do período (`spendingForPeriod`): cartão, caixinha, parcelas e regra do mês | dev-a | Claude | A9 |
| A11 | #143 | Detector de transferências internas (pares, janela de datas e desempate) | dev-a | Claude | A9 |
| A12 | #144 | Categorizador por regras (prioridade e especificidade) e categorias padrão | dev-a | Claude | A9 |
| A13 | #145 | Ataque de testes das regras de relatório (propriedade e bordas) e segunda revisão | qa | Gemini | A10, A11, A12 |
| GA2 | #146 | Gate A2: regras de relatório (tag gate-A2) | cto | Claude | A10, A11, A12, A13 |

## A3 — Pluggy (Santander e Nubank)

Sondagem com fixtures sintéticas e sincronização idempotente com Santander e Nubank. Depende de: A2. Tag: `gate-A3`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| A14 | #147 | [DONO] Conta Pluggy, MeuPluggy e autorização de Santander e Nubank (tudo no mesmo dia) | dono | dono | — |
| A15 | #148 | Script de sondagem `scripts/probe/` e relatório só de estrutura | dev-a | Gemini | X1 |
| A16 | #149 | [DONO] Rodar a sondagem com as credenciais reais e publicar só o relatório de estrutura | dono | dono | A14, A15 |
| A17 | #150 | Anonimizador, fixtures sintéticas da Pluggy e varredura de privacidade | dev-a | Claude | A16 |
| A18 | #151 | ADR: respostas da lista [VERIFICAR] da Pluggy, caixinhas e estratégia de sincronização (Q15) | cto | Claude | A16 |
| A19 | #152 | Cliente Pluggy: auth, contas e `/v2/transactions` com cursor, testado com as fixtures | dev-a | Claude | A17, A18 |
| A20 | #153 | Mapper Pluggy → `NormalizedTransaction` (sinal do cartão, tipos, parcelas, status) | dev-a | Claude | A19 |
| A21 | #154 | SyncService: lock em `sync_logs`, primeira carga de 12 meses, janela de 7 dias, transação única | dev-a | Claude | A20, A5 |
| A22 | #155 | Holdings (caixinhas) e conferência de lacunas (`reconciliation_status` e diff) | dev-a | Claude | A21 |
| A23 | #156 | Rota do cron (`CRON_SECRET`), `sincronizarAgora` e `cabecalho` na fonte real | dev-a | Claude | A21 |
| A24 | #157 | QA da sincronização: repetição, concorrência, expiração, lacuna e reapresentação | qa | Gemini | A22, A23 |
| GA3 | #158 | Gate A3: Pluggy (tag gate-A3) | cto | Claude | A15, A16, A17, A18, A19, A20, A21, A22, A23, A24 |

## A4 — Consultas reais e exportação

Fonte real do painel, das transações e das contas; recategorização; exportação JSON/CSV. Depende de: A3. Tag: `gate-A4`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| A25 | #159 | Fonte real: `painel(mes)` via `spendingForPeriod` | dev-a | Claude | A10, A12, A22 |
| A26 | #160 | Fonte real: `transacoes(filtros)`, `recategorizar` (só esta / sempre este estabelecimento) e `excluirTransacao` | dev-a | Claude | A12, A5 |
| A27 | #161 | Fonte real: `contas()` — patrimônio, caixinhas, conexões, selos e reconexão | dev-a | Claude | A22 |
| A28 | #162 | Exportação completa em JSON e CSV (`exportar` na fonte real) | dev-a | Gemini | A5 |
| A29 | #163 | QA da camada de consulta (painel, transações, contas, exportação) | qa | Gemini | A25, A26, A27, A28 |
| GA4 | #164 | Gate A4: consultas reais e exportação (tag gate-A4) | cto | Claude | A25, A26, A27, A28, A29 |

## A5 — Caju por prints (motor)

Parser, extração, mesclagem de prints e importação com staging; nada entra sem confirmação. Depende de: A4. Tag: `gate-A5`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| A30 | #165 | [DONO] Guardar um print semanal anonimizado do extrato do Caju (fora do Git), começando já | dono | dono | — |
| A31 | #166 | ADR da Q14 (motor de extração, medindo) e casos de teste do parser de linhas do Caju | cto | Claude | X1 |
| A32 | #167 | Parser de linhas do Caju em `src/domain/caju/` (texto → `NormalizedTransaction`) | dev-a | Claude | A31 |
| A33 | #168 | `ExtractionProvider` (duas implementações), saída validada por esquema e script de avaliação | dev-a | Claude | A31 |
| A34 | #169 | Mesclador de prints sobrepostos e âncora (Tarefa 4 do roteiro) | dev-a | Claude | A32 |
| A35 | #170 | ImportService com staging `import_items` e as ações do Caju na fonte real | dev-a | Claude | A33, A34, A12, A5 |
| A36 | #171 | QA da importação do Caju pela fonte real | qa | Gemini | A35 |
| GA5 | #172 | Gate A5: Caju por prints, motor (tag gate-A5) | cto | Claude | A32, A33, A34, A35, A36 |

## B1 — Telas ligadas ao contrato

Todas as telas leem a FonteDeDados; estados de carregando, erro e vazio; entrar e sair. Depende de: Base. Tag: `gate-B1`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| B1 | #173 | Páginas lendo `obterFonte()`; faixa de prévia só no modo prévia; navegação de mês | dev-b | Gemini | X1 |
| B2 | #174 | Estados de carregando, erro, vazio e 404 com mensagens úteis | dev-b | Gemini | B1 |
| B3 | #175 | Entrar e sair: botão Sair no cabeçalho e mensagens de erro do login | dev-b | Gemini | B1 |
| GB1 | #176 | Gate B1: telas ligadas ao contrato (tag gate-B1) | cto | Gemini | B1, B2, B3 |

## B2 — Ações e acabamento das telas

Lançamento manual, recategorizar, excluir, sincronizar, exportar; acessibilidade e acabamento. Depende de: B1. Tag: `gate-B2`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| B4 | #177 | Lançamento manual: formulário e lista ponta a ponta (contra a fonte de prévia) | dev-b | Gemini | B1 |
| B5 | #178 | Transações: recategorizar (só esta / sempre este estabelecimento) e excluir com confirmação | dev-b | Gemini | B1 |
| B6 | #179 | Contas: sincronizar agora, reconectar, exportar JSON/CSV e cartão de backup | dev-b | Gemini | B1 |
| B7 | #180 | Acabamento: textos, estados vazios, microinterações e checklist de acessibilidade | dev-b | Gemini | B4, B5, B6 |
| GB2 | #181 | Gate B2: ações e acabamento das telas (tag gate-B2) | cto | Gemini | B4, B5, B6, B7 |

## B3 — Telas do Caju

Enviar print (recorte, EXIF, compressão) e Revisar print (editar, descartar, adicionar, confirmar). Depende de: B2. Tag: `gate-B3`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| B8 | #182 | Enviar print: escolher imagem no celular, recortar a lista, tirar EXIF e comprimir para JPEG < 4,5 MB | dev-b | Gemini | B1 |
| B9 | #183 | Revisar print: imagem × linhas, editar, descartar, adicionar, conferir saldo e confirmar | dev-b | Gemini | B1 |
| B10 | #184 | QA das telas Enviar e Revisar (saldo divergente bloqueia a confirmação) | qa | Gemini | B8, B9 |
| GB3 | #185 | Gate B3: telas do Caju (tag gate-B3) | cto | Gemini | B8, B9, B10 |

## V — Integração e v1.0

Fonte real em produção, conferências com dados reais, backup, README, licença e critérios da spec 19. Depende de: A5 e B3. Tag: `v1.0`.

| Código | Issue | Tarefa | Quem | Equipe | Depende de |
| --- | --- | --- | --- | --- | --- |
| V1 | #186 | Ligar `FONTE_DADOS=real` em produção e fazer o teste de fumaça ponta a ponta | cto | Claude | GA5, GB3 |
| V2 | #187 | [DONO] Primeira sincronização real (Santander e Nubank) e conferência dos saldos | dono | dono | V1 |
| V3 | #188 | [DONO] Conferir um mês fechado ao centavo contra o app do banco | dono | dono | V2 |
| V4 | #189 | [DONO] Medir a taxa de correção manual sobre ≥ 4 semanas de prints reais do Caju | dono | dono | V1, A30 |
| V5 | #190 | Backup: dump manual e restauração num banco vazio | dono | dono | V1 |
| V6 | #191 | README de instalação do zero, validado num ambiente limpo | dev-b | Gemini | V1 |
| V7 | #192 | Varredura gitleaks no histórico, arquivo LICENSE e licença das skills copiadas | cto | Claude | V1 |
| V8 | #193 | Gate V: critérios de sucesso do MVP (spec 19), CHANGELOG e release v1.0 | cto | Claude | V1, V2, V3, V4, V5, V6, V7 |
