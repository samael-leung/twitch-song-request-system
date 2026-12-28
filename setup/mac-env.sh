#!/bin/bash
# Finder gives shell commands a small PATH; use native Homebrew locations explicitly.
export PATH="/opt/homebrew/opt/node@24/bin:/usr/local/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
mac_require_os() {
  if [ "$(uname -s)" != Darwin ]; then echo 'This command requires macOS.' >&2; return 1; fi
  if [ "$(/usr/sbin/sysctl -in sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then
    echo 'Use a native Terminal and native arm64 Node.js on Apple Silicon.' >&2; return 1
  fi
}
mac_require_node() {
  command -v node >/dev/null || { echo 'Install native Node.js 24 LTS: https://nodejs.org/' >&2; return 1; }
  node -e 'const os=require("os");if(process.platform!=="darwin"||!["arm64","x64"].includes(process.arch))process.exit(1)' || return 1
  local mac_hw_arm
  mac_hw_arm=$(/usr/sbin/sysctl -n hw.optional.arm64 2>/dev/null || echo 0)
  if [ "$mac_hw_arm" = 1 ] && [ "$(node -p process.arch)" != arm64 ]; then
    echo 'Install native arm64 Node.js; the current Node.js uses Intel/Rosetta.' >&2; return 1
  fi
  local mac_node_status
  mac_node_status=$(node server/node-check.js)
  if [ "$mac_node_status" != ok ]; then echo "Node.js needs an update: $mac_node_status" >&2; return 1; fi
}
