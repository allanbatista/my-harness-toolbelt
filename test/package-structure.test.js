const fs = require("fs");
const path = require("path");
const { test } = require("node:test");
const assert = require("node:assert/strict");

const ROOT = path.resolve(__dirname, "..");
const PLUGIN = path.join(ROOT, "plugins", "my-feature-workflow");
const SKILLS_DIR = path.join(PLUGIN, "skills");
const EXPECTED = [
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
const OTHER_PLUGIN_SKILLS = [
  "plugins/acelerato/skills/acelerato/SKILL.md",
  "plugins/acelerato/skills/acelerato-quebra-tarefas/SKILL.md",
];

function readFrontmatter(skillPath) {
  const content = fs.readFileSync(skillPath, "utf8");
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(match, `missing frontmatter: ${skillPath}`);
  const name = match[1].match(/^name:\s*(.+)$/m);
  const description = match[1].match(/^description:\s*(.+)$/m);
  assert.ok(name?.[1]?.trim(), `missing name: ${skillPath}`);
  assert.ok(description?.[1]?.trim(), `missing description: ${skillPath}`);
  return { name: name[1].trim(), description: description[1].trim() };
}

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      walk(full, acc);
    } else {
      acc.push(full);
    }
  }
  return acc;
}

test("package.json is a minimal valid pi package", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.equal(pkg.name, "my-harness-toolbelt");
  assert.equal(pkg.private, true);
  assert.ok(pkg.keywords.includes("pi-package"));
  assert.deepEqual(pkg.pi.skills, ["./plugins/my-feature-workflow/skills"]);
  assert.deepEqual(pkg.pi.extensions, ["./plugins/token-usage/extensions/token-usage.js"]);
  assert.equal(pkg.pi.subagents, undefined);
  assert.equal(pkg.omp, undefined);
  assert.match(pkg.scripts.test, /node --test/);
  assert.match(pkg.scripts.test, /test\/\*\.test\.js/);
  assert.equal(pkg.scripts.validate, "./scripts/validate.sh");
  assert.match(pkg.scripts["test:pi"], /PI_REQUIRE_CLI=1 node --test test\/pi-invocation\.test\.js/);
});

test("plugin manifests are present and point to the skills root", () => {
  const codex = JSON.parse(
    fs.readFileSync(path.join(PLUGIN, ".codex-plugin", "plugin.json"), "utf8")
  );
  assert.equal(codex.name, "my-feature-workflow");
  assert.equal(codex.skills, "./skills/");
  assert.ok(fs.existsSync(path.resolve(PLUGIN, codex.skills)));
  const claude = JSON.parse(
    fs.readFileSync(path.join(PLUGIN, ".claude-plugin", "plugin.json"), "utf8")
  );
  assert.equal(claude.name, "my-feature-workflow");
  assert.equal(claude.description, codex.description);
});

test("validate.sh has no hardcoded harness scratch path", () => {
  const script = fs.readFileSync(path.join(ROOT, "scripts", "validate.sh"), "utf8");
  assert.doesNotMatch(script, /grok-goal/);
  assert.match(script, /SCRATCH:-/);
  for (const skill of EXPECTED) assert.match(script, new RegExp(`\\b${skill}\\b`));
});

test("all skills exist once with valid frontmatter and Codex metadata", () => {
  const dirs = fs
    .readdirSync(SKILLS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  assert.deepEqual(dirs, [...EXPECTED].sort());
  for (const skill of EXPECTED) {
    const skillDir = path.join(SKILLS_DIR, skill);
    const skillPath = path.join(skillDir, "SKILL.md");
    assert.ok(fs.existsSync(skillPath));
    const fm = readFrontmatter(skillPath);
    assert.equal(fm.name, skill);
    assert.ok(fm.description.length > 0);
    const yamlPath = path.join(skillDir, "agents", "openai.yaml");
    assert.ok(fs.existsSync(yamlPath), `missing ${path.relative(ROOT, yamlPath)}`);
    const yaml = fs.readFileSync(yamlPath, "utf8");
    assert.match(yaml, /^interface:$/m);
    assert.match(yaml, /^\s+display_name:/m);
    assert.match(yaml, /^\s+short_description:/m);
  }
});

test("skills and references are not duplicated anywhere in the repository", () => {
  for (const rel of ["skills", "references"]) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `duplicate root ${rel} exists`);
  }
  const skillFiles = walk(ROOT).filter((file) => path.basename(file) === "SKILL.md");
  const expectedPaths = new Set([
    ...EXPECTED.map((skill) => path.join(SKILLS_DIR, skill, "SKILL.md")),
    ...OTHER_PLUGIN_SKILLS.map((rel) => path.join(ROOT, rel)),
  ]);
  assert.equal(skillFiles.length, expectedPaths.size);
  for (const file of skillFiles) {
    assert.ok(expectedPaths.has(file), `duplicate or misplaced SKILL.md: ${file}`);
  }
  const referenceFiles = walk(ROOT).filter(
    (file) => path.basename(file) === "RUNTIME.md" || path.basename(file) === "COMPACT_PLAN.md"
  );
  assert.deepEqual(referenceFiles.sort(), [
    path.join(PLUGIN, "references", "COMPACT_PLAN.md"),
    path.join(PLUGIN, "references", "RUNTIME.md"),
  ]);
});

test("shared runtime references exist and are used by the workflow skills", () => {
  const runtime = fs.readFileSync(path.join(PLUGIN, "references", "RUNTIME.md"), "utf8");
  const compact = fs.readFileSync(path.join(PLUGIN, "references", "COMPACT_PLAN.md"), "utf8");
  assert.match(runtime, /# Contrato de runtime do workflow/);
  assert.match(runtime, /## Equivalência entre runtimes/);
  assert.match(runtime, /spawn_agent/);
  assert.match(runtime, /followup_task/);
  assert.match(runtime, /## Retomada de agentes/);
  assert.match(runtime, /## Papéis e modelos/);
  assert.match(compact, /^# Plano compacto/m);
  assert.match(compact, /^Workflow profile: compact$/m);
  assert.match(compact, /^## Rubrica documental$/m);
  for (const skill of [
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
  ]) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, skill, "SKILL.md"), "utf8");
    assert.ok(content.includes("../../references/RUNTIME.md"), `${skill} must reference RUNTIME.md`);
  }
  for (const skill of ["manifest", "plan"]) {
    const content = fs.readFileSync(path.join(SKILLS_DIR, skill, "SKILL.md"), "utf8");
    assert.ok(
      content.includes("../../references/COMPACT_PLAN.md"),
      `${skill} must reference COMPACT_PLAN.md`
    );
  }
});

test("workflow semantics are preserved", () => {
  const readSkill = (name) =>
    fs.readFileSync(path.join(SKILLS_DIR, name, "SKILL.md"), "utf8");
  const manifest = readSkill("manifest");
  const execute = readSkill("execute");
  const plan = readSkill("plan");
  const spec = readSkill("spec");
  const validation = readSkill("validation");
  const ship = readSkill("ship-pr-to-deploy");
  const incident = readSkill("incident");
  const prd = readSkill("prd");
  const rfc = readSkill("rfc");
  const jev = readSkill("jev");
  assert.match(manifest, /## Workflow — perfil full/);
  assert.match(manifest, /user-instructions\.md/);
  assert.match(manifest, /children delegate/);
  assert.match(manifest, /revisão documental via JEV/i);
  assert.match(execute, /### Write Boundary — fail-closed/);
  assert.match(execute, /direct|delegated/);
  assert.match(execute, /workflow-validator/);
  assert.match(plan, /## Impact Map/);
  assert.match(plan, /## Size Estimate/);
  assert.match(plan, /## Phase Budget and Timing/);
  assert.match(plan, /nunca implemente|Nunca implemente/i);
  assert.match(spec, /## Fail-Closed Clarification Gate/);
  assert.match(spec, /user-instructions\.md/);
  assert.match(validation, /## Validation Plan/);
  assert.match(validation, /## Validation Progress/);
  assert.match(ship, /reviewer independente/i);
  assert.match(ship, /reviewed_sha = head_sha/);
  assert.match(incident, /Authorized scope:/);
  assert.match(prd, /Template de documento padrão/);
  assert.match(prd, /PRDs\/AAAA\/MM/);
  assert.match(prd, /até 4 páginas/);
  assert.match(rfc, /Template de RFC/);
  assert.match(rfc, /Google Docs/);
  assert.match(rfc, /até 4 páginas|até 4/);
  assert.match(jev, /references\/artifact-review\.md/);
  for (const jsonRel of [
    "skills/jev/references/triage.json",
    "skills/jev/references/code-review-checklist.json",
  ]) {
    JSON.parse(fs.readFileSync(path.join(PLUGIN, jsonRel), "utf8"));
  }
});

test("markdown links in skills and references resolve from their files", () => {
  const markdownFiles = walk(SKILLS_DIR).filter((file) => file.endsWith(".md"));
  markdownFiles.push(
    path.join(PLUGIN, "references", "RUNTIME.md"),
    path.join(PLUGIN, "references", "COMPACT_PLAN.md")
  );
  for (const file of markdownFiles) {
    const content = fs.readFileSync(file, "utf8");
    for (const match of content.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = match[1];
      if (
        /^[a-z][a-z0-9+.-]*:/i.test(target) ||
        target.startsWith("#") ||
        target.startsWith("/") ||
        target.startsWith(".agents/")
      ) {
        continue;
      }
      const clean = target.split("#")[0];
      if (!clean || clean.includes("{") || clean.includes("<")) continue;
      const resolved = path.resolve(path.dirname(file), clean);
      assert.ok(fs.existsSync(resolved), `${path.relative(ROOT, file)}: unresolved link ${target}`);
    }
  }
});

test("old Pi-only port artifacts were removed", () => {
  for (const rel of [".memory", "agents", "extensions", "docs", "examples"]) {
    assert.equal(fs.existsSync(path.join(ROOT, rel)), false, `stale path still exists: ${rel}`);
  }
  for (const rel of [
    "references/PI_ADAPTATION.md",
    "references/WORKFLOW_COMMON.md",
    "references/MODEL_POLICY.md",
  ]) {
    assert.equal(fs.existsSync(path.join(PLUGIN, rel)), false, `stale path still exists: ${rel}`);
  }
  assert.equal(
    fs.readdirSync(SKILLS_DIR).some((name) => name.startsWith("batista-")),
    false
  );
});

test("README documents installation, dependencies, extensions and skills", () => {
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  assert.match(readme, /scripts\/install\.sh/);
  assert.match(readme, /scripts\/install\.sh update/);
  assert.match(readme, /pi install/);
  assert.match(readme, /pi -e/);
  assert.match(readme, /## Dependências/);
  assert.match(readme, /## Extensões/);
  assert.match(readme, /plugins\/token-usage/);
  assert.match(readme, /## Skills/);
  assert.match(readme, /OPENROUTER_API_KEY/);
  assert.match(readme, /python3/);
  assert.match(readme, /mkworktree/);
  assert.match(readme, /plugins\/my-feature-workflow\/skills/);
  assert.match(readme, /CODE?DEX|Codex/);
  assert.match(readme, /Claude Code/);
  assert.match(readme, /rtk-hook/);
  for (const skill of EXPECTED) {
    assert.ok(readme.includes(`/skill:${skill}`), `README missing /skill:${skill}`);
  }
});

test("AGENTS.md describes the unified repository and Pi package", () => {
  const agents = fs.readFileSync(path.join(ROOT, "AGENTS.md"), "utf8");
  assert.match(agents, /pi package/i);
  assert.match(agents, /\/skill:/);
  assert.match(agents, /plugins\/my-feature-workflow\/references\/RUNTIME\.md/);
  assert.match(agents, /scripts\/install\.sh/);
  assert.match(agents, /scripts\/validate\.sh/);
  assert.match(agents, /my-feature-workflow/);
  assert.match(agents, /npm test/);
  assert.match(agents, /npm run test:pi/);
  assert.doesNotMatch(agents, /não possui histórico Git local/i);
});
