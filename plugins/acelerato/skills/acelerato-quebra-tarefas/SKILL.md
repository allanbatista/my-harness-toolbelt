---
name: acelerato-quebra-tarefas
description: Quebra um documento de planejamento do time em tarefas e subtarefas e as cria, organiza e documenta no quadro do Acelerato, com cada tarefa como demanda e cada subtarefa como tarefa nativa da demanda. Use para planejar, criar ou atualizar no Acelerato as tarefas de um documento de próximas tarefas, ou para descrever uma tarefa nova no padrão do time.
---

# Quebra de tarefas no Acelerato

Transforma um documento de planejamento (Google Docs, Markdown ou texto) em demandas do Acelerato com suas subtarefas. As chamadas usam o cliente da skill `acelerato` (`../acelerato/scripts/acelerato.py`), com a configuração e as regras descritas nela: `call` para demandas e vínculos, e `tarefas` para as subtarefas, que exige `ACELERATO_PASSWORD`. O modelo das descrições e os tipos de subtarefa ficam em [references/modelo.md](references/modelo.md).

## Estrutura no Acelerato

| Item do documento | No Acelerato | Como criar |
| :--- | :--- | :--- |
| Tarefa (`T#`) | Demanda tipo `História`, categoria do time, projeto do quadro, etapa inicial, título `T2: Integração consistente da VR` | `call POST /api/publica/v2/demandas` |
| Subtarefa | Tarefa nativa da demanda, na aba Tarefas, com descrição `T2.1 Investigação: …` | `tarefas criar <demanda> --descricao … --etapa <inicial>` |
| Subtarefa por setor | Uma tarefa nativa por setor ou dashboard (`T1.2 Especificação: Dashboard Vendas`) | Idem, depois que a lista de setores existir |
| Depende de | Linha `Depende de` na descrição da demanda e vínculo entre as demandas | `call POST /api/publica/tickets/{demanda}/vincular` |

- O POST de demanda responde corpo vazio. Obtenha a chave listando as demandas do projeto e localizando o título.
- O vínculo feito em `POST /tickets/{A}/vincular` com `{"ticketKeys":[B]}` aparece em `GET /tickets/{B}/vinculados` (a tela mostra o vínculo nas duas demandas). Vincule a partir da demanda da qual a outra depende.
- A subtarefa não tem título nem tags. Tudo o que a define vai na descrição, com até 5000 caracteres e sem `;` (a tela divide o texto em várias tarefas).
- Tags não são usadas. Demanda e subtarefas ficam agrupadas pela própria estrutura.

## Configuração do quadro dev

Valores de `qintelligence` em 2026-12-18. Confira-os por nome antes de escrever, como manda a skill `acelerato`.

| Item | Chave |
| :--- | :--- |
| Projeto `dev` (equipe `dev` 8, workflow de produto e de tarefas `kanban` 9) | `projetoKey` 2 |
| Categoria de demanda `dev` | `categoriaKey` 8 |
| Tipo `História` | `tipoDeTicketKey` 2 |
| Etapas (demandas e tarefas) | To Do 42 (inicial), Doing 43, Review 44, Pausado 45, Cancelled 46, Done 47 |

## Regras de quebra

- Uma tarefa tem um entregável verificável e um critério de conclusão. Sem os dois, peça ao autor antes de criar.
- Uma subtarefa é uma unidade de trabalho com resultado próprio. Quando o documento diz "por setor" ou "uma tarefa por setor", crie uma subtarefa por setor ou dashboard, para mostrar o progresso, e só depois que a lista de setores existir (saída da investigação correspondente). Até lá, crie apenas a subtarefa de investigação que a define.
- Especificação vira RFC somente quando a implementação muda a arquitetura. Caso contrário, é especificação, e o resultado é o registro da definição.
- Investigação gera um resultado de discovery (Markdown, planilha etc.) anexado ou com link na demanda, nunca uma RFC.
- Dado inexistente na origem é marcado como sem origem depois de confirmado que não existe.
- Tarefa que ainda não está no documento (por exemplo, discovery da camada Gold) não é criada.

## Fluxo

1. Leia o documento inteiro, inclusive comentários e respostas (no Google Drive, `read_file_content` com `includeComments`). Respostas do autor a comentários valem como regra da quebra.
2. Liste as demandas do projeto com `status=TODOS` e, para cada demanda que corresponda a uma tarefa do documento (mesmo `T#` e nome, ou mesmo assunto), as subtarefas com `tarefas listar`.
3. Monte o plano em tabela: `T#`, título, demanda existente (reaproveitar, atualizar ou criar), subtarefas a criar e vínculos. Mostre-o ao usuário e aguarde confirmação antes de qualquer escrita.
4. Crie ou atualize as demandas, depois as subtarefas, depois os vínculos. Em demanda existente, use PUT só com os campos a alterar e preserve etapa, responsável e conteúdo de outra pessoa. Se a descrição divergir do documento, mostre a divergência e pergunte. Não recrie subtarefa que já exista com a mesma numeração.
5. Confira com GET e `tarefas listar`: título, tipo, categoria, etapa, vínculos e subtarefas de cada demanda. Relate em tabela `T#`, chave, título, ação (criada, atualizada, reaproveitada), subtarefas criadas e link `https://<empresa>.acelerato.com/tickets/<chave>`.

Demanda criada por engano não tem DELETE na API: mova-a para `Cancelled` e informe a chave. Subtarefa criada por engano é removida com `tarefas excluir`.

## Tarefa nova

Quando o pedido for descrever uma tarefa que ainda não está no documento, redija a seção no modelo de [references/modelo.md](references/modelo.md), proponha-a ao usuário para entrar no documento e só depois crie a demanda e as subtarefas.
