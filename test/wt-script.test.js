const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const SKILL = path.join(ROOT, "plugins", "my-feature-workflow", "skills", "worktree");
const PYTHON = process.env.PYTHON || "python3";

test("worktree CLI tests pass against real isolated repositories", () => {
  const result = spawnSync(PYTHON, ["-B", path.join(SKILL, "scripts", "test_wt.py")], {
    cwd: SKILL,
    encoding: "utf8",
    timeout: 120_000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

test("worktree script is present and executable", () => {
  const script = path.join(SKILL, "scripts", "wt.sh");
  assert.ok(fs.existsSync(script));
  const mode = fs.statSync(script).mode;
  assert.notEqual(mode & 0o111, 0, "wt.sh must be executable");
});
