import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadPricing, normalizeUsage, priceUsage } from "./record.mjs";
import { appendRecords } from "./store.mjs";
import { stateDir } from "./paths.mjs";

const TOOL_ITEM_TYPES = new Set(["function_call", "custom_tool_call", "local_shell_call"]);

export function defaultSessionsDir() {
  return process.env.MHT_CODEX_SESSIONS_DIR || path.join(os.homedir(), ".codex", "sessions");
}

export function defaultStateFile() {
  return path.join(stateDir(), "codex-ingest.json");
}

function codexUsage(raw = {}) {
  const cachedInput = Number.isFinite(raw.cached_input_tokens) ? raw.cached_input_tokens : 0;
  const inputTotal = Number.isFinite(raw.input_tokens) ? raw.input_tokens : 0;
  return normalizeUsage({
    input: Math.max(0, inputTotal - cachedInput),
    output: raw.output_tokens,
    cache_read: cachedInput,
    cache_write: raw.cache_write_input_tokens,
    reasoning: raw.reasoning_output_tokens,
    total: raw.total_tokens,
  });
}

function subagentName(payload) {
  const spawn = payload?.source?.subagent?.thread_spawn;
  const rawPath = spawn?.agent_path;
  if (typeof rawPath === "string" && rawPath.length > 0) {
    const segments = rawPath.split("/").filter(Boolean);
    if (segments.length > 0) return segments[segments.length - 1];
  }
  return spawn?.agent_nickname || "codex";
}

function applyMeta(entry, meta) {
  const payload = entry?.payload;
  if (!payload || typeof payload !== "object") return meta;
  if (entry.type === "session_meta") {
    const parentThread = payload.parent_thread_id ?? payload.source?.subagent?.thread_spawn?.parent_thread_id ?? null;
    const isSubagent = payload.thread_source === "subagent" || Boolean(parentThread);
    return {
      ...meta,
      session_id: payload.id ?? payload.session_id ?? meta.session_id,
      agent: isSubagent ? `subagent:${subagentName(payload)}` : "main",
      parent_session: parentThread ?? meta.parent_session,
      cwd: payload.cwd ?? meta.cwd,
      provider: payload.model_provider ?? meta.provider,
    };
  }
  if (entry.type === "turn_context") {
    return {
      ...meta,
      model: payload.model ?? meta.model,
      effort: payload.effort ?? meta.effort,
      cwd: payload.cwd ?? meta.cwd,
      provider: payload.model_provider ?? meta.provider,
    };
  }
  if (entry.type === "event_msg" && payload.type === "thread_settings_applied") {
    const settings = payload.thread_settings ?? {};
    return {
      ...meta,
      model: settings.model ?? meta.model,
      provider: settings.model_provider_id ?? meta.provider,
      effort: settings.reasoning_effort ?? meta.effort,
      cwd: settings.cwd ?? meta.cwd,
    };
  }
  return meta;
}

export function parseCodexLines(lines, initialMeta = {}, pricing = {}) {
  let meta = { ...initialMeta };
  const records = [];
  let skipped = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      skipped += 1;
      continue;
    }
    const payload = entry?.payload;
    meta = applyMeta(entry, meta);
    const ts = entry?.timestamp;
    if (!ts || !meta.session_id) continue;

    if (entry.type === "token_usage_record" && payload?.response_id) {
      const usage = codexUsage(payload.usage);
      const model = payload.model ?? meta.model ?? null;
      const cost = priceUsage(model, usage, pricing);
      records.push({
        id: `codex:usage:${payload.response_id}`,
        harness: "codex",
        kind: "usage",
        ts,
        session_id: meta.session_id,
        agent: meta.agent ?? "main",
        parent_session: meta.parent_session ?? null,
        cwd: meta.cwd ?? null,
        provider: meta.provider ?? null,
        model,
        effort: meta.effort ?? null,
        usage,
        requests: 1,
        tool_calls: 0,
        cost_usd: cost,
      });
      continue;
    }

    if (entry.type === "response_item" && TOOL_ITEM_TYPES.has(payload?.type)) {
      const callId = payload.call_id ?? payload.id;
      if (!callId) continue;
      records.push({
        id: `codex:tool:${callId}`,
        harness: "codex",
        kind: "tool_call",
        ts,
        session_id: meta.session_id,
        agent: meta.agent ?? "main",
        parent_session: meta.parent_session ?? null,
        cwd: meta.cwd ?? null,
        provider: meta.provider ?? null,
        model: meta.model ?? null,
        effort: meta.effort ?? null,
        tool_name: payload.name ?? payload.type,
        requests: 0,
        tool_calls: 1,
        cost_usd: null,
      });
    }
  }
  return { records, meta, skipped };
}

function listRollouts(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listRollouts(full, acc);
    else if (entry.name.endsWith(".jsonl")) acc.push(full);
  }
  return acc;
}

function loadState(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

export function ingestCodex({
  sessionsDir = defaultSessionsDir(),
  stateFile = defaultStateFile(),
  pricing = loadPricing(),
} = {}) {
  const state = loadState(stateFile);
  const files = listRollouts(sessionsDir).sort();
  const records = [];
  let skipped = 0;
  let changed = false;

  for (const file of files) {
    const entry = state[file] ?? { offset: 0, meta: {} };
    const buffer = fs.readFileSync(file);
    if (buffer.length < entry.offset) {
      entry.offset = 0;
      entry.meta = {};
    }
    if (buffer.length <= entry.offset) continue;
    const chunk = buffer.subarray(entry.offset);
    const lastNewline = chunk.lastIndexOf(0x0a);
    if (lastNewline === -1) continue;
    const text = chunk.subarray(0, lastNewline + 1).toString("utf8");
    const parsed = parseCodexLines(text.split("\n"), entry.meta, pricing);
    records.push(...parsed.records);
    skipped += parsed.skipped;
    state[file] = { offset: entry.offset + lastNewline + 1, meta: parsed.meta };
    changed = true;
  }

  if (records.length > 0) appendRecords(records);
  if (changed) {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  }
  if (skipped > 0) {
    console.warn(`[token-usage] codex: ${skipped} linha(s) JSON inválida(s) ignorada(s)`);
  }
  return { files: files.length, added: records.length };
}
