#!/bin/sh
# SPDX-License-Identifier: MIT OR Apache-2.0
# Writes SEAL: the SHA-256 of every file, so "kayaka check" can tell if one changed. Run it after any edit.
set -eu
cd "$(dirname "$0")/.."
s=sha256sum; command -v shasum >/dev/null 2>&1 && s='shasum -a 256'
find . ! -type d ! -path './.git/*' ! -path ./SEAL ! -name .DS_Store | sed 's#^\./##' | LC_ALL=C sort | while IFS= read -r f; do $s "$f"; done > "${TMPDIR:-/tmp}/seal.$$"
mv "${TMPDIR:-/tmp}/seal.$$" SEAL
