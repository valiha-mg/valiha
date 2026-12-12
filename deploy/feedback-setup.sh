#!/usr/bin/env bash
# One-time setup of the feedback endpoint on the VPS (docs/DEPLOYMENT.md, "Feedback endpoint").
# Run as the owner, from the folder that holds n8n-feedback.json, npm-apply.py and the .conf files:
#     bash feedback-setup.sh
# It can run again: it keeps the key and the rate limit zone. The workflow has a fixed id, so the
# import replaces it (select the credential and activate it again after that).
set -euo pipefail
cd "$(dirname "$0")"

KEY_FILE="$HOME/.valiha-feedback.key"
TOP=/data/nginx/custom/http_top.conf
TMP=/tmp/valiha-feedback.json

# Secret header that NPM adds and n8n checks. umask 077: mode 600 from the start.
if [ ! -s "$KEY_FILE" ]; then
  (umask 077 && openssl rand -hex 32 > "$KEY_FILE")
  echo "Created $KEY_FILE"
fi
KEY=$(tr -d '[:space:]' < "$KEY_FILE")
[[ $KEY =~ ^[0-9a-f]{64}$ ]] || { echo "$KEY_FILE must hold 64 hex characters." >&2; exit 1; }

# Rate limit zone of /api/feedback. Appended: the other zones of http_top.conf stay.
if ! docker exec nginx-app-1 grep -q 'zone=valiha_feedback:' "$TOP" 2>/dev/null; then
  docker exec -i nginx-app-1 sh -c "cat >> $TOP" <<'CONF'

# Valiha feedback endpoint (deploy/feedback-setup.sh): 1 request per minute per IP.
limit_req_zone $binary_remote_addr zone=valiha_feedback:1m rate=1r/m;
CONF
  echo "Added the zone valiha_feedback to $TOP in nginx-app-1"
fi

# Workflow with the key. It goes through stdin, so no copy with the key stays on the host,
# and the file in the container belongs to the n8n user (docker cp gives root, mode 600 blocks n8n).
trap 'docker exec n8n rm -f "$TMP" || true' EXIT
sed "s/__FEEDBACK_KEY__/$KEY/g" n8n-feedback.json | docker exec -i n8n sh -c "umask 077 && cat > $TMP"
docker exec n8n n8n import:workflow --input="$TMP"

cat <<'STEPS'

Next steps:
  1. python3 npm-apply.py   (it needs ~/.npm-admin.env and reads ~/.valiha-feedback.key)
  2. In n8n, open the workflow "Valiha feedback", node "Create issue":
     select the credential "GitHub valiha retours".
  3. Activate (publish) the workflow.
  4. Test with the curl command of docs/DEPLOYMENT.md: it must answer 204.
STEPS
