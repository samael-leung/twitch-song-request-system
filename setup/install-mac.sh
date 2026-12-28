#!/bin/bash
set -euo pipefail
mac_app_root=$(cd "$(dirname "$0")/.." && pwd)
cd "$mac_app_root"
source setup/mac-env.sh
mac_require_os
if ! command -v node >/dev/null || [ "$(node server/node-check.js 2>/dev/null || true)" != ok ]; then
  if command -v brew >/dev/null; then brew install node@24; else
    echo 'Install Node.js 24 LTS from https://nodejs.org/ and run Install-Mac again.' >&2; exit 1
  fi
fi
mac_require_node
if ! command -v ffmpeg >/dev/null; then
  if command -v brew >/dev/null; then brew install ffmpeg; else
    echo 'Install ffmpeg (for Clip loudness and audio conversion), then run Install-Mac again. Homebrew: https://brew.sh/' >&2; exit 1
  fi
fi
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
node -e 'for(const m of ["express","ws","googleapis","axios","dotenv","@anthropic-ai/sdk","yauzl"])require(m)'
if [ ! -f .env ]; then cp .env.example .env; chmod 600 .env; fi
mkdir -p logs alert-media
echo 'Installation complete. Run Start-Mac.command. Setup opens in your normal browser.'
