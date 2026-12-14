#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
PI_BIN="${PI_BIN:-pi}"

usage() {
  cat <<'EOF'
Uso: ./scripts/install.sh [comando] [opções] [-- <args extras>]

Facilita instalar, atualizar, listar e remover este pi package local.

Comandos:
  install      Instala/reconcilia o pacote nas configurações do Pi (padrão)
  update       Reconcilia a configuração do pacote local e indica recarregar o Pi
  status       Lista os pacotes configurados no Pi (alias: list)
  remove       Remove o pacote das configurações do Pi (alias: uninstall)
  try          Abre o Pi com -e <pacote>, sem instalar (args extras após --)
  help         Mostra esta ajuda

Opções:
  -l, --local   Usa .pi/settings.json do diretório atual (com --approve)
  -g, --global  Usa ~/.pi/agent/settings.json (padrão)
  -h, --help    Mostra esta ajuda

Ambiente:
  PI_BIN        Binário do CLI Pi (padrão: pi)

Exemplos:
  ./scripts/install.sh
  ./scripts/install.sh --local
  ./scripts/install.sh update
  ./scripts/install.sh update --local
  ./scripts/install.sh status
  ./scripts/install.sh remove --local
  ./scripts/install.sh try -- -p "Liste as skills disponíveis"
EOF
}

COMMAND="install"
COMMAND_SET=0
LOCAL=0
EXTRA=()

while [ "$#" -gt 0 ]; do
  case "$1" in
    -h|--help)
      usage
      exit 0
      ;;
    -l|--local)
      LOCAL=1
      ;;
    -g|--global)
      LOCAL=0
      ;;
    install|update|status|list|remove|uninstall|try|help)
      if [ "$COMMAND_SET" -eq 1 ]; then
        echo "erro: comando duplicado: $1" >&2
        exit 2
      fi
      COMMAND="$1"
      COMMAND_SET=1
      ;;
    --)
      shift
      EXTRA=("$@")
      break
      ;;
    -*)
      echo "erro: opção desconhecida: $1" >&2
      usage >&2
      exit 2
      ;;
    *)
      echo "erro: argumento inesperado: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done

case "$COMMAND" in
  list) COMMAND="status" ;;
  uninstall) COMMAND="remove" ;;
  help)
    usage
    exit 0
    ;;
esac

if [ "${#EXTRA[@]}" -gt 0 ] && [ "$COMMAND" != "try" ]; then
  echo "erro: argumentos extras após -- só são aceitos em 'try'." >&2
  exit 2
fi

if ! command -v "$PI_BIN" >/dev/null 2>&1; then
  echo "erro: comando '$PI_BIN' não encontrado no PATH." >&2
  echo "Instale o CLI do Pi ou defina PI_BIN com o caminho do binário." >&2
  exit 127
fi

SCOPE_ARGS=()
APPROVE_ARGS=()
if [ "$LOCAL" -eq 1 ]; then
  SCOPE_ARGS=(-l --approve)
  APPROVE_ARGS=(--approve)
fi

reload_hint() {
  local scope_label
  if [ "$LOCAL" -eq 1 ]; then
    scope_label="projeto atual ($PWD/.pi/settings.json)"
  else
    scope_label="usuário (~/.pi/agent/settings.json)"
  fi
  echo "Escopo: $scope_label"
  echo "Source local: $ROOT (o Pi lê os arquivos direto do disco, sem cópia)."
  echo "Se o Pi já estiver aberto, rode /reload na sessão ou reinicie o Pi."
}

case "$COMMAND" in
  install)
    "$PI_BIN" install "$ROOT" ${SCOPE_ARGS[@]+"${SCOPE_ARGS[@]}"}
    reload_hint
    ;;
  update)
    echo "Reconciliando a configuração do pacote local..."
    "$PI_BIN" install "$ROOT" ${SCOPE_ARGS[@]+"${SCOPE_ARGS[@]}"}
    echo "Atualização reconciliada (source local não é copiado pelo Pi)."
    reload_hint
    ;;
  status)
    "$PI_BIN" list ${APPROVE_ARGS[@]+"${APPROVE_ARGS[@]}"}
    ;;
  remove)
    "$PI_BIN" remove "$ROOT" ${SCOPE_ARGS[@]+"${SCOPE_ARGS[@]}"}
    ;;
  try)
    exec "$PI_BIN" -e "$ROOT" ${EXTRA[@]+"${EXTRA[@]}"}
    ;;
esac
