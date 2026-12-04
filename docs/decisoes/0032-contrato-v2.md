# 0032 — Contrato v2: um formato de dinheiro, endereços de tela no contrato e fim dos campos só da prévia

- **Status:** Proposta. O dono aceita fazendo o merge do PR desta ADR. As decisões a, b e c já foram tomadas pelo dono; os itens d e e são propostos pelo diagnóstico e ficam aprovados com o mesmo merge (seção própria, abaixo).
- **Altera:** ADR-0031, seção 2 (o contrato congelado), e a ADR-0028 no que diz respeito ao formato dos valores em dinheiro nos ViewModels
- **Issues:** #201 (diagnóstico, issue mãe), #202 (esta ADR e a mudança do contrato), #203 (formato de dinheiro no domínio, Parte A, A37)
- **Verificação automática:** job `limites` (`tools/ci/limites.ts`, slug `contrato-v2` liberado), `pnpm typecheck`, `pnpm lint`, `pnpm test`, testes em `tests/contrato/`

## Contexto

Em 03/12/2026 o diagnóstico `/untangle-codebase` (issue #201) olhou o contrato criado pela ADR-0031 e achou três tipos de problema. Nenhum quebra o app hoje, mas todos fariam a Parte A (Motor) preencher campos falsos ou adivinhar combinações que as duas partes só "combinaram de cabeça":

1. **Coisas da prévia dentro do contrato.** Alguns campos só existem para a fonte de prévia funcionar: `ParametrosRevisao.demo`, `RevisarPrintVM.barrasPrevia` (larguras de barras falsas) e `RevisarPrintVM.estadosPrevia` (o seletor de cenários da demonstração). A fonte real teria de inventar valores para eles.
2. **Combinações não escritas.**
   - **Dinheiro:** os ViewModels da prévia mostram `−R$ 12,80` (com o sinal de menos de verdade, U+2212) e `+R$ 3.200,00` nas entradas, mas o `formatBRL` do domínio gera `-R$` (hífen comum) e nunca põe `+`. Nada no código liga os dois. A tela `TabelaLinhasExtraidas.tsx` (linha 46) escreve `−R$` fixo, supondo que toda linha editável é uma saída.
   - **Endereços:** os caminhos `/`, `/transacoes`, `/contas`, `/importar` e `/importar/revisar` estão escritos à mão em 19 lugares (navegação, filtros, links, prévia). O nome do parâmetro de busca é `q` na página e no formulário, mas `busca` no contrato. A Parte A já monta links de tela dentro dos ViewModels (`hrefAcao`, `href` das pendências, `hrefMesAnterior`, `redirecionarPara`) sem que exista uma lista oficial de endereços.
   - **Filtros:** `TransacoesVM.opcoesConta` e `opcoesCategoria` são listas de texto com a palavra `"Todas"` dentro, e o filtro volta ao servidor pelo texto exibido (`?conta=Nubank+conta`). A prévia tem de tirar o `"Todas"` à mão.
3. **Duplicidade e restos.** O mesmo fato é dito de dois jeitos em vários ViewModels, e há campos opcionais marcados "ADR-0031" que só existem para que as telas antigas continuassem compilando.

A regra "o contrato não muda sem ADR" (ADR-0031) vale: por isso este documento.

## Decisão

### Decisões do dono (já tomadas)

**a) Um formato de dinheiro para todos os ViewModels: o da prévia.**

| Valor | Como aparece |
| --- | --- |
| Saída | `−R$ 12,80`, com o sinal de menos de verdade (U+2212), não o hífen do teclado |
| Entrada | `+R$ 3.200,00` |
| Zero | `R$ 0,00` |

- O domínio ganha uma função de formatação para exibição nesse formato. A implementação é a issue #203 (A37, Parte A). O `formatBRL` atual segue existindo para os usos que não são de tela.
- `parseBRL` passa a aceitar o texto que essa função produz (inclusive o U+2212 e o `+`), para que um valor exibido possa voltar como entrada sem erro.
- `EdicaoValorVM` passa a carregar o sinal/prefixo (por exemplo `−R$` ou `+R$`). A tela deixa de escrever `−R$` fixo e só exibe o que o ViewModel entrega. Isso também respeita a regra "a interface nunca calcula regra financeira".

**b) Campos só da prévia saem do contrato.**

- Saem: `ParametrosRevisao.demo`, `RevisarPrintVM.barrasPrevia` e `RevisarPrintVM.estadosPrevia`.
- A fonte de prévia mantém os cenários de demonstração (`aguardando`, `erro`, `confere`, `confirmado`) num tipo próprio dela, fora de `src/contrato/`. A fonte real nunca vê esses campos.

**c) Endereços das páginas e nomes dos filtros entram no contrato.**

- Uma constante `PAGINAS` em `src/contrato/` com os endereços: `/`, `/transacoes`, `/contas`, `/importar`, `/importar/revisar`, `/entrar`.
- Funções puras que montam os links com os parâmetros, usadas pelas duas partes, por exemplo `hrefTransacoes({ mes, conta, categoria, busca })` e `hrefRevisao({ importId })`. Ninguém mais escreve caminho ou `?parametro=` à mão.
- O nome do parâmetro de busca é um só. Hoje a página e o formulário usam `q` e o contrato diz `busca`; fica `busca` em tudo (o nome exato do parâmetro na URL é definido nas funções do contrato, e as telas passam a usar essas funções).
- Os filtros usam **ids**, não rótulos de tela. `TransacoesVM.opcoesConta` e `opcoesCategoria` viram `OpcaoVM[]` (o mesmo formato de `categoriasEditaveis`, com id e rótulo). "Todas" deixa de ser uma opção mágica: **sem filtro = todas**.

### Itens propostos pelo diagnóstico, aprovados com o merge

Estes itens não foram decididos um a um pelo dono. Eles vêm do diagnóstico da issue #202 e ficam **aprovados quando o dono faz o merge deste PR**. Se o dono discordar de algum, deve pedir a retirada dele antes do merge (ou vetar com o rótulo `dono-segura`).

**d) Um jeito só de dizer cada coisa.**

| Hoje | Proposta |
| --- | --- |
| `ResumoSyncHeader.emPrevia` repete `FonteDeDados.modo` | remover `emPrevia`; a tela usa `modo` |
| `podeVoltarMes` / `podeAvancarMes` repetem `hrefMesAnterior` / `hrefMesSeguinte` | remover os dois booleanos; ter o link (ou não) já diz se pode |
| `TransacoesVM.rotuloMesAnterior` convive com `hrefMesAnterior` | remover o rótulo duplicado e manter um só jeito de dizer |
| `LinhaExtraidaVM.edicao` convive com `dataEdicao` / `valorEdicao` | manter um só; o que sobrar carrega o sinal (item a) |
| campos opcionais "ADR-0031" que só existem para telas antigas compilarem | viram obrigatórios ou saem, depois que a issue #173 (B1) for mergeada |

**e) Limpeza dos testes e comentários do contrato.**

Em `tests/contrato/fonte.test.ts`:

- as linhas 10-28 e 51-58 só conferem `typeof fonte[m] === 'function'`, o que o TypeScript já garante: saem;
- as linhas 87-91 amarram o teste ao texto "issue A25": basta `toThrow(ErroNaoImplementado)`;
- as linhas 94-101 repetem as constantes do código: saem.

Em `src/composicao/fonte.ts`: saem os comentários das linhas 2, 9 e 14, que repetem o que o código já diz.

## Consequências

- **Quando o código muda:** só **depois** que a issue #173 (B1) for mergeada, para não mudar o contrato debaixo das telas que estão sendo ligadas a ele.
- **Onde muda:** na branch `estrutura/contrato-v2` (slug liberado em `tools/ci/limites.ts` por esta ADR), com merge do dono. Ela muda **juntos**, com testes: `src/contrato/`, `src/composicao/`, a fonte de prévia e as telas, para tudo continuar compilando e o CI ficar verde. O comportamento visível não muda, exceto onde esta ADR diz (formato do dinheiro com `−` e `+`, endereços e filtros).
- **Parte A:** depois do `contrato-v2`, implementa a issue #203 (A37), a função de formatação de dinheiro e o ajuste do `parseBRL`. Até lá a Parte A não depende de nada disso: o contrato atual segue valendo.
- **Parte B:** não escreve mais caminhos nem parâmetros à mão; usa `PAGINAS` e as funções de `href`.
- A fonte real deixa de precisar de campos falsos; a de prévia mantém suas demonstrações por conta própria.
- Mudar o contrato continua caro de propósito (ADR + merge do dono). Esta ADR é a única mudança de contrato prevista antes do gate V.
- Rastreabilidade: #201 (issue mãe do diagnóstico), #202 (esta ADR e a branch `estrutura/contrato-v2`), #203 (formato de dinheiro no domínio).
