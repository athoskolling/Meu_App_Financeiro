# Quadro do projeto no GitHub Projects

O quadro **"Meu Financeiro"** mostra todas as issues do repositório num só lugar: quem faz (equipe), de que parte é (A, B ou V), em que gate está (milestone) e em que pé está (Status). As **issues continuam sendo o cartão da tarefa** (ADR-0031); o quadro só as organiza. Nada é escrito no quadro que não venha das issues.

## Por que um script

O quadro fica na **sua conta** do GitHub, não no repositório. As sessões dos agentes na nuvem só enxergam o repositório, então não conseguem criar o quadro. O script `tools/github/projeto.ts` roda no **seu computador**, com o `gh` que já está logado lá.

## 1. Criar e preencher (uma vez, uns 2 minutos)

No terminal, dentro da pasta do projeto:

```bash
gh auth refresh -s project
```

```bash
pnpm projeto -- --simular
```

```bash
pnpm projeto
```

O primeiro comando dá ao `gh` permissão de mexer em Projects (abre o navegador para confirmar). O segundo só mostra o que vai fazer. O terceiro:

- cria o quadro "Meu Financeiro" e o liga ao repositório (ele aparece na aba **Projects** do repositório);
- cria os campos **Parte** (A — Motor, B — Telas, V — Integração, Base) e **Equipe** (Claude, Gemini, Dono), preenchidos pelos rótulos `parte:*` e `equipe:*`;
- adiciona todas as issues abertas e as fechadas dos gates atuais (as `substituida` e as dos milestones antigos G1–G9 ficam de fora);
- põe as fechadas em **Done** e as abertas novas em **Todo**. Cartão aberto que você já moveu não é mexido.

Pode rodar `pnpm projeto` de novo quando quiser (por exemplo, depois de uma rodada de issues): ele só grava o que mudou.

## 2. Ajustes que só a tela do GitHub faz (uns 5 minutos)

Abra o quadro (o link aparece no fim do script).

**Colunas do Status.** Em ⚙️ *Settings* → *Status*, deixe assim, nesta ordem: `A fazer`, `Em andamento`, `Em revisão`, `Feito`. (Renomeie `Todo` → `A fazer`, `In Progress` → `Em andamento`, `Done` → `Feito` e crie `Em revisão`.) O script reconhece os nomes em português.

**Visões** (abas no topo; *New view*):

| Nome | Tipo | Configuração | Para que serve |
| --- | --- | --- | --- |
| Quadro | Board | colunas por Status; filtro `is:open` | o dia a dia: o que está andando |
| Por gate | Table | *Group by* Milestone; *Sum* desligado | progresso de cada gate (A1…V) |
| Por equipe | Board | colunas por Equipe; filtro `is:open` | o que cada equipe tem na mão |
| Minhas ações | Table | filtro `is:open label:equipe:dono` | o que só você faz (contas, merges, gates) |
| Pronto agora | Table | filtro `is:open label:pronto-agora` | o que pode começar já |

Em cada visão, mostre as colunas **Labels**, **Milestone**, **Linked pull requests** e **Parte** (menu ⋯ → *Fields*).

**Automações** (⋯ no canto → *Workflows*), ligue:

- **Auto-add to project**: repositório `Meu_App_Financeiro`, filtro `is:issue -label:substituida`. Toda issue nova entra sozinha.
- **Item closed** → Status `Feito`.
- **Pull request merged** → Status `Feito`.
- **Item reopened** → Status `A fazer`.
- **Auto-archive items**: `is:closed updated:<@today-30d`, para o quadro não encher de coisa velha.

A automação põe a issue nova no quadro, mas não preenche **Parte** e **Equipe**: rode `pnpm projeto` de vez em quando para isso (o resto já se vê pelos rótulos).

## O que o quadro não substitui

- `docs/ESTADO.md` continua sendo o resumo de onde estamos, escrito pelo `cto`.
- Os **milestones** já mostram a barra de progresso de cada gate em *Issues → Milestones*, sem o quadro.
- A regra do fluxo (dev → QA → revisores → merge) não muda: o quadro só mostra em que passo cada issue está.
