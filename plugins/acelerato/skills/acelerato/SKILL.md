---
name: acelerato
description: Consulta e altera dados do Acelerato pelas APIs públicas (chamados, demandas, ideias, tickets, comentários, anexos, apontamentos, projetos, releases, equipes, usuários, organizações, workflows e base de conhecimento) e, pela sessão da interface, as tarefas (subtarefas) de um ticket, as licenças e os papéis de usuários e os integrantes de equipes. Use quando o pedido envolver ler, criar, atualizar ou relatar informações de uma instância Acelerato.
---

# Acelerato

Opere as APIs públicas do Acelerato com `scripts/acelerato.py`, cliente sem dependências externas (Python 3.9+). Ele lê a especificação OpenAPI da própria instância, autentica por Basic Auth, pagina e repete requisições recusadas por limite (429). Convenções, paginação, receitas e o catálogo das 96 operações ficam em [references/api.md](references/api.md).

## Configuração

| Variável | Conteúdo |
| :--- | :--- |
| `ACELERATO_URL` | `https://<empresa>.acelerato.com`, sem path |
| `ACELERATO_EMAIL` | e-mail do usuário dono do token |
| `ACELERATO_API_TOKEN` | token da API do usuário |
| `ACELERATO_PASSWORD` | senha de login do mesmo usuário, exigida só pelos comandos `tarefas`, `licencas`, `papeis` e `equipes` |

Se faltar alguma variável, o cliente aborta antes de enviar a requisição. Peça ao usuário o valor ausente e não o deduza. Nunca exiba o token ou a senha, nem os grave em arquivo, log ou comando registrado. Não imprima URLs de redirecionamento de requisições com Basic Auth montadas à mão: elas podem conter as credenciais.

## Tarefas de um ticket

A API pública só lê as tarefas (subtarefas) de um ticket. Para criar, editar, mover e excluir, o comando `tarefas` faz login na interface (`/logar`, com e-mail e senha), mantém a sessão só em memória e chama as rotas internas da tela, descritas em [references/api.md](references/api.md#tarefas-pela-sessão-da-interface).

```bash
python3 scripts/acelerato.py tarefas listar <ticket>
python3 scripts/acelerato.py tarefas criar <ticket> --descricao "texto" --etapa <kanbanStatusKey> [--tipo K] [--responsavel usuarioKey] [--data-limite AAAA-MM-DD] [--esforco N]
python3 scripts/acelerato.py tarefas editar <ticket> <tarefa> [--descricao ...] [--etapa ...] [--responsavel ...] [--data-limite ...] [--esforco ...]
python3 scripts/acelerato.py tarefas etapa <ticket> <tarefa>... --etapa <kanbanStatusKey>
python3 scripts/acelerato.py tarefas excluir <ticket> <tarefa>
```

- A tarefa não tem título nem tags: só descrição (até 5000 caracteres), tipo, etapa, responsável, data limite e esforço.
- A descrição não pode ter `;`, porque a tela divide o texto em várias tarefas. O cliente recusa.
- As etapas vêm do workflow de tarefas do projeto (`workflowDeTarefasKey` em `GET /api/publica/projetos/{projetoKey}`, resolvido com `GET /api/publica/workflows/{workflowKey}`).
- `editar` lê a tarefa atual e reenvia os campos não informados. `etapa` aceita várias tarefas de uma vez.
- As rotas são internas e podem mudar sem aviso. Um erro de login, CSRF ou redirecionamento para `/login` indica mudança na tela ou credencial inválida: relate-o sem contornar.

## Fluxo

1. Localize a operação com `python3 scripts/acelerato.py ops --grep <termo>` ou pelo catálogo em [references/api.md](references/api.md).
2. Confira parâmetros, campos obrigatórios e o formato da resposta com `describe <MÉTODO> <path-com-{placeholders}>`.
3. Resolva nomes em chaves (projeto, equipe, etapa, categoria, tipo, prioridade, organização, usuário) com GETs antes de escrever.
4. Execute com `call <MÉTODO> <path-preenchido> [-q chave=valor]... [--body JSON|@arquivo] [--file campo=arquivo] [--all] [--out arquivo]`.
5. Confira o efeito com um GET da entidade alterada e relate as chaves afetadas.

## Regras

- Leituras não exigem confirmação. POST, PUT, PATCH e DELETE só são executados quando o usuário pediu aquela alteração. Mostre o método, o path e o corpo antes de executá-los, e confirme ações em lote ou destrutivas (DELETE, excluir tarefa, mover etapas, arquivar). O mesmo vale para `tarefas criar`, `editar`, `etapa` e `excluir`.
- Em PUT, envie só os campos a alterar e confira antes o estado atual com GET.
- Para listar tudo, use `--all` em vez de páginas manuais. Nas listagens v2, considere o padrão `status=PENDENTES` e use `status=TODOS` quando o pedido incluir concluídos.
- Datas de filtro usam `dd/MM/yyyy`, listas repetem o parâmetro e parâmetros-objeto viram campos de query separados.
- Relate erros com o status HTTP e a mensagem de `errors`, sem reformular a causa. Em 401, verifique e-mail e token. Em 400 de conversão, revise tipos e enums com `describe`.
- Prefira as rotas v2 de chamados e demandas para leitura. As rotas `zapier` existem para integrações legadas.
- Para licenças, papéis, integrantes de equipe, tags novas que não aparecem e erros "Você não possui permissão" em projetos, use `licencas incluir`, `papeis incluir` e `equipes incluir` conforme [references/administracao.md](references/administracao.md).
- O que a tela faz também pode ser feito por HTTP. Se a API pública não oferecer a ação, investigue a requisição da tela e reproduza-a com a sessão do cliente antes de recorrer ao navegador.
