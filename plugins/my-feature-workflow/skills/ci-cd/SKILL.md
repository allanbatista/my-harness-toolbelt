---
name: ci-cd
description: Recomenda a configuração padrão de CI e CD em workflows separados, com CI em PR pronto e na branch principal e CD apenas em tags. Use ao criar ou revisar a integração contínua e a entrega de um projeto.
---

# CI/CD padrão

Estas recomendações são um ponto de partida. Adapte comandos, gatilhos, ambientes, nomes e ferramentas ao projeto; quando o repositório já tiver um pipeline, preserve seus contratos e checks obrigatórios.

## Separar CI e CD

- Mantenha CI e CD em workflows diferentes. No GitHub Actions, use `.github/workflows/ci.yaml` e `.github/workflows/cd.yaml`; em outras plataformas, separe os equivalentes.
- O CI tem como papel principal executar os testes. Anexe apenas verificações rápidas que o projeto já usa, como lint, tipos ou build de checagem, sem gerar artefato de entrega.
- O CD gera os artefatos de build e faz o deploy quando possível e necessário. Não execute testes nem deploy no workflow de CI.

## CI

- Execute em pull requests prontos para revisão e em pushes na branch principal (`main`/`master`).
- No GitHub Actions, dispare `pull_request` com `types: [opened, synchronize, reopened, ready_for_review]` e ignore rascunhos com `if: github.event.pull_request.draft == false`. Restrinja `push` à branch principal.
- Não execute o CI em PR draft nem em tags; tags pertencem ao CD.
- Use o comando de testes do projeto. Divida em jobs paralelos ou matriz apenas quando isso reduzir o tempo de feedback.
- Cancele execuções antigas da mesma branch ou PR com `concurrency` e use cache apenas se o projeto já o tiver.

## CD

- Execute somente em tags (`push: tags:`), por exemplo `v*`. Não dispare CD em push de branch, PR ou merge sem tag.
- Valide o formato da tag e derive a versão do artefato da própria tag.
- Gere os artefatos de build e publique ou faça deploy apenas quando o projeto tiver alvo e credenciais configurados; sem alvo disponível, pare após o build do artefato.
- Use `permissions` mínimas, `concurrency` para evitar deploys simultâneos e `environment` com aprovação quando o destino exigir.
- Registre o artefato e a tag implantada e informe o resultado de qualquer smoke ou verificação pós-deploy.
- Não duplique os testes do CI no CD. Se o deploy exigir um gate de testes, reutilize o workflow de CI ou o status obrigatório da branch/tag.

## Adaptação ao projeto

- Preserve gerenciador de pacotes, versão de runtime, comandos e estrutura de pastas já usados no repositório. Não introduza dependências de pipeline sem necessidade.
- Ajuste nomes de branches, glob de tags, filtros de path, matrizes, ambientes e secrets ao repositório.
- Em monorepo ou projeto com etapas caras, limite os gatilhos por `paths` e reutilize workflows, mantendo CI e CD separados.
- Antes de alterar um pipeline existente, leia os workflows atuais e o procedimento de deploy do projeto.
