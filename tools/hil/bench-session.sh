#!/bin/sh
# Prepare the tmux session "bench" for the owner (AGENTS.md rule 8).
# It only creates the session and its windows. The owner attaches and types.
# Every window is bash, whatever the login shell is, with the variables that BENCH-2.1.md uses.
# Usage: bench-session.sh [--print]   (--print shows the tmux commands, runs nothing)
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
REPO=${REPO:-$(cd "$HERE/../.." && pwd)}
TMP=${HOME}/.cache/zplc-tmp

run() {
  if [ "${PRINT:-0}" = 1 ]; then echo "$*"; else "$@"; fi
}

# window <how tmux makes it> <name>
window() {
  # shellcheck disable=SC2086 # the first argument is a tmux command with its options
  run tmux $1 -n "$2" -c "$REPO" -e "TMPDIR=$TMP" -e "REPO=$REPO" -e "BENCH=$TMP/bench" \
    -e "EV=specs/012-zplc-2-1-plant-simulation/evidence" bash --rcfile "$HERE/bench.bashrc" -i
}

[ "${1:-}" = "--print" ] && PRINT=1

if [ "${PRINT:-0}" != 1 ] && tmux has-session -t bench 2>/dev/null; then
  echo "There is a session already, with the checkout it was made for. To make a new one: tmux kill-session -t bench"
  echo "tmux attach -t bench"
  exit 0
fi

[ "${PRINT:-0}" = 1 ] || mkdir -p "$TMP/bench"
window "new-session -d -s bench" esp32s3
window "new-window -t bench" pico
window "new-window -t bench" zplc
window "new-window -t bench" record
[ "${PRINT:-0}" = 1 ] || echo "tmux attach -t bench"
