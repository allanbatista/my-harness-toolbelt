#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PLUGIN="$ROOT/plugins/my-feature-workflow"

log_section() {
  local label="$1"
  shift
  echo ""
  echo "=== $label ==="
  if [ -n "${SCRATCH:-}" ]; then
    mkdir -p "$SCRATCH"
    echo "=== $label ===" >>"$SCRATCH/${2:-validate}.log"
  fi
}

log_line() {
  echo "$1"
  if [ -n "${SCRATCH:-}" ]; then
    echo "$1" >>"$SCRATCH/${2:-validate}.log"
  fi
}

EXPECTED_SKILLS=(
  arch
  ci-cd
  compact-instructions
  execute
  incident
  jev
  manager
  manager-repetitive-work
  manifest
  meeting-minutes
  optimize-e2e
  organize-agents
  plan
  prd
  rfc
  ship-pr-to-deploy
  spec
  stakeholder-doc
  ux
  validation
  worktree
)

log_section "Structure check" structure-check
node - "$ROOT" <<'NODE' | while IFS= read -r line; do log_line "$line" structure-check; done
const fs = require("fs");
const path = require("path");
const root = process.argv[2];
const pluginDir = path.join(root, "plugins", "my-feature-workflow");
const expectedSkills = [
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
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
if (pkg.name !== "my-harness-toolbelt") throw new Error(`unexpected package name: ${pkg.name}`);
if (!pkg.keywords?.includes("pi-package")) throw new Error("missing pi-package keyword");
if (!Array.isArray(pkg.pi?.skills) || pkg.pi.skills.length !== 1
  || pkg.pi.skills[0] !== "./plugins/my-feature-workflow/skills") {
  throw new Error("unexpected pi.skills manifest");
}
if (!Array.isArray(pkg.pi?.extensions) || pkg.pi.extensions.length !== 1
  || pkg.pi.extensions[0] !== "./plugins/token-usage/extensions/token-usage.js") {
  throw new Error("unexpected pi.extensions manifest");
}
if (pkg.pi.subagents || pkg.omp) throw new Error("stale Pi-only manifest fields present");
for (const dir of [".codex-plugin", ".claude-plugin"]) {
  const manifest = JSON.parse(fs.readFileSync(path.join(pluginDir, dir, "plugin.json"), "utf8"));
  if (manifest.name !== "my-feature-workflow") throw new Error(`${dir}/plugin.json: unexpected name`);
  if (dir === ".codex-plugin" && manifest.skills !== "./skills/") throw new Error("unexpected Codex skills path");
}
for (const rel of [
  "references/RUNTIME.md",
  "references/COMPACT_PLAN.md",
  "skills/jev/scripts/jev.py",
  "skills/jev/scripts/review_code.py",
  "skills/jev/scripts/review_code_ts.cjs",
  "skills/worktree/scripts/wt.sh",
]) {
  if (!fs.existsSync(path.join(pluginDir, rel))) throw new Error(`missing required file: plugins/my-feature-workflow/${rel}`);
}
if (!fs.existsSync(path.join(root, "scripts/install.sh"))) throw new Error("missing required file: scripts/install.sh");
if (!(fs.statSync(path.join(root, "scripts/install.sh")).mode & 0o111)) {
  throw new Error("scripts/install.sh must be executable");
}
if (fs.existsSync(path.join(root, ".memory"))) {
  throw new Error("stale .memory directory present");
}
for (const rel of ["skills", "references"]) {
  if (fs.existsSync(path.join(root, rel))) throw new Error(`duplicate legacy root directory present: ${rel}`);
}
function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (entry.name === "SKILL.md") acc.push(full);
  }
  return acc;
}
const skillFiles = walk(root);
const expectedPaths = new Set([
  ...expectedSkills.map((skill) => path.join(pluginDir, "skills", skill, "SKILL.md")),
  path.join(root, "plugins", "acelerato", "skills", "acelerato", "SKILL.md"),
  path.join(root, "plugins", "acelerato", "skills", "acelerato-quebra-tarefas", "SKILL.md"),
]);
if (skillFiles.length !== expectedPaths.size) {
  throw new Error(`expected ${expectedPaths.size} SKILL.md files in repo, found ${skillFiles.length}: ${skillFiles.join(", ")}`);
}
for (const file of skillFiles) {
  if (!expectedPaths.has(file)) throw new Error(`duplicate or misplaced SKILL.md: ${file}`);
}
console.log("package.json OK:", pkg.name, pkg.version);
NODE

SKILLS_DIR="$PLUGIN/skills"
found=()
for dir in "$SKILLS_DIR"/*/; do
  [ -d "$dir" ] || continue
  name="$(basename "$dir")"
  found+=("$name")
  skill_file="$dir/SKILL.md"
  if [ ! -f "$skill_file" ]; then
    log_line "FAIL: missing SKILL.md in $name" structure-check
    exit 1
  fi
  if ! grep -q '^name:' "$skill_file" || ! grep -q '^description:' "$skill_file"; then
    log_line "FAIL: frontmatter missing name/description in $name" structure-check
    exit 1
  fi
  if ! grep -q "^name: $name$" "$skill_file"; then
    log_line "FAIL: frontmatter name differs from directory in $name" structure-check
    exit 1
  fi
  if [ ! -f "$dir/agents/openai.yaml" ]; then
    log_line "FAIL: missing agents/openai.yaml in $name" structure-check
    exit 1
  fi
  log_line "OK: $name" structure-check
done

IFS=$'\n' sorted_found=($(printf '%s\n' "${found[@]}" | sort))
IFS=$'\n' sorted_expected=($(printf '%s\n' "${EXPECTED_SKILLS[@]}" | sort))
if [ "${#found[@]}" -ne "${#EXPECTED_SKILLS[@]}" ]; then
  log_line "FAIL: expected ${#EXPECTED_SKILLS[@]} skills, found ${#found[@]}: ${found[*]}" structure-check
  exit 1
fi
for i in "${!sorted_expected[@]}"; do
  if [ "${sorted_expected[$i]}" != "${sorted_found[$i]}" ]; then
    log_line "FAIL: skill mismatch expected=${sorted_expected[*]} found=${sorted_found[*]}" structure-check
    exit 1
  fi
done
log_line "All ${#EXPECTED_SKILLS[@]} skills present with valid frontmatter and Codex metadata" structure-check

log_section "skills-ref validate" skills-validate
for skill in "${EXPECTED_SKILLS[@]}"; do
  log_line "--- $skill ---" skills-validate
  (cd "$ROOT" && npx --yes skills-ref validate "./plugins/my-feature-workflow/skills/$skill") 2>&1 | while IFS= read -r line; do
    log_line "$line" skills-validate
  done
done
for skill in acelerato acelerato-quebra-tarefas; do
  log_line "--- $skill ---" skills-validate
  (cd "$ROOT" && npx --yes skills-ref validate "./plugins/acelerato/skills/$skill") 2>&1 | while IFS= read -r line; do
    log_line "$line" skills-validate
  done
done

log_section "Stale Pi-port residue check" stale-residue
if command -v rg >/dev/null 2>&1; then
  if rg -n 'batista-|PI_ADAPTATION|WORKFLOW_COMMON|MODEL_POLICY|@tintinweb|discord_message\.py|websearch\.py' \
    --glob '!**/__pycache__/**' --glob '!*.pyc' \
    "$PLUGIN/skills" "$PLUGIN/references" "$PLUGIN/.codex-plugin" "$PLUGIN/.claude-plugin" "$ROOT/package.json" 2>/dev/null; then
    log_line "FAIL: stale Pi-port residue found" stale-residue
    exit 1
  fi
else
  if grep -r -E 'batista-|PI_ADAPTATION|WORKFLOW_COMMON|MODEL_POLICY|@tintinweb|discord_message\.py|websearch\.py' \
    --exclude-dir='__pycache__' --exclude='*.pyc' \
    "$PLUGIN/skills" "$PLUGIN/references" "$PLUGIN/.codex-plugin" "$PLUGIN/.claude-plugin" "$ROOT/package.json" 2>/dev/null; then
    log_line "FAIL: stale Pi-port residue found" stale-residue
    exit 1
  fi
fi
log_line "No stale Pi-port residue in shipped plugin artifacts" stale-residue

log_section "Docs evidence" docs-evidence
for needle in 'pi package' '/skill:' 'pi install' 'scripts/install.sh' 'plugins/my-feature-workflow/references/RUNTIME.md'; do
  if ! grep -qF -- "$needle" "$ROOT/AGENTS.md"; then
    log_line "FAIL: AGENTS.md missing required evidence: $needle" docs-evidence
    exit 1
  fi
done
for needle in 'scripts/install.sh' 'pi install' 'pi -e' '## Dependências' '## Extensões' 'plugins/token-usage' '## Skills' 'plugins/my-feature-workflow/skills'; do
  if ! grep -qF -- "$needle" "$ROOT/README.md"; then
    log_line "FAIL: README.md missing required section/fact: $needle" docs-evidence
    exit 1
  fi
done
for skill in "${EXPECTED_SKILLS[@]}"; do
  if ! grep -qF -- "/skill:$skill" "$ROOT/README.md"; then
    log_line "FAIL: README.md missing /skill:$skill" docs-evidence
    exit 1
  fi
done
grep -n -E 'pi package|/skill:|pi install|pi -e|RUNTIME\.md' "$ROOT/AGENTS.md" | while IFS= read -r line; do
  log_line "$line" docs-evidence
done

echo ""
echo "Validation complete."
if [ -n "${SCRATCH:-}" ]; then
  echo "Logs also written under $SCRATCH"
fi
