# Gates até a v1.0 (ADR-0031)

O projeto está dividido em duas partes **independentes**, ligadas só pelo contrato em `src/contrato/`. Cada parte fecha os próprios gates em ordem, sem esperar a outra. O gate V junta as duas.

| Gate | Parte | Entrega | Depende de | Tag | Estado |
| --- | --- | --- | --- | --- | --- |
| [Base](Base.md) | — | G0 (fechado, v0.0), G1 núcleo de domínio e G2 telas com prévia, já mesclados. Falta o dono assinar. | — | `v0.2` | aberto |
| [A1](A1.md) | A | Banco com RLS, login Google só do dono, lançamento manual pela fonte real, deploy na Vercel. | Base | `gate-A1` | aberto |
| [A2](A2.md) | A | Gastos do período, transferências internas e categorizador, no domínio, com testes antes do código. | A1 | `gate-A2` | aberto |
| [A3](A3.md) | A | Sondagem com fixtures sintéticas e sincronização idempotente com Santander e Nubank. | A2 | `gate-A3` | aberto |
| [A4](A4.md) | A | Fonte real do painel, das transações e das contas; recategorização; exportação JSON/CSV. | A3 | `gate-A4` | aberto |
| [A5](A5.md) | A | Parser, extração, mesclagem de prints e importação com staging; nada entra sem confirmação. | A4 | `gate-A5` | aberto |
| [B1](B1.md) | B | Todas as telas leem a FonteDeDados; estados de carregando, erro e vazio; entrar e sair. | Base | `gate-B1` | aberto |
| [B2](B2.md) | B | Lançamento manual, recategorizar, excluir, sincronizar, exportar; acessibilidade e acabamento. | B1 | `gate-B2` | aberto |
| [B3](B3.md) | B | Enviar print (recorte, EXIF, compressão) e Revisar print (editar, descartar, adicionar, confirmar). | B2 | `gate-B3` | aberto |
| [V](V.md) | integração | Fonte real em produção, conferências com dados reais, backup, README, licença e critérios da spec 19. | A5 e B3 | `v1.0` | aberto |

## Dependências

```
            ┌─► A1 ─► A2 ─► A3 ─► A4 ─► A5 ─┐
Base (v0.2)┤                               ├─► V (v1.0)
            └─► B1 ─► B2 ─► B3 ─────────────┘
```

- A Parte A e a Parte B não esperam uma à outra em nenhum ponto.
- As ações do dono que levam tempo começam **já**: A2 (Supabase, Google, Vercel), A14 (Pluggy, tudo no mesmo dia) e A30 (um print do Caju por semana, por pelo menos 4 semanas).
- Os gates antigos G0–G9 estão em `docs/historico/gates-g0-g9/`.

## Como fechar um gate

1. Peça ao `cto`: _"Prepare o gate {id}."_ Ele preenche `docs/gates/{id}.md` com a evidência de cada item numa branch `cto/gate-{id}`.
2. Responda às perguntas com as suas palavras (o `tutor` ajuda a estudar).
3. Faça o merge do PR do gate e crie a tag da tabela (`git tag <tag>` e `git push --tags`).
4. Feche a issue do gate e o milestone.
