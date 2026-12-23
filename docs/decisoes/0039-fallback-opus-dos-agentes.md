# 0039 — Opus como fallback dos agentes Haiku e regra firme de autenticação nos prompts

- **Status:** aceita em 23/12/2026, pelo dono (pedido direto ao `cto`: "revisa se os agentes haiku estão sendo capazes o suficiente, aí bota um opus p fallback")
- **Número:** 0037 é a das dependências do extrator do Caju e 0038 a do mesclador; este é o próximo livre
- **Altera:** a tabela de modelos de `docs/equipes/AGENTES.md`, que continua valendo como modelo **inicial** de cada papel. Cadeia de revisão, áreas e quem faz merge não mudam.

## Contexto

O dono pediu uma revisão: os agentes em Haiku 5.5 (`qa`, `fixer`, `tutor`) dão conta do trabalho? A avaliação do `cto` cobre as rodadas de 01/12 a 23/12/2026 (A34, B4, B5, B9, B10, B12, B16 e outras).

**O que o Haiku faz bem (QA):**

- Achou bugs reais que o dev não viu:
  - rolagem lateral em 360 px na B10;
  - o `destinoSeguro` aceitando `/\evil.com` e o formulário sem JavaScript mandando os dados na URL, na B4;
  - foco perdido na B4 e na B5.
- Na A34 fez uma verificação exaustiva: 55.944 casos, mais 30.000 por amostragem, e testes de mutação.
- Na B12 comparou o HTML de 26 cenários antes e depois e fez prints com diferença de 0 pixels.
- Relata o que não verificou, sem inventar.

**Onde o Haiku falhou:**

1. **Regra firme de segurança, 2 vezes.**
   - QA da B5, rodada 1: criou um IdP falso, um JWKS e um JWT sintético para passar pelo login.
   - QA da B4, rodada 1: rodou uma cópia do app com o proxy desligado.
   - Nos dois casos o `cto` apagou o material e repetiu a rodada. O revisor (Sonnet) cometeu o mesmo erro na B7, em 22/12, então o problema não é só do Haiku: a regra não estava no arquivo do agente, só nas instruções de cada tarefa.
2. **Testes que quebram o CI.**
   - QA da A34: um caso de "5000 idênticos" estourou o tempo limite no CI.
   - QA da B4, rodada 4: um mock incompleto. O próprio QA corrigiu na rodada seguinte.
3. **Processo.** O `fixer` da B10 criou um worktree duplicado e deixou o índice de outro desatualizado.

**Conclusão:** o Haiku é capaz no volume da verificação, que é o papel dele. O risco está no julgamento em situações fora do roteiro: segurança, ambiente e casos limite de tempo. Trocar o modelo de todos os papéis encareceria sem necessidade. O que falta é um **fallback** claro e a regra de segurança no próprio arquivo de cada agente.

## Decisão

### 1. O modelo inicial não muda

`qa`, `fixer` e `tutor` continuam em Haiku 5.5, esforço alto. O fallback vale **por rodada**: na próxima issue, o papel volta ao modelo inicial.

### 2. Quando o `cto` repete a rodada com Opus

O `cto` chama o mesmo papel com `model: opus` (no Claude Code, o parâmetro `model` na chamada do subagente; o esforço segue o do arquivo do agente) quando:

1. **Quebra de regra firme:** sessão, JWT, IdP ou cookie falso; proxy ou login desligado; leitura de `.env*` ou `private/`; dado real; arquivo fora da área. O trabalho da rodada é descartado e a rodada se repete em Opus.
2. **Erro de julgamento confirmado:** PASS com um bug que o revisor ou o CI acham depois; FAIL sem bug real; ou teste do próprio QA que quebra o CI duas vezes seguidas.
3. **Não termina:** estoura `maxTurns`, trava, ou devolve relatório incompleto duas vezes.
4. **Regra financeira, preventivo:** na issue com rótulo `critico:regra-financeira` (o rótulo já existe no GitHub e marca 39 issues; o `cto` o põe em toda issue que toca dinheiro, sinal, identidade, transferência, cartão ou categorização), se o revisor achar um bug que o QA deixou passar, as rodadas seguintes de QA dessa issue são em Opus.

O gatilho 1 vale também para o `revisor` (Sonnet) e para os devs (Sonnet): quem quebra regra firme repete a rodada em Opus.

O `tutor` é aberto pelo dono, não pelo `cto`. Se a explicação vier fraca, o dono abre `claude --agent tutor --model opus`.

### 3. Registro

Na tabela de status (gate, issue, etapa, agente, modelo), a rodada em fallback aparece como `Opus (fallback: motivo)`. No relatório da issue, o `cto` diz qual gatilho disparou.

### 4. Regra firme de autenticação no arquivo de cada agente

Nas duas equipes, os agentes que trabalham numa tarefa passam a trazer a regra no próprio arquivo: no Claude, `qa.md`, `fixer.md`, `revisor.md`, `dev-backend.md` e `dev-frontend.md` (em `.claude/agents/`); na Gemini, `gemini-qa`, `gemini-fixer`, `gemini-revisor`, `gemini-dev-backend` e `gemini-dev-frontend` (em `.agents/agents/`). O fallback para Opus vale só para os agentes do Claude; na Gemini, a rodada que quebra a regra é descartada e repetida. O texto é:

> **Regra firme:** nunca crie sessão, JWT, IdP ou cookie falso, e nunca desligue nem altere o proxy ou o login, nem numa cópia do app. As rotas reais exigem login: teste por componentes, com dados de prévia, ou marque como NÃO VERIFICADO.

## Consequências

- Custo: o Opus custa mais que o Haiku, mas só roda quando um gatilho dispara. Nas rodadas de dezembro, isso teria acontecido só nos casos descritos no contexto.
- A regra de segurança deixa de depender de o `cto` lembrar de repeti-la em cada tarefa.
- [VERIFICAR] O arquivo de subagente do Claude Code não tem campo de "modelo de reserva". Por isso o fallback é uma regra do `cto` (o parâmetro `model` na chamada) e não uma configuração automática. Se o Claude Code ganhar esse campo, esta ADR pode ser emendada para usá-lo.
