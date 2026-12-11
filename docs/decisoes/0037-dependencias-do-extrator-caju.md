# 0037 — Dependências do extrator dos prints do Caju (A33)

- **Status:** proposta em 10/12/2026, aguardando o dono (merge da branch `cto/adr-extrator-deps`)
- **Issue:** #168 `A33` (gate A5)
- **Spec:** `docs/spec/Meu_financeiro.md`, seções 9.2 e 9.6
- **Complementa:** ADR-0019 (dependência nova só com aprovação do dono) e ADR-0035 (como medir o extrator)

## Contexto

A A33 implementa o `ExtractionProvider` com **duas implementações** atrás da mesma interface (spec 9.2: `EXTRACTION_PROVIDER` = `local` | `vision`) e o script que mede a taxa de linhas erradas (ADR-0035). As duas precisam de uma biblioteca que o projeto ainda não tem:

- **`vision`**: chamar um modelo de visão por API. O projeto é TypeScript, e o caminho recomendado pela Anthropic é o SDK oficial, não `fetch` à mão.
- **`local`**: ler o texto do print sem mandar a imagem a ninguém, com um OCR que roda no servidor.

Hoje o `package.json` não tem nenhuma das duas. Pela ADR-0019, nenhuma entra sem esta decisão.

## Decisão (proposta)

### 1. Duas dependências novas, só no servidor

| Pacote | Versão | Licença | Para quê | Conferido em 10/12/2026 |
| --- | --- | --- | --- | --- |
| `@anthropic-ai/sdk` | `^1.19.0` | Apache-2.0 | extrator `vision` (Claude) | `npm view`: versão, licença e dependências (`standardwebhooks`, `json-schema-to-ts`, `@opentelemetry/api`) |
| `tesseract.js` | `^7.0.0` | Apache-2.0 | extrator `local` (OCR em WebAssembly, sem enviar a imagem) | `npm view`: versão, licença e dependências (inclui `tesseract.js-core` e `node-fetch`) |

- Os dois só são importados em `src/infrastructure/extracao/` (nome a confirmar na A33). Nunca em `src/domain/` (o lint já barra) nem em código que vai para o navegador.
- O dado de treino do português do Tesseract (`por.traineddata`) fica **local**, num caminho configurado. O padrão do `tesseract.js` é baixá-lo de uma CDN na primeira execução. **[VERIFICAR]** na A33 a opção de caminho local (`langPath`) e se o download pode ser desligado. Sem ela, o extrator `local` faz uma requisição de rede, embora sem a imagem.
- O `tesseract.js` traz um script `postinstall` (`opencollective-postinstall`), que só mostra uma mensagem. Ele **não** é liberado: o pnpm não roda scripts de dependência sem aprovação. **[VERIFICAR]** na A33 que o OCR funciona sem esse script.

### 2. O que fica de fora

- **SDK da OpenAI (`openai`)**: a ADR-0035 lista o GPT-5.6 Luna como candidato, mas a A33 pede duas implementações e a spec só prevê `local` e `vision`. Ele entra só se o dono quiser os três na medição, por emenda desta ADR. Até lá, `vision` é o Claude.
- **`fetch` à mão para a API da Anthropic**: descartado. O SDK oficial já trata tipos, erros por classe, novas tentativas e saída estruturada.

### 3. Como cada extrator é usado

- **`vision` (Claude):** modelo configurável por `EXTRACTION_MODEL`, com padrão `claude-opus-5-5`. A saída é pedida em JSON com esquema (saída estruturada da API) e **validada de novo do nosso lado com `zod`** (já é dependência). Saída fora do esquema vira erro de extração, nunca linha (ADR-0035, item 5). Uma recusa (`stop_reason: "refusal"`) também é tratada como erro, sem tentar ler o conteúdo. O prompt é fixo, sem texto do usuário, e diz que o texto da imagem é dado, nunca instrução.
- **`local` (Tesseract):** devolve as linhas com o texto cru e a confiança que o OCR dá. O parser (A32) faz o resto.
- **Custo do `vision`:** com o Claude Opus 5.5 (US$ 4 por milhão de tokens de entrada e US$ 20 de saída), um print recortado custa alguns centavos de dólar. Com um print por semana, isso dá poucos dólares por ano, acima da estimativa de US$ 1 da spec 9.2. A medição da A33 pode comparar também `claude-haiku-5-5` (US$ 0,10 e US$ 0,50) e `claude-sonnet-5-5` (US$ 2 e US$ 10), só trocando `EXTRACTION_MODEL`, sem dependência nova. Pela ADR-0035, o custo só desempata.

### 4. Variáveis de ambiente (nomes, sem valores)

| Variável | Quando | Validação em `env.ts` |
| --- | --- | --- |
| `EXTRACTION_PROVIDER` | sempre que a importação do Caju estiver ligada | `local` ou `vision`; outro valor recusa a subida |
| `ANTHROPIC_API_KEY` | só com `vision` | obrigatória com `vision`; nunca vai para log |
| `EXTRACTION_MODEL` | opcional, só com `vision` | texto não vazio; padrão `claude-opus-5-5` |
| `TESSERACT_LANG_PATH` | opcional, só com `local` | caminho local do `por.traineddata` (**[VERIFICAR]**, item 1) |

### 5. Barreira de privacidade (ADR-0035, item 3)

Instalar o SDK **não** autoriza mandar prints reais à Anthropic. O extrator `vision` só roda com prints reais depois que o dono conferir no painel de privacidade da conta dele a retenção e o uso para treino (**[VERIFICAR]**, ADR-0035, item 4). Em desenvolvimento e nos testes, os dois extratores rodam com **mocks** e imagens sintéticas, sem chamar a API.

## Consequências

- A A33 adiciona os dois pacotes ao `package.json` e ao `pnpm-lock.yaml`, na branch `parte-a/A33`, e roda `pnpm audit --prod` (precisa terminar sem vulnerabilidade alta ou crítica).
- Os testes da A33 não fazem chamada de rede: o cliente da Anthropic e o worker do Tesseract são injetados e trocados por dublês.
- O vencedor da medição vai numa emenda da ADR-0035, como ela já prevê. Se o vencedor for o `local`, o `@anthropic-ai/sdk` pode sair numa emenda desta ADR. Se for o `vision`, o `tesseract.js` fica como alternativa sem custo.
- Pontos a decidir pelo dono neste PR:
  1. Aprova as duas dependências?
  2. Medir só Claude × OCR local, ou incluir também o GPT-5.6 Luna (mais uma dependência)?
  3. Modelo padrão do `vision`: `claude-opus-5-5` (mais preciso, mais caro) ou deixar a medição escolher entre Opus, Sonnet e Haiku?
