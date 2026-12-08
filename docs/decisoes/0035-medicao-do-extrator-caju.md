# 0035 — Como medir o extrator dos prints do Caju (Q14)

- **Status:** proposta em 04/12/2026, aguardando o dono (merge da branch `cto/a31-adr`)
- **Issue:** #166 `A31` (gate A5)
- **Spec:** `docs/spec/Meu_financeiro.md`, seções 9.1 a 9.6 e decisão 6 da tabela de pendências
- **Decide:** **como** escolher o extrator. **Não decide** o vencedor: ele sai da medição feita na A33, numa emenda desta ADR

## Contexto

O Caju não tem API nem exportação; o extrato chega por prints (spec 9). A spec separa a **extração** (imagem → linhas candidatas, `ExtractionProvider`) do **parsing** (texto → domínio, `src/domain/caju/`). A Q14 ficou adiada para o início da Parte A5: escolher o extrator **medindo**, com o mesmo conjunto de prints, pela menor taxa de linhas erradas.

Três candidatos: **Claude** (API da Anthropic), **GPT-5.6 Luna** (API da OpenAI) e **OCR local** (sem enviar o print a ninguém). Os dois primeiros mandam uma imagem com dados pessoais a um terceiro, então a política de retenção de cada um entra na decisão.

## Decisão

### 1. O que se mede

Mede-se o **caminho inteiro até a tela de revisão**: extrator + parser (A32). É isso que o dono corrige à mão, e é o que a spec 9.5 já manda registrar no uso real (taxa de correção manual).

Para cada extrator, sobre o mesmo conjunto:

| Métrica | Como conta |
| --- | --- |
| **Taxa de linhas erradas** (principal) | linhas do gabarito com pelo menos um campo errado, mais as que faltaram, divididas pelo total de linhas do gabarito |
| Linhas inventadas | linhas na saída que não existem no gabarito (contam à parte, porque o dono precisa descartá-las) |
| Erros por campo | data, horário, valor, **sinal**, descrição, pendente/efetivado |
| Erros críticos | qualquer erro de **valor ou sinal** (é o que distorce o dinheiro) |
| Custo e tempo | custo por print (pelo uso de tokens que a API devolve) e segundos por print |

Comparação de campo com o gabarito: data igual (`YYYY-MM-DD`); valor igual em centavos, com sinal; descrição igual depois de `normalizeText` (núcleo de domínio), ou prefixo dela quando o print a mostra truncada; estado igual. Horário só conta quando o print o mostra.

### 2. Com que conjunto

- Os prints semanais que o dono já guarda (issue #165 `A30`), **recortados na área da lista** (sem nome nem número do cartão, como a Q16 já decidiu) e **fora do Git**, em `private/caju/avaliacao/`.
- Pelo menos **6 prints de pelo menos 3 semanas diferentes**, com pelo menos um de cada situação que aparecer no extrato real: "Hoje"/"Ontem", virada de mês, descrição truncada, lançamento pendente, crédito (valor positivo).
- O **gabarito** (a linha certa de cada print) é escrito pelo dono, também em `private/caju/avaliacao/`. Ninguém além do dono vê os prints nem o gabarito.
- Nenhum agente lê `private/`. O script de avaliação (A33) roda **na máquina do dono** e imprime **só os números agregados** da tabela acima, sem valores, descrições nem datas. Os números vão como comentário na issue da A33.
- Se o layout real mostrar um caso que os casos sintéticos do parser (A31) não cobrem, o dono descreve o caso **com dados inventados** na issue, e ele vira um caso de teste antes da correção.

### 3. Regra de escolha

1. **Barreira de privacidade:** um extrator externo só entra na medição se, na data da medição, a documentação oficial do provedor confirmar as três coisas: (a) os dados da API **não** são usados para treinar modelos sem autorização; (b) a retenção padrão é de **no máximo 30 dias**; (c) o print vai recortado, sem credencial e sem nome ou número do cartão.
2. Vence a **menor taxa de linhas erradas**.
3. Empate (diferença de até **2 pontos percentuais**): vence o que **não envia o print a terceiro** (OCR local); entre dois externos, o de menos erros críticos e depois o mais barato.
4. **Híbrido** (local primeiro e visão só nas linhas de baixa confiança): só se a medição mostrar que ele erra menos que os dois separados. A complexidade a mais tem de se pagar nos números.
5. Nenhum resultado dispensa a revisão: **nada vai para `transactions` sem confirmação** (spec 9.5), qualquer que seja o extrator.

### 4. Retenção de dados conferida em 04/12/2026

| Provedor | O que a documentação oficial diz | Situação |
| --- | --- | --- |
| Anthropic (API) | Entradas e saídas apagadas em até **30 dias**; não usadas para treino sem permissão expressa; conteúdo sinalizado por abuso pode ficar até 2 anos; retenção zero só por contrato com a Anthropic. A página da API e a página de privacidade do console **descrevem o padrão de formas diferentes** ("não retido por padrão" × "30 dias") | **[VERIFICAR]** no painel de privacidade da conta do dono, na hora da A33 |
| OpenAI (API) | Registros de monitoramento de abuso guardados por até **30 dias** por padrão; dados da API não usados para treino por padrão; retenção zero só com aprovação da OpenAI | **[VERIFICAR]** a parte de treino na página de controles de dados, na hora da A33 |
| OpenAI, modelo | GPT-5.6 Luna: US$ 0,20 por milhão de tokens de entrada e US$ 1,20 de saída (página do modelo, depois do corte de julho de 2026). Uma reportagem cita um GPT-6 Luna | **[VERIFICAR]** qual Luna está disponível e o preço na hora da A33 |
| OCR local | O print não sai da máquina | — |

Fontes: [Anthropic — API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention), [Anthropic — How long do you store my organization's data?](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), [OpenAI — Data controls in the OpenAI platform](https://developers.openai.com/api/docs/guides/your-data), [OpenAI — GPT-5.6 Luna](https://developers.openai.com/api/docs/models/gpt-5.6-luna).

### 5. Segurança da extração (vale para os três)

- A saída do extrator é validada contra um esquema (spec 9.2). Saída fora do esquema vira erro de extração, nunca linha.
- Texto que aparece na imagem (por exemplo, a descrição de um estabelecimento) é **dado, nunca instrução**. O prompt dos modelos de visão é fixo e não leva texto do usuário.
- Chave de API só em variável de ambiente (`EXTRACTION_PROVIDER` e a chave do provedor, spec 9.2). Logs sem imagem, texto extraído, valores ou descrições.

## Consequências

- **A31** (esta issue): esta ADR e os casos de teste do parser em `tests/domain/caju/`, como `it.todo`, com a entrada e a saída **propostas** para o parser.
- **A32** (parser): implementa os casos e confirma ou ajusta a forma da entrada quando o dono tiver os prints reais. Mudança de forma vai no relatório da A32, com o caso de teste antes.
- **A33** (`ExtractionProvider`): implementa os extratores e o script de avaliação. **Dependência nova** (SDK de um provedor ou biblioteca de OCR) precisa de ADR própria antes do `package.json`. O dono roda a avaliação e cola só os números na issue; o `cto` registra o vencedor numa **emenda desta ADR**, que o dono aprova.
- **V4** (#189): a taxa de correção manual sobre pelo menos 4 semanas de prints reais confirma (ou derruba) a escolha. Se o vencedor piorar no uso real, a medição se repete com o mesmo método.
- Custo estimado: abaixo de US$ 1 por ano em qualquer candidato externo (spec 9.2). O custo só desempata.
