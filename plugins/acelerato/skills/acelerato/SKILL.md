---
name: acelerato
description: Consulta e altera dados do Acelerato pelas APIs públicas (chamados, demandas, ideias, tickets, comentários, anexos, apontamentos, projetos, releases, equipes, usuários, organizações, workflows e base de conhecimento). Use quando o pedido envolver ler, criar, atualizar ou relatar informações de uma instância Acelerato.
---

# Acelerato

Opere as APIs públicas do Acelerato com `scripts/acelerato.py`, cliente sem dependências externas (Python 3.9+). Ele lê a especificação OpenAPI da própria instância, autentica por Basic Auth, pagina e repete requisições recusadas por limite (429). Convenções, paginação, receitas e o catálogo das 96 operações ficam em [references/api.md](references/api.md).

## Configuração

| Variável | Conteúdo |
| :--- | :--- |
| `ACELERATO_URL` | `https://<empresa>.acelerato.com`, sem path |
| `ACELERATO_EMAIL` | e-mail do usuário dono do token |
| `ACELERATO_API_TOKEN` | token da API do usuário |

Se faltar alguma variável, o cliente aborta antes de enviar a requisição. Peça ao usuário o valor ausente e não o deduza. Nunca exiba o token, nem o grave em arquivo, log ou comando registrado.

## Fluxo

1. Localize a operação com `python3 scripts/acelerato.py ops --grep <termo>` ou pelo catálogo em [references/api.md](references/api.md).
2. Confira parâmetros, campos obrigatórios e o formato da resposta com `describe <MÉTODO> <path-com-{placeholders}>`.
3. Resolva nomes em chaves (projeto, equipe, etapa, categoria, tipo, prioridade, organização, usuário) com GETs antes de escrever.
4. Execute com `call <MÉTODO> <path-preenchido> [-q chave=valor]... [--body JSON|@arquivo] [--file campo=arquivo] [--all] [--out arquivo]`.
5. Confira o efeito com um GET da entidade alterada e relate as chaves afetadas.

## Regras

- Leituras não exigem confirmação. POST, PUT, PATCH e DELETE só são executados quando o usuário pediu aquela alteração. Mostre o método, o path e o corpo antes de executá-los, e confirme ações em lote ou destrutivas (DELETE, mover etapas, arquivar).
- Em PUT, envie só os campos a alterar e confira antes o estado atual com GET.
- Para listar tudo, use `--all` em vez de páginas manuais. Nas listagens v2, considere o padrão `status=PENDENTES` e use `status=TODOS` quando o pedido incluir concluídos.
- Datas de filtro usam `dd/MM/yyyy`, listas repetem o parâmetro e parâmetros-objeto viram campos de query separados.
- Relate erros com o status HTTP e a mensagem de `errors`, sem reformular a causa. Em 401, verifique e-mail e token. Em 400 de conversão, revise tipos e enums com `describe`.
- Prefira as rotas v2 de chamados e demandas para leitura. As rotas `zapier` existem para integrações legadas.
- Licenças, integrantes de equipe e erros "Você não possui permissão" em projetos não têm escrita na API pública. Siga [references/administracao.md](references/administracao.md).
