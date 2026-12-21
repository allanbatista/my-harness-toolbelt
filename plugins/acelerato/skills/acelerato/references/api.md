# Referência das APIs públicas do Acelerato

Fonte oficial: [api.acelerato.com](https://api.acelerato.com/). A especificação OpenAPI da instância fica em `${ACELERATO_URL}/v3/api-docs`, que não exige autenticação, e o Swagger UI em `${ACELERATO_URL}/swagger-ui/index.html`. A instância é a fonte de verdade: o catálogo abaixo reflete a especificação de 2026-12-16 e serve só para orientação. Antes de montar uma chamada, confira a operação com `acelerato.py describe`.

## Autenticação e limites

- O Acelerato usa Basic Auth com o e-mail do usuário como login e o token da API como senha. Bearer e o header `token` retornam 401. O token é gerado na criação ou edição do usuário.
- As permissões são as do usuário dono do token. Um 401 aponta credencial inválida. Um 403 ou um resultado vazio pode indicar falta de permissão.
- O limite é de 2 × número de licenças requisições por minuto. Os headers `x-rate-limit` e `x-rate-limit-remaining` mostram o saldo. Acima do limite, a API responde 429; o cliente espera `Retry-After` e tenta até 3 vezes.
- As rotas autenticadas ficam sob `/api/publica/`. Os links `self` das respostas usam `/app/...`, que não aceita Basic Auth.

## Convenções

- **Identificadores:** chaves numéricas com sufixo `Key` (`ticketKey`, `projetoKey`, `equipeKey`, `usuarioKey`, `organizacaoKey`, `kanbanStatusKey`). Chamados, demandas e ideias são tickets e compartilham `ticketKey`. Por isso, comentários, anexos, vínculos e estatísticas usam as rotas `/tickets/{ticketKey}/...`.
- **Espécie de ticket:** `CHAMADO`, `DEMANDA`, `IDEIA_CONFIDENCIAL`, `IDEIA_PUBLICA`, `PLANO_DE_ACAO`, `OPORTUNIDADE`, `ATIVIDADE`. Valor numérico gera 400.
- **Datas em filtros:** `dd/MM/yyyy` (ex.: `dataDeCriacaoMinima=01/12/2026`). As respostas misturam ISO-8601 com offset (`2026-12-15T10:53:43-03:00`) e formatos locais (`15/12/26`).
- **Listas em query:** repita o parâmetro (`-q etapas=44 -q etapas=45`).
- **Parâmetros-objeto:** quando a especificação declara um parâmetro de query como objeto (`filter`, `filtro`, `pagination`, `request`), envie cada campo como query separada (`-q nome=Ana -q ativo=true`), nunca o nome do objeto. `describe` lista esses campos.
- **Status das listagens v2:** o padrão é `PENDENTES`. Use `status=TODOS` para incluir concluídos e `ignorarArquivados`/`lixeira` para arquivados e excluídos.
- **Descrição e comentários:** em HTML (`<p>texto</p>`).
- **Erros:** `{"errors": ["..."]}`. 400 com "Algo deu errado ao converter os parâmetros" indica tipo ou formato inválido. 500 "Erro desconhecido!" aparece também para chave inexistente.

## Paginação

| Estilo | Parâmetros | Resposta | Início |
| :--- | :--- | :--- | :--- |
| Rotas v2, organizações, base de conhecimento, apontamentos por usuário | `page`, `size` | lista JSON | `page=1` (`page=0` gera 400) |
| Rotas v1 (apontamentos, categorias, `calls/*`, usuários, tarefas) | `pagina`, `resultadosPorPagina` | `{"links": [], "content": [...]}` ou lista | `pagina=1` |

As respostas não informam total de páginas. `call --all` começa na página 1 e para na primeira página vazia, curta ou repetida.

## Receitas

```bash
A="python3 <skill>/scripts/acelerato.py"
$A call GET /api/publica/v2/demandas -q projetos=2 -q status=TODOS --all
$A call GET /api/publica/v2/chamados -q dataDeCriacaoMinima=01/12/2026 -q equipes=4 --all
$A call GET /api/publica/tickets/30                       # qualquer espécie
$A call GET /api/publica/v2/tickets/30/comentarios -q page=1 -q size=50
$A call GET /api/publica/usuarios -q email=pessoa@empresa.com -q camposParaExibicao=nome -q camposParaExibicao=email
$A call GET /api/publica/apontamentos -q dataInicial=01/12/2026 -q dataFinal=31/12/2026 --all
$A call POST /api/publica/v2/demandas --body '{"titulo":"Título","descricao":"<p>Detalhe</p>","projeto":{"projetoKey":2}}'
$A call PUT /api/publica/v2/demandas/30 --body '{"kanbanStatus":{"kanbanStatusKey":45}}'
$A call POST /api/publica/tickets/30/comentarios --body '{"texto":"<p>Comentário</p>","privado":true}'
$A call POST /api/publica/tickets/30/anexos --file anexos=./evidencia.png
$A call GET /api/publica/tickets/30/anexos/12 --out ./anexo.bin
```

Para resolver nomes em chaves antes de criar ou mover um ticket, consulte `projetos`, `equipes`, `workflows/{workflowKey}` (etapas/`kanbanStatusKey`), `categorias?especieDeTicket=...`, `tickets/tipos-de-ticket`, `chamados/tipos-de-prioridade`, `organizacoes` e `usuarios`.

## Observações da instância

- A especificação declara as rotas GraphQL (`/api/publica/graphql`, `/schema`, `/docs`), mas a instância pode respondê-las com 404 quando o recurso não está habilitado. Confirme com uma chamada antes de depender delas.
- O nome do campo multipart dos anexos não consta na especificação (`AnexosMultipartRequest` sem propriedades). Confirme o nome numa chamada autorizada e informe-o em `--file campo=arquivo`.
- `GET /api/publica/categorias` exige `especieDeTicket`; sem ele, responde 500 "Necessário informar uma espécie de ticket."

## Tarefas pela sessão da interface

As rotas abaixo não estão na especificação pública. A interface as usa com o cookie `SESSION` e o header `X-XSRF-TOKEN` (valor do cookie `XSRF-TOKEN`), obtidos no login. Basic Auth recebe 302 para `/login/normal`, e `POST /api/publica/tickets/{ticketKey}/tarefas` responde 500 como qualquer rota só de leitura. O comando `tarefas` do cliente encapsula o fluxo. Mapeamento feito em 2026-12-18 pelo DevTools e pelo bundle `assets/bundles/angular.js`.

| Ação | Método e rota | Corpo JSON | Resposta |
| :--- | :--- | :--- | :--- |
| Login | `GET /login/normal` (campo oculto `_csrf`) e `POST /logar` (form `email`, `password`, `_csrf`) | — | Redireciona para `/home`; falha volta para `/login` |
| Listar | `GET /v2/tickets/{ticketKey}/tarefas/list` | — | Lista com `etapaTarefa`, `etapaFim`, `responsavel`, `dataLimite` (`dd/MM/yyyy`), `esforco` |
| Criar ou editar | `POST /tickets/{ticketKey}/salvarTarefa` | `ticketTarefaKey` (null para criar), `tarefas` (descrição; `;` separa várias tarefas, inclusive na edição), `tipoDeTarefaKey`, `kanbanStatusKey`, `responsavelKey`, `dataLimite` (`yyyy-MM-dd'T'HH:mm:ss.SSS`; só a data grava o dia anterior por fuso), `esforco`, `camposPersonalizados` | Lista das tarefas salvas, com `ticketTarefaKey` |
| Mudar etapa | `POST /tickets/{ticketKey}/mudarStatusDaTarefa/{ticketTarefaKey}` | `kanbanStatusKey` | `true` |
| Mudar etapa em lote | `POST /tickets/{ticketKey}/mudarStatusDasTarefas` | `ticketTarefaKeys`, `kanbanStatusKey` | `true` |
| Excluir | `POST /tickets/{ticketKey}/excluirTarefa/{ticketTarefaKey}` | — | `true` |
| Reordenar | `POST /tickets/{ticketKey}/ordenarTarefas` | lista com `ticketKey`, `ticketTarefaKey`, `kanbanStatusKey` e a ordem | não usada pelo cliente |

A leitura pública (`GET /api/publica/tickets/{ticketKey}/tarefas`) traz `kanbanStatusKey` e `tipoDeTarefaKey`, mas não traz o responsável e devolve `dataLimite` nulo.

## Catálogo de operações

### Apontamentos

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/apontamentos` | Consultar |
| GET | `/api/publica/apontamentos/usuarios/{usuarioKey}` | Consultar por usuário |
| GET | `/api/publica/apontamentos/{apontamentoKey}` | Obter |

### Atuações

| Método | Path | Operação |
| :--- | :--- | :--- |
| POST | `/api/publica/atuacao/pausar` | Pausar |
| POST | `/api/publica/atuacao/{ticketKey}/iniciar` | Iniciar |
| POST | `/api/publica/atuacao/{ticketKey}/pausar` | Pausar |

### Base de Conhecimento

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/v1/base-de-conhecimento/artigos` | Consulta artigos da Base de Conhecimento |
| GET | `/api/publica/v1/base-de-conhecimento/artigos/{artigoKey}` | Obtém um artigo da Base de Conhecimento |

### Categorias

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/categorias` | Consultar por espécie |
| GET | `/api/publica/categorias/{categoriaKey}` | Obter |

### Chamados

| Método | Path | Operação |
| :--- | :--- | :--- |
| POST | `/api/publica/chamados` | Criar |
| PUT | `/api/publica/chamados/{chamadoKey}` | Atualizar |
| POST | `/api/publica/chamados/{chamadoKey}/desatribuir-agente` | Desatribui o agente de um Chamado |
| GET | `/api/publica/zapier/chamados/` | Consultar zapier |

### Chamados > V2

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/v2/chamados` | Consultar |
| GET | `/api/publica/v2/chamados/estatisticas-das-etapas` | Consultar as estatísticas das etapas dos chamados |
| GET | `/api/publica/v2/chamados/{chamadoKey}` | Obter |
| PATCH | `/api/publica/v2/chamados/{chamadoKey}/campos-personalizados` | Atualizar campos personalizados |
| GET | `/api/publica/v2/chamados/{ticketKey}/estatisticas-das-etapas` | Consultar as estatísticas das etapas de um chamado por id |

### Checklist

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/checklist` | Consultar |

### Comentários de tickets

| Método | Path | Operação |
| :--- | :--- | :--- |
| POST | `/api/publica/tickets/{ticketKey}/comentarios` | Criar |
| GET | `/api/publica/tickets/{ticketKey}/comentarios/{ticketComentarioKey}` | Obter |
| PUT | `/api/publica/tickets/{ticketKey}/comentarios/{ticketComentarioKey}` | Atualizar |
| DELETE | `/api/publica/tickets/{ticketKey}/comentarios/{ticketComentarioKey}` | Remover |

### Demandas

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/zapier/demanda/demanda/zapier` | Retorna a lista de demandas |

### Demandas > V2

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/v2/demandas` | Consultar |
| POST | `/api/publica/v2/demandas` | Criar |
| GET | `/api/publica/v2/demandas/estatisticas-das-etapas` | Consultar as estatísticas das etapas das demandas |
| GET | `/api/publica/v2/demandas/{demandaKey}` | Obter |
| PUT | `/api/publica/v2/demandas/{demandaKey}` | Atualizar |
| PATCH | `/api/publica/v2/demandas/{demandaKey}/campos-personalizados` | Atualizar |
| GET | `/api/publica/v2/demandas/{ticketKey}/estatisticas-das-etapas` | Consultar as estatísticas das etapas de uma demanda por id |

### Equipes

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/equipes` | Lista as equipes cadastradas |
| GET | `/api/publica/equipes/{equipeKey}` | Obter |
| GET | `/api/publica/equipes/{equipeKey}/usuarios` | Lista os usuários da equipe |

### GraphQL Público

| Método | Path | Operação |
| :--- | :--- | :--- |
| POST | `/api/publica/graphql` | Executar query GraphQL pública |
| GET | `/api/publica/graphql/docs` | Consultar documentação GraphQL pública |
| GET | `/api/publica/graphql/schema` | Consultar schema GraphQL público |

### Ideia Confidencial

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/ideia-confidencial` | Consultar |
| POST | `/api/publica/ideia-confidencial` | Criar |
| GET | `/api/publica/ideia-confidencial/estatisticas-das-etapas` | Consultar as estatísticas das etapas das ideias confidenciais |
| GET | `/api/publica/ideia-confidencial/{ideiaConfidencialKey}` | Obter |
| GET | `/api/publica/ideia-confidencial/{ticketKey}/estatisticas-das-etapas` | Consultar as estatísticas das etapas de uma ideia confidencial por id |

### Ideia Pública

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/ideia-publica` | Consultar |
| POST | `/api/publica/ideia-publica` | Criar |
| GET | `/api/publica/ideia-publica/{ideiaPublicaKey}` | Obter |

### Ideias Confidenciais > V2

| Método | Path | Operação |
| :--- | :--- | :--- |
| PUT | `/api/publica/v2/ideias-confidenciais/{ideiaConfidencialKey}` | Atualizar |

### Organizações

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/organizacoes` | Consultar |
| POST | `/api/publica/organizacoes` | Criar |
| GET | `/api/publica/organizacoes/{orgKey}` | Obter |
| PUT | `/api/publica/organizacoes/{orgKey}` | Atualizar |

### Pesquisa de satisfação

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/v1/pesquisa-customizada` | Consultar |
| GET | `/api/publica/v1/pesquisa-customizada/{customSurveyId}` | Obter |

### Projetos

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/projetos` | Retorna a lista de projetos |
| POST | `/api/publica/projetos` | Cria um projeto |
| POST | `/api/publica/projetos/templates` | Cria um projeto a partir do template |
| GET | `/api/publica/projetos/{projetoKey}` | Consulta um projeto por chave |
| PUT | `/api/publica/projetos/{projetoKey}` | Atualiza um projeto |

### Releases

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/releases` | Retorna a lista de releases |
| POST | `/api/publica/releases` | Cria um release |
| GET | `/api/publica/releases/projetos/{projetoKey}` | Retorna a lista de releases filtrada pelo projeto |
| GET | `/api/publica/releases/{releaseKey}` | Consulta um release por id |
| PUT | `/api/publica/releases/{releaseKey}` | Atualiza um release |

### Respostas Prontas

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/respostas-prontas` | Lista respostas prontas |
| GET | `/api/publica/respostas-prontas/{respostaProntaKey}` | Obtém uma resposta pronta |

### Tarefas

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/tarefas` | Consulta por espécie todos os tickets que possuem tarefas associadas. |

### Ticket Tags

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/tickets/tags` | Consultar |

### Tickets

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/calls/grouped-by-kanban-status` | Consulta os tickets agrupados por equipe e etapa do workflow. |
| GET | `/api/publica/calls/grouped-by-priority` | Consulta os tickets agrupados por equipe e prioridade. |
| GET | `/api/publica/calls/no-agent` | Consulta os tickets agrupados por equipe e etapa do workflow. |
| GET | `/api/publica/calls/users-current-task` | Listar os usuários que estão com atuando em algum ticket no momento. |
| GET | `/api/publica/calls/users-workload` | Consulta a quantidade de ticket que um usuário está trabalhando, divindo em duas partes(etapa espera / etapa de execução). |
| GET | `/api/publica/tickets/{ticketKey}` | Busca um ticket por id |
| GET | `/api/publica/tickets/{ticketKey}/estatisticas` | Retornar as estatísticas de um ticket por id |
| GET | `/api/publica/tickets/{ticketKey}/estatisticas-das-etapas` | Retornar as estatísticas das etapas de um ticket por id |
| GET | `/api/publica/tickets/{ticketKey}/tarefas` | Busca as tarefas de um ticket |
| GET | `/api/publica/tickets/{ticketKey}/vinculados` | Retornar os vinculados de um ticket por id |
| POST | `/api/publica/tickets/{ticketKey}/vincular` | Vínculos de Tickets |

### Tickets > Anexos

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/tickets/{ticketKey}/anexos` | Consulta todos os anexos da descrição de um ticket |
| POST | `/api/publica/tickets/{ticketKey}/anexos` | Adiciona um ou mais anexos em um ticket |
| GET | `/api/publica/tickets/{ticketKey}/anexos/{anexoKey}` | Realiza o download do anexo da descrição do ticket |
| DELETE | `/api/publica/tickets/{ticketKey}/anexos/{anexoKey}` | Exclui um anexo do ticket |

### Tickets > Comentários > Anexos

| Método | Path | Operação |
| :--- | :--- | :--- |
| POST | `/api/publica/tickets/{ticketKey}/comentarios/{ticketComentarioKey}/anexos` | Adiciona um ou mais anexos em comentário de um ticket |
| GET | `/api/publica/tickets/{ticketKey}/comentarios/{ticketComentarioKey}/anexos/{anexoKey}` | Realiza o download de um anexo de um comentário de um ticket |
| DELETE | `/api/publica/tickets/{ticketKey}/comentarios/{ticketComentarioKey}/anexos/{anexoKey}` | Exclui um anexo de um comentário de um ticket |

### Tickets > V2 - Comentários

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/v2/tickets/{ticketKey}/comentarios` | Consultar |

### Tipos de Prioridade

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/chamados/tipos-de-prioridade` | Consulta prioridades disponíveis para Chamado |

### Tipos de Ticket

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/tickets/tipos-de-ticket` | Consultar |

### Usuários

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/usuarios` | Retorna a lista de usuários |
| POST | `/api/publica/usuarios` | Criar |
| GET | `/api/publica/usuarios/emails` | getExistingUserEmailsBy |
| GET | `/api/publica/usuarios/team/{teamKeys}` | Busca usuários por equipe(s) |
| GET | `/api/publica/usuarios/{usuarioKey}` | Retorna os dados do usuário |
| PUT | `/api/publica/usuarios/{usuarioKey}` | Atualizar |

### Workflows

| Método | Path | Operação |
| :--- | :--- | :--- |
| GET | `/api/publica/workflows` | Retorna a lista de workflows |
| GET | `/api/publica/workflows/{workflowKey}` | Retorna os dados do workflow |
