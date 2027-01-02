#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
PY=""
for cand in "$HOME/.local/bin/python3" "/opt/homebrew/bin/python3" "/usr/local/bin/python3" "/usr/bin/python3"; do
  if [ -x "$cand" ]; then
    PY="$cand"
    break
  fi
done
PY="${PY:-python3}"
exec "$PY" -u "$DIR/tutor_bridge.py"
