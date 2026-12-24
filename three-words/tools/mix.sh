#!/bin/bash
cd "$(dirname "$0")/.."; P="uv run --no-project --with numpy --with scipy python tools/mix.py"
[ "$1" = musik ] || $P fx || exit 1
for n in sv en bed; do $P $n & done; wait
