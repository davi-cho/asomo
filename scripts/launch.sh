#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

runtime=${ASOMO_ELECTRON:-}
if [[ -z $runtime ]]; then
  # The npm package downloads and verifies its own copy on first use.
  runtime=$(command -v electron44 || echo node_modules/electron/dist/electron)
  # Unlike the program itself, this script needs Node.js, which menus may not find.
  [[ -x $runtime ]] || runtime=node_modules/.bin/electron
fi

# Hide two harmless Chromium messages. In its own session, Ctrl+C does not stop the filter first.
exec 2> >(exec setsid grep --line-buffered -v \
  -e 'is not compatible with Vulkan' -e '^\[OpenH264\].*reinitialize' >&2)

# Asomo reports on stderr. The browser that opens the links writes to stdout.
exec "$runtime" . "$@" >/dev/null
