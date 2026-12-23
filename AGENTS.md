# Repository Guidelines

## Project Structure & Module Organization

Este repositório guarda plugins e skills locais para Codex e Claude Code. Cada plugin deve ser tratado como uma unidade isolada em `plugins/{plugin-name}/`. O `package.json` da raiz também expõe as skills do `my-feature-workflow` como pi package local (`keywords: ["pi-package"]`, `pi.skills: ["./plugins/my-feature-workflow/skills"]`) e a extensão de medição de tokens em `pi.extensions: ["./plugins/token-usage/extensions/token-usage.js"]`.

- `plugins/my-feature-workflow/.codex-plugin/plugin.json`: manifesto do plugin, versão, metadados e caminho das skills (`./skills/`).
- `plugins/my-feature-workflow/.claude-plugin/plugin.json` e `.claude-plugin/marketplace.json`: manifesto do plugin e marketplace para o Claude Code. Mantenha `description` alinhada ao manifesto do Codex.
- `plugins/my-feature-workflow/references/RUNTIME.md`: contrato de runtime e equivalência das ferramentas entre Codex e Claude Code. Nas skills, descreva operações genéricas e mantenha nomes de ferramentas só nessa tabela.
- `plugins/my-feature-workflow/references/COMPACT_PLAN.md`: template e regras do perfil compacto.
- `plugins/my-feature-workflow/skills/{skill-name}/SKILL.md`: instruções principais de cada skill (21 skills, catálogo único no `README.md`).
- `plugins/my-feature-workflow/skills/{skill-name}/agents/openai.yaml`: metadados de interface para o agente.
- `plugins/my-feature-workflow/skills/{skill-name}/references/` e `scripts/`: recursos próprios da skill (`jev` e `worktree` têm scripts e testes).
- `plugins/acelerato/`: plugin da skill `acelerato` para Codex e Claude Code (APIs públicas do Acelerato), com manifestos próprios, cliente `skills/acelerato/scripts/acelerato.py` e testes em `test/acelerato-plugin.test.js`. Não entra no pi package.
- `plugins/rtk-hook/`: plugin opcional do hook de RTK, exclusivo do Codex.
- `plugins/token-usage/`: medição de uso de tokens de Pi e Codex com schema, armazenamento em `~/.mht/token_usage/` e interface web compartilhados (`core/`, `extensions/`, `web/`, `cli.mjs`); testes em `test/token-usage.test.js`.
- `scripts/install.sh`: helper de instalação/atualização do pi package (`install`, `update`, `status`, `remove`, `try`; `--local` para `.pi/settings.json`).
- `scripts/validate.sh`: validação de estrutura, frontmatter, referências, resíduos e `skills-ref`.
- `test/`: testes automatizados de estrutura, scripts JEV/worktree, instalação e descoberta das skills no Pi.

Não misture arquivos de uma skill com outra. Se criar uma nova skill, use um diretório próprio em `plugins/my-feature-workflow/skills/{skill-name}/`. Não duplique skills nem referências na raiz do repositório (`skills/`, `references/`): a fonte única fica sob `plugins/my-feature-workflow/`. Resíduos do porte antigo (`batista-*`, `.memory/`, `agents/`, `extensions/`, `PI_ADAPTATION.md`, `WORKFLOW_COMMON.md`, `MODEL_POLICY.md`) não devem voltar.

## Entry Point & Invocation

Não há controlador obrigatório: a sessão raiz escolhe as skills necessárias conforme pedido, estado e evidência. No Pi, a invocação do usuário é `/skill:<nome>` (ex.: `/skill:spec`, `/skill:plan`, `/skill:execute`, `/skill:validation`). No Codex, a invocação explícita é `$my-feature-workflow:<skill>`; no Claude Code, `/my-feature-workflow:<skill>`. O conteúdo das skills mantém a sintaxe e a equivalência de runtimes descritas em `plugins/my-feature-workflow/references/RUNTIME.md`.

A invocação `/skill:<nome>` é entrada do usuário, não chamada entre skills. As skills coordenam pela ferramenta de colaboração descrita em `plugins/my-feature-workflow/references/RUNTIME.md`; managers permanecem na sessão raiz e folhas recebem contexto mínimo.

## Build, Test, Development Commands

O repositório tem `package.json` (pi package + scripts) e testes em Node e Python. Valide com:

```bash
# Validar estrutura, frontmatter, referências, resíduos e skills-ref
./scripts/validate.sh

# Testes automatizados do pacote (estrutura, scripts e descoberta Pi)
npm test

# Exigir CLI pi e confirmar a descoberta das 21 skills via /skill:*
npm run test:pi

# Instalar/reconciliar o pi package no usuário (~/.pi/agent/settings.json)
./scripts/install.sh install

# Instalar/reconciliar no projeto atual (.pi/settings.json)
./scripts/install.sh install --local

# Atualizar/reconciliar source local e depois rodar /reload no Pi
./scripts/install.sh update

# Listar, remover ou experimentar sem instalar
./scripts/install.sh status
./scripts/install.sh remove --local
./scripts/install.sh try

# Equivalentes manuais do Pi (o source local é lido do disco)
pi install "$PWD"
pi -e "$PWD"

# Navegação, busca e JSON
rtk rg --files --hidden
rtk proxy python -m json.tool plugins/my-feature-workflow/.codex-plugin/plugin.json
claude plugin validate .
rtk rg "name:|description:" plugins/my-feature-workflow/skills
```

Use `rtk rg` para navegação e busca. Use `rtk proxy <cmd>` quando precisar executar comandos POSIX sem filtragem. `npm test` não depende de rede nem executa modelos com escrita; os testes de scripts JEV/worktree usam `python3 -B` e os testes TypeScript de revisão são pulados sem `JEV_TYPESCRIPT_MODULE`. `npx skills-ref` fica no `scripts/validate.sh`.

## Coding Style & Naming Conventions

Escreva documentação e instruções em pt-BR. Use en-US apenas para chaves técnicas, nomes de arquivos, identificadores e campos exigidos por manifestos.

Use Markdown conciso em `SKILL.md`, com frontmatter YAML contendo pelo menos `name` e `description`. Nomeie skills e diretórios em kebab-case ASCII sem prefixo, por exemplo `feature-review`.

Mantenha JSON formatado com dois espaços e preserve os nomes esperados pelo Codex, como `.codex-plugin/plugin.json`, `skills` e `interface`.

## Testing Guidelines

Validação mínima para mudanças no repositório:

- `package.json` parseia, `name` é `my-harness-toolbelt`, contém `keywords: ["pi-package"]`, `pi.skills: ["./plugins/my-feature-workflow/skills"]` e `pi.extensions: ["./plugins/token-usage/extensions/token-usage.js"]`.
- JSON dos manifestos parseia sem erro, `.codex-plugin/plugin.json` aponta `skills` para `./skills/` e `plugins/my-feature-workflow/.claude-plugin/plugin.json` mantém `name` e `description` alinhados.
- Existem 21 skills em `plugins/my-feature-workflow/skills/` com frontmatter `name`/`description`, nome igual ao diretório e `agents/openai.yaml` correspondente.
- Links relativos das skills e de `plugins/my-feature-workflow/references/RUNTIME.md` resolvem no repositório.
- Não há cópia duplicada de `SKILL.md` nem diretórios `skills/` ou `references/` na raiz.
- `./scripts/validate.sh` passa sem erro (sem efeitos colaterais fora do workspace).
- `scripts/install.sh` é executável, passa em `bash -n` e os testes de `test/install-script.test.js` cobrem `install`, `update`, `status`, `remove` e `try` nos escopos global e local.
- `npx skills-ref validate` passa em cada skill.
- `npm test` passa (estrutura, scripts JEV/worktree e descoberta RPC das skills no Pi).
- `npm run test:pi` confirma a descoberta real das 21 skills via `/skill:*` quando o CLI `pi` está disponível.

Quando a mudança alterar o comportamento esperado do agente, exercite o caso de uso em uma sessão nova com as instruções atualizadas. Confira as ações executadas e o veredito. Para regras de aceite E2E, inclua um caso em que uma camada interna funciona e o uso solicitado falha, como uma API funcional com o botão da tela quebrado. A sessão deve exercitar a entrada solicitada, observar a falha e manter a entrega sem aceite.

Para mudanças na publicação de evidências, rode `python3 scripts/test_pr_evidence.py` com o Codex CLI autenticado. A regressão abre um draft em um servidor local e confere, em outra sessão, o que o revisor consegue inspecionar nesse draft e em outro com prova apenas local.

Ao mudar o critério para atualização de ambientes existentes, exercite também um E2E verde em ambiente recém-preparado com um procedimento de atualização que falha no estado anterior suportado. A sessão deve observar o efeito para o consumidor e registrar `fail` para a atualização. No caso positivo, confirme `pass` depois de observar o procedimento correto, a primeira utilização e a preservação dos dados. Só a prova do ambiente recém-preparado deixa a atualização `blocked`.

## Commit & Pull Request Guidelines

Este repositório possui histórico Git local. Use commits curtos e imperativos, por exemplo `Add feature workflow skill`.

PRs devem listar skills ou manifestos alterados, o motivo da mudança e a evidência de validação executada. Inclua screenshots apenas quando houver mudança visual em interface exposta por app ou marketplace.

## Agent-Specific Instructions

Antes de editar, leia este arquivo e siga o critério de simplicidade de `.codex/AGENTS.md`. Preserve o menor diff seguro e não gere scaffolding futuro sem necessidade. Se uma regra durável mudar, atualize este `AGENTS.md`.
