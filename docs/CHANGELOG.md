# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [Unreleased]

### Adicionado

- Gate A2, regras de relatório no domínio (TypeScript puro, centavos inteiros):
  - `spendingForPeriod`: gasto e receita do período pela data da transação; pagamento de fatura, caixinha e transferência casada fora; parcelas no mês de cada parcela; alerta de fatura paga a mais.
  - `detectTransfers`: pares de transferência entre contas próprias, por valor e janela de dias, sem depender da ordem; transação excluída não pareia.
  - `categorize`: regra do usuário, Renda, estabelecimento conhecido, categoria da fonte, palavra-chave e Outros, nessa ordem.
- Testes de propriedade cruzando as três regras (A13) e testes do núcleo sem duplicatas (A38).
- Gate B1, telas ligadas ao contrato:
  - todas as páginas leem `obterFonte()`; a faixa de prévia só aparece no modo prévia; navegação de mês pelos endereços do ViewModel (B1);
  - estados de carregando, erro, vazio e 404 com mensagens úteis (B2);
  - botão Sair no cabeçalho e na barra do celular, sempre por POST, e mensagens fixas de erro na tela Entrar (B3).
- Gate B2, ações e acabamento das telas:
  - lançamento manual (B4), recategorizar e excluir (B5), sincronizar, reconectar e exportar em Contas (B6), acabamento e acessibilidade (B7);
  - prévia escrita uma vez só (B11) e componentes compartilhados (B12);
  - testes de tela por comportamento (B13) e estado visível nos componentes com atributos `data-*` (B17).

## [0.2] - 2026-12-08

Gate Base: núcleo de domínio e as 6 telas com prévia, assinados pelo dono (ADR-0031).

### Adicionado

- Núcleo de domínio em TypeScript puro: `Money` em centavos inteiros (`Cents`), `NormalizedTransaction` com datas civis e sinal (entrada positiva, saída negativa), e identidade de transação por `baseKey` + ocorrência com `existingCounts` e os modos `complete` e `incremental`.
- As 6 telas com dados fictícios (prévia): Entrar, Painel, Transações, Contas, Enviar print e Revisar print do Caju, nos 4 estados, em 1280px e 360px, com a paleta nova.
- Contrato entre as duas partes em `src/contrato/` (ViewModels, `FonteDeDados`, rotas) e a escolha da fonte em `src/composicao/fonte.ts` (prévia ou real).

### Decidido

- ADR-0028 (telas primeiro, com ViewModels prontos: a interface nunca calcula regra financeira) aceita.

## [0.0] - 2026-10-15

E0, fundação.

### Adicionado

- Toolchain: pnpm 12.11.2, Node 24, TypeScript ~6.0 `strict` com `noUncheckedIndexedAccess`, Vitest 5, ESLint 10 (configuração flat, com type-check) e Prettier 3. O `pnpm lint` falha com qualquer aviso (`--max-warnings=0`).
- Isolamento de `domain/` (ADR-0017):
  - só arquivos `.ts`, e só imports do próprio `domain/`;
  - comentários `eslint-disable` não valem;
  - barrados os módulos do Node, banco, Next/React, `fetch`, `process`, `eval`, `Function`, `import()` e `import.meta`;
  - testes permanentes em `tests/lint/`.
- CI no GitHub Actions: typecheck, lint, testes, formatação e gitleaks (histórico inteiro, binário com checksum) em todo PR e push na `main`. As actions estão fixadas por SHA.
- `.gitignore` que barra segredos, extratos, dumps, imagens e saídas temporárias, sem diferenciar maiúsculas; `.env.example` com os nomes das 8 variáveis, sem valores.
- Estrutura de `docs/` (spec, decisões, gates e cartões de tarefa) e `CLAUDE.md`.
- `main` protegida: PR obrigatório, checks `check` e `gitleaks` obrigatórios e branch atualizada; _secret scanning_ e _push protection_ ligados.
