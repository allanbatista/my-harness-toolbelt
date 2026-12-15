const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const REAL_ROOT = fs.realpathSync(ROOT);
const SCRIPT = path.join(ROOT, "scripts", "install.sh");

function makeHarness() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "my-harness-toolbelt-install-"));
  const bin = path.join(tmp, "fake-pi");
  const log = path.join(tmp, "calls.jsonl");
  const project = path.join(tmp, "project");
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(
    bin,
    [
      "#!/usr/bin/env node",
      'const fs = require("fs");',
      'fs.appendFileSync(process.env.FAKE_PI_LOG, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }) + "\\n");',
      "",
    ].join("\n"),
    { mode: 0o755 }
  );
  return { tmp, bin, log, project };
}

function runScript(harness, args, options = {}) {
  const result = spawnSync(SCRIPT, args, {
    cwd: options.cwd || harness.project,
    encoding: "utf8",
    env: {
      ...process.env,
      FAKE_PI_LOG: harness.log,
      PI_BIN: options.piBin || harness.bin,
      ...options.env,
    },
  });
  return result;
}

function readCalls(harness) {
  if (!fs.existsSync(harness.log)) return [];
  return fs
    .readFileSync(harness.log, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function resetCalls(harness) {
  fs.rmSync(harness.log, { force: true });
}

function withHarness(fn) {
  const harness = makeHarness();
  try {
    fn(harness);
  } finally {
    fs.rmSync(harness.tmp, { recursive: true, force: true });
  }
}

function piAvailable() {
  return spawnSync("pi", ["--version"], { encoding: "utf8" }).status === 0;
}

test("install script is executable and valid bash", () => {
  assert.notEqual(fs.statSync(SCRIPT).mode & 0o111, 0, "install.sh must be executable");
  const result = spawnSync("bash", ["-n", SCRIPT], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("default action installs the local package globally", () => {
  withHarness((h) => {
    const result = runScript(h, []);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [
      { args: ["install", REAL_ROOT], cwd: fs.realpathSync(h.project) },
    ]);
    assert.match(result.stdout, /\/reload/);
    assert.match(result.stdout, /Source local:/);
  });
});

test("install and update wrap pi install with the requested scope", () => {
  withHarness((h) => {
    let result = runScript(h, ["--local"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [
      { args: ["install", REAL_ROOT, "-l", "--approve"], cwd: fs.realpathSync(h.project) },
    ]);
    assert.match(result.stdout, /\.pi\/settings\.json/);

    resetCalls(h);
    result = runScript(h, ["update", "--local"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [
      { args: ["install", REAL_ROOT, "-l", "--approve"], cwd: fs.realpathSync(h.project) },
    ]);
    assert.match(result.stdout, /Atualização reconciliada/);

    resetCalls(h);
    result = runScript(h, ["update"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [
      { args: ["install", REAL_ROOT], cwd: fs.realpathSync(h.project) },
    ]);
  });
});

test("status, remove and try delegate to the matching pi commands", () => {
  withHarness((h) => {
    let result = runScript(h, ["status"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [{ args: ["list"], cwd: fs.realpathSync(h.project) }]);

    resetCalls(h);
    result = runScript(h, ["status", "--local"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [
      { args: ["list", "--approve"], cwd: fs.realpathSync(h.project) },
    ]);

    resetCalls(h);
    result = runScript(h, ["list"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [{ args: ["list"], cwd: fs.realpathSync(h.project) }]);

    resetCalls(h);
    result = runScript(h, ["remove", "--local"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [
      { args: ["remove", REAL_ROOT, "-l", "--approve"], cwd: fs.realpathSync(h.project) },
    ]);

    resetCalls(h);
    result = runScript(h, ["uninstall"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [
      { args: ["remove", REAL_ROOT], cwd: fs.realpathSync(h.project) },
    ]);

    resetCalls(h);
    result = runScript(h, ["try", "--", "-p", "Liste as skills disponíveis"]);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.deepEqual(readCalls(h), [
      {
        args: ["-e", REAL_ROOT, "-p", "Liste as skills disponíveis"],
        cwd: fs.realpathSync(h.project),
      },
    ]);
  });
});

test("help works without pi and invalid invocations fail before calling pi", () => {
  withHarness((h) => {
    const help = runScript(h, ["help"], { env: { PI_BIN: path.join(h.tmp, "missing-pi") } });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /^Uso: \.\/scripts\/install\.sh/m);
    assert.match(help.stdout, /\bupdate\b/);
    assert.deepEqual(readCalls(h), []);

    const badOption = runScript(h, ["--nope"]);
    assert.equal(badOption.status, 2);
    assert.match(badOption.stderr, /opção desconhecida/);
    assert.deepEqual(readCalls(h), []);

    const extraOnInstall = runScript(h, ["install", "--", "-p"]);
    assert.equal(extraOnInstall.status, 2);
    assert.match(extraOnInstall.stderr, /só são aceitos em 'try'/);
    assert.deepEqual(readCalls(h), []);

    const missingPi = runScript(h, [], { env: { PI_BIN: path.join(h.tmp, "missing-pi") } });
    assert.equal(missingPi.status, 127);
    assert.match(missingPi.stderr, /não encontrado/);
    assert.deepEqual(readCalls(h), []);
  });
});

const hasPi = piAvailable();

test(
  "real pi CLI installs, reconciles, lists and removes the local package",
  { skip: !hasPi ? "pi CLI not available" : false },
  () => {
    withHarness((h) => {
      const agentDir = path.join(h.tmp, "agent");
      fs.mkdirSync(agentDir, { recursive: true });
      const env = { PI_CODING_AGENT_DIR: agentDir };
      const settingsPath = path.join(h.project, ".pi", "settings.json");
      const readSettings = () => JSON.parse(fs.readFileSync(settingsPath, "utf8"));

      let result = runScript(h, ["install", "--local"], { piBin: "pi", env });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.equal(readSettings().packages.length, 1);

      result = runScript(h, ["update", "--local"], { piBin: "pi", env });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      const entries = readSettings().packages;
      assert.equal(entries.length, 1);
      const source = typeof entries[0] === "string" ? entries[0] : entries[0].source;
      assert.equal(fs.realpathSync(path.resolve(path.dirname(settingsPath), source)), REAL_ROOT);

      result = runScript(h, ["status", "--local"], { piBin: "pi", env });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.match(result.stdout, /my-harness-toolbelt/);

      result = runScript(h, ["remove", "--local"], { piBin: "pi", env });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.deepEqual(readSettings().packages, []);
    });
  }
);
