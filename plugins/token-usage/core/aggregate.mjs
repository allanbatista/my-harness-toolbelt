import { dayOf } from "./paths.mjs";

export const GROUP_FIELDS = [
  "date",
  "hour",
  "harness",
  "session",
  "agent",
  "provider",
  "model",
  "effort",
  "tool",
];

export const FILTER_FIELDS = ["harness", "session", "agent", "provider", "model", "effort", "tool"];

const FILTER_KEYS = {
  harness: "harness",
  session: "session_id",
  agent: "agent",
  provider: "provider",
  model: "model",
  effort: "effort",
  tool: "tool_name",
};

function fieldValue(record, field) {
  if (field === "date") return dayOf(record.ts);
  if (field === "hour") return String(new Date(record.ts).getHours()).padStart(2, "0");
  if (field === "session") return record.session_id;
  if (field === "tool") return record.tool_name;
  return record[field];
}

export function matchesFilters(record, filters = {}) {
  const day = dayOf(record.ts);
  if (filters.from && day < filters.from) return false;
  if (filters.to && day > filters.to) return false;
  for (const [name, key] of Object.entries(FILTER_KEYS)) {
    const wanted = filters[name];
    if (wanted && record[key] !== wanted) return false;
  }
  return true;
}

export function distinctProviders(records) {
  const providers = new Set();
  for (const record of records) {
    if (record.provider) providers.add(record.provider);
  }
  return [...providers].sort();
}

export function distinctModels(records) {
  const models = new Set();
  for (const record of records) {
    if (record.model) models.add(record.model);
  }
  return [...models].sort();
}

function emptyRow() {
  return {
    key: {},
    requests: 0,
    tool_calls: 0,
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0, reasoning: 0, total: 0 },
    cost_usd: 0,
    cost_unknown: 0,
  };
}

function accumulate(row, record) {
  row.requests += Number.isFinite(record.requests) ? record.requests : 0;
  row.tool_calls += Number.isFinite(record.tool_calls) ? record.tool_calls : 0;
  if (record.usage) {
    for (const key of Object.keys(row.tokens)) {
      row.tokens[key] += Number.isFinite(record.usage[key]) ? record.usage[key] : 0;
    }
    if (Number.isFinite(record.cost_usd)) row.cost_usd += record.cost_usd;
    else row.cost_unknown += 1;
  }
}

export function aggregate(records, { groupBy = ["date"], filters = {} } = {}) {
  const fields = groupBy.filter((field) => GROUP_FIELDS.includes(field));
  const effective = fields.length > 0 ? fields : ["date"];
  const groups = new Map();
  const totals = emptyRow();
  let count = 0;

  for (const record of records) {
    if (!matchesFilters(record, filters)) continue;
    count += 1;
    const keyValues = effective.map((field) => fieldValue(record, field) ?? null);
    const key = JSON.stringify(keyValues);
    if (!groups.has(key)) {
      const row = emptyRow();
      effective.forEach((field, index) => {
        row.key[field] = keyValues[index];
      });
      groups.set(key, row);
    }
    accumulate(groups.get(key), record);
    accumulate(totals, record);
  }

  const rows = [...groups.values()].sort(
    (a, b) => b.cost_usd - a.cost_usd || b.requests - a.requests || b.tokens.total - a.tokens.total
  );
  return { rows, totals, count, groupBy: effective };
}
