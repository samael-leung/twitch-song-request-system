#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
source setup/mac-env.sh
mac_require_os
mac_require_node
exec node tools/update-mac.js
