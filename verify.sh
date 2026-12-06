#!/usr/bin/env bash
set -Eeuo pipefail

BASE_URL="${BASE_URL:-http://localhost:3100}"
BASE_URL="${BASE_URL%/}"
: "${PROVISIONING_SECRET:?PROVISIONING_SECRET must be set in the environment}"

fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }
pass() { printf 'PASS: %s\n' "$1"; }

status="$(curl -sS -o /dev/null -w '%{http_code}' "$BASE_URL/api/health")" || fail 'health request failed'
[[ "$status" == "200" ]] || fail "health returned HTTP $status"
pass 'health endpoint'

status="$(curl -sS -o /dev/null -w '%{http_code}' -X POST \
  -H 'content-type: application/json' \
  --data '{"name":"unauthorized-smoke-check"}' \
  "$BASE_URL/api/v1/tenants")" || fail 'unauthorized provisioning request failed'
[[ "$status" == "403" ]] || fail "unauthorized provisioning returned HTTP $status"
pass 'provisioning rejects missing secret'

name="smoke-$(date +%s)-$RANDOM"
response_file="$(mktemp)"
trap 'rm -f "$response_file"' EXIT
status="$(curl -sS -o "$response_file" -w '%{http_code}' -X POST \
  -H 'content-type: application/json' \
  -H "x-provisioning-secret: ${PROVISIONING_SECRET}" \
  --data "{\"name\":\"${name}\"}" \
  "$BASE_URL/api/v1/tenants")" || fail 'authorized provisioning request failed'
[[ "$status" == "201" ]] || fail "authorized provisioning returned HTTP $status"
python3 - "$response_file" <<'PY' || fail 'provisioning response validation failed'
import json, sys
payload = json.load(open(sys.argv[1], encoding='utf-8'))
for key in ('tenant_id', 'name', 'api_key', 'plan', 'created_at'):
    if not payload.get(key):
        raise SystemExit(f'missing {key}')
PY
pass 'authorized provisioning creates tenant'

printf 'Verification completed for %s\n' "$BASE_URL"
