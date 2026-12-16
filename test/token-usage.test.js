const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
const CORE = path.join(ROOT, "plugins", "token-usage", "core");
const load = (file) => import(pathToFileURL(file).href);

function withUsageDir(fn) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "token-usage-"));
    const previous = process.env.MHT_TOKEN_USAGE_DIR;
    process.env.MHT_TOKEN_USAGE_DIR = dir;
    try {
      await fn(dir);
    } finally {
      if (previous === undefined) delete process.env.MHT_TOKEN_USAGE_DIR;
      else process.env.MHT_TOKEN_USAGE_DIR = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
  return file;
}

function readLines(file) {
  return fs
    .readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}

function captureWarnings(fn) {
  const warnings = [];
  const original = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    return { result: fn(), warnings };
  } finally {
    console.warn = original;
  }
}

test(
  "records normalize usage, price and validate required fields",
  withUsageDir(async (dir) => {
    const { buildRecord, normalizeUsage, priceUsage, loadPricing } = await load(path.join(CORE, "record.mjs"));
    const { appendRecords } = await load(path.join(CORE, "store.mjs"));
    const pricing = loadPricing(
      writeJson(path.join(dir, "fixtures", "table.json"), { "gpt-test": { input: 2, output: 10, cache_read: 0.5 } })
    );
    const usage = normalizeUsage({ input: 1000, output: 500, cacheRead: 2000, totalTokens: 3500 });
    assert.deepEqual(usage, {
      input: 1000,
      output: 500,
      cache_read: 2000,
      cache_write: 0,
      reasoning: 0,
      total: 3500,
    });
    assert.equal(priceUsage("gpt-test", usage, pricing), 0.008);
    assert.equal(priceUsage("unknown-model", usage, pricing), null);

    const record = buildRecord({
      id: "pi:usage:1",
      harness: "pi",
      kind: "usage",
      ts: "2026-01-02T03:04:05.000Z",
      session_id: "pi-session",
      agent: "main",
      provider: "anthropic",
      model: "claude-x",
      effort: "high",
      usage: { input: 100, output: 20, cacheRead: 50, cacheWrite: 0, totalTokens: 170 },
      requests: 1,
      tool_calls: 0,
      cost_usd: 0.0123,
    });
    assert.deepEqual(record, {
      schema: 1,
      id: "pi:usage:1",
      harness: "pi",
      kind: "usage",
      ts: "2026-01-02T03:04:05.000Z",
      session_id: "pi-session",
      agent: "main",
      parent_session: null,
      cwd: null,
      provider: "anthropic",
      model: "claude-x",
      effort: "high",
      tool_name: null,
      usage: { input: 100, output: 20, cache_read: 50, cache_write: 0, reasoning: 0, total: 170 },
      requests: 1,
      tool_calls: 0,
      cost_usd: 0.0123,
    });

    const base = {
      id: "bad-1",
      harness: "pi",
      kind: "usage",
      ts: "2026-01-02T03:04:05.000Z",
      session_id: "s",
      agent: "main",
    };
    assert.throws(() => buildRecord({ ...base, id: undefined }), /record\.id is required/);
    assert.throws(() => buildRecord({ ...base, harness: "other" }), /record\.harness invalid: other/);
    assert.throws(() => buildRecord({ ...base, kind: "bogus" }), /record\.kind invalid: bogus/);
    assert.throws(() => buildRecord({ ...base, ts: "not-a-date" }), /record\.ts invalid: not-a-date/);

    const events = path.join(dir, "events");
    assert.equal(fs.existsSync(events), false);
    assert.throws(() => appendRecords([{ ...base, harness: "other" }]), /record\.harness invalid: other/);
    assert.throws(() => appendRecords([{ ...base, ts: "not-a-date" }]), /record\.ts invalid: not-a-date/);
    assert.throws(() => appendRecords([{ ...base, id: "" }]), /record\.id is required/);
    assert.deepEqual(fs.existsSync(events) ? fs.readdirSync(events) : [], []);
  })
);

test("day partition follows local timezone (AC2.1-2.3)", async () => {
  const storeUrl = pathToFileURL(path.join(CORE, "store.mjs")).href;
  const pathsUrl = pathToFileURL(path.join(CORE, "paths.mjs")).href;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "token-usage-tz-"));
  const env = { ...process.env };
  delete env.MHT_TOKEN_USAGE_DIR;
  const run = (overrides, script) =>
    execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      env: { ...env, ...overrides },
      encoding: "utf8",
    });
  const append = (records) => `
    const { appendRecords } = await import(${JSON.stringify(storeUrl)});
    appendRecords(${JSON.stringify(records)});
  `;
  const base = {
    harness: "pi",
    kind: "usage",
    session_id: "s",
    agent: "main",
    usage: { input: 1, output: 1, total: 2 },
    requests: 1,
    cost_usd: null,
  };
  try {
    const dirSp = path.join(scratch, "sp");
    run(
      { TZ: "America/Sao_Paulo", MHT_TOKEN_USAGE_DIR: dirSp },
      append([
        { ...base, id: "sp-1", ts: "2026-01-02T02:30:00.000Z" },
        { ...base, id: "sp-2", ts: "2026-01-02T03:00:00.000Z" },
      ])
    );
    assert.deepEqual(fs.readdirSync(path.join(dirSp, "events")).sort(), ["2026-01-01.jsonl", "2026-01-02.jsonl"]);
    const first = readLines(path.join(dirSp, "events", "2026-01-01.jsonl"));
    assert.deepEqual(first.map((record) => record.id), ["sp-1"]);
    assert.equal(first[0].ts, "2026-01-02T02:30:00.000Z");
    const second = readLines(path.join(dirSp, "events", "2026-01-02.jsonl"));
    assert.deepEqual(second.map((record) => record.id), ["sp-2"]);

    const dirTokyo = path.join(scratch, "tokyo");
    run(
      { TZ: "Asia/Tokyo", MHT_TOKEN_USAGE_DIR: dirTokyo },
      append([{ ...base, id: "tk-1", ts: "2026-01-01T16:00:00.000Z" }])
    );
    assert.deepEqual(fs.readdirSync(path.join(dirTokyo, "events")), ["2026-01-02.jsonl"]);

    const home = path.join(scratch, "home");
    fs.mkdirSync(home, { recursive: true });
    const resolved = run(
      { HOME: home },
      `const paths = await import(${JSON.stringify(pathsUrl)}); console.log(paths.usageDir());`
    ).trim();
    assert.equal(resolved, path.join(home, ".mht", "token_usage"));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

test(
  "store appends day-partitioned records and dedupes by id on read",
  withUsageDir(async (dir) => {
    const { appendRecords, readRecords } = await load(path.join(CORE, "store.mjs"));
    const { aggregate } = await load(path.join(CORE, "aggregate.mjs"));
    const base = {
      harness: "pi",
      kind: "usage",
      session_id: "s1",
      agent: "main",
      usage: { input: 10, output: 5, total: 15 },
      requests: 1,
      cost_usd: 0.01,
    };
    appendRecords([
      { ...base, id: "a", ts: "2026-01-01T12:00:00.000Z" },
      { ...base, id: "b", ts: "2026-01-01T13:00:00.000Z" },
    ]);
    appendRecords([{ ...base, id: "a", ts: "2026-01-01T12:00:00.000Z" }]);
    assert.deepEqual(fs.readdirSync(path.join(dir, "events")).sort(), ["2026-01-01.jsonl"]);
    const records = readRecords();
    assert.deepEqual(records.map((record) => record.id), ["a", "b"]);
    assert.equal(aggregate(records, { groupBy: ["date"] }).count, 2);
    assert.deepEqual(
      aggregate(records, { groupBy: ["hour"] }).rows.map((row) => row.key.hour).sort(),
      records.map((record) => String(new Date(record.ts).getHours()).padStart(2, "0")).sort()
    );

    const corrupted = path.join(dir, "events", "2026-01-02.jsonl");
    fs.writeFileSync(
      corrupted,
      [
        JSON.stringify({ ...base, id: "c", ts: "2026-01-02T12:00:00.000Z" }),
        "not json",
        JSON.stringify({ ...base, id: "d", ts: "2026-01-02T13:00:00.000Z" }),
      ].join("\n") + "\n"
    );
    const { result, warnings } = captureWarnings(() => readRecords());
    assert.deepEqual(result.map((record) => record.id), ["a", "b", "c", "d"]);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /\[token-usage\] ignoring malformed record in 2026-01-02\.jsonl/);
  })
);

test(
  "aggregate groups, filters and totals requests, tool calls, tokens and cost",
  withUsageDir(async () => {
    const { appendRecords } = await load(path.join(CORE, "store.mjs"));
    const { aggregate } = await load(path.join(CORE, "aggregate.mjs"));
    const timestamp = "2026-01-01T13:00:00.000Z";
    appendRecords([
      {
        id: "u1",
        harness: "pi",
        kind: "usage",
        ts: timestamp,
        session_id: "s1",
        agent: "main",
        provider: "anthropic",
        model: "claude-x",
        effort: "high",
        usage: { input: 100, output: 50, cache_read: 20, cache_write: 0, reasoning: 0, total: 170 },
        requests: 1,
        cost_usd: 0.02,
      },
      {
        id: "u2",
        harness: "codex",
        kind: "usage",
        ts: timestamp,
        session_id: "s2",
        agent: "main",
        provider: "openai",
        model: "gpt-x",
        effort: "medium",
        usage: { input: 10, output: 5, cache_read: 0, cache_write: 0, reasoning: 0, total: 15 },
        requests: 1,
        cost_usd: null,
      },
      {
        id: "t1",
        harness: "pi",
        kind: "tool_call",
        ts: timestamp,
        session_id: "s1",
        agent: "main",
        tool_name: "bash",
        requests: 0,
        tool_calls: 1,
        cost_usd: null,
      },
    ]);
    const { readRecords } = await load(path.join(CORE, "store.mjs"));
    const records = readRecords();

    const byModel = aggregate(records, { groupBy: ["model"] });
    assert.equal(byModel.count, 3);
    assert.equal(byModel.totals.requests, 2);
    assert.equal(byModel.totals.tool_calls, 1);
    assert.equal(byModel.totals.tokens.total, 185);
    assert.equal(byModel.totals.cost_usd, 0.02);
    assert.equal(byModel.totals.cost_unknown, 1);
    assert.deepEqual(byModel.rows.map((row) => row.key.model), ["claude-x", "gpt-x", null]);

    const filtered = aggregate(records, { groupBy: ["date"], filters: { harness: "pi" } });
    assert.equal(filtered.count, 2);
    assert.equal(filtered.totals.requests, 1);
    assert.equal(filtered.totals.tool_calls, 1);

    const byDateFrom = aggregate(records, { groupBy: ["date"], filters: { from: "2026-01-02" } });
    assert.equal(byDateFrom.count, 0);

    const unknownGroup = aggregate(records, { groupBy: ["foo"] });
    assert.deepEqual(unknownGroup.groupBy, ["date"]);
    assert.equal(unknownGroup.rows.length, 1);
    assert.equal(unknownGroup.rows[0].key.date, "2026-01-01");

    const byAgentProvider = aggregate(records, { groupBy: ["agent"], filters: { provider: "openai" } });
    assert.equal(byAgentProvider.count, 1);
    assert.equal(byAgentProvider.totals.cost_unknown, 1);
  })
);

test("aggregate groups local day boundaries for date, from and to (AC7.5)", async () => {
  const storeUrl = pathToFileURL(path.join(CORE, "store.mjs")).href;
  const aggregateUrl = pathToFileURL(path.join(CORE, "aggregate.mjs")).href;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "token-usage-v7-"));
  try {
    const script = `
      const store = await import(${JSON.stringify(storeUrl)});
      const { aggregate } = await import(${JSON.stringify(aggregateUrl)});
      const base = { harness: "pi", kind: "usage", session_id: "s", agent: "main", requests: 1, cost_usd: null };
      store.appendRecords([
        { ...base, id: "d1", ts: "2026-01-02T02:30:00.000Z", usage: { input: 10, output: 5, total: 15 } },
        { ...base, id: "d2", ts: "2026-01-02T03:00:00.000Z", usage: { input: 20, output: 5, total: 25 } },
      ]);
      const records = store.readRecords();
      const byDate = aggregate(records, { groupBy: ["date"] });
      console.log(JSON.stringify({
        rows: byDate.rows.map((row) => ({ date: row.key.date, total: row.tokens.total })),
        from: aggregate(records, { groupBy: ["date"], filters: { from: "2026-01-02" } }).count,
        to: aggregate(records, { groupBy: ["date"], filters: { to: "2026-01-01" } }).count,
      }));
    `;
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      env: { ...process.env, TZ: "America/Sao_Paulo", MHT_TOKEN_USAGE_DIR: dir },
      encoding: "utf8",
    });
    assert.deepEqual(JSON.parse(output), {
      rows: [
        { date: "2026-01-02", total: 25 },
        { date: "2026-01-01", total: 15 },
      ],
      from: 1,
      to: 1,
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test(
  "codex ingest parses usage and tool calls incrementally with pricing",
  withUsageDir(async (dir) => {
    const { ingestCodex } = await load(path.join(CORE, "ingest-codex.mjs"));
    const { readRecords } = await load(path.join(CORE, "store.mjs"));
    const sessionsDir = path.join(dir, "codex-sessions");
    const dayDir = path.join(sessionsDir, "2026", "01", "02");
    fs.mkdirSync(dayDir, { recursive: true });
    const rollout = path.join(dayDir, "rollout-main.jsonl");
    const lines = [
      {
        timestamp: "2026-01-02T10:00:00.000Z",
        type: "session_meta",
        payload: { id: "root-thread", thread_source: "user", model_provider: "openai", cwd: "/repo" },
      },
      {
        timestamp: "2026-01-02T10:00:01.000Z",
        type: "turn_context",
        payload: { model: "gpt-test", effort: "high" },
      },
      {
        timestamp: "2026-01-02T10:00:05.000Z",
        type: "token_usage_record",
        payload: {
          response_id: "resp-1",
          model: "gpt-test",
          usage: {
            input_tokens: 1200,
            cached_input_tokens: 200,
            output_tokens: 100,
            reasoning_output_tokens: 40,
            total_tokens: 1300,
          },
        },
      },
      {
        timestamp: "2026-01-02T10:00:06.000Z",
        type: "response_item",
        payload: { type: "function_call", call_id: "call-1", name: "shell" },
      },
    ];
    fs.writeFileSync(rollout, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);
    const pricing = { "gpt-test": { input: 2, output: 10, cache_read: 0.5 } };

    const first = ingestCodex({ sessionsDir, pricing });
    assert.equal(first.added, 2);
    const second = ingestCodex({ sessionsDir, pricing });
    assert.equal(second.added, 0);

    const records = readRecords();
    assert.equal(records.length, 2);
    const usage = records.find((record) => record.kind === "usage");
    assert.equal(usage.session_id, "root-thread");
    assert.equal(usage.agent, "main");
    assert.equal(usage.parent_session, null);
    assert.equal(usage.effort, "high");
    assert.equal(usage.model, "gpt-test");
    assert.deepEqual(usage.usage, {
      input: 1000,
      output: 100,
      cache_read: 200,
      cache_write: 0,
      reasoning: 40,
      total: 1300,
    });
    assert.equal(usage.requests, 1);
    assert.equal(usage.cost_usd, 0.0031);
    const tool = records.find((record) => record.kind === "tool_call");
    assert.equal(tool.tool_name, "shell");
    assert.equal(tool.tool_calls, 1);
    assert.equal(tool.requests, 0);
  })
);

test(
  "codex ingest skips invalid lines and waits for the trailing newline",
  withUsageDir(async (dir) => {
    const { ingestCodex } = await load(path.join(CORE, "ingest-codex.mjs"));
    const { readRecords } = await load(path.join(CORE, "store.mjs"));
    const sessionsDir = path.join(dir, "codex-sessions");
    fs.mkdirSync(sessionsDir, { recursive: true });
    const rollout = path.join(sessionsDir, "rollout-invalid.jsonl");
    const lines = [
      {
        timestamp: "2026-01-02T10:00:00.000Z",
        type: "session_meta",
        payload: { id: "root-thread", thread_source: "user", model_provider: "openai", cwd: "/repo" },
      },
      {
        timestamp: "2026-01-02T10:00:01.000Z",
        type: "turn_context",
        payload: { model: "gpt-test", effort: "high" },
      },
      {
        timestamp: "2026-01-02T10:00:05.000Z",
        type: "token_usage_record",
        payload: { response_id: "resp-1", model: "gpt-test", usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 } },
      },
      {
        timestamp: "2026-01-02T10:00:06.000Z",
        type: "response_item",
        payload: { type: "function_call", call_id: "call-1", name: "shell" },
      },
    ];
    fs.writeFileSync(rollout, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n{not json\n`);
    const { result, warnings } = captureWarnings(() => ingestCodex({ sessionsDir, pricing: {} }));
    assert.equal(result.added, 2);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /\[token-usage\] codex: 1 linha\(s\) JSON inválida\(s\) ignorada\(s\)/);

    const partial = path.join(sessionsDir, "rollout-partial.jsonl");
    const partialUsage = {
      ...lines[2],
      payload: { ...lines[2].payload, response_id: "resp-partial" },
    };
    const partialTool = {
      ...lines[3],
      payload: { ...lines[3].payload, call_id: "call-partial" },
    };
    fs.writeFileSync(
      partial,
      [JSON.stringify(lines[0]), JSON.stringify(lines[1]), JSON.stringify(partialUsage)].join("\n")
    );
    const beforeNewline = ingestCodex({ sessionsDir, pricing: {} });
    assert.equal(beforeNewline.added, 0);
    fs.appendFileSync(partial, `\n${JSON.stringify(partialTool)}\n`);
    const completed = ingestCodex({ sessionsDir, pricing: {} });
    assert.equal(completed.added, 2);
    const repeated = ingestCodex({ sessionsDir, pricing: {} });
    assert.equal(repeated.added, 0);
    assert.equal(readRecords().filter((record) => record.session_id === "root-thread").length, 4);
  })
);

test(
  "codex ingest attributes subagent threads to their parent",
  withUsageDir(async (dir) => {
    const { ingestCodex } = await load(path.join(CORE, "ingest-codex.mjs"));
    const { readRecords } = await load(path.join(CORE, "store.mjs"));
    const sessionsDir = path.join(dir, "codex-sessions");
    fs.mkdirSync(sessionsDir, { recursive: true });
    const rollout = path.join(sessionsDir, "rollout-sub.jsonl");
    const lines = [
      {
        timestamp: "2026-01-02T10:00:00.000Z",
        type: "session_meta",
        payload: {
          id: "child-thread",
          thread_source: "subagent",
          model_provider: "openai",
          parent_thread_id: "root-thread",
          source: { subagent: { thread_spawn: { parent_thread_id: "root-thread", agent_path: "/root/worker_a01" } } },
        },
      },
      {
        timestamp: "2026-01-02T10:00:05.000Z",
        type: "token_usage_record",
        payload: {
          response_id: "resp-sub",
          model: "gpt-unknown",
          usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
        },
      },
    ];
    fs.writeFileSync(rollout, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);
    ingestCodex({ sessionsDir, pricing: {} });
    const [usage] = readRecords();
    assert.equal(usage.session_id, "child-thread");
    assert.equal(usage.parent_session, "root-thread");
    assert.equal(usage.agent, "subagent:worker_a01");
    assert.equal(usage.model, "gpt-unknown");
    assert.deepEqual(usage.usage, {
      input: 10,
      output: 5,
      cache_read: 0,
      cache_write: 0,
      reasoning: 0,
      total: 15,
    });
    assert.equal(usage.requests, 1);
    assert.equal(usage.cost_usd, null);
  })
);

test(
  "pricing table computes cost, cache fallback and invalid table handling (AC6.1/AC6.2/Q8)",
  withUsageDir(async (dir) => {
    const { loadPricing, priceUsage } = await load(path.join(CORE, "record.mjs"));
    const { pricingFile } = await load(path.join(CORE, "paths.mjs"));
    const versioned = pricingFile();
    assert.equal(versioned, path.join(ROOT, "plugins", "token-usage", "pricing.json"));
    assert.equal(versioned.startsWith(dir), false);
    const table = loadPricing();
    assert.equal(priceUsage("gpt-6.2-sol", { input: 1000, output: 100, cache_read: 200, cache_write: 0 }, table), 0.00302);
    assert.ok(Object.keys(table).length >= 1);
    assert.equal("codex-auto-review" in table, false);

    const fixtures = path.join(dir, "fixtures");
    const ac61 = loadPricing(writeJson(path.join(fixtures, "ac6-1.json"), { "gpt-test": { input: 2, output: 10, cache_read: 0.5 } }));
    const usage61 = { input: 1000, output: 500, cache_read: 2000, cache_write: 0, reasoning: 0, total: 3500 };
    assert.equal(priceUsage("gpt-test", usage61, ac61), 0.008);
    assert.equal(priceUsage("unknown-model", usage61, ac61), null);
    const ac62 = loadPricing(writeJson(path.join(fixtures, "ac6-2.json"), { m: { input: 2, output: 10 } }));
    const usage62 = { input: 1000, output: 1000, cache_read: 1000, cache_write: 0, reasoning: 0, total: 3000 };
    assert.equal(priceUsage("m", usage62, ac62), 0.014);

    const bad = writeJson(path.join(fixtures, "bad.json"), {});
    fs.writeFileSync(bad, "{not json");
    const badResult = captureWarnings(() => loadPricing(bad));
    assert.deepEqual(badResult.result, {});
    assert.equal(badResult.warnings.length, 1);
    assert.match(badResult.warnings[0], /\[token-usage\] pricing table invalid: .*bad\.json: /);
    const notObject = path.join(fixtures, "array.json");
    fs.writeFileSync(notObject, "[1, 2]");
    const notObjectResult = captureWarnings(() => loadPricing(notObject));
    assert.deepEqual(notObjectResult.result, {});
    assert.equal(notObjectResult.warnings.length, 1);
    const missingResult = captureWarnings(() => loadPricing(path.join(fixtures, "missing.json")));
    assert.deepEqual(missingResult.result, {});
    assert.equal(missingResult.warnings.length, 0);
  })
);

test(
  "pricing aggregates unknown cost and ignores legacy local pricing file (AC6.3/AC6.4/AC6.6)",
  withUsageDir(async (dir) => {
    const { buildRecord } = await load(path.join(CORE, "record.mjs"));
    const { appendRecords, readRecords } = await load(path.join(CORE, "store.mjs"));
    const { aggregate } = await load(path.join(CORE, "aggregate.mjs"));
    const { ingestCodex } = await load(path.join(CORE, "ingest-codex.mjs"));

    appendRecords([
      {
        id: "c-1",
        harness: "codex",
        kind: "usage",
        ts: "2026-01-02T12:00:00.000Z",
        session_id: "s",
        agent: "main",
        usage: { input: 10, output: 5, total: 15 },
        requests: 1,
        cost_usd: 0.02,
      },
      {
        id: "c-2",
        harness: "codex",
        kind: "usage",
        ts: "2026-01-02T12:01:00.000Z",
        session_id: "s",
        agent: "main",
        usage: { input: 10, output: 5, total: 15 },
        requests: 1,
        cost_usd: null,
      },
    ]);
    const ac63 = aggregate(readRecords(), { groupBy: ["date"] });
    assert.equal(ac63.totals.cost_usd, 0.02);
    assert.equal(ac63.totals.cost_unknown, 1);

    const unknown = [
      buildRecord({
        id: "n-1",
        harness: "codex",
        kind: "usage",
        ts: "2026-01-02T12:00:00.000Z",
        session_id: "s",
        agent: "main",
        model: "unknown",
        usage: { input: 10, output: 5, total: 15 },
        requests: 1,
        cost_usd: null,
      }),
      buildRecord({
        id: "n-2",
        harness: "codex",
        kind: "usage",
        ts: "2026-01-02T12:01:00.000Z",
        session_id: "s",
        agent: "main",
        model: "unknown",
        usage: { input: 10, output: 5, total: 15 },
        requests: 1,
        cost_usd: null,
      }),
    ];
    const ac64 = aggregate(unknown, { groupBy: ["date"] });
    assert.equal(ac64.totals.cost_usd, 0);
    assert.equal(ac64.totals.cost_unknown, 2);

    writeJson(path.join(dir, "pricing.json"), { "gpt-legacy": { input: 100, output: 100 } });
    const sessionsDir = path.join(dir, "codex-sessions");
    fs.mkdirSync(sessionsDir, { recursive: true });
    const rollout = path.join(sessionsDir, "rollout-versioned.jsonl");
    fs.writeFileSync(
      rollout,
      [
        {
          timestamp: "2026-01-02T12:00:00.000Z",
          type: "session_meta",
          payload: { id: "root-versioned", thread_source: "user", model_provider: "openai", cwd: "/repo" },
        },
        {
          timestamp: "2026-01-02T12:00:01.000Z",
          type: "turn_context",
          payload: { model: "gpt-6.2-sol", effort: "high" },
        },
        {
          timestamp: "2026-01-02T12:00:05.000Z",
          type: "token_usage_record",
          payload: {
            response_id: "resp-versioned",
            model: "gpt-6.2-sol",
            usage: { input_tokens: 1200, cached_input_tokens: 200, output_tokens: 100, total_tokens: 1300 },
          },
        },
        {
          timestamp: "2026-01-02T12:00:06.000Z",
          type: "session_meta",
          payload: { id: "root-legacy", thread_source: "user", model_provider: "openai", cwd: "/repo" },
        },
        {
          timestamp: "2026-01-02T12:00:07.000Z",
          type: "turn_context",
          payload: { model: "gpt-legacy", effort: "low" },
        },
        {
          timestamp: "2026-01-02T12:00:08.000Z",
          type: "token_usage_record",
          payload: {
            response_id: "resp-legacy",
            model: "gpt-legacy",
            usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
          },
        },
      ]
        .map((line) => JSON.stringify(line))
        .join("\n") + "\n"
    );
    ingestCodex({ sessionsDir });
    const records = readRecords();
    const versioned = records.find((record) => record.id === "codex:usage:resp-versioned");
    const legacy = records.find((record) => record.id === "codex:usage:resp-legacy");
    assert.equal(versioned.cost_usd, 0.00302);
    assert.equal(legacy.cost_usd, null);
  })
);

test(
  "pi extension writes main usage, tool calls and subagent usage",
  withUsageDir(async () => {
    const { default: tokenUsage } = await load(
      path.join(ROOT, "plugins", "token-usage", "extensions", "token-usage.js")
    );
    const handlers = new Map();
    const busHandlers = new Map();
    let command = null;
    const pi = {
      on: (name, handler) => handlers.set(name, handler),
      events: { on: (name, handler) => busHandlers.set(name, handler) },
      registerCommand: (name, options) => {
        command = { name, options };
      },
    };
    tokenUsage(pi);
    assert.equal(command.name, "token-usage");

    const manager = {
      getSessionId: () => "pi-session",
      getSessionName: () => null,
      getSessionFile: () => "/tmp/sessions/2026-01-02T10-00-00-000Z_pi-session.jsonl",
      getHeader: () => ({ id: "pi-session", cwd: "/repo" }),
      getCwd: () => "/repo",
    };
    const ctx = { sessionManager: manager, ui: { notify: () => {} } };
    await handlers.get("session_start")({ reason: "startup" }, ctx);
    await handlers.get("message_end")(
      {
        message: {
          role: "assistant",
          provider: "anthropic",
          model: "claude-x",
          thinkingLevel: "high",
          timestamp: Date.parse("2026-01-02T10:00:00.000Z"),
          usage: {
            input: 100,
            output: 20,
            cacheRead: 50,
            cacheWrite: 0,
            totalTokens: 170,
            cost: { total: 0.0123 },
          },
        },
      },
      ctx
    );
    await handlers.get("tool_execution_end")({ toolCallId: "call-1", toolName: "bash" }, ctx);
    busHandlers.get("subagents:usage")({
      id: "agent-1",
      type: "worker",
      model: "openai/gpt-test",
      thinking: "low",
      usage: {
        input: 10,
        output: 5,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 15,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0.0005 },
      },
    });

    const { readRecords } = await load(path.join(CORE, "store.mjs"));
    const records = readRecords();
    assert.equal(records.length, 3);
    const main = records.find((record) => record.kind === "usage" && record.agent === "main");
    assert.equal(main.harness, "pi");
    assert.equal(main.session_id, "pi-session");
    assert.equal(main.parent_session, null);
    assert.equal(main.provider, "anthropic");
    assert.equal(main.model, "claude-x");
    assert.equal(main.effort, "high");
    assert.deepEqual(main.usage, {
      input: 100,
      output: 20,
      cache_read: 50,
      cache_write: 0,
      reasoning: 0,
      total: 170,
    });
    assert.equal(main.requests, 1);
    assert.equal(main.tool_calls, 0);
    assert.equal(main.cost_usd, 0.0123);
    const tool = records.find((record) => record.kind === "tool_call");
    assert.equal(tool.session_id, "pi-session");
    assert.equal(tool.agent, "main");
    assert.equal(tool.parent_session, null);
    assert.equal(tool.tool_name, "bash");
    assert.equal(tool.tool_calls, 1);
    assert.equal(tool.requests, 0);
    assert.equal(tool.cost_usd, null);
    assert.equal(tool.usage, null);
    const subagent = records.find((record) => record.agent === "subagent:worker");
    assert.equal(subagent.provider, "openai");
    assert.equal(subagent.model, "gpt-test");
    assert.equal(subagent.effort, "low");
    assert.equal(subagent.cost_usd, 0.0005);
    assert.equal(subagent.session_id, "pi-session");
    assert.equal(subagent.parent_session, null);
    assert.equal(subagent.requests, 1);
    assert.deepEqual(subagent.usage, {
      input: 10,
      output: 5,
      cache_read: 0,
      cache_write: 0,
      reasoning: 0,
      total: 15,
    });
  })
);

test(
  "pi extension child session, negative case, nested and fallback (AC4.4/AC11)",
  withUsageDir(async (dir) => {
    const { default: tokenUsage } = await load(
      path.join(ROOT, "plugins", "token-usage", "extensions", "token-usage.js")
    );
    const { readRecords } = await load(path.join(CORE, "store.mjs"));
    const { aggregate } = await load(path.join(CORE, "aggregate.mjs"));
    const handlers = new Map();
    const busHandlers = new Map();
    tokenUsage({
      on: (name, handler) => handlers.set(name, handler),
      events: { on: (name, handler) => busHandlers.set(name, handler) },
      registerCommand: () => {},
    });

    const parentSessionFile = "/tmp/sessions/2026-01-02T10-00-00-000Z_pi-parent.jsonl";
    const childSessionFile = "/tmp/sessions/pi-parent/2026-01-02T10-05-00-000Z_pi-child.jsonl";
    const useSession = ({ id, name = null, file = null, header = {}, cwd = "/repo" }) => ({
      ctx: {
        sessionManager: {
          getSessionId: () => id,
          getSessionName: () => name,
          getSessionFile: () => file,
          getHeader: () => ({ id, cwd, ...header }),
          getCwd: () => cwd,
        },
        ui: { notify: () => {} },
      },
    });
    const assistantMessage = (input, output) => ({
      message: {
        role: "assistant",
        provider: "anthropic",
        model: "claude-x",
        thinkingLevel: "high",
        timestamp: Date.parse("2026-01-02T10:00:00.000Z"),
        usage: {
          input,
          output,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: input + output,
          cost: { total: 0.0123 },
        },
      },
    });

    const parent = useSession({ id: "pi-parent", file: parentSessionFile });
    await handlers.get("session_start")({ reason: "startup" }, parent.ctx);
    await handlers.get("tool_execution_end")({ toolCallId: "call-parent", toolName: "Agent" }, parent.ctx);

    const child = useSession({
      id: "pi-child",
      name: "worker#a13f3390",
      file: childSessionFile,
      header: { parentSession: parentSessionFile },
    });
    await handlers.get("session_start")({ reason: "startup" }, child.ctx);
    await handlers.get("message_end")(assistantMessage(100, 20), child.ctx);
    for (const callId of ["call-a", "call-b", "call-c"]) {
      await handlers.get("tool_execution_end")({ toolCallId: callId, toolName: "bash" }, child.ctx);
    }
    let records = readRecords();
    assert.equal(records.filter((record) => record.kind === "usage").length, 0);
    const childTools = records.filter((record) => record.kind === "tool_call" && record.session_id === "pi-child");
    assert.equal(childTools.length, 3);
    assert.deepEqual(
      childTools.map((record) => record.id).sort(),
      ["pi:tool:pi-child:call-a", "pi:tool:pi-child:call-b", "pi:tool:pi-child:call-c"]
    );
    for (const record of childTools) {
      assert.equal(record.harness, "pi");
      assert.equal(record.agent, "subagent:worker");
      assert.equal(record.parent_session, "pi-parent");
      assert.equal(record.tool_name, "bash");
      assert.equal(record.tool_calls, 1);
      assert.equal(record.requests, 0);
      assert.equal(record.cost_usd, null);
      assert.equal(record.usage, null);
    }
    const parentTool = records.find((record) => record.kind === "tool_call" && record.session_id === "pi-parent");
    assert.equal(parentTool.agent, "main");
    assert.equal(parentTool.parent_session, null);
    assert.equal(parentTool.tool_name, "Agent");
    const byAgent = aggregate(records, { groupBy: ["agent"] });
    assert.equal(byAgent.totals.tool_calls, 4);
    assert.equal(byAgent.totals.requests, 0);
    assert.deepEqual(
      Object.fromEntries(byAgent.rows.map((row) => [row.key.agent, row.tool_calls])),
      { main: 1, "subagent:worker": 3 }
    );

    await handlers.get("tool_execution_end")({ toolCallId: "call-a", toolName: "bash" }, child.ctx);
    records = readRecords();
    assert.equal(records.filter((record) => record.kind === "tool_call" && record.session_id === "pi-child").length, 3);
    assert.equal(aggregate(records, { groupBy: ["agent"] }).totals.tool_calls, 4);

    await handlers.get("message_end")(assistantMessage(999, 111), child.ctx);
    await handlers.get("session_start")({ reason: "resume" }, parent.ctx);
    await handlers.get("message_end")(assistantMessage(100, 20), parent.ctx);
    busHandlers.get("subagents:usage")({
      id: "agent-1",
      type: "worker",
      model: "openai/gpt-test",
      thinking: "low",
      usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0, totalTokens: 15, cost: { total: 0.0005 } },
    });
    records = readRecords();
    const usages = records.filter((record) => record.kind === "usage");
    assert.equal(usages.length, 2);
    const mainUsage = usages.find((record) => record.agent === "main");
    assert.equal(mainUsage.session_id, "pi-parent");
    assert.equal(mainUsage.parent_session, null);
    assert.equal(mainUsage.usage.input, 100);
    assert.equal(mainUsage.usage.output, 20);
    const subagentUsage = usages.find((record) => record.agent === "subagent:worker");
    assert.equal(subagentUsage.session_id, "pi-parent");
    assert.equal(subagentUsage.parent_session, null);
    assert.equal(subagentUsage.usage.input, 10);
    assert.equal(subagentUsage.usage.output, 5);
    assert.equal(usages.some((record) => record.session_id === "pi-child"), false);
    assert.equal(usages.some((record) => record.usage.input === 999 || record.usage.output === 111), false);

    const nested = useSession({ id: "pi-nested", name: "worker#b13f3390" });
    await handlers.get("session_start")({ reason: "startup" }, nested.ctx);
    await handlers.get("message_end")(assistantMessage(50, 10), nested.ctx);
    await handlers.get("tool_execution_end")({ toolCallId: "call-n1", toolName: "bash" }, nested.ctx);
    records = readRecords();
    const nestedTool = records.find((record) => record.session_id === "pi-nested" && record.kind === "tool_call");
    assert.equal(nestedTool.agent, "subagent:worker");
    assert.equal(nestedTool.parent_session, null);
    assert.equal(records.some((record) => record.session_id === "pi-nested" && record.kind === "usage"), false);

    for (const [id, name, file] of [
      ["pi-new", null, "/tmp/sessions/2026-01-02T11-00-00-000Z_pi-new.jsonl"],
      ["pi-fork", "main-fork", "/tmp/sessions/2026-01-02T11-05-00-000Z_pi-fork.jsonl"],
      ["pi-branch", "feature-branch", "/tmp/sessions/2026-01-02T11-10-00-000Z_pi-branch.jsonl"],
    ]) {
      const session = useSession({ id, name, file, header: { parentSession: parentSessionFile } });
      await handlers.get("session_start")({ reason: "startup" }, session.ctx);
      await handlers.get("message_end")(assistantMessage(30, 5), session.ctx);
      await handlers.get("tool_execution_end")({ toolCallId: `call-${id}`, toolName: "bash" }, session.ctx);
      busHandlers.get("subagents:usage")({
        id: `agent-${id}`,
        type: "worker",
        model: "openai/gpt-test",
        thinking: "low",
        usage: { input: 1, output: 1, totalTokens: 2, cost: { total: 0.0001 } },
      });
    }
    records = readRecords();
    for (const id of ["pi-new", "pi-fork", "pi-branch"]) {
      const own = records.filter((record) => record.session_id === id);
      const mainUsageRecord = own.find((record) => record.kind === "usage" && record.agent === "main");
      const tool = own.find((record) => record.kind === "tool_call");
      assert.equal(mainUsageRecord.parent_session, null);
      assert.equal(tool.agent, "main");
      assert.equal(tool.parent_session, null);
      assert.equal(own.some((record) => record.agent === "subagent:worker"), true);
    }

    const fbDir = path.join(dir, "sessions");
    fs.mkdirSync(fbDir, { recursive: true });
    const fbFile = path.join(fbDir, "2026-01-02T10-05-00-000Z_pi-fb-child.jsonl");
    fs.writeFileSync(
      fbFile,
      [
        JSON.stringify({ type: "session", version: 3, id: "pi-fb-child", cwd: "/repo", parentSession: parentSessionFile }),
        JSON.stringify({ type: "session_info", id: "si-1", name: "reviewer#ab12cd34" }),
        JSON.stringify({
          type: "message",
          id: "m-1",
          timestamp: "2026-01-02T10:05:01.000Z",
          message: {
            role: "toolResult",
            toolCallId: "call-r1",
            toolName: "read",
            timestamp: Date.parse("2026-01-02T10:05:01.000Z"),
          },
        }),
        "not json",
        JSON.stringify({
          type: "message",
          id: "m-2",
          timestamp: "2026-01-02T10:05:02.000Z",
          message: {
            role: "toolResult",
            toolCallId: "call-r2",
            toolName: "read",
            timestamp: Date.parse("2026-01-02T10:05:02.000Z"),
          },
        }),
      ].join("\n") + "\n"
    );
    const fbFailed = path.join(fbDir, "2026-01-02T10-06-00-000Z_pi-fb-failed.jsonl");
    fs.writeFileSync(
      fbFailed,
      [
        JSON.stringify({ type: "session", version: 3, id: "pi-fb-failed", cwd: "/repo", parentSession: parentSessionFile }),
        JSON.stringify({ type: "session_info", id: "si-2", name: "worker#12345678" }),
        JSON.stringify({
          type: "message",
          id: "m-3",
          message: {
            role: "toolResult",
            toolCallId: "call-f1",
            toolName: "bash",
            timestamp: Date.parse("2026-01-02T10:06:00.000Z"),
          },
        }),
      ].join("\n") + "\n"
    );
    const fbNoParent = path.join(fbDir, "pi-fb-noparent.jsonl");
    fs.writeFileSync(
      fbNoParent,
      [
        JSON.stringify({ type: "session", version: 3, id: "pi-fb-noparent", cwd: "/repo" }),
        JSON.stringify({ type: "session_info", id: "si-3", name: "worker#87654321" }),
        JSON.stringify({
          type: "message",
          id: "m-4",
          message: {
            role: "toolResult",
            toolCallId: "call-np1",
            toolName: "bash",
            timestamp: Date.parse("2026-01-02T10:07:00.000Z"),
          },
        }),
      ].join("\n") + "\n"
    );
    const fbNotChild = path.join(fbDir, "pi-fb-notchild.jsonl");
    fs.writeFileSync(
      fbNotChild,
      [
        JSON.stringify({ type: "session", version: 3, id: "pi-fb-notchild", cwd: "/repo", parentSession: parentSessionFile }),
        JSON.stringify({ type: "session_info", id: "si-4", name: "minha-sessao" }),
        JSON.stringify({
          type: "message",
          id: "m-5",
          message: {
            role: "toolResult",
            toolCallId: "call-nc1",
            toolName: "bash",
            timestamp: Date.parse("2026-01-02T10:08:00.000Z"),
          },
        }),
      ].join("\n") + "\n"
    );
    await handlers.get("session_start")({ reason: "startup" }, parent.ctx);
    const { warnings } = captureWarnings(() => {
      busHandlers.get("subagents:completed")({ id: "fb-1", type: "reviewer", sessionFile: fbFile });
      busHandlers.get("subagents:completed")({ id: "fb-1", type: "reviewer", sessionFile: fbFile });
      busHandlers.get("subagents:completed")({});
      busHandlers.get("subagents:failed")({ id: "fb-2", type: "worker", sessionFile: fbFailed });
      busHandlers.get("subagents:completed")({ id: "fb-3", type: "worker", sessionFile: fbNoParent });
      busHandlers.get("subagents:completed")({ id: "fb-4", type: "worker", sessionFile: fbNotChild });
      busHandlers.get("subagents:completed")({ id: "fb-5", type: "worker", sessionFile: path.join(fbDir, "missing.jsonl") });
    });
    records = readRecords();
    const fallbackTools = records.filter((record) => record.session_id === "pi-fb-child");
    assert.deepEqual(fallbackTools.map((record) => record.id), [
      "pi:tool:pi-fb-child:call-r1",
      "pi:tool:pi-fb-child:call-r2",
    ]);
    for (const record of fallbackTools) {
      assert.equal(record.agent, "subagent:reviewer");
      assert.equal(record.parent_session, "pi-parent");
      assert.equal(record.tool_name, "read");
      assert.equal(record.cost_usd, null);
      assert.equal(record.usage, null);
    }
    assert.equal(fallbackTools[0].ts, "2026-01-02T10:05:01.000Z");
    const failedTool = records.find((record) => record.id === "pi:tool:pi-fb-failed:call-f1");
    assert.equal(failedTool.agent, "subagent:worker");
    assert.equal(failedTool.parent_session, "pi-parent");
    const noParentTool = records.find((record) => record.id === "pi:tool:pi-fb-noparent:call-np1");
    assert.equal(noParentTool.agent, "subagent:worker");
    assert.equal(noParentTool.parent_session, null);
    assert.equal(records.some((record) => record.session_id === "pi-fb-notchild"), false);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /\[token-usage\] ignoring malformed record in .*pi-fb-child\.jsonl/);

    const dupSession = useSession({
      id: "pi-dup",
      name: "worker#12345678",
      file: path.join(fbDir, "pi-dup.jsonl"),
      header: { parentSession: parentSessionFile },
    });
    await handlers.get("session_start")({ reason: "startup" }, dupSession.ctx);
    await handlers.get("tool_execution_end")({ toolCallId: "call-x", toolName: "bash" }, dupSession.ctx);
    const dupFile = path.join(fbDir, "pi-dup-child.jsonl");
    fs.writeFileSync(
      dupFile,
      [
        JSON.stringify({ type: "session", version: 3, id: "pi-dup", cwd: "/repo", parentSession: parentSessionFile }),
        JSON.stringify({ type: "session_info", id: "si-5", name: "worker#12345678" }),
        JSON.stringify({
          type: "message",
          id: "m-6",
          message: {
            role: "toolResult",
            toolCallId: "call-x",
            toolName: "bash",
            timestamp: Date.parse("2026-01-01T00:00:00.000Z"),
          },
        }),
      ].join("\n") + "\n"
    );
    busHandlers.get("subagents:completed")({ id: "dup-1", type: "worker", sessionFile: dupFile });
    const deduped = readRecords().filter((record) => record.id === "pi:tool:pi-dup:call-x");
    assert.equal(deduped.length, 1);
    assert.equal(deduped[0].agent, "subagent:worker");
    assert.equal(deduped[0].parent_session, "pi-parent");
  })
);

test(
  "pricing falls back to versioned table for pi message_end without reported cost (AC6.5)",
  withUsageDir(async () => {
    const { default: tokenUsage } = await load(
      path.join(ROOT, "plugins", "token-usage", "extensions", "token-usage.js")
    );
    const handlers = new Map();
    tokenUsage({
      on: (name, handler) => handlers.set(name, handler),
      events: { on: () => {} },
      registerCommand: () => {},
    });
    const ctx = {
      sessionManager: {
        getSessionId: () => "pi-pricing",
        getSessionName: () => null,
        getSessionFile: () => null,
        getHeader: () => ({ id: "pi-pricing", cwd: "/repo" }),
        getCwd: () => "/repo",
      },
      ui: { notify: () => {} },
    };
    await handlers.get("session_start")({ reason: "startup" }, ctx);
    await handlers.get("message_end")(
      {
        message: {
          role: "assistant",
          provider: "openai",
          model: "gpt-6.2-sol",
          thinkingLevel: "high",
          timestamp: Date.parse("2026-01-02T10:00:00.000Z"),
          usage: { input: 1000, output: 100, cacheRead: 200, cacheWrite: 0, totalTokens: 1300 },
        },
      },
      ctx
    );
    const { readRecords } = await load(path.join(CORE, "store.mjs"));
    const [usage] = readRecords();
    assert.equal(usage.cost_usd, 0.00302);
  })
);

test(
  "web server exposes usage API and interface",
  withUsageDir(async (dir) => {
    const { appendRecords } = await load(path.join(CORE, "store.mjs"));
    const { startServer } = await load(path.join(ROOT, "plugins", "token-usage", "web", "server.mjs"));
    appendRecords([
      {
        id: "web-1",
        harness: "pi",
        kind: "usage",
        ts: "2026-01-02T13:00:00.000Z",
        session_id: "s-web",
        agent: "main",
        model: "claude-x",
        provider: "anthropic",
        effort: "high",
        usage: { input: 100, output: 20, total: 120 },
        requests: 1,
        cost_usd: 0.01,
      },
    ]);
    const sessionsDir = path.join(dir, "codex-sessions");
    fs.mkdirSync(sessionsDir, { recursive: true });
    const { server, url } = await startServer({ port: 0, ingest: true, sessionsDir });
    try {
      const html = await fetch(url).then((response) => response.text());
      assert.match(html, /Token Usage/);
      assert.match(html, /id="chartCost"/);
      assert.match(html, /id="chartTokens"/);
      assert.match(html, /id="chartGroup"/);
      assert.match(html, /<option value="model" selected>/);
      assert.match(html, /DEFAULT_DAYS = 7/);
      assert.match(html, /<select id="provider">/);
      assert.match(html, /<select id="model">/);
      assert.match(html, /selected\.add\("provider"\)/);
      assert.match(html, /history\.replaceState/);
      assert.match(html, /RELOAD_DELAY = 200/);
      assert.doesNotMatch(html, /id="refresh"/);
      const response = await fetch(`${url}api/usage?groupBy=model,harness&harness=pi`);
      assert.equal(response.status, 200);
      const api = await response.json();
      assert.equal(api.count, 1);
      assert.deepEqual(api.facets.provider, ["anthropic"]);
      assert.deepEqual(api.facets.model, ["claude-x"]);
      assert.equal(api.rows[0].key.model, "claude-x");
      assert.equal(api.rows[0].key.harness, "pi");
      assert.equal(api.totals.cost_usd, 0.01);
      assert.deepEqual(api.fields.group, [
        "date",
        "hour",
        "harness",
        "session",
        "agent",
        "provider",
        "model",
        "effort",
        "tool",
      ]);
      assert.deepEqual(api.fields.filters, [
        "harness",
        "session",
        "agent",
        "provider",
        "model",
        "effort",
        "tool",
      ]);

      const missing = await fetch(`${url}api/nope`);
      assert.equal(missing.status, 404);
      assert.deepEqual(await missing.json(), { error: "not found" });

      const hourly = await fetch(`${url}api/usage?groupBy=hour,model`).then((res) => res.json());
      assert.deepEqual(hourly.groupBy, ["hour", "model"]);
      assert.match(hourly.rows[0].key.hour, /^\d{2}$/);

      const unknownGroup = await fetch(`${url}api/usage?groupBy=foo`).then((res) => res.json());
      assert.deepEqual(unknownGroup.groupBy, ["date"]);

      const rollout = path.join(sessionsDir, "rollout-v8.jsonl");
      fs.writeFileSync(
        rollout,
        [
          {
            timestamp: "2026-01-02T13:05:00.000Z",
            type: "session_meta",
            payload: { id: "root-thread", thread_source: "user", model_provider: "openai", cwd: "/repo" },
          },
          {
            timestamp: "2026-01-02T13:05:01.000Z",
            type: "turn_context",
            payload: { model: "gpt-test", effort: "high" },
          },
          {
            timestamp: "2026-01-02T13:05:05.000Z",
            type: "token_usage_record",
            payload: {
              response_id: "resp-http",
              model: "gpt-test",
              usage: { input_tokens: 1200, cached_input_tokens: 200, output_tokens: 100, total_tokens: 1300 },
            },
          },
        ]
          .map((line) => JSON.stringify(line))
          .join("\n") + "\n"
      );
      const afterIngest = await fetch(`${url}api/usage?groupBy=model`).then((res) => res.json());
      assert.equal(afterIngest.count, 2);
      assert.equal(afterIngest.totals.tokens.total, 1420);

      fs.mkdirSync(path.join(dir, "events", "2025-12-31.jsonl"), { recursive: true });
      const failed = await fetch(`${url}api/usage`);
      assert.equal(failed.status, 500);
      const errorBody = await failed.json();
      assert.match(errorBody.error, /EISDIR/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  })
);
