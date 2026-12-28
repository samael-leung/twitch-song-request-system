#!/bin/bash
cd "$(dirname "$0")" || exit 1
bash setup/start-mac.sh --en
mac_result=$?
if [ "$mac_result" -ne 0 ] && [ -t 0 ]; then read -r -p "Press Enter to close..."; fi
exit "$mac_result"
