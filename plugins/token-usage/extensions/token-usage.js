import fs from "node:fs";
import path from "node:path";
import { normalizeUsage, priceUsage, loadPricing } from "../core/record.mjs";
import { appendRecords } from "../core/store.mjs";
import { startServer } from "../web/server.mjs";

const SUBAGENT_NAME = /^(.+)#[0-9a-f]{8}$/;

function splitModel(modelRef) {
  if (!modelRef) return { provider: null, model: null };
  const index = modelRef.indexOf("/");
  if (index === -1) return { provider: null, model: modelRef };
  return { provider: modelRef.slice(0, index), model: modelRef.slice(index + 1) };
}

function childSessionInfo(name, header) {
  const match = typeof name === "string" ? name.match(SUBAGENT_NAME) : null;
  if (!match) return null;
  const parentSession = header?.parentSession;
  let parentSessionId = null;
  if (typeof parentSession === "string" && parentSession.length > 0) {
    const base = path.basename(parentSession).replace(/\.jsonl$/, "");
    const index = base.lastIndexOf("_");
    parentSessionId = index === -1 ? base : base.slice(index + 1);
  }
  return { type: match[1] || "agent", parentSessionId };
}

function readChildToolCalls(sessionFile) {
  let content;
  try {
    content = fs.readFileSync(sessionFile, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.warn(`[token-usage] ignoring unreadable subagent session ${sessionFile}: ${error.message}`);
    }
    return [];
  }
  let header = null;
  let name = null;
  const toolResults = [];
  for (const line of content.split("\n")) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch (error) {
      console.warn(`[token-usage] ignoring malformed record in ${sessionFile}: ${error.message}`);
      continue;
    }
    if (entry?.type === "session") header = entry;
    else if (entry?.type === "session_info" && typeof entry.name === "string") name = entry.name;
    else if (entry?.type === "message" && entry.message?.role === "toolResult") toolResults.push(entry.message);
  }
  if (!header?.id) return [];
  const child = childSessionInfo(name, header);
  if (!child) return [];
  const cwd = typeof header.cwd === "string" && header.cwd.length > 0 ? header.cwd : null;
  const records = [];
  for (const message of toolResults) {
    if (!message.toolCallId) continue;
    const timestamp = Number.isFinite(message.timestamp) ? message.timestamp : Date.parse(message.timestamp);
    if (!Number.isFinite(timestamp)) continue;
    records.push({
      id: `pi:tool:${header.id}:${message.toolCallId}`,
      harness: "pi",
      kind: "tool_call",
      ts: new Date(timestamp).toISOString(),
      session_id: header.id,
      agent: `subagent:${child.type}`,
      parent_session: child.parentSessionId,
      cwd,
      provider: null,
      model: null,
      effort: null,
      tool_name: message.toolName ?? null,
      usage: null,
      requests: 0,
      tool_calls: 1,
      cost_usd: null,
    });
  }
  return records;
}

export default function tokenUsage(pi) {
  const state = {
    sessionId: null,
    sessionFile: null,
    isSubagentChild: false,
    subagentType: null,
    parentSessionId: null,
    server: null,
    url: null,
    subagentSequence: 0,
    ingestedSubagentFiles: new Set(),
  };

  function safeAppend(record) {
    try {
      appendRecords([record]);
    } catch (error) {
      console.error("[token-usage] failed to append record:", error);
    }
  }

  function piCost(message, model, usage) {
    const reported = message.usage?.cost?.total;
    if (Number.isFinite(reported)) return reported;
    return priceUsage(model, usage, loadPricing());
  }

  pi.on("session_start", async (_event, ctx) => {
    const manager = ctx.sessionManager;
    state.sessionId = manager.getSessionId() ?? null;
    state.sessionFile = manager.getSessionFile?.() ?? null;
    const header = manager.getHeader?.() ?? null;
    const child = childSessionInfo(manager.getSessionName?.() ?? null, header);
    state.isSubagentChild = child !== null;
    state.subagentType = child?.type ?? null;
    state.parentSessionId = child?.parentSessionId ?? null;
    state.subagentSequence = 0;
  });

  pi.on("message_end", (event, ctx) => {
    const message = event.message;
    if (message?.role !== "assistant") return;
    if (state.isSubagentChild) return;
    const sessionId = ctx.sessionManager.getSessionId();
    if (!sessionId) return;
    const usage = normalizeUsage({
      input: message.usage?.input,
      output: message.usage?.output,
      cacheRead: message.usage?.cacheRead,
      cacheWrite: message.usage?.cacheWrite,
      total: message.usage?.totalTokens,
    });
    const ts = Number.isFinite(message.timestamp) ? new Date(message.timestamp).toISOString() : new Date().toISOString();
    safeAppend({
      id: `pi:usage:${sessionId}:${message.timestamp ?? ts}`,
      harness: "pi",
      kind: "usage",
      ts,
      session_id: sessionId,
      agent: "main",
      parent_session: null,
      cwd: ctx.sessionManager.getCwd?.() ?? null,
      provider: message.provider ?? null,
      model: message.model ?? null,
      effort: message.thinkingLevel ?? null,
      usage,
      requests: 1,
      tool_calls: 0,
      cost_usd: piCost(message, message.model, usage),
    });
  });

  pi.on("tool_execution_end", (event, ctx) => {
    const sessionId = ctx.sessionManager.getSessionId();
    if (!sessionId || !event.toolCallId) return;
    const child = state.isSubagentChild;
    safeAppend({
      id: `pi:tool:${sessionId}:${event.toolCallId}`,
      harness: "pi",
      kind: "tool_call",
      ts: new Date().toISOString(),
      session_id: sessionId,
      agent: child ? `subagent:${state.subagentType ?? "agent"}` : "main",
      parent_session: child ? state.parentSessionId : null,
      cwd: ctx.sessionManager.getCwd?.() ?? null,
      provider: null,
      model: null,
      effort: null,
      tool_name: event.toolName ?? null,
      usage: null,
      requests: 0,
      tool_calls: 1,
      cost_usd: null,
    });
  });

  if (typeof pi.events?.on === "function") {
    pi.events.on("subagents:usage", (event) => {
      if (!state.sessionId || state.isSubagentChild) return;
      const rawUsage = event?.usage;
      if (!rawUsage) return;
      const usage = normalizeUsage({
        input: rawUsage.input,
        output: rawUsage.output,
        cacheRead: rawUsage.cacheRead,
        cacheWrite: rawUsage.cacheWrite,
        total: rawUsage.totalTokens,
      });
      const { provider, model } = splitModel(event.model ?? null);
      const reported = rawUsage.cost?.total;
      state.subagentSequence += 1;
      safeAppend({
        id: `pi:usage:sub:${state.sessionId}:${event.id}:${state.subagentSequence}`,
        harness: "pi",
        kind: "usage",
        ts: new Date().toISOString(),
        session_id: state.sessionId,
        agent: `subagent:${event.type ?? "agent"}`,
        parent_session: null,
        cwd: null,
        provider,
        model,
        effort: event.thinking ?? event.requestedThinking ?? null,
        usage,
        requests: 1,
        tool_calls: 0,
        cost_usd: Number.isFinite(reported) ? reported : priceUsage(model, usage, loadPricing()),
      });
    });

    const ingestSubagentFile = (event) => {
      const sessionFile = event?.sessionFile;
      if (!sessionFile || state.ingestedSubagentFiles.has(sessionFile)) return;
      state.ingestedSubagentFiles.add(sessionFile);
      for (const record of readChildToolCalls(sessionFile)) safeAppend(record);
    };
    pi.events.on("subagents:completed", ingestSubagentFile);
    pi.events.on("subagents:failed", ingestSubagentFile);
  }

  pi.registerCommand("token-usage", {
    description: "Abre a interface web local de uso de tokens",
    handler: async (_args, ctx) => {
      if (state.server && state.url) {
        ctx.ui.notify(`Token usage: ${state.url}`, "info");
        return;
      }
      const { server, url } = await startServer({ port: 0 });
      state.server = server;
      state.url = url;
      ctx.ui.notify(`Token usage: ${url}`, "info");
    },
  });

  pi.on("session_shutdown", async () => {
    if (state.server) {
      await new Promise((resolve) => state.server.close(resolve));
      state.server = null;
      state.url = null;
    }
  });
}
