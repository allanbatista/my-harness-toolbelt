# token-usage

Mede uso de tokens, requests, tool calls e custo por harness (Pi e Codex), sessão, agente, data, provider, modelo e effort.

## Local dos dados

Tudo fica em `~/.mht/token_usage/` (sobrescreva com `MHT_TOKEN_USAGE_DIR`):

```text
~/.mht/token_usage/
├── events/YYYY-MM-DD.jsonl   # registros (um JSON por linha, partição por dia do fuso local)
└── state/codex-ingest.json   # offsets de leitura incremental dos rollouts do Codex
```

O nome do arquivo é só a partição de escrita: `date`, `from` e `to` são sempre derivados do `ts` (UTC) no fuso local de quem lê.

## Schema do registro

```json
{
  "schema": 1,
  "id": "pi:usage:<sessionId>:<timestamp>",
  "harness": "pi",
  "kind": "usage",
  "ts": "2026-01-02T10:00:00.000Z",
  "session_id": "sessao",
  "agent": "main",
  "parent_session": null,
  "cwd": "/repo",
  "provider": "anthropic",
  "model": "claude-x",
  "effort": "high",
  "tool_name": null,
  "usage": { "input": 100, "output": 20, "cache_read": 50, "cache_write": 0, "reasoning": 0, "total": 170 },
  "requests": 1,
  "tool_calls": 0,
  "cost_usd": 0.0123
}
```

- `kind`: `usage` (uma resposta de modelo, `requests: 1`, com `usage` e `cost_usd`) ou `tool_call` (`tool_calls: 1`, sem `usage`).
- `cost_usd: null` indica uso sem preço conhecido; a agregação conta esses registros em `cost_unknown`.
- A coleta varia por harness, mas schema, local e interface são os mesmos.

## Coleta

| Harness | Como |
| --- | --- |
| Pi | Extensão `extensions/token-usage.js`: `message_end` (usage/custo/model/effort), `tool_execution_end` (tool calls) e evento `subagents:usage` do `pi-subagents` (subagentes). Na sessão-filha de subagente a extensão grava só `tool_call`, com `agent: "subagent:<type>"` e `parent_session` = id da sessão pai; `message_end` e `subagents:usage` continuam vindo da sessão pai |
| Codex | `core/ingest-codex.mjs` lê `~/.codex/sessions/**/*.jsonl` de forma incremental: `token_usage_record` (usage/requests/model), `response_item` com `function_call`/`custom_tool_call` (tool calls), `thread_settings_applied`/`turn_context` (effort/provider/model) e `session_meta` (sessão/agente/provider) |

### Subagentes no Pi

- A classificação de sessão-filha usa **somente** o nome da sessão (`getSessionName()`) no formato `<type>#<8 hex>`; `header.parentSession` serve apenas para derivar `parent_session` (`null` quando ausente, como em neto em memória). `/new` com pai, `/fork` e branch não têm esse nome e seguem como `agent: "main"`, `parent_session: null`.
- Escritor primário: `tool_execution_end` na sessão-filha grava `id: "pi:tool:<sessionId da filha>:<toolCallId>"`, `tool_name`, `requests: 0`, `tool_calls: 1`, `cost_usd: null`.
- Fallback no pai: em `subagents:completed`/`subagents:failed` com `sessionFile`, a extensão do pai lê o JSONL da filha (`header`, último `session_info.name`, `message` com `role: "toolResult"`) e grava os mesmos `id` e classificação — cobre agentes com `extensions: false`/`isolated: true` (ex.: `reviewer`, `workflow-validator`, `artifact-guardian`).
- O `ts` pode diferir entre primário (instante do evento) e fallback (`toolResult.timestamp`); a contagem é única por `id` (dedupe na leitura). Linhas JSON inválidas do arquivo da filha são ignoradas com aviso e `sessionFile` ausente/removido é ignorado sem erro.
- Limitação: neto em memória com agente `extensions: false` não é observável (sem arquivo e sem extensão).

## Preço (`pricing.json` versionado)

A tabela de preços é o arquivo versionado `plugins/token-usage/pricing.json` (mantido manualmente, atualizado de tempos em tempos):

```json
{
  "gpt-6.2-sol": { "input": 2, "output": 10, "cache_read": 0.1, "cache_write": 2.5 }
}
```

- Valores em USD por 1 milhão de tokens; `cache_read` e `cache_write` omitidos usam `.input`.
- Modelo ausente da tabela deixa `cost_usd` como `null` (`cost_unknown` na agregação); nunca vira custo zero.
- No Pi o custo vem de `message.usage.cost.total` (e de `usage.cost.total` em `subagents:usage`); quando ausente, usa a tabela. No Codex, o custo é sempre calculado pela tabela.
- Tabela ausente → `{}`; tabela malformada → `{}` com aviso `[token-usage] pricing table invalid: <arquivo>: <motivo>`; coleta, leitura e API não falham.
- O antigo `~/.mht/token_usage/pricing.json` é ignorado e não é apagado.

## Interface web

```bash
node plugins/token-usage/cli.mjs serve --port 4317   # ou: npm run token-usage serve
```

Na sessão Pi, `/token-usage` sobe o servidor em porta livre (`127.0.0.1`) e mostra a URL. A API é `GET /api/usage?groupBy=date,model&from=&to=&harness=&session=&agent=&provider=&model=&effort=`, que agrega os mesmos registros para qualquer cliente.

A página abre com a janela padrão dos últimos 30 dias no filtro `De` (editável), cartões de totais, gráficos de barras empilhadas de custo e de tokens por dia (`Agrupar gráficos por`, padrão `Modelo`, com agente, provider, harness, sessão, effort e tool) e a tabela agrupada pelos seletores. Não há botão de atualizar: alterar filtro ou seletor recarrega automaticamente com debounce de 200ms.

## Ingestão do Codex

```bash
node plugins/token-usage/cli.mjs ingest   # ou: npm run token-usage ingest
```

O servidor web também roda a ingestão do Codex a cada consulta em `/api/usage`.
