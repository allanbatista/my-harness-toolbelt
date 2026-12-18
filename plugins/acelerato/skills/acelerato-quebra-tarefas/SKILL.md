---
name: acelerato-quebra-tarefas
description: Quebra um documento de planejamento do time em tarefas e subtarefas e as cria, organiza e documenta como demandas no quadro do Acelerato. Use para planejar, criar ou atualizar no Acelerato as tarefas de um documento de próximas tarefas, ou para descrever uma tarefa nova no padrão do time.
---

# Quebra de tarefas no Acelerato

Transforma um documento de planejamento (Google Docs, Markdown ou texto) em demandas do Acelerato: uma demanda por tarefa e uma por subtarefa, vinculadas e marcadas com tags. As chamadas usam o cliente da skill `acelerato` (`../acelerato/scripts/acelerato.py`), com a configuração e as regras descritas nela. O modelo das descrições e os casos de cada tipo de subtarefa ficam em [references/modelo.md](references/modelo.md).

## Estrutura no Acelerato

| Item do documento | Demanda | Título | Tags |
| :--- | :--- | :--- | :--- |
| Tarefa | Tipo `História`, categoria do time, projeto do quadro, etapa inicial | `T2: Integração consistente da VR` | `T2` e uma tag por ERP (`erp-vr`, `erp-bluesoft`) |
| Subtarefa | Mesmos tipo, categoria e projeto, vinculada à tarefa | `T2.1 Investigação: contas VR e frequência de envio` | `T2` e o tipo (`investigacao`, `especificacao`, `rfc`, `implementacao`, `documentacao`) |
| Subtarefa por setor | Uma demanda por setor ou dashboard, vinculada à tarefa | `T1.2 Especificação: Dashboard Vendas` | `T1`, o tipo e `setor-<nome>` |
| Depende de | Linha `Depende de` na descrição e vínculo com a tarefa da qual depende | — | — |

- A API não cria as tarefas internas de um ticket (só as lê). Subtarefa é sempre uma demanda própria.
- `POST /tickets/{tarefa}/vincular` com `{"ticketKeys":[subtarefas]}` registra o vínculo nas subtarefas: `GET /tickets/{subtarefa}/vinculados` mostra a tarefa, e `GET /tickets/{tarefa}/vinculados` volta vazio. Para listar as subtarefas de uma tarefa, filtre as demandas pela tag `T#`.
- O POST de demanda cria tags novas, responde corpo vazio e não devolve a chave. Obtenha a chave listando as demandas do projeto e localizando o título.
- Tags e numeração `T#` são a chave de idempotência: antes de criar, procure demandas do projeto (com `status=TODOS`) com o mesmo `T#` ou título equivalente.

## Configuração do quadro dev

Valores de `qintelligence` em 2026-12-18. Confira-os por nome antes de escrever, como manda a skill `acelerato`.

| Item | Chave |
| :--- | :--- |
| Projeto `dev` (equipe `dev` 8, workflow `kanban` 9) | `projetoKey` 2 |
| Categoria de demanda `dev` | `categoriaKey` 8 |
| Tipo `História` | `tipoDeTicketKey` 2 |
| Etapas | To Do 42 (inicial), Doing 43, Review 44, Pausado 45, Cancelled 46, Done 47 |

## Regras de quebra

- Uma tarefa tem um entregável verificável e um critério de conclusão. Sem os dois, peça ao autor antes de criar.
- Uma subtarefa é uma unidade de trabalho com resultado próprio. Quando o documento diz "por setor" ou "uma tarefa por setor", crie uma subtarefa por setor ou dashboard, para mostrar o progresso, e só depois que a lista de setores existir (saída da investigação correspondente). Até lá, crie apenas a subtarefa de investigação que a define.
- Especificação vira RFC (tag `rfc`) somente quando a implementação muda a arquitetura. Caso contrário, é `especificacao`, e o resultado é o registro da definição.
- Investigação gera um resultado de discovery (Markdown, planilha etc.) anexado ou com link na demanda, nunca uma RFC.
- Dado inexistente na origem é marcado como sem origem depois de confirmado que não existe.
- Tarefa que ainda não está no documento (por exemplo, discovery da camada Gold) não é criada.

## Fluxo

1. Leia o documento inteiro, inclusive comentários e respostas (no Google Drive, `read_file_content` com `includeComments`). Respostas do autor a comentários valem como regra da quebra.
2. Liste as demandas do projeto com `status=TODOS` e as tags existentes (`GET /api/publica/tickets/tags`).
3. Monte o plano em tabela: `T#`, título, tipo de subtarefa, tags, demanda existente correspondente (reaproveitar, atualizar ou criar) e vínculos. Mostre-o ao usuário e aguarde confirmação antes de qualquer escrita.
4. Crie ou atualize as tarefas, depois as subtarefas, depois os vínculos. Em demanda existente, use PUT só com os campos a alterar e preserve etapa, responsável e conteúdo de outra pessoa; se a descrição divergir do documento, mostre a divergência e pergunte.
5. Confira com GET: título, tags, tipo, categoria, etapa e vínculos de cada demanda. Relate em tabela `T#`, chave, título, ação (criada, atualizada, reaproveitada) e link `https://<empresa>.acelerato.com/tickets/<chave>`.

Demanda criada por engano não tem DELETE na API: mova-a para `Cancelled` e informe a chave.

## Tarefa nova

Quando o pedido for descrever uma tarefa que ainda não está no documento, redija a seção no modelo de [references/modelo.md](references/modelo.md), proponha-a ao usuário para entrar no documento e só depois crie as demandas.
