# Plugin token-usage

## Contrato

- Schema único (`schema: 1`): `id`, `harness` (`pi`/`codex`), `kind` (`usage`/`tool_call`), `ts`, `session_id`, `agent`, `parent_session`, `cwd`, `provider`, `model`, `effort`, `tool_name`, `usage`, `requests`, `tool_calls`, `cost_usd`.
- Armazenamento único em `~/.mht/token_usage/events/YYYY-MM-DD.jsonl`, particionado pelo dia do fuso local de `ts` e deduplicado por `id` na leitura.
- Interface única: `GET /api/usage` e UI em `web/index.html` (janela padrão dos últimos 30 dias, cartões, filtros com Provider e Modelo em select a partir de `facets`, gráficos de barras empilhadas de custo/tokens por dia com agrupamento selecionável — padrão modelo —, tabela e recarga automática com debounce de 200ms); `cli.mjs serve|ingest` e comando Pi `/token-usage`.

## Coleta

- Pi: `extensions/token-usage.js` captura `message_end`, `tool_execution_end` e `subagents:usage` na sessão principal.
- Pi sessão-filha: classificada **somente** pelo nome de sessão `<type>#<8 hex>`; grava `tool_call` com `agent: "subagent:<type>"` e `parent_session` derivado de `header.parentSession` (`null` quando ausente), sem `message_end`/`subagents:usage`. Fallback no pai em `subagents:completed`/`subagents:failed` lê o `sessionFile` da filha para agentes `extensions: false`, com o mesmo `id` (dedupe por `id`; `ts` pode diferir).
- Codex: `core/ingest-codex.mjs` lê rollouts de `~/.codex/sessions` por offset incremental.
- Preço: tabela versionada `plugins/token-usage/pricing.json` (USD por 1M tokens; `cache_*` opcionais caem em `input`; ausente/malformada → `{}` com aviso); `message.usage.cost.total`/`usage.cost.total` no Pi; modelo sem entrada → `cost_usd: null` + `cost_unknown`. O `pricing.json` legado em `~/.mht/token_usage/` é ignorado e não apagado.
