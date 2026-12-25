# shellcheck shell=bash
# The shell of the windows that bench-session.sh opens: bash, in the checkout under test, with the environment of the
# firmware. It writes nothing to disk and runs no command of the bench.
[ -f ~/.bashrc ] && . ~/.bashrc
cd "$REPO" || return
. tools/firmware-test/env.sh
PS1='bench:\W\$ '
