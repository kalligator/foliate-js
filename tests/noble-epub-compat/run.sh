#!/usr/bin/env bash
# Run from any directory; temporary native WebKit profile only.
set -euo pipefail
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
source_dir=${1:-"$(cd "$here/../.." && pwd)"}
work=$(mktemp -d)
server=
trap 'if [[ -n "$server" ]]; then kill "$server" 2>/dev/null || true; fi; rm -rf "$work"' EXIT
cp -a "$source_dir" "$work/site"
rm -f "$work/site/.git"
/usr/bin/python3 "$here/fixture.py" "$work/site"
cp "$here/probe.js" "$work/site/"
printf '%s\n' '<!doctype html><meta charset="utf-8"><script type="module" src="./probe.js"></script>' > "$work/site/test-probe.html"
/usr/bin/python3 "$here/server.py" "$work/site" > "$work/port" 2> "$work/server.log" &
server=$!
for _ in $(seq 1 50); do
    [[ -s "$work/port" ]] && break
    sleep .1
done
mkdir -m 700 "$work/home" "$work/runtime"
HOME="$work/home" XDG_RUNTIME_DIR="$work/runtime" NO_AT_BRIDGE=1 xvfb-run -a dbus-run-session -- gjs -m "$here/runner.js" "http://127.0.0.1:$(cat "$work/port")/test-probe.html" > "$work/probe.log" 2>&1
cat "$work/probe.log"
grep -q 'RESULTS 6/6' "$work/probe.log"
