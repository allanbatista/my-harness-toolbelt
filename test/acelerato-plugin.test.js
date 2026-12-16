const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PLUGIN = path.join(ROOT, "plugins", "acelerato");
const SKILL = path.join(PLUGIN, "skills", "acelerato");
const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(...parts), "utf8"));

test("acelerato manifests are aligned and registered in both marketplaces", () => {
  const codex = readJson(PLUGIN, ".codex-plugin", "plugin.json");
  const claude = readJson(PLUGIN, ".claude-plugin", "plugin.json");
  assert.equal(codex.name, "acelerato");
  assert.equal(codex.skills, "./skills/");
  assert.equal(claude.name, codex.name);
  assert.equal(claude.description, codex.description);
  const codexEntry = readJson(ROOT, ".agents", "plugins", "marketplace.json").plugins.find((p) => p.name === "acelerato");
  assert.deepEqual(codexEntry.source, { source: "local", path: "./plugins/acelerato" });
  const claudeEntry = readJson(ROOT, ".claude-plugin", "marketplace.json").plugins.find((p) => p.name === "acelerato");
  assert.equal(claudeEntry.source, "./plugins/acelerato");
  assert.equal(claudeEntry.description, codex.description);
});

test("acelerato skill ships frontmatter, metadata, reference and client", () => {
  const skill = fs.readFileSync(path.join(SKILL, "SKILL.md"), "utf8");
  assert.match(skill, /^---\nname: acelerato\ndescription: .+\n---/);
  assert.match(fs.readFileSync(path.join(SKILL, "agents", "openai.yaml"), "utf8"), /^\s+display_name: "Acelerato"$/m);
  for (const link of skill.matchAll(/\]\(([^)#]+)\)/g)) {
    assert.ok(fs.existsSync(path.join(SKILL, link[1])), `broken link ${link[1]}`);
  }
  assert.ok(fs.statSync(path.join(SKILL, "scripts", "acelerato.py")).mode & 0o111, "acelerato.py must be executable");
});

test("acelerato client tests pass", () => {
  const result = spawnSync(process.env.PYTHON || "python3", ["-B", path.join(SKILL, "scripts", "test_acelerato.py")], {
    encoding: "utf8",
    timeout: 120_000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
