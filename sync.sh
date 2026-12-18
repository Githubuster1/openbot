#!/usr/bin/env bash
# Copies the shared engine/UI/icons into each app. Run after editing anything in shared/ or assets/.
set -e
cd "$(dirname "$0")"
mkdir -p desktop/shared desktop/assets desktop/renderer extension/ui extension/assets ios/web
cp shared/agent-core.js shared/avatars.js shared/engine.js desktop/shared/
cp shared/ui/app.js shared/ui/app.css shared/ui/index.html shared/ui/logo.svg shared/avatars.js shared/agent-core.js shared/engine.js desktop/renderer/
cp assets/icon.ico assets/icon.png desktop/assets/ 2>/dev/null || echo 'icons missing: run assets/make-icons.sh'
for s in 16 32 48 128 256 512; do cp assets/icon-dark-$s.png desktop/assets/icon-$s.png 2>/dev/null || true; done
cp shared/ui/app.js shared/ui/app.css shared/ui/index.html shared/ui/logo.svg shared/avatars.js shared/agent-core.js shared/engine.js extension/ui/
for s in 16 32 48 128; do cp assets/icon-dark-$s.png extension/assets/icon-$s.png 2>/dev/null || true; done
cp shared/ui/app.js shared/ui/app.css shared/ui/index.html shared/ui/logo.svg shared/avatars.js shared/agent-core.js shared/engine.js ios/web/
mkdir -p computer-agent && cp desktop/helpers/pc-helper.ps1 computer-agent/
echo synced
