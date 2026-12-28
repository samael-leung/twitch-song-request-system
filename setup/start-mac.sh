#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
source setup/mac-env.sh
mac_require_os
mac_require_node
if [ ! -d node_modules/express ] || [ ! -d node_modules/yauzl ]; then bash setup/install-mac.sh; fi
exec node tools/start-mac.js "$@"
