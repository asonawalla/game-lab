#!/bin/bash
# Start the test browsers at the lowest priority, on three cores at most.
cd "$(dirname "$0")/.."
KT_PORT=4790 KT_BUSY=2 setsid nohup nice -n 19 taskset -c 5-7 node tools/ktd.mjs > "$1/ktd.log" 2>&1 &
KT_PORT=4791 KT_BUSY=1 KT_WEBKIT="$1/wk.sh" PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 setsid nohup nice -n 19 taskset -c 5-7 node tools/ktd.mjs > "$1/ktd-wk.log" 2>&1 &
