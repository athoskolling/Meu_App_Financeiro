# 0038 — Mesclador de prints do Caju: âncora mínima, ambiguidade e lacuna (A34)

- **Status:** aceita pelo dono em 11/12/2026 (proposta em 10/12/2026). **Emenda 1** (11/12/2026, achados do QA da A34): proposta, aguardando o dono
- **Issue:** #169 `A34` (gate A5)
- **Spec:** `docs/spec/Meu_financeiro.md`, seções 5.4 (deduplicação com prints) e 9.4. Roteiro: `docs/spec/Fase0_roteiro.md`, Tarefa 4
- **Complementa:** ADR-0035 (medição do extrator) e as regras do parser (A31 e A32, bloco no topo de `tests/domain/caju/parser.test.ts`)

## Contexto

Prints do Caju não têm ID de transação, se sobrepõem e repetem valores (dois cafés iguais no mesmo dia). A spec 5.4 manda **alinhar sequências**: achar a maior sequência contígua de linhas iguais entre o fim do que já existe e o começo do que chegou (a **âncora**), e tratar como novo só o que vem depois dela. O roteiro pede que o desenho seja aprovado pelo dono **antes do código**, com a decisão sobre **âncora mínima** e **ambiguidade** registrada aqui.

São duas funções puras em `src/domain/caju/`:

```ts
// 1. une os prints de um mesmo envio, na ordem em que foram enviados
mergeOverlapping(prints: ReadonlyArray<readonly Linha[]>): ResultadoMescla

// 2. compara o lote unido com o fim do que já está no banco
reconcileWithExisting(existingTail: readonly Linha[], incoming: readonly Linha[]): ResultadoConciliacao
// { newRows; anchor: { length; existingStart; incomingEnd } | null; gapWarning; ambiguous; matched }
```

`Linha` é a `LinhaExtraida` da A32 (data, hora opcional, descrição, `descriptionTruncated`, valor em centavos, estado), mais a posição no print.

## Decisão (proposta)

### 1. Ordem canônica: do mais antigo para o mais recente

Dentro do domínio, as listas andam **do mais antigo para o mais recente**. O app do Caju mostra o mais recente em cima, então cada print é **invertido na borda**, antes de entrar no mesclador. **[VERIFICAR]** com os prints da A30 que o extrato do Caju é mesmo decrescente. Se não for, a borda não inverte e nada mais muda.

### 2. Quando duas linhas são "iguais"

Duas linhas são iguais quando têm:

- a mesma `date`;
- o mesmo `amount` (centavos, com sinal);
- a mesma descrição depois de `normalizeText`. Se uma das duas está truncada (`descriptionTruncated`), basta a outra começar com ela;
- a mesma hora, **quando as duas têm hora**. Se só uma tem, a hora não conta.

O **estado** (pendente ou efetivado) **não** entra na comparação: um lançamento pendente num print antigo pode aparecer efetivado num print novo e continua sendo o mesmo. A função devolve os pares casados (`matched`) para a A35 atualizar o estado. **[VERIFICAR]** com os prints reais se o Caju muda o valor quando efetiva um pendente. Se mudar, isso vira emenda desta ADR.

Uma **linha com problema** do parser (por exemplo, `valor-invalido`) nunca é igual a nada: a âncora não passa por cima dela. Depois que o dono corrige a linha na revisão, a mesclagem é refeita. As funções são puras e baratas, então é só chamar de novo.

### 3. Como a âncora é achada

Para cada encaixe possível do começo do lote novo dentro do fim do que já existe, a região que se sobrepõe tem de ser **inteira igual**, linha a linha e na ordem. Entre os encaixes válidos, vale o de **maior sobreposição**, como a spec 5.4 pede. É isso que resolve os dois cafés: o café que está na sobreposição casa, e o café de depois é novo (caso 5 do roteiro).

Se o lote novo inteiro cabe dentro do que já existe (reenvio idêntico ou print antigo), nada é novo (casos 3 e 4).

### 4. Âncora mínima: 3 linhas (ou 2, com hora)

- Uma âncora é **forte** com **3 linhas ou mais**, ou com **2 linhas que tenham hora** as duas.
- Abaixo disso a âncora é **fraca**. Uma linha só ("R$ 8,00 PADARIA") se repete demais para provar que os prints se encostam (caso 7).
- **Por quê 3:** um print do Caju mostra em torno de 8 a 10 lançamentos (**[VERIFICAR]** com a A30). Três linhas seguidas iguais em data, valor e descrição por coincidência é muito improvável, e ainda sobra print para ter linha nova. A hora torna cada linha quase única, então 2 bastam.
- O número fica numa constante (`ANCORA_MINIMA`). A medição com os prints reais (V4) pode pedir ajuste, por emenda desta ADR.

### 5. Ambiguidade: o sistema nunca decide sozinho

`ambiguous = true`, e o caso vai para a tela de revisão sem gravar nada, quando:

1. a melhor âncora é **fraca** (seção 4); ou
2. existe **outro encaixe válido** também forte, que daria um resultado diferente (sequência que se repete, caso 6).

No caso ambíguo, a função ainda devolve a melhor âncora **como sugestão** para a tela mostrar. Quem confirma é o dono (spec 5.4, item 6).

### 6. Lacuna

- Há **algo no banco** e **nenhum encaixe válido**: `gapWarning = true`. Todas as linhas do lote entram como novas, nenhuma é descartada (caso 1), e a tela avisa "pode ter faltado um print". A identidade usa o índice de ocorrência, como último recurso (spec 5.4).
- **Primeira importação** (nada no banco): sem âncora e sem aviso de lacuna.
- Listas vazias: o resultado é vazio, sem aviso e sem erro (caso 10).

### 7. Vários prints num envio

`mergeOverlapping` une os prints **na ordem em que foram enviados**, um de cada vez: o acumulado faz o papel de "o que já existe" e o próximo print faz o papel de "o que chegou". Assim A–B–C se une mesmo quando A e C não se tocam (caso 8). Cada junção pode ter a própria âncora, ambiguidade ou lacuna, e o resultado traz uma lista com uma entrada por junção. Se uma junção for ambígua, o envio inteiro vai para a revisão.

### 8. Depois da âncora

As linhas novas seguem para `assignIdentities` no modo `incremental` (spec 5.4). `existingTail` são as últimas linhas da conta do Caju no banco, na ordem canônica. A A35 decide quantas linhas carregar (proposta: 60). O dado do banco nunca é alterado pelo mesclador.

## Consequências

- A A34 implementa as duas funções, os 10 casos do roteiro e casos de propriedade (por exemplo: cortar uma lista em prints sobrepostos e mesclar de volta tem de dar a lista original).
- A A35 usa `matched` para atualizar o estado dos pendentes e mostra a âncora antes do envio ("último lançamento importado: data, descrição e valor; inclua o extrato a partir dele").
- A B9, tela Revisar, mostra o aviso de lacuna e a ambiguidade. O contrato já tem `avisoLacuna` no ViewModel de revisão (`src/contrato/viewmodels.ts`). Para a ambiguidade, não tem campo próprio: a proposta é usar os campos de conferência que já existem (`estadoSelo` e `mensagemConferencia`). **[VERIFICAR]** na A35 se isso basta. Se não bastar, é ADR de contrato à parte (branch `estrutura/`). Esta ADR não muda o contrato.

## Perguntas ao dono

1. **Âncora mínima de 3 linhas** (ou 2 com hora): aprova?
2. **Âncora fraca vai para a revisão**, em vez de o sistema aceitar sozinho: aprova? Assim você confirma mais vezes, mas nunca entra lançamento duplicado ou perdido sem você ver.
3. **Pendente que vira efetivado** conta como o mesmo lançamento, e o estado é atualizado: aprova?

## Emenda 1: casos que o QA da A34 achou (11/12/2026, proposta)

O QA da A34 achou cinco casos em que as regras acima **perdiam um lançamento sem avisar** ou davam um aviso enganoso. O código da A34 já segue esta emenda. Ela endurece as regras sempre para o lado seguro: mais casos vão para a sua revisão e nenhum lançamento entra ou some sem você ver.

1. **Encaixe alternativo (substitui o item 2 da seção 5).** O caso vai para a revisão quando existe **qualquer outro encaixe válido**, de 1 linha ou mais, forte **ou fraco**.
   - Exemplo do QA: no banco há 3 cafés iguais, sem hora. Chega um print com 3 cafés e uma linha nova X. A regra antiga escolhia o encaixe de 3 cafés e descartava um café que podia ser real, sem nenhum aviso.
   - Isso só acontece quando há linhas repetidas na borda. Com linhas distintas, o comportamento não muda.
2. **O que já existe aparece inteiro no meio do print novo.** Antes, isso virava aviso de lacuna e duplicava linhas. Agora vai para a revisão, **mesmo quando também existe um encaixe no começo do print** (por exemplo, o mesmo bloco de três compras aparece duas vezes seguidas).
   - As linhas depois do trecho achado entram na sugestão como novas.
   - As linhas antes do trecho só entram na sugestão se o que já existe tiver menos de 60 linhas, ou seja, se for a história toda. A A35 precisa passar o histórico inteiro quando ele tiver menos de 60 linhas.
3. **Linha com problema dentro da sobreposição.** Se existir um encaixe tratando a linha com problema como "qualquer coisa", o caso vai para a revisão, e não aparece aviso de lacuna. A linha com problema continua sem contar para a força da âncora.
   - Vale para encaixes de **qualquer tamanho**, inclusive de 1 linha e inclusive quando a sobreposição é só a linha com problema. Exemplo da revisão: a última linha do print velho veio cortada pela borda da tela e pode ser a primeira do print novo; a regra antiga ignorava essa hipótese e, com 3 compras iguais coincidindo, descartava as linhas do print novo sem aviso.
   - Por isso, uma linha com problema na **ponta** do que já existe, ou no **começo** do print novo, sempre leva à revisão, mesmo sem nenhuma linha em comum (por exemplo, `A, B, C, ?` seguido de `D, E, F`). Sem linha com problema, uma lacuna continua sendo aviso de lacuna.

4. **Âncora com linhas repetidas.** Se duas linhas dentro da âncora escolhida são "iguais" pela regra da seção 2 (por exemplo, quatro cafés iguais, ou um café sem hora e outro com hora, que a regra também considera iguais), o caso vai para a revisão, mesmo que a âncora seja forte e única.
   - Exemplo do QA (segunda rodada): no banco há 4 pães e 1 café; chega um print com 2 pães, 2 cafés e 2 linhas M. A regra escolhia uma âncora forte que atravessava uma lacuna real e descartava linhas sem aviso.
   - Com linhas distintas, ou com horas diferentes em todas, o comportamento não muda. Na simulação do QA, com repetição de compras, a revisão sobe de cerca de 7% para 9,5% das junções de prints; com linhas distintas, nada muda.

5. **Âncora de 2 linhas com hora só vale se as linhas forem únicas (ajusta a seção 4).** A hora só prova que a linha é única se não houver outra linha igual a ela no que já existe. Se uma das 2 linhas se repete no banco, a âncora de 2 linhas conta como fraca e vai para a revisão.

Ordem dos motivos, quando mais de um vale: `existente-contido`, `linha-com-problema`, `ancora-fraca`, `encaixe-alternativo`, `ancora-repetida`.

No caso do item 2 com 60 linhas ou mais no banco, o resultado também traz as linhas do print que ficaram **fora da sugestão** (campo `foraDaSugestao`), para a tela mostrá-las e você decidir.

Quando vai para a revisão, o resultado traz o motivo: `ancora-fraca`, `encaixe-alternativo`, `existente-contido`, `linha-com-problema` ou `ancora-repetida`. O campo é só do domínio e o contrato não muda. A tela (B9 e A35) usa esse motivo para explicar o caso.

**Pergunta ao dono:** aprova a emenda? A proposta do cto é **sim**. Se os prints reais (A30) mostrarem que o Caju tem a hora de cada lançamento, o item 1 quase nunca vai acontecer.
