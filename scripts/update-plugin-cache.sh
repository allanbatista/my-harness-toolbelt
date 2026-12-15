#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLUGIN="${1:-my-feature-workflow}"
MARKETPLACE="${2:-my-harness-toolbelt}"

python3 - "$ROOT" "$PLUGIN" "$MARKETPLACE" <<'PY'
import fcntl
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

root = Path(sys.argv[1]).resolve()
plugin, marketplace = sys.argv[2:]
if not all(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", value) for value in (plugin, marketplace)):
    raise SystemExit("Plugin ou marketplace inválido.")
source = root / "plugins" / plugin
manifest_path = source / ".codex-plugin" / "plugin.json"
claude_manifest_path = source / ".claude-plugin" / "plugin.json"
catalog = json.loads((root / ".agents/plugins/marketplace.json").read_text(encoding="utf-8"))
entry = next((item for item in catalog["plugins"] if item["name"] == plugin), None)
if catalog["name"] != marketplace or entry is None:
    raise SystemExit("Plugin ou marketplace não corresponde ao catálogo local.")
location = entry["source"]
if isinstance(location, dict):
    if location.get("source") != "local":
        raise SystemExit("O script exige uma fonte local.")
    location = location["path"]
if (root / location).resolve() != source.resolve():
    raise SystemExit("A fonte do catálogo não corresponde ao plugin solicitado.")
claude_catalog_path = root / ".claude-plugin/marketplace.json"
claude_catalog = json.loads(claude_catalog_path.read_text(encoding="utf-8")) if claude_catalog_path.exists() else {"plugins": []}
claude_entry = next((item for item in claude_catalog.get("plugins", []) if item.get("name") == plugin), None)
if claude_entry is not None:
    if claude_catalog.get("name") != marketplace:
        raise SystemExit("O catálogo do Claude Code usa outro nome de marketplace.")
    if not isinstance(claude_entry.get("source"), str) or (root / claude_entry["source"]).resolve() != source.resolve():
        raise SystemExit("A fonte do catálogo do Claude Code não corresponde ao plugin solicitado.")
    if not claude_manifest_path.exists():
        raise SystemExit(f"Manifesto do Claude Code ausente: {claude_manifest_path.relative_to(root)}")
for cli in ("codex", "claude") if claude_entry is not None else ("codex",):
    if shutil.which(cli) is None:
        raise SystemExit(f"CLI {cli} não encontrado no PATH.")

selector = f"{plugin}@{marketplace}"
codex_home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex").resolve()
claude_home = Path(os.environ.get("CLAUDE_CONFIG_DIR") or Path.home() / ".claude").resolve()
lock_dir = codex_home / "plugins"
lock_dir.mkdir(parents=True, exist_ok=True)


def run_cli(cli, *args, last_line=False):
    try:
        result = subprocess.run([cli, *args, "--json"], cwd=root, text=True, capture_output=True, timeout=60)
    except subprocess.TimeoutExpired as error:
        raise RuntimeError(f"{cli} {' '.join(args)} excedeu 60 segundos.") from error
    if result.stderr:
        print(result.stderr.rstrip(), file=sys.stderr)
    if result.returncode:
        raise RuntimeError(f"{cli} {' '.join(args)}: {result.stdout.strip()} (exit {result.returncode})")
    output = result.stdout.strip()
    return json.loads(output.splitlines()[-1] if last_line and output else output)


def command(*args):
    response = run_cli("codex", *args)
    if not isinstance(response, dict):
        raise RuntimeError("Resposta JSON inválida do Codex.")
    return response


def claude_list(*args):
    response = run_cli("claude", *args)
    if not isinstance(response, list) or not all(isinstance(item, dict) for item in response):
        raise RuntimeError(f"Lista inválida em claude {' '.join(args)}.")
    return response


def claude(*args):
    # Comandos de ação do Claude Code publicam o resultado JSON na última linha.
    output = run_cli("claude", *args, last_line=True)
    if not isinstance(output, dict) or output.get("outcome") != "ok":
        raise RuntimeError(f"claude {' '.join(args)} não confirmou sucesso: {output}")
    return output


def register_marketplace():
    listing = command("plugin", "marketplace", "list")
    current = next((item for item in records(listing, "marketplaces") if item.get("name") == marketplace), None)
    if current is not None and Path(current.get("root") or "").resolve() != root:
        print("Corrigindo o registro do marketplace para usar a fonte local.", flush=True)
        command("plugin", "marketplace", "remove", marketplace)
    registered = command("plugin", "marketplace", "add", str(root))
    if registered.get("marketplaceName") != marketplace or Path(registered.get("installedRoot") or "").resolve() != root:
        raise RuntimeError("O marketplace não foi registrado no diretório esperado.")


def records(response, key):
    items = response.get(key)
    if not isinstance(items, list) or not all(isinstance(item, dict) for item in items):
        raise RuntimeError(f"Lista {key} inválida na resposta do Codex.")
    return items


def files(directory):
    result = {}
    for path in sorted(directory.rglob("*")):
        relative = path.relative_to(directory)
        if any(part in {".git", "__pycache__"} for part in relative.parts):
            continue
        if path.is_file() and path.suffix not in {".pyc", ".pyo"}:
            result[str(relative)] = (path.read_bytes(), path.stat().st_mode & 0o111)
    return result


def write_version(path, runtime, base, stamp):
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(manifest, dict) or manifest.get("name") != plugin:
        raise RuntimeError(f"Nome inválido: {path}")
    manifest["version"] = f"{base}+{runtime}.{stamp}"
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Cachebuster atualizado ({runtime}): {manifest['version']}", flush=True)
    return manifest


def install():
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    version = manifest.get("version")
    if manifest.get("name") != plugin or not isinstance(version, str) or not version.strip():
        raise RuntimeError(f"Nome ou versão inválidos: {manifest_path}")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S%f")
    base = version.split("+", 1)[0]
    # O Claude Code só recopia o cache quando a versão do manifesto muda.
    if claude_entry is not None:
        write_version(claude_manifest_path, "claude", base, stamp)
    manifest = write_version(manifest_path, "codex", base, stamp)
    expected = files(source)
    installed = command("plugin", "add", selector)
    if installed.get("pluginId") != selector or installed.get("version") != manifest["version"]:
        raise RuntimeError("O Codex retornou outro plugin ou uma versão desatualizada.")
    installed_path = installed.get("installedPath")
    if not isinstance(installed_path, str) or not Path(installed_path).is_absolute():
        raise RuntimeError("O Codex não informou um caminho absoluto de instalação.")
    cache = Path(installed_path).resolve()
    if not cache.is_relative_to(codex_home / "plugins/cache") or cache == source.resolve():
        raise RuntimeError(f"Caminho de instalação inesperado: {cache}")
    listing = command("plugin", "list", "--marketplace", marketplace)
    status = next((item for item in records(listing, "installed") if item.get("pluginId") == selector), {})
    if status.get("installed") is not True or status.get("enabled") is not True or status.get("version") != manifest["version"]:
        raise RuntimeError("O plugin não está instalado e habilitado na versão esperada.")
    origin = status.get("source")
    if not isinstance(origin, dict) or origin.get("source") != "local" or not isinstance(origin.get("path"), str) or Path(origin["path"]).resolve() != source.resolve():
        raise RuntimeError("O Codex está usando outra fonte para este plugin.")
    actual = files(cache)
    differences = [name for name in sorted(expected.keys() | actual.keys()) if expected.get(name) != actual.get(name)]
    if differences:
        raise RuntimeError("Arquivos ausentes, extras ou divergentes: " + ", ".join(differences))
    if files(source) != expected:
        raise RuntimeError("A fonte mudou durante a instalação; é necessário repetir a cópia.")
    print(f"Atualização comprovada (Codex): {selector}, versão {manifest['version']}; {len(expected)} arquivos idênticos.")
    print(f"Cache instalado: {cache}")


def register_claude_marketplace():
    current = next((item for item in claude_list("plugin", "marketplace", "list") if item.get("name") == marketplace), None)
    if current is not None and Path(current.get("path") or "").resolve() != root:
        print("Corrigindo o registro do marketplace no Claude Code para usar a fonte local.", flush=True)
        claude("plugin", "marketplace", "remove", marketplace)
        current = None
    if current is None:
        if claude("plugin", "marketplace", "add", str(root)).get("marketplace") != marketplace:
            raise RuntimeError("O Claude Code registrou outro marketplace.")
    claude("plugin", "marketplace", "update", marketplace)


def claude_status():
    return next((item for item in claude_list("plugin", "list") if item.get("id") == selector), None)


def install_claude():
    version = json.loads(claude_manifest_path.read_text(encoding="utf-8")).get("version")
    expected = files(source)
    claude("plugin", "install" if claude_status() is None else "update", selector)
    status = claude_status() or {}
    if status.get("version") != version or status.get("enabled") is not True:
        raise RuntimeError(f"O plugin não está instalado e habilitado na versão esperada no Claude Code: {status.get('version')}")
    if Path(status.get("readFromFolder") or "").resolve() != source.resolve():
        raise RuntimeError("O Claude Code está usando outra fonte para este plugin.")
    cache = Path(status.get("installPath") or "").resolve()
    if not cache.is_relative_to(claude_home / "plugins/cache") or cache == source.resolve():
        raise RuntimeError(f"Caminho de instalação inesperado no Claude Code: {cache}")
    actual = files(cache)
    differences = [name for name in sorted(expected.keys() | actual.keys()) if expected.get(name) != actual.get(name)]
    if differences:
        raise RuntimeError("Arquivos ausentes, extras ou divergentes no Claude Code: " + ", ".join(differences))
    if files(source) != expected:
        raise RuntimeError("A fonte mudou durante a instalação no Claude Code; é necessário repetir a cópia.")
    print(f"Atualização comprovada (Claude Code): {selector}, versão {version}; {len(expected)} arquivos idênticos.")
    print(f"Cache instalado: {cache}")


def update_claude():
    try:
        register_claude_marketplace()
        install_claude()
    except (RuntimeError, ValueError, KeyError, OSError) as error:
        print(f"Atualização não comprovada no Claude Code: {error}", file=sys.stderr, flush=True)
        print("Tentando recuperar a instalação do plugin no Claude Code...", file=sys.stderr, flush=True)
        try:
            register_claude_marketplace()
            if claude_status() is not None:
                try:
                    claude("plugin", "uninstall", selector)
                except (RuntimeError, ValueError, KeyError, OSError) as removal_error:
                    print(f"Não foi possível limpar a instalação no Claude Code: {removal_error}", file=sys.stderr)
            install_claude()
        except (RuntimeError, ValueError, KeyError, OSError) as recovery_error:
            raise SystemExit(f"Recuperação falhou no Claude Code; atualização não confirmada: {recovery_error}")


with (lock_dir / f".update-{marketplace}.lock").open("a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    missing_manifest = not manifest_path.exists()
    try:
        if missing_manifest:
            relative_manifest = manifest_path.relative_to(root).as_posix()
            restored = subprocess.run(
                ["git", "show", f"HEAD:{relative_manifest}"],
                cwd=root, text=True, capture_output=True, timeout=10,
            )
            if restored.returncode:
                raise SystemExit(f"Manifesto ausente: {relative_manifest}. Restaure e versione esse arquivo no Git antes de atualizar o cache.")
            initial_manifest = json.loads(restored.stdout)
        else:
            initial_manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        raise SystemExit(f"Não foi possível ler ou restaurar o manifesto: {error}")
    if not isinstance(initial_manifest, dict):
        raise SystemExit(f"Manifesto inválido: {manifest_path}")
    initial_version = initial_manifest.get("version")
    if initial_manifest.get("name") != plugin or not isinstance(initial_version, str) or not initial_version.strip():
        raise SystemExit(f"Nome ou versão inválidos: {manifest_path}")
    if missing_manifest:
        try:
            manifest_path.parent.mkdir(parents=True, exist_ok=True)
            with manifest_path.open("x", encoding="utf-8") as file:
                file.write(restored.stdout)
        except OSError as error:
            raise SystemExit(f"Não foi possível restaurar o manifesto: {error}")
        print(f"Manifesto restaurado do Git: {relative_manifest}", flush=True)
    try:
        register_marketplace()
        install()
    except (RuntimeError, ValueError, KeyError, OSError) as error:
        print(f"Atualização não comprovada: {error}", file=sys.stderr, flush=True)
        print("Tentando recuperar a instalação do plugin solicitado...", file=sys.stderr, flush=True)
        try:
            register_marketplace()
            try:
                command("plugin", "remove", selector)
            except (RuntimeError, ValueError, KeyError, OSError) as removal_error:
                print(f"Não foi possível limpar a instalação: {removal_error}", file=sys.stderr)
            install()
        except (RuntimeError, ValueError, KeyError, OSError) as recovery_error:
            raise SystemExit(f"Recuperação falhou; atualização não confirmada: {recovery_error}")
    if claude_entry is None:
        print(f"{plugin} não consta em .claude-plugin/marketplace.json; atualização no Claude Code não aplicável.")
    else:
        update_claude()
PY

echo "Inicie uma nova sessão do Codex e do Claude Code; no aplicativo desktop, reinicie o app para carregar as skills atualizadas."
