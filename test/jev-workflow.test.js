const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PLUGIN = path.join(ROOT, "plugins", "my-feature-workflow");
const SKILL = path.join(PLUGIN, "skills", "jev");
const SCRIPTS = path.join(SKILL, "scripts");
const PYTHON = process.env.PYTHON || "python3";

function runPython(script, extraEnv = {}) {
  return spawnSync(PYTHON, ["-B", path.join(SCRIPTS, script)], {
    cwd: SCRIPTS,
    encoding: "utf8",
    timeout: 120_000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", ...extraEnv },
  });
}

test("JEV request/response and CLI boundary tests pass", () => {
  const result = runPython("test_jev.py");
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

function typescriptModule() {
  const configured = process.env.JEV_TYPESCRIPT_MODULE;
  if (configured && fs.existsSync(configured)) return configured;
  return null;
}

test(
  "JEV review collection tests pass when a TypeScript SDK is available",
  { skip: typescriptModule() ? false : "set JEV_TYPESCRIPT_MODULE to run TypeScript review tests" },
  () => {
    const result = runPython("test_review_code.py", {
      JEV_TYPESCRIPT_MODULE: typescriptModule(),
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
);

test("JEV scripts ship their references and wrappers", () => {
  for (const rel of [
    "SKILL.md",
    "references/api.md",
    "references/artifact-review.md",
    "references/code-review.md",
    "references/code-review-checklist.json",
    "references/patterns.md",
    "references/triage.json",
    "scripts/jev.py",
    "scripts/review_code.py",
    "scripts/review_code_ts.cjs",
  ]) {
    assert.ok(
      fs.existsSync(path.join(SKILL, rel)),
      `missing plugins/my-feature-workflow/skills/jev/${rel}`
    );
  }
});
