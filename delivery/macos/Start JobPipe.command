#!/bin/sh
cd -- "$(dirname -- "$0")" || exit 1
export PIPELINE_DIR="$PWD"
export PATH="$PWD/runtime:$PATH"
"$PWD/runtime/node" scripts/jobpipe.ts launch --open
rc=$?
if [ "$rc" -ne 0 ]; then printf "Press Enter to close..."; read -r _; fi
exit "$rc"
