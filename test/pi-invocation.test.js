const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const PLUGIN = path.join(ROOT, "plugins", "my-feature-workflow");
const SKILLS_DIR = path.join(PLUGIN, "skills");
const EXPECTED_SKILLS = [
  "arch",
  "ci-cd",
  "compact-instructions",
  "execute",
  "incident",
  "jev",
  "manager",
  "manager-repetitive-work",
  "manifest",
  "meeting-minutes",
  "optimize-e2e",
  "organize-agents",
  "plan",
  "prd",
  "rfc",
  "ship-pr-to-deploy",
  "spec",
  "stakeholder-doc",
  "ux",
  "validation",
  "worktree",
];
const RUNTIME_SKILLS = [
  "arch",
  "execute",
  "incident",
  "manager",
  "manager-repetitive-work",
  "manifest",
  "plan",
  "prd",
  "rfc",
  "ship-pr-to-deploy",
  "spec",
  "ux",
  "validation",
];

function piAvailable() {
  return spawnSync("pi", ["--version"], { encoding: "utf8" }).status === 0;
}

function runRpc(command) {
  const result = spawnSync(
    "pi",
    ["-e", ROOT, "-ns", "-ne", "-np", "-nc", "--no-session", "--mode", "rpc"],
    { encoding: "utf8", input: `${JSON.stringify({ type: command })}\n`, timeout: 30_000 }
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  return result.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .find((entry) => entry.type === "response" && entry.command === command);
}

function maybeSaveEvidence(name, content) {
  if (!process.env.SCRATCH) return;
  fs.mkdirSync(process.env.SCRATCH, { recursive: true });
  fs.writeFileSync(path.join(process.env.SCRATCH, name), `${content}\n`);
}

test("pi CLI is available when explicitly required", () => {
  if (process.env.PI_REQUIRE_CLI === "1") assert.equal(piAvailable(), true, "pi CLI is required");
});

test("skills preserve the Codex/Claude runtime contracts", () => {
  const runtime = fs.readFileSync(path.join(PLUGIN, "references", "RUNTIME.md"), "utf8");
  assert.match(runtime, /spawn_agent/);
  assert.match(runtime, /followup_task/);
  assert.match(runtime, /Agent tool com `subagent_type`/);
  assert.match(runtime, /## Retomada de agentes/);
  assert.match(runtime, /\$my-feature-workflow:<skill>/);
  for (const skill of RUNTIME_SKILLS) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, skill, "SKILL.md"), "utf8");
    assert.match(content, /\.\.\/\.\.\/references\/RUNTIME\.md/);
  }
  assert.match(
    fs.readFileSync(path.join(SKILLS_DIR, "execute", "SKILL.md"), "utf8"),
    /### Write Boundary — fail-closed/
  );
  for (const skill of EXPECTED_SKILLS) {
    const yaml = fs.readFileSync(path.join(SKILLS_DIR, skill, "agents", "openai.yaml"), "utf8");
    assert.match(yaml, /^interface:$/m);
    assert.match(yaml, /^\s+display_name:/m);
    assert.match(yaml, /^\s+short_description:/m);
  }
});

const hasPi = piAvailable();

test(
  "Pi RPC discovers the package skills from their real files",
  { skip: !hasPi ? "pi CLI not available" : false },
  () => {
    const response = runRpc("get_commands");
    maybeSaveEvidence("pi-get-commands.json", JSON.stringify(response, null, 2));
    assert.equal(response.success, true);
    const commands = response.data.commands.filter((command) => command.source === "skill");
    assert.deepEqual(
      commands.map((command) => command.name.replace(/^skill:/, "")).sort(),
      [...EXPECTED_SKILLS].sort()
    );
    for (const command of commands) {
      const skill = command.name.replace(/^skill:/, "");
      assert.equal(
        fs.realpathSync(command.sourceInfo.path),
        fs.realpathSync(path.join(SKILLS_DIR, skill, "SKILL.md"))
      );
    }
    for (const command of commands) {
      assert.ok(
        fs.realpathSync(command.sourceInfo.path).startsWith(`${fs.realpathSync(ROOT)}/plugins/my-feature-workflow/skills/`),
        `unexpected skill path: ${command.sourceInfo.path}`
      );
    }
  }
);
