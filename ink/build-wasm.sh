#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$DIR/astral-kernels.c"
OUT="$DIR/astral-kernels.wasm"

clang \
  --target=wasm32 \
  -O3 \
  -msimd128 \
  -mbulk-memory \
  -mnontrapping-fptoint \
  -msign-ext \
  -fno-builtin \
  -ffp-contract=off \
  -fvisibility=hidden \
  -nostdlib \
  -Wl,--no-entry \
  -Wl,--export-dynamic \
  -Wl,--initial-memory=262144 \
  -Wl,--strip-all \
  -Wl,--lto-O3 \
  "$SRC" \
  -o "$OUT"

ls -lh "$OUT"
