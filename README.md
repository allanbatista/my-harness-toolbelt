# My Harness Toolbelt

Este repositório reúne três plugins para o Codex: o `my-feature-workflow`, que também funciona no Claude Code e no Pi, o `acelerato`, também disponível no Claude Code, e o `rtk-hook`. O `my-feature-workflow` oferece rotinas chamadas *skills* para planejar mudanças de software, implementá-las e verificar o resultado pelo fluxo que o usuário percorre. O `rtk-hook` é uma integração opcional com o RTK, ferramenta que filtra a saída de comandos Bash para reduzir o volume de texto enviado ao agente. O `package.json` da raiz também expõe as skills do `my-feature-workflow` como pi package, com uma única cópia em `plugins/my-feature-workflow/skills/`.

## Instalar no Codex

Você precisa de Git e de uma versão do Codex CLI que ofereça o comando `codex plugin`. [Guia de instalação do Codex CLI](https://developers.openai.com/codex/cli/).

Clone o repositório, registre a pasta como marketplace local e instale o plugin de workflow. Se já tiver uma cópia, execute os três comandos `codex` na raiz dela.

```bash
git clone https://github.com/allanbatista/my-harness-toolbelt.git
cd my-harness-toolbelt
codex plugin marketplace add .
codex plugin add my-feature-workflow@my-harness-toolbelt
codex plugin list --marketplace my-harness-toolbelt
```

A listagem deve mostrar `installed, enabled` na linha de `my-feature-workflow`. Mantenha a pasta clonada no caminho registrado. Para começar a usar as skills, abra uma nova sessão com `codex` no diretório do projeto em que quer trabalhar.

## Usar o workflow

No chat do Codex, descreva o resultado desejado em linguagem natural ou escolha uma skill com `$my-feature-workflow:<skill> <pedido>`.

| Objetivo | Mensagem para enviar no Codex |
| --- | --- |
| Planejar uma mudança | `$my-feature-workflow:plan Planeje a exportação dos pedidos filtrados em CSV e defina como verificar o arquivo gerado.` |
| Implementar o plano | `$my-feature-workflow:execute Implemente a exportação descrita no plano e confira o CSV baixado pela tela de pedidos.` |
| Validar uma entrega | `$my-feature-workflow:validation Verifique se o CSV baixado contém apenas os pedidos do período selecionado.` |
| Organizar instruções de um projeto | `$my-feature-workflow:organize-agents Deixe o AGENTS.md enxuto e separe detalhes em .agents/guides/ e skills locais.` |
| Registrar uma reunião | `$my-feature-workflow:meeting-minutes Redija a ata com estas notas. A equipe aprovou o piloto e Ana ficou de enviar os convites.` |

O planejamento de uma funcionalidade fica em `.features/` no projeto em que você está trabalhando. Para mudanças localizadas, `plan.md` reúne tarefas e critérios de validação. No planejamento completo, o roteiro de testes fica em `validation.md`. Há também skills para especificação, UX, arquitetura, investigação de incidentes e entrega de PR até o deploy. [Catálogo de skills](plugins/my-feature-workflow/skills/).

## Instalar no Claude Code

Com o Claude Code instalado, registre a cópia clonada como marketplace local e instale o plugin de workflow a partir da raiz do repositório.

```bash
claude plugin marketplace add .
claude plugin install my-feature-workflow@my-harness-toolbelt
```

As skills são as mesmas do Codex. No Claude Code, a invocação explícita usa `/` no lugar de `$`, por exemplo `/my-feature-workflow:plan Planeje a exportação dos pedidos filtrados em CSV.`. O agente também pode escolher a skill pela descrição do pedido. A correspondência entre as ferramentas de delegação de cada runtime fica em [RUNTIME.md](plugins/my-feature-workflow/references/RUNTIME.md). Por enquanto, o `rtk-hook` é exclusivo do Codex.

Após editar uma skill, rode `bash scripts/update-plugin-cache.sh`, que atualiza o Codex e o Claude Code, e inicie uma nova sessão. Sem mudar `version` no manifesto, `claude plugin update` mantém o cache anterior. Para testar sem instalar, use `claude --plugin-dir plugins/my-feature-workflow`.

As revisões que consultam o JEV via OpenRouter usam Python 3 e a variável de ambiente `OPENROUTER_API_KEY`. [Configuração do JEV](plugins/my-feature-workflow/skills/jev/SKILL.md).

## Plugin Acelerato

O plugin `acelerato` traz a skill `acelerato`, que consulta e altera dados de uma instância Acelerato pelas APIs públicas: chamados, demandas, ideias, tickets, comentários, anexos, apontamentos, projetos, releases, equipes, usuários, organizações, workflows e base de conhecimento. O cliente `plugins/acelerato/skills/acelerato/scripts/acelerato.py` usa só a biblioteca padrão do Python 3. Ele lê a especificação OpenAPI da instância, autentica por Basic Auth, pagina e repete requisições recusadas por limite. A referência fica em [plugins/acelerato/skills/acelerato/references/api.md](plugins/acelerato/skills/acelerato/references/api.md).

```bash
codex plugin add acelerato@my-harness-toolbelt
claude plugin install acelerato@my-harness-toolbelt
export ACELERATO_URL=https://<empresa>.acelerato.com ACELERATO_EMAIL=<email> ACELERATO_API_TOKEN=<token>
```

A invocação explícita é `$acelerato:acelerato` no Codex e `/acelerato:acelerato` no Claude Code. Para atualizar o cache depois de editar o plugin, rode `bash scripts/update-plugin-cache.sh acelerato`.

## Hook de RTK

O Codex CLI 0.174.0 instala o pacote `rtk-hook` e lista zero hooks com a configuração versionada. Para ativar a integração na sua máquina, são necessários dois ajustes.

1. Disponibilize `rtk` no `PATH` e o script executável `rtk-pre-tool-use.py`, responsável por prefixar os comandos com `rtk`. Esse script é externo ao repositório. A configuração aponta para `/home/allanbatista/.codex/hooks/rtk-pre-tool-use.py`. [Instalação do RTK](https://github.com/rtk-ai/rtk/blob/develop/INSTALL.md).
2. Em `plugins/rtk-hook/hooks.json`, use o matcher `Bash` para `PreToolUse`. Dentro desse grupo, declare uma lista `hooks` com um item de tipo `command` e aponte seu campo `command` para o caminho do script local. [Configuração do plugin](plugins/rtk-hook/hooks.json) · [Formato de hooks do Codex](https://developers.openai.com/codex/hooks/).

Depois de preparar o hook na cópia registrada, instale o plugin. Em uma nova sessão do Codex, abra `/hooks` para revisar e habilitar o hook.

```bash
codex plugin add rtk-hook@my-harness-toolbelt
```

## Atualizar após editar um plugin

Na raiz do repositório, execute o script com Bash e Python 3.9 ou superior em Linux ou macOS. Sem argumentos, ele atualiza `my-feature-workflow`. Para atualizar o hook, passe `rtk-hook` como argumento.

```bash
bash scripts/update-plugin-cache.sh
```

O script altera a versão em `.codex-plugin/plugin.json` e, para plugins listados em `.claude-plugin/marketplace.json`, também em `.claude-plugin/plugin.json`. Em seguida, reinstala o plugin no Codex e no Claude Code e compara os arquivos de cada cache com os da origem. Ele exige os CLIs `codex` e `claude` no `PATH`; para plugins ausentes do catálogo do Claude Code, como `rtk-hook`, só o Codex é atualizado. Após as mensagens `Atualização comprovada (Codex)` e `Atualização comprovada (Claude Code)`, inicie uma nova sessão do CLI ou reinicie o aplicativo desktop.

## Instalar no Pi

O `package.json` da raiz expõe as skills de `plugins/my-feature-workflow/skills/` como pi package local (`keywords: ["pi-package"]`, `pi.skills`), com as mesmas 21 skills, referências e manifestos de `my-feature-workflow`. Use `scripts/install.sh` para instalar/reconciliar, atualizar, listar ou remover o pacote local no Pi. Por padrão o escopo é o usuário (`~/.pi/agent/settings.json`); com `--local` o script grava no projeto atual (`.pi/settings.json`, com `--approve`).

```bash
# Instalar/reconciliar no usuário
./scripts/install.sh

# Instalar/reconciliar no projeto atual
./scripts/install.sh --local

# Atualizar/reconciliar o pacote local
./scripts/install.sh update
./scripts/install.sh update --local

# Listar pacotes configurados
./scripts/install.sh status

# Remover do escopo escolhido
./scripts/install.sh remove
./scripts/install.sh remove --local

# Experimentar sem instalar (aceita args extras após --)
./scripts/install.sh try -- -p "Liste as skills disponíveis"
```

Equivalentes manuais do CLI Pi:

```bash
pi install "$PWD"
pi -e "$PWD"
```

Como o pacote é um source local, `update` apenas reconcilia a declaração nas configurações do Pi; o conteúdo é lido direto do disco. Depois de alterar arquivos do pacote, rode `/reload` na sessão Pi aberta ou reinicie o Pi. O script não executa `git pull`.

Em uma sessão do Pi, a invocação explícita é `/skill:<nome>`, por exemplo `/skill:plan Planeje a exportação dos pedidos filtrados em CSV.` ou `/skill:meeting-minutes Gere uma ata a partir do arquivo reuniao.md`. Isso equivale a `$my-feature-workflow:<nome>` no Codex e `/my-feature-workflow:<nome>` no Claude Code. O agente também pode escolher a skill pela descrição do pedido. [Pacotes locais do Pi](https://docs.pi.dev/latest/packages) · [Uso de skills no Pi](https://docs.pi.dev/latest/skills).

## Skills

| Skill | Invocação no Pi | Uso |
| --- | --- | --- |
| `arch` | `/skill:arch` | Decisões estruturais de arquitetura, contratos, persistência e integração |
| `ci-cd` | `/skill:ci-cd` | Recomenda CI em PR/branch principal e CD apenas em tags, em workflows separados |
| `compact-instructions` | `/skill:compact-instructions` | Compacta instruções de contexto preservando efeito e regras |
| `execute` | `/skill:execute` | Investiga, coordena e executa mudanças em modo direct ou delegated |
| `incident` | `/skill:incident` | Manager de incidente: descoberta, investigação, correção, deploy e monitoramento |
| `jev` | `/skill:jev` | Decisões tipadas, probabilidades, revisão documental e review semântico com AST |
| `manager` | `/skill:manager` | Orquestra subagentes da delegação ao aceite integrado |
| `manager-repetitive-work` | `/skill:manager-repetitive-work` | Cria/evolui a skill do projeto a partir de falhas e métodos comprovados |
| `manifest` | `/skill:manifest` | Orquestra o planejamento compacto ou completo conforme o risco |
| `meeting-minutes` | `/skill:meeting-minutes` | Redige atas em Markdown com resumo, decisões e To Do |
| `optimize-e2e` | `/skill:optimize-e2e` | Reduz o tempo dos lotes E2E com setup compartilhado, isolamento e medição |
| `organize-agents` | `/skill:organize-agents` | Reorganiza `AGENTS.md` em guias e skills do projeto |
| `plan` | `/skill:plan` | Cria plano compacto ou `plan.md` + `validation.md` juntos no full |
| `prd` | `/skill:prd` | Cria PRDs curtos e com imagens como Google Docs no Drive, com revisão independente |
| `rfc` | `/skill:rfc` | Cria RFCs curtas como Google Docs no Drive, com revisão independente |
| `ship-pr-to-deploy` | `/skill:ship-pr-to-deploy` | Entrega o PR até deploy e GitHub Release com revisão paralela |
| `spec` | `/skill:spec` | Cria/revisa `spec.md` e registra a instrução literal em `user-instructions.md` |
| `stakeholder-doc` | `/skill:stakeholder-doc` | Gera DOCX de uma página para alinhamento com stakeholders |
| `ux` | `/skill:ux` | Decisões materiais de fluxo, estados, interação e acessibilidade |
| `validation` | `/skill:validation` | Planeja, executa ou audita validações com aceite independente por lote |
| `worktree` | `/skill:worktree` | Inspeciona ou executa operações em Git worktrees isolados |

A fonte única de cada skill é `plugins/my-feature-workflow/skills/{skill}/SKILL.md`, acompanhada de `agents/openai.yaml` e de scripts/referências próprios quando existirem. O contrato de runtime compartilhado fica em `plugins/my-feature-workflow/references/RUNTIME.md` e o template do perfil compacto em `plugins/my-feature-workflow/references/COMPACT_PLAN.md`. Os manifestos ficam em `plugins/my-feature-workflow/.codex-plugin/plugin.json` e `plugins/my-feature-workflow/.claude-plugin/plugin.json`.

## Dependências

### Ferramentas de sistema

| Ferramenta | Uso |
|---|---|
| CLI Pi | execução das skills e descoberta via `/skill:<nome>` |
| `python3` | scripts das skills (`plugins/my-feature-workflow/skills/jev/scripts/*.py`, `plugins/my-feature-workflow/skills/worktree/scripts/*.py`) |
| `node` + SDK TypeScript | extração AST de código TypeScript em `plugins/my-feature-workflow/skills/jev/scripts/review_code_ts.cjs` (`--typescript-module` ou instalado no repositório avaliado) |
| `git`, `mkworktree` e `rmworktree` | operações de worktree isolado em `plugins/my-feature-workflow/skills/worktree/scripts/wt.sh` (os helpers ficam no `PATH` ou em `~/Apps/bin`) |
| `gh` (GitHub CLI) | PR, revisão, CI, merge, tags e GitHub Release em `ship-pr-to-deploy` |
| Conectores Google Drive e Google Docs | criação, cópia, edição e exportação de PRDs em `prd` e de RFCs em `rfc` |

### Variáveis de ambiente

| Variável | Uso |
|---|---|
| `OPENROUTER_API_KEY` | skill `jev`: requisições ao endpoint de decisões do TypeSafe JEV via OpenRouter |
| `JEV_TYPESCRIPT_MODULE` | caminho opcional do SDK TypeScript para os testes de `review_code_ts.cjs` |

### Desenvolvimento

- `node`/`npm`: testes do pacote (`npm test`, `npm run test:pi`).
- `npx skills-ref`: validação de cada skill, executada por `scripts/validate.sh`.

## Extensões

O `package.json` expõe em `pi.extensions` a extensão `plugins/token-usage/extensions/token-usage.js`, que mede uso de tokens, requests, tool calls e custo por harness (Pi e Codex), sessão, agente, data, provider, modelo e effort. A coleta é diferente por harness, mas o schema, o armazenamento em `~/.mht/token_usage/` e a interface web são os mesmos.

```bash
# Sobe a interface web local (também disponível como /token-usage no Pi)
npm run token-usage serve -- --port 4317

# Ingere rollouts do Codex (~/.codex/sessions)
npm run token-usage ingest
```

O preço vem da tabela versionada `plugins/token-usage/pricing.json` (USD por 1M tokens), usada no Codex e como fallback no Pi. Detalhes do schema, coleta e API em [plugins/token-usage/README.md](plugins/token-usage/README.md).

## Validação

```bash
./scripts/validate.sh   # estrutura, frontmatter, referências e skills-ref
npm test                # testes de estrutura, scripts e descoberta via RPC do Pi
npm run test:pi         # exige CLI pi e confirma a descoberta das 21 skills
```
