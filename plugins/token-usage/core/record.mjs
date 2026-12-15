import fs from "node:fs";
import { pricingFile } from "./paths.mjs";

export const SCHEMA_VERSION = 1;
export const HARNESSES = new Set(["pi", "codex"]);
export const KINDS = new Set(["usage", "tool_call"]);

function numberOrZero(value) {
  return Number.isFinite(value) ? value : 0;
}

function nullableNumber(value) {
  return Number.isFinite(value) ? value : null;
}

function optionalString(value) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function normalizeUsage(raw = {}) {
  const input = numberOrZero(raw.input);
  const output = numberOrZero(raw.output);
  const cacheRead = numberOrZero(raw.cache_read ?? raw.cacheRead);
  const cacheWrite = numberOrZero(raw.cache_write ?? raw.cacheWrite);
  const reasoning = numberOrZero(raw.reasoning);
  const total = numberOrZero(raw.total ?? raw.totalTokens) || input + output + cacheRead + cacheWrite;
  return {
    input,
    output,
    cache_read: cacheRead,
    cache_write: cacheWrite,
    reasoning,
    total,
  };
}

export function loadPricing(file = pricingFile()) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.warn(`[token-usage] pricing table invalid: ${file}: ${error.message}`);
    }
    return {};
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    console.warn(`[token-usage] pricing table invalid: ${file}: expected an object`);
    return {};
  }
  return parsed;
}

export function priceUsage(model, usage, pricing = loadPricing()) {
  if (!model || !usage) return null;
  const entry = pricing?.[model];
  if (!entry) return null;
  if (!Number.isFinite(entry.input) || !Number.isFinite(entry.output)) return null;
  const cacheRead = Number.isFinite(entry.cache_read) ? entry.cache_read : entry.input;
  const cacheWrite = Number.isFinite(entry.cache_write) ? entry.cache_write : entry.input;
  const cost =
    (usage.input * entry.input +
      usage.output * entry.output +
      usage.cache_read * cacheRead +
      usage.cache_write * cacheWrite) /
    1_000_000;
  return Number(cost.toFixed(6));
}

export function buildRecord(input) {
  if (!input || typeof input !== "object") throw new Error("record must be an object");
  if (!optionalString(input.id)) throw new Error("record.id is required");
  if (!HARNESSES.has(input.harness)) throw new Error(`record.harness invalid: ${input.harness}`);
  if (!KINDS.has(input.kind)) throw new Error(`record.kind invalid: ${input.kind}`);
  if (!optionalString(input.session_id)) throw new Error("record.session_id is required");
  if (!optionalString(input.agent)) throw new Error("record.agent is required");
  const ts = new Date(input.ts);
  if (Number.isNaN(ts.getTime())) throw new Error(`record.ts invalid: ${input.ts}`);
  const usage = input.kind === "usage" ? normalizeUsage(input.usage ?? {}) : null;
  return {
    schema: SCHEMA_VERSION,
    id: input.id,
    harness: input.harness,
    kind: input.kind,
    ts: ts.toISOString(),
    session_id: input.session_id,
    agent: input.agent,
    parent_session: optionalString(input.parent_session),
    cwd: optionalString(input.cwd),
    provider: optionalString(input.provider),
    model: optionalString(input.model),
    effort: optionalString(input.effort),
    tool_name: optionalString(input.tool_name),
    usage,
    requests: numberOrZero(input.requests),
    tool_calls: numberOrZero(input.tool_calls),
    cost_usd: nullableNumber(input.cost_usd),
  };
}
