#!/usr/bin/env bash
# Open the AR app on a phone: production build + HTTPS tunnel (the camera needs HTTPS).
#   npm run phone          then open the printed https://….trycloudflare.com URL on the phone
# Uses cloudflared from PATH, ./.tools/, or ../eduminds-integration/.tools/ (download it once:
#   https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64).
# The tunnel is public and the app has no login: stop it with Ctrl-C when you are done.
set -euo pipefail
cd "$(dirname "$0")/.."
CF=""
for c in "$(command -v cloudflared || true)" .tools/cloudflared ../eduminds-integration/.tools/cloudflared; do
  if [ -n "$c" ] && [ -x "$c" ]; then CF="$c"; break; fi
done
[ -n "$CF" ] || { echo "cloudflared not found; see the header of this script" >&2; exit 1; }
PORT="${PORT:-5181}"
npm run build --silent
node ./node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port "$PORT" --strictPort >/dev/null 2>&1 &
SERVER=$!
LOG=$(mktemp)
"$CF" tunnel --no-autoupdate --url "http://127.0.0.1:$PORT" >"$LOG" 2>&1 &
TUNNEL=$!
trap 'kill "$SERVER" "$TUNNEL" 2>/dev/null; rm -f "$LOG"' EXIT INT TERM
URL=""
for _ in $(seq 1 60); do
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | head -1 || true)
  [ -n "$URL" ] && break
  sleep 1
done
[ -n "$URL" ] || { echo "tunnel did not come up:" >&2; cat "$LOG" >&2; exit 1; }
echo "Phone URL: $URL   (public, no login: Ctrl-C to stop)"
wait "$TUNNEL"
