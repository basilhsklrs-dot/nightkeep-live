#!/usr/bin/env bash
# Ανεβάζει out/frostbound-<έκδοση>.apk στο ιδιωτικό link λήψης (Cloudflare KV + Worker,
# δωρεάν πακέτο) και τυπώνει το URL. Το μυστικό του link μένει στο ~/.frostbound/, ποτέ στο repo.
set -euo pipefail
cd "$(dirname "$0")/.."
VER="${1:?δώσε έκδοση, π.χ. 0.1.0}"; APK="out/frostbound-$VER.apk"; [ -f "$APK" ] || { echo "λείπει $APK" >&2; exit 1; }
ACC=1ca05bb0fd6c56ee9df8eaf106914868; API="https://api.cloudflare.com/client/v4/accounts/$ACC"
mkdir -p ~/.frostbound
NS=$(curl -s "$API/storage/kv/namespaces?per_page=100" | python3 -c 'import sys,json;r=[n["id"] for n in json.load(sys.stdin)["result"] if n["title"]=="frostbound-apk"];print(r[0] if r else "")')
[ -n "$NS" ] || NS=$(curl -s -X POST "$API/storage/kv/namespaces" -H 'content-type: application/json' -d '{"title":"frostbound-apk"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["result"]["id"])')
[ -f ~/.frostbound/download-token ] || python3 -c 'import secrets;print(secrets.token_urlsafe(18))' > ~/.frostbound/download-token
T=$(cat ~/.frostbound/download-token)
curl -sf -X PUT "$API/storage/kv/namespaces/$NS/values/$T%2Ffrostbound-$VER.apk" -H 'content-type: application/octet-stream' --data-binary @"$APK" >/dev/null
sed -i "s/^id = .*/id = \"$NS\"/" tools/download-worker/wrangler.toml
(cd tools/download-worker && CLOUDFLARE_API_TOKEN=dummy-token-0000000000000000000000000000 CLOUDFLARE_ACCOUNT_ID=$ACC ../../../node_modules/.bin/wrangler deploy >/dev/null 2>&1 || npx -y wrangler@3.99.0 deploy >/dev/null)
echo "URL=https://frostbound-download.basilhsklrs.workers.dev/$T/frostbound-$VER.apk"
