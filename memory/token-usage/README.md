# Token Usage

## Responsabilidade

Indexar o plugin de medição de uso de tokens de Pi e Codex, com schema, armazenamento e interface web compartilhados.

## Entidades

- [Plugin](./PLUGIN.md): coleta, schema, store e interface.

## Relações

```mermaid
flowchart LR
  pi[Extensão Pi] --> store[~/.mht/token_usage]
  codex[Ingestão Codex] --> store
  store --> aggregate[Agregação]
  aggregate --> web[Interface web]
```

## Fontes no código

- `plugins/token-usage/README.md`
- `plugins/token-usage/pricing.json`
- `plugins/token-usage/core/paths.mjs`
- `plugins/token-usage/extensions/token-usage.js`
- `plugins/token-usage/core/record.mjs`
- `plugins/token-usage/core/store.mjs`
- `plugins/token-usage/core/aggregate.mjs`
- `plugins/token-usage/core/ingest-codex.mjs`
- `plugins/token-usage/web/server.mjs`
- `plugins/token-usage/web/index.html`
- `test/token-usage.test.js`
