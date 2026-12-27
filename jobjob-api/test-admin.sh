#!/usr/bin/env bash
# ---------------------------------------------------------------
# JOBJOB Admin API smoke test.
#
#   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=yourpassword \
#   BASE=http://localhost:4000 bash test-admin.sh
#
# Creates throwaway candidate/employer accounts, exercises every
# admin endpoint against them, then deletes them again.
# ---------------------------------------------------------------
set -u

BASE="${BASE:-http://localhost:4000}"
ADMIN_EMAIL="${ADMIN_EMAIL:-}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"
STAMP=$(date +%s)

if [ -z "$ADMIN_EMAIL" ] || [ -z "$ADMIN_PASSWORD" ]; then
  echo "Set ADMIN_EMAIL and ADMIN_PASSWORD first. See the header of this file."
  exit 1
fi

pass=0; fail=0

field() {
  node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const o=JSON.parse(d);const v='$1'.split('.').reduce((a,k)=>a&&a[k],o);process.stdout.write(v==null?'':String(v))}catch{process.stdout.write('')}})"
}

check() {
  if [ "$2" = "$3" ]; then
    printf '  \033[32mPASS\033[0m %-46s %s\n' "$1" "$3"; pass=$((pass+1))
  else
    printf '  \033[31mFAIL\033[0m %-46s expected %s got %s\n' "$1" "$2" "$3"; fail=$((fail+1))
  fi
}

req() { # req METHOD PATH TOKEN [JSON] -> sets BODY, CODE
  local m=$1 p=$2 t=$3 d=${4:--}
  local args=(-s -w '\n%{http_code}' -X "$m" "$BASE$p" -H 'Content-Type: application/json')
  [ -n "$t" ] && args+=(-H "Authorization: Bearer $t")
  [ "$d" != "-" ] && args+=(--data "$d")
  local out; out=$(curl "${args[@]}")
  CODE=$(printf '%s' "$out" | tail -n1)
  BODY=$(printf '%s' "$out" | sed '$d')
}

echo; echo "JOBJOB Admin API test against $BASE"; echo

echo "── Admin authentication"
req POST /api/admin/auth/login "" "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"wrong-password\"}"
check "wrong password rejected" 401 "$CODE"

req POST /api/admin/auth/login "" "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}"
check "admin login" 200 "$CODE"
ADMIN_TOKEN=$(printf '%s' "$BODY" | field token)

req GET /api/admin/auth/me "$ADMIN_TOKEN"; check "admin session" 200 "$CODE"
req GET /api/admin/overview "";            check "overview needs auth" 401 "$CODE"

echo; echo "── Seed test accounts"
CAND="admtest_c_${STAMP}@test.local"
EMP="admtest_e_${STAMP}@test.local"

req POST /api/auth/register "" "{\"email\":\"$CAND\",\"password\":\"TestPassword123\",\"role\":\"candidate\",\"full_name\":\"Admin Test Candidate\"}"
check "candidate created" 201 "$CODE"
CAND_TOKEN=$(printf '%s' "$BODY" | field token)
CAND_ID=$(printf '%s' "$BODY" | field user.id)

req POST /api/auth/register "" "{\"email\":\"$EMP\",\"password\":\"TestPassword123\",\"role\":\"employer\",\"full_name\":\"Admin Test Employer\",\"company_name\":\"Testing Ltd\"}"
check "employer created" 201 "$CODE"
EMP_TOKEN=$(printf '%s' "$BODY" | field token)
EMP_ID=$(printf '%s' "$BODY" | field user.id)

req POST /api/cv "$CAND_TOKEN" '{"location":"Leeds","summary":"Test CV","skills":["Testing"]}'
check "candidate CV saved" 200 "$CODE"

req POST /api/jobs "$EMP_TOKEN" "{\"title\":\"Admin Test Role\",\"description\":\"Created by the admin test\",\"location\":\"Leeds\",\"contact_email\":\"$EMP\"}"
check "job posted" 201 "$CODE"
JOB_ID=$(printf '%s' "$BODY" | field id)

req POST "/api/jobs/$JOB_ID/apply" "$CAND_TOKEN" '{}'
check "application created" 201 "$CODE"

echo; echo "── Dashboard & directories"
req GET /api/admin/overview "$ADMIN_TOKEN";                       check "overview" 200 "$CODE"
check "overview: 30 days by default" 30 "$(printf %s "$BODY" | field series.length)"
req GET "/api/admin/overview?days=7" "$ADMIN_TOKEN";              check "overview: 7 days" 7 "$(printf %s "$BODY" | field series.length)"
req GET "/api/admin/overview?days=5000" "$ADMIN_TOKEN";           check "overview: odd period ignored" 30 "$(printf %s "$BODY" | field series.length)"
req GET "/api/admin/search?q=admtest_c_${STAMP}" "";              check "find needs auth" 401 "$CODE"
req GET "/api/admin/search?q=admtest_c_${STAMP}" "$ADMIN_TOKEN";  check "find a person" "$CAND" "$(printf %s "$BODY" | field people.0.email)"
req GET "/api/admin/search?q=%25%25" "$ADMIN_TOKEN";              check "find: % is not a wildcard" 0 "$(printf %s "$BODY" | field people.length)"
req GET "/api/admin/applications?status=hired" "$ADMIN_TOKEN";    check "applications by stage" 200 "$CODE"
req GET "/api/admin/users?role=candidate" "$ADMIN_TOKEN";         check "candidate directory" 200 "$CODE"
req GET "/api/admin/users?role=employer" "$ADMIN_TOKEN";          check "employer directory" 200 "$CODE"
req GET "/api/admin/users?role=admin" "$ADMIN_TOKEN";             check "admin directory" 200 "$CODE"
req GET "/api/admin/users?search=admtest" "$ADMIN_TOKEN";         check "user search" 200 "$CODE"
req GET "/api/admin/users/$CAND_ID" "$ADMIN_TOKEN";               check "candidate detail (with CV)" 200 "$CODE"
req GET "/api/admin/users/$EMP_ID" "$ADMIN_TOKEN";                check "employer detail (with jobs)" 200 "$CODE"
req GET /api/admin/jobs "$ADMIN_TOKEN";                           check "job directory" 200 "$CODE"
req GET /api/admin/applications "$ADMIN_TOKEN";                   check "application directory" 200 "$CODE"
req GET /api/admin/sponsorships "$ADMIN_TOKEN";                   check "campaign list" 200 "$CODE"

echo; echo "── Listing cap control"
req PATCH "/api/admin/users/$EMP_ID" "$ADMIN_TOKEN" '{"job_listing_cap":5}'
check "raise employer cap to 5" 200 "$CODE"
NEWCAP=$(printf '%s' "$BODY" | field job_listing_cap)
check "cap persisted" 5 "$NEWCAP"

req PATCH "/api/admin/users/$EMP_ID" "$ADMIN_TOKEN" '{"job_listing_cap":-3}'
check "negative cap rejected" 400 "$CODE"

echo; echo "── Suspension"
req PATCH "/api/admin/users/$CAND_ID" "$ADMIN_TOKEN" '{"status":"suspended","suspension_reason":"Automated test"}'
check "suspend candidate" 200 "$CODE"

req GET /api/jobs "$CAND_TOKEN"
req POST "/api/jobs/$JOB_ID/apply" "$CAND_TOKEN" '{}'
check "suspended user blocked from API" 403 "$CODE"

req POST /api/auth/login "" "{\"email\":\"$CAND\",\"password\":\"TestPassword123\"}"
check "suspended user cannot log in" 403 "$CODE"

req PATCH "/api/admin/users/$CAND_ID" "$ADMIN_TOKEN" '{"status":"active"}'
check "reinstate candidate" 200 "$CODE"

req POST /api/auth/login "" "{\"email\":\"$CAND\",\"password\":\"TestPassword123\"}"
check "reinstated user can log in" 200 "$CODE"

echo; echo "── Job moderation"
req PATCH "/api/admin/jobs/$JOB_ID/status" "$ADMIN_TOKEN" '{"status":"closed"}'
check "force close listing" 200 "$CODE"
req PATCH "/api/admin/jobs/$JOB_ID/status" "$ADMIN_TOKEN" '{"status":"active"}'
check "re-open listing" 200 "$CODE"
req PATCH "/api/admin/jobs/$JOB_ID/status" "$ADMIN_TOKEN" '{"status":"banana"}'
check "invalid status rejected" 400 "$CODE"

echo; echo "── Guard rails"
ME_ID=$(curl -s "$BASE/api/admin/auth/me" -H "Authorization: Bearer $ADMIN_TOKEN" | field user.id)
req PATCH "/api/admin/users/$ME_ID" "$ADMIN_TOKEN" '{"status":"suspended"}'
check "cannot suspend yourself" 400 "$CODE"
req DELETE "/api/admin/users/$ME_ID" "$ADMIN_TOKEN"
check "cannot delete yourself" 400 "$CODE"
req GET /api/admin/users "$CAND_TOKEN"
check "non-admin blocked from admin API" 403 "$CODE"

echo; echo "── Audit trail"
req GET /api/admin/audit "$ADMIN_TOKEN"; check "audit log readable" 200 "$CODE"
AUDIT_N=$(printf '%s' "$BODY" | field total)
if [ "${AUDIT_N:-0}" -ge 6 ]; then
  printf '  \033[32mPASS\033[0m %-46s %s entries\n' "actions were recorded" "$AUDIT_N"; pass=$((pass+1))
else
  printf '  \033[31mFAIL\033[0m %-46s only %s entries\n' "actions were recorded" "${AUDIT_N:-0}"; fail=$((fail+1))
fi

echo; echo "── Cleanup"
req DELETE "/api/admin/users/$CAND_ID" "$ADMIN_TOKEN"; check "delete test candidate" 200 "$CODE"
req DELETE "/api/admin/users/$EMP_ID" "$ADMIN_TOKEN";  check "delete test employer" 200 "$CODE"
req GET "/api/admin/users/$CAND_ID" "$ADMIN_TOKEN";    check "deleted user gone" 404 "$CODE"

echo
printf '  \033[32m%d passed\033[0m, \033[31m%d failed\033[0m\n\n' "$pass" "$fail"
[ "$fail" -eq 0 ] || exit 1
