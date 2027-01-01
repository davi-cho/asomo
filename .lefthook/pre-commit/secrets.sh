#!/usr/bin/env bash
set -euo pipefail

# Scan the index even when a file has unstaged edits.
git diff --cached --no-color --no-ext-diff --no-textconv --unified=0 -- |
  sed -n '/^+++ b\//d; s/^+//p' |
  node_modules/.bin/secretlint --stdinFileName=staged.txt
