#!/usr/bin/env bash
set -euo pipefail

CONFIG_FILE="${1:-channels.config.json}"
VIDEO_FILE="${2:-}"
MODE="${3:-broadcast}"
DRY_RUN="${DRY_RUN:-false}"

EXTRA_FLAG=""
if [[ "$DRY_RUN" == "true" ]]; then
  EXTRA_FLAG="--dry-run"
fi

echo "==> Running StageDesk Multi-Channel Publisher"
echo "    Config: $CONFIG_FILE | Mode: $MODE | Dry Run: $DRY_RUN"

if [[ "$MODE" == "upload" && -n "$VIDEO_FILE" ]]; then
  node scripts/publish-youtube.mjs --config "$CONFIG_FILE" --all --mode upload --video "$VIDEO_FILE" $EXTRA_FLAG
else
  node scripts/publish-youtube.mjs --config "$CONFIG_FILE" --all --mode broadcast $EXTRA_FLAG
fi

node scripts/publish-linkedin-events.mjs --config "$CONFIG_FILE" --all $EXTRA_FLAG

echo "==> Done."
