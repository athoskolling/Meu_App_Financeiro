# Modelos aprovados e quando usar cada um

> Decisão do dono em **08/12/2026**. O dono **permite** os modelos; quem **escolhe** o modelo e o esforço de cada tarefa é o orquestrador. A lista fechada que a ponte usa está em `tools/ponte/modelos.json` (ADR-0036): cada modelo aparece uma vez com papel `trabalho` e uma com papel `revisao`.

## Quem orquestra

- **Claude Opus** é o orquestrador (`cto`). Ele decide se faz, delega a um agente do Claude, passa a tarefa à Gemini ou a um modelo do opencode, e decide o esforço dos outros modelos.
- **Gemini 4 Neon XHigh** orquestra quando o Claude passar a vez (por exemplo, no fim da cota do Claude), sempre com `--remote-control`, para o dono acompanhar pelo Antigravity.

## Lista permitida

| Provedor | Modelos | Uso |
| --- | --- | --- |
| Claude (Claude Code) | Opus (orquestrador), Sonnet, Haiku | Sonnet e Haiku como agentes de trabalho |
| Gemini (`agy`) | Neon e Hydrogen (low a xhigh), Carbon (medium, high) | Neon ou Hydrogen executam; **Carbon só em tarefa extremamente difícil**; Neon XHigh como orquestrador quando preciso |
| NVIDIA (opencode) | kimi-k3.1-pro, glm-5.3-flash, minimax-m3.1-flash, inkling-2-small, nemotron-3-ultra, nemotron-3.5-super-vl, nemotron-3.5-lightning | trabalho e revisão |
| OpenRouter grátis (opencode) | gemma-4-31b, gemma-4-26b, e só os Nemotron também liberados na NVIDIA (3-ultra, 3.5-super-vl, 3.5-lightning) | trabalho curto e revisão |
| OpenCode grátis | deepseek-v4.1-flash-free (um dos melhores, segundo o dono), mimo-v2.6-flash-free | trabalho e revisão |

## Limites (o orquestrador respeita ao escolher)

| Provedor | Limite | Origem |
| --- | --- | --- |
| NVIDIA | **40 requisições por minuto** | informado pelo dono; a NVIDIA não publica o número (varia por modelo) |
| OpenRouter grátis | **50 requisições por dia** e 20 por minuto (sem créditos) | dono e documentação oficial do OpenRouter |
| OpenCode grátis | sem número oficial; "limite diário" sem valor e erro 429 `FreeUsageLimitError` relatado | documentação do Zen; tratar como melhor esforço, com nova tentativa |

Consequências: OpenRouter fica para revisões curtas e segunda opinião (50 por dia acabam rápido num agente); tarefas longas de agente vão para NVIDIA, OpenCode ou Gemini.

## Dados

Modelos grátis só recebem código e dados fictícios, como qualquer agente (CLAUDE.md). Nunca prints reais do Caju, extratos, saldos, chaves ou dados pessoais. A política de cada provedor está na seção (d) abaixo.

---

## Pesquisa (08/12/2026): o que cada modelo faz melhor

Legenda: [VERIFICAR] = não confirmado em fonte oficial/independente. Quase todos os benchmarks abaixo são autodeclarados pelo fornecedor ou vêm de blogs secundários; usar como indicação, não como garantia. Contexto de tool calling: "nativo" = documentação/ficha do modelo declara suporte; "confiável em agente" só se há evidência de benchmark agêntico.

### (a) Tabelas por modelo

#### Google Gemini 4 (via Antigravity CLI `agy`)
Os três compartilham janela de 1.048.576 tokens (saída síncrona até 65.536), mesmo schema e mesmo conjunto de tools; aceitam multimodal (Neon confirmado: texto, imagem, áudio, vídeo, PDF). Fonte geral: https://www.datacamp.com/blog/gemini-4-neon e https://artificialanalysis.ai/models/comparisons/gemini-4-neon-vs-gemini-4-hydrogen

| Modelo | Melhor para | Evitar para | Contexto | Tool calling | Limites / custo | Fonte |
|---|---|---|---|---|---|---|
| Gemini 4 Neon (low/med/high/xhigh; padrão high) | Tarefas complexas com menos tokens de saída que o Carbon; agente de código geral. AA Intelligence 62 (xhigh), Terminal-Bench 4.1 65,2% (xhigh), 63,6% (high), 55,1% (medium), 32,8% (low). Visão: LVBench 89,0%, Chartography 73,5% | `low` para código agêntico (cai muito); tarefas triviais (caro: US$3/15 por 1M, ~US$6,44/tarefa em xhigh) | 1M | Sim, nativo; Neon pode planejar e passar `previous_interaction_id` a subagentes Hydrogen | Sem free tier; cota depende do plano Google/Antigravity [VERIFICAR] | DataCamp e Artificial Analysis acima |
| Gemini 4 Carbon (low/med/high; padrão medium) | Problemas mais difíceis: arquitetura, provas formais, auditoria de segurança, depuração longa. Google: "frontier em workflows agênticos de longo horizonte, engenharia, cibersegurança" | Tarefas rápidas/baratas; no teste do DataCamp o raciocínio consumiu o orçamento de saída e 2 de 3 execuções falharam ao salvar arquivo (risco de estouro de thinking). Não tem `xhigh` | 1M | Sim (mesmo tool set) | US$2/10 até 30/11/2026, depois US$4/20; sem free tier. Sem benchmarks públicos Carbon vs Neon [VERIFICAR] | https://deepmind.google/models/model-cards/gemini-4-carbon/ ; https://www.philschmid.de/google-deepmind-roundup-nov-2026 |
| Gemini 4 Hydrogen (low/med/high/xhigh) | Padrão para código do dia a dia e agentes com tools; mais rápido (~160-173 tok/s) e barato (US$1,5/7,5). xhigh: AA 54, Terminal-Bench 55,1%; high: 56,1% | `low`/`medium` para código agêntico (TB 6,6% / 28,3%); raciocínio profundo de segurança | 1M | Sim (mesmo tool set) | Único com free tier no Gemini API; limites exatos [VERIFICAR] | https://deepmind.google/models/model-cards/gemini-4-hydrogen/ ; Artificial Analysis acima |

#### Anthropic
| Modelo | Melhor para | Evitar para | Contexto | Tool calling | Limites / custo | Fonte |
|---|---|---|---|---|---|---|
| Claude Opus 5.5 (orquestrador) | Máxima qualidade: SWE-bench Pro 89,9%, Terminal-Bench 4.0 66,4% (autodeclarado) | Tarefas baratas/em volume | [VERIFICAR] | Sim | US$4/20 por 1M (Zen) | https://www.anthropic.com/claude-sonnet-5-5 ; https://opencode.ai/docs/zen |
| Claude Sonnet 5.5 | Implementação de back-end, regras financeiras, revisão de código e segurança, refatoração complexa. SWE-bench Pro 81,3%, Multilingual 90,3%, Terminal-Bench 4.0 70,6% (autodeclarado; fonte secundária) | Tarefas triviais (desperdício vs Haiku) | 1M, saída 128K (Bedrock listing; sem prêmio de long-context) | Sim, nativo, referência do mercado | US$2/10 por 1M | https://the-decoder.com/anthropics-claude-sonnet-5-5-nearly-matches-opus-5-5-on-benchmarks-while-costing-up-to-30-percent-less-per-task/ ; https://computingforgeeks.com/claude-haiku-5-5-released-features-benchmarks/ |
| Claude Haiku 5.5 | Subtarefas rápidas e baratas, testes simples, docs, comentários, triagem. SWE-bench Pro 64,8%, Multilingual 83,7%; Terminal-Bench 4.0 33% (AA) a 39,2% (Anthropic) | Lógica financeira crítica, segurança, refatoração multi-arquivo | 1M (relatado) | Sim | US$0,10/0,50 (<=100K) | https://computingforgeeks.com/claude-haiku-5-5-released-features-benchmarks/ |

#### NVIDIA API catalog (build.nvidia.com), via endpoint trial
Limite comum: ~40 RPM (ver seção c). Uso é "trial/avaliação", não produção.

| Modelo | Melhor para | Evitar para | Contexto | Tool calling | Fonte |
|---|---|---|---|---|---|
| moonshotai/kimi-k3.1-pro | Melhor open-weight para código agêntico longo: Terminal-Bench 4.0 65,7% (Opus 5.5: 66,4%), DeepSWE 75,5%, Kimi Code Bench long-horizon 61,2% (internos) | Rajadas (modelo grande, lento sob cota trial) [VERIFICAR]; modo thinking é obrigatório no Kimi Code | ~1.048.576 (limites menores em tiers baixos) | Foco agêntico declarado; formato da API [VERIFICAR] | https://kimi.com/blog/kimi-k3-1-pro ; https://www.buildfastwithai.com/blogs/kimi-k3-1-pro-review |
| z-ai/glm-5.3-flash | Código agêntico barato e rápido: Terminal-Bench 2.1 84,3, DeepSWE 63,4, Toolathlon 78,4 | Contextos >700K (relatos de drift); ~49 tok/s | ~1M | Bom (Toolathlon alto) | https://www.datacamp.com/blog/glm-5-3-flash |
| minimaxai/minimax-m3.1-flash | Agentes/automação baratos: DeepSWE 73,7, Automation-Bench 62,2; aceita imagem e vídeo; AA Index 43 | Tarefas factuais (AA-Omniscience com alucinação 92,8% relatada); falhou em teste de contexto de 500K no The New Stack | 1M | Sim (foco agêntico) | https://minimax.io/blog/minimax-m31f ; https://thenewstack.io/?p=22841688 |
| thinkingmachines/inkling-2-small | Generalista multimodal (imagem) com esforço de raciocínio variável; Apache 2.0 | Código crítico: sem benchmarks de código encontrados [VERIFICAR] | 1M (Together); a variante "Inkling Small" no OpenRouter mostra 524K [VERIFICAR] | Variante "Inkling Small" aceita `tools`, sem `response_format` [VERIFICAR p/ 2-small] | https://www.together.ai/models/inkling-2-small ; https://openrouter.ai/models/thinkingmachines/inkling-small |
| nvidia/nemotron-3-ultra-550b-a55b | Raciocínio/agente longo, contexto longo (Ruler@1M ~95% [VERIFICAR]); Terminal Bench 2.1 56,4 | Prioridade de qualidade em código: AA Intelligence só 12 (um fonte) a 43,6 (outra); inconsistente [VERIFICAR] | até 1M | Sim (ajustado em tool calling e saída estruturada) | https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3-ultra-550b-a55b ; https://artificialanalysis.ai/models/nemotron-3-ultra-550b-a55b |
| nvidia/nemotron-3.5-super-vl-120b-a12b (visão) | Ler imagens/prints (Caju) e código: SWE-bench Pro 51,78% (NVIDIA), supera o Ultra | Raciocínio mais profundo (12B ativos) | 1M [VERIFICAR] (fonte secundária) | Esperado sim; [VERIFICAR] | https://research.nvidia.com/labs/nemotron/Nemotron-3.5-Super-and-Lightning/ |
| nvidia/nemotron-3.5-lightning-30b-a3b | Tarefas simples e rápidas: comentários, docs, refatoração trivial; só texto | Lógica financeira, segurança; sem benchmark por modelo [VERIFICAR] | 1M [VERIFICAR] | [VERIFICAR] | mesma página |

#### OpenRouter `:free` (20 RPM; 50/dia sem créditos; ver seção c)
| Modelo | Melhor para | Evitar para | Contexto | Tool calling | Fonte |
|---|---|---|---|---|---|
| google/gemma-4-31b-it:free | Melhor Gemma para código simples: LiveCodeBench v6 80,0%, Codeforces ELO 2150, MMLU-Pro 85,2%; visão | Agente longo (cota de 50/dia) | 256K | Nativo ("structured tool use"); OpenRouter aceita `tools` | https://ai.google.dev/gemma/docs/core/model_card_4 |
| google/gemma-4-26b-a4b-it:free | Variante rápida (~4B ativos): LiveCodeBench 77,1% | Tarefas complexas | 256K | idem | idem |
| nvidia/nemotron-*:free | Mesmos perfis acima; no OpenRouter existe `nvidia/nemotron-3-ultra-550b-a55b:free`; os demais [VERIFICAR] | idem | idem | idem | https://openrouter.ai/zh-TW/nvidia/nemotron-3-ultra-550b-a55b:free |

#### OpenCode Zen free
| Modelo | Melhor para | Evitar para | Contexto | Tool calling | Fonte |
|---|---|---|---|---|---|
| opencode/deepseek-v4.1-flash-free | Código barato e rápido; saída até 384K; zero-retention | Rajadas (429 `FreeUsageLimitError` relatado no V4 flash free) | ~1M (1.048.576) | Sim (usado em agentes de código) [confiabilidade VERIFICAR] | https://opencode.ai/docs/zen ; https://openrouter.ai/compare/deepseek/deepseek-v4.1-flash/xiaomi/mimo-v2.6-flash |
| opencode/mimo-v2.6-flash-free | Tarefas leves; no Vals AI lidera em 13 de 21 benchmarks gerais, mas coding médio 38,2% vs 40,8% do DeepSeek | Código crítico; saída máx. 131K | ~1M | Sim [VERIFICAR] | https://www.vals.ai/comparisons/deepseek_deepseek-v4.1-flash-vs-xiaomi_mimo-v2.6-flash |
| Extra na lista Zen: Nemotron 3.5 Lightning Free e Super VL Free (endpoint trial NVIDIA) | Alternativa Zen para o par Nemotron | idem | idem | idem | https://opencode.ai/docs/zen |

### (b) Mapeamento tarefa -> modelo (1a / 2a escolha)

| Tipo de tarefa | 1a escolha | 2a escolha | Observação |
|---|---|---|---|
| Regra financeira / back-end (Drizzle, dinheiro, transações) | Claude Sonnet 5.5 | Gemini 4 Neon (high/xhigh) | Para arredondamento/centavos e invariantes, nunca modelos free/flash |
| Telas React / Next.js 16 | Gemini 4 Hydrogen (high) | Claude Sonnet 5.5 | Kimi K3.1 Pro (NVIDIA) como grátis alternativo |
| Testes / QA | Claude Haiku 5.5 (casos simples) / Sonnet 5.5 (testes de regra financeira) | Gemini 4 Hydrogen (high) | Grátis: GLM 5.3 Flash |
| Revisão de segurança | Gemini 4 Carbon (high) | Claude Sonnet 5.5 | Segunda opinião independente de outra família; Opus 5.5 se crítico |
| Revisão de código | Claude Sonnet 5.5 | Kimi K3.1 Pro (NVIDIA, grátis) | Revisor deve ser de família diferente do autor |
| Refatoração simples / comentários | Claude Haiku 5.5 | DeepSeek V4.1 Flash Free (Zen) ou Nemotron 3.5 Lightning | Zero-retention no DeepSeek Free (cuidado com dados) |
| Leitura de imagens/prints do Caju | Gemini 4 Neon (multimodal confirmado) | Nemotron 3.5 Super VL (grátis, NVIDIA) | Gemma 4 31B :free como alternativa; dados financeiros reais nos prints: preferir fornecedores pagos (seção d) |
| Documentação | Claude Haiku 5.5 | Gemini 4 Hydrogen (medium) | Grátis: GLM 5.3 Flash / DeepSeek V4.1 Flash Free |

Regra de custo/segurança: mascarar dados pessoais e valores reais antes de enviar a qualquer modelo free (seção d).

### (c) Limites

- **OpenCode Zen free**: a documentação NÃO publica limites de requisições/min/dia ou tokens para os modelos free (https://opencode.ai/docs/zen). Só cita "limite diário de requisições" (sem números) para Muse Ember 1.1 Free e SubQ Savant 1.4 Free. Todos os free são "por tempo limitado", sem data de término. Na prática, 429 `FreeUsageLimitError` são relatados, repassando o limite do provedor upstream (https://github.com/anomalyco/opencode/issues/42074 ; https://manifest.build/errors/opencode-zen/429-freeusagelimiterror-60fcef/). Conclusão: sem limite oficial numérico; tratar como "melhor esforço", com retry/backoff, e a lista muda com frequência. Planos pagos têm orçamento mensal por workspace/membro.
- **NVIDIA API catalog**: ~40 RPM é o valor reportado por muitos usuários, mas NÃO é publicado oficialmente. Funcionário da NVIDIA diz que os limites variam por modelo e não são publicados (veja no topo direito da conta em build.nvidia.com); créditos foram substituídos por limites de trial; aumento não é concedido para contas pessoais gratuitas (https://forums.developer.nvidia.com/t/request-higher-build-nvidia-com-api-rate-limit-40-200-rpm-for-internal-agent-fallback/391271 ; https://forums.developer.nvidia.com/t/api-error-429-help/376113). Veredito: "confirmado como prática, não como valor oficial".
- **OpenRouter free (`:free`)**: CORREÇÃO. Sem créditos: 50 req/dia; com >=10 USD em créditos comprados (o limite sobe a partir de 9 créditos): 1000 req/dia. O limite por minuto é 20 RPM nos dois casos (não mencionado na pergunta). 429 com cabeçalhos `X-RateLimit-*` (https://openrouter.ai/docs/api-reference/limits). Fonte oficial.
- **Gemini via Antigravity**: cotas por plano Google (AI Pro/Ultra) [VERIFICAR]; Hydrogen tem free tier na API, limites [VERIFICAR] (DataCamp acima).

### (d) Retenção de dados / treino

- **NVIDIA API catalog (trial)**: Termos de API Trial dizem não armazenar conteúdo ao fim da sessão (§2.3), mas permitem coleta de conteúdo de usuário e gerado "para melhorar produtos, incluindo modelos de IA" (§3.3(iv)) e logs de segurança/fraude. Uso apenas para teste/avaliação, não produção. Sem programa de zero-retention. Fontes: resumos secundários, termos originais não lidos [VERIFICAR] (https://standardcompute.com/providers/nvidia ; https://forums.developer.nvidia.com/t/clarification-on-trial-api-use/334275). Zen também marca os Nemotron free como "trial, uso registrado para segurança e melhoria de produto".
- **OpenRouter free**: depende do provedor de cada modelo; OpenRouter tem configuração de privacidade separada para modelos free e pagos que permite bloquear roteamento a provedores que treinam com seus dados (https://openrouter.ai/docs/guides/privacy/logging ; https://openrouter.ai/settings/privacy). Padrão e política por provedor free: [VERIFICAR]; assuma que prompts podem ser registrados/usados para treino.
- **OpenCode Zen free** (https://opencode.ai/docs/zen): política geral é zero-retention, sem treino, exceto: Big Pickle, Tidepool/Seaglass/Iceman Alpha e Flint 40B (dados podem ser usados para melhorar o modelo; retenção 30 dias em alguns). DeepSeek V4.1 Flash Free: zero-retention, sem treino. MiMo-V2.6-Flash Free: "não especificado além da política geral" [VERIFICAR]. Muse Ember 1.1: sem treino, 30 dias.
- Recomendação: modelos free apenas com código/dados fictícios; nunca prints reais do Caju, extratos, CPF, saldos ou chaves. Para dados reais, usar Claude/Gemini pagos.
