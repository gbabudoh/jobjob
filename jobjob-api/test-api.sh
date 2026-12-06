#!/usr/bin/env bash
# ---------------------------------------------------------------
# JOBJOB API smoke test — exercises every endpoint end to end.
# Usage: BASE=http://localhost:4000 ADMIN_SECRET=... ./test-api.sh
# ---------------------------------------------------------------
set -u

BASE="${BASE:-http://localhost:4000}"
ADMIN_SECRET="${ADMIN_SECRET:-dev_admin_secret}"
STAMP=$(date +%s)
CAND_EMAIL="cand_${STAMP}@test.local"
EMP_EMAIL="emp_${STAMP}@test.local"
PASS="TestPassword123"

pass=0; fail=0
jqv() { node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const o=JSON.parse(d);const v='$1'.split('.').reduce((a,k)=>a&&a[k],o);process.stdout.write(v==null?'':String(v))}catch{process.stdout.write('')}})"; }

check() { # check <label> <expected_status> <actual_status>
  if [ "$2" = "$3" ]; then printf '  \033[32mPASS\033[0m %-46s %s\n' "$1" "$3"; pass=$((pass+1));
  else printf '  \033[31mFAIL\033[0m %-46s expected %s got %s\n' "$1" "$2" "$3"; fail=$((fail+1)); fi
}

req() { # req <method> <path> <token> <json|-> ; sets BODY and CODE
  local m=$1 p=$2 t=$3 d=${4:--}
  local args=(-s -w '\n%{http_code}' -X "$m" "$BASE$p" -H 'Content-Type: application/json')
  [ -n "$t" ] && args+=(-H "Authorization: Bearer $t")
  [ "$d" != "-" ] && args+=(--data "$d")
  local out; out=$(curl "${args[@]}")
  CODE=$(printf '%s' "$out" | tail -n1)
  BODY=$(printf '%s' "$out" | sed '$d')
}

echo; echo "JOBJOB API smoke test against $BASE"; echo

echo "── Health & catalogue"
req GET /api/health "" ;              check "health"                200 "$CODE"
req GET /api/categories "" ;          check "list categories"       200 "$CODE"
CAT_ID=$(printf '%s' "$BODY" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const a=JSON.parse(d||'[]');process.stdout.write(a[0]?String(a[0].id):'')})")

echo; echo "── Registration & login"
req POST /api/auth/register "" "{\"email\":\"$CAND_EMAIL\",\"password\":\"$PASS\",\"role\":\"candidate\",\"full_name\":\"Test Candidate\"}"
check "register candidate" 201 "$CODE"
CAND_TOKEN=$(printf '%s' "$BODY" | jqv token)

req POST /api/auth/register "" "{\"email\":\"$EMP_EMAIL\",\"password\":\"$PASS\",\"role\":\"employer\",\"full_name\":\"Test Employer\",\"company_name\":\"Acme Ltd\"}"
check "register employer" 201 "$CODE"
EMP_TOKEN=$(printf '%s' "$BODY" | jqv token)

req POST /api/auth/register "" "{\"email\":\"$CAND_EMAIL\",\"password\":\"$PASS\",\"role\":\"candidate\",\"full_name\":\"Dupe\"}"
check "duplicate email rejected" 409 "$CODE"

req POST /api/auth/register "" '{"email":"bad","password":"x","role":"ghost"}'
check "invalid payload rejected" 400 "$CODE"

req POST /api/auth/login "" "{\"email\":\"$CAND_EMAIL\",\"password\":\"wrong\"}"
check "wrong password rejected" 401 "$CODE"

req POST /api/auth/login "" "{\"email\":\"$CAND_EMAIL\",\"password\":\"$PASS\"}"
check "login candidate" 200 "$CODE"

req GET /api/auth/me "$CAND_TOKEN" ;  check "me (authed)"            200 "$CODE"
req GET /api/auth/me "" ;             check "me (no token)"          401 "$CODE"

echo; echo "── Employer: job cap"
req POST /api/jobs "$EMP_TOKEN" "{\"title\":\"Test Role A\",\"description\":\"Desc A\",\"location\":\"Leeds\",\"contact_email\":\"$EMP_EMAIL\",\"category_id\":$CAT_ID}"
check "post free listing 1 of 2" 201 "$CODE"
JOB_ID=$(printf '%s' "$BODY" | jqv id)

req POST /api/jobs "$EMP_TOKEN" "{\"title\":\"Test Role B\",\"description\":\"Desc B\",\"location\":\"York\",\"contact_email\":\"$EMP_EMAIL\"}"
check "post free listing 2 of 2" 201 "$CODE"
JOB2_ID=$(printf '%s' "$BODY" | jqv id)

req POST /api/jobs "$EMP_TOKEN" "{\"title\":\"Over cap\",\"description\":\"Desc C\",\"location\":\"Hull\",\"contact_email\":\"$EMP_EMAIL\"}"
check "third listing requires payment" 402 "$CODE"

req POST /api/jobs "$CAND_TOKEN" '{"title":"X","description":"Y","location":"Z","contact_email":"a@b.co"}'
check "candidate cannot post jobs" 403 "$CODE"

req GET /api/employer/jobs "$EMP_TOKEN" ; check "employer job list"  200 "$CODE"
req GET "/api/jobs?category_id=$CAT_ID" "" ; check "public job feed (filtered)" 200 "$CODE"
req GET "/api/jobs?search=Test%20Role" "" ; check "public job search" 200 "$CODE"
req GET "/api/jobs/$JOB_ID" "" ;      check "job detail"             200 "$CODE"

echo; echo "── Candidate: CV & apply"
req POST "/api/jobs/$JOB_ID/apply" "$CAND_TOKEN" '{}'
check "apply blocked without CV" 400 "$CODE"

req POST /api/cv "$CAND_TOKEN" '{"phone":"07700900000","location":"Leeds","summary":"Reliable operative.","experience":[{"role":"Driver","company":"Acme","start":"2021","end":"2024","detail":"Deliveries"}],"education":[{"qualification":"BTEC","institution":"Leeds College"}],"skills":["Driving","Forklift"]}'
check "save CV" 200 "$CODE"

req POST /api/cv "$CAND_TOKEN" '{"location":"Leeds","skills":["Driving"]}'
check "CV upsert (no duplicate)" 200 "$CODE"

req GET /api/cv "$CAND_TOKEN" ;       check "read own CV"            200 "$CODE"

req POST "/api/jobs/$JOB_ID/apply" "$CAND_TOKEN" '{}' ; check "apply with CV" 201 "$CODE"
req POST "/api/jobs/$JOB_ID/apply" "$CAND_TOKEN" '{}' ; check "duplicate apply blocked" 409 "$CODE"

echo; echo "── Employer: submit box & lifecycle"
req GET /api/employer/submit-box "$EMP_TOKEN" ; check "submit box"    200 "$CODE"
APP_ID=$(printf '%s' "$BODY" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const a=JSON.parse(d||'[]');process.stdout.write(a[0]?a[0].application_id:'')})")

req PATCH "/api/employer/applications/$APP_ID/status" "$EMP_TOKEN" '{"status":"shortlisted"}'
check "shortlist applicant" 200 "$CODE"

req PATCH "/api/employer/jobs/$JOB2_ID/status" "$EMP_TOKEN" '{"status":"closed"}'
check "close job" 200 "$CODE"

# The free allowance is lifetime, so closing a role does NOT hand one back.
req POST /api/jobs "$EMP_TOKEN" "{\"title\":\"Post-close role\",\"description\":\"Desc D\",\"location\":\"Hull\",\"contact_email\":\"$EMP_EMAIL\"}"
check "closing does not refund an allowance" 402 "$CODE"

# Re-opening inside the listing's own 30 days is free: the run was paid for.
req PATCH "/api/employer/jobs/$JOB2_ID/status" "$EMP_TOKEN" '{"status":"active"}'
check "re-open inside the 30 days is free" 200 "$CODE"

req DELETE "/api/employer/jobs/$JOB2_ID" "$EMP_TOKEN" ; check "delete job" 200 "$CODE"

echo; echo "── Sponsorships"
req GET "/api/ads/active?audience=candidate" "" ; check "ads for candidates" 200 "$CODE"
req GET "/api/ads/active?audience=employer" ""  ; check "ads for employers"  200 "$CODE"

# The admin API moved from a shared secret to admin accounts; test-admin.sh
# covers it in full. Here we only confirm it is sealed off from the public API.
req GET /api/admin/overview "";       check "admin API refuses anonymous"  401 "$CODE"
req GET /api/admin/users "" ;         check "admin users refuses anonymous" 401 "$CODE"
req GET /api/auth/providers "" ;      check "social providers advertised"   200 "$CODE"

echo; echo "── Account deletion (GDPR cascade)"
req DELETE /api/auth/account "$CAND_TOKEN" ; check "delete candidate" 200 "$CODE"
req GET /api/auth/me "$CAND_TOKEN" ;         check "deleted user's token rejected" 401 "$CODE"
req GET /api/employer/submit-box "$EMP_TOKEN"
APPS_LEFT=$(printf '%s' "$BODY" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{process.stdout.write(String(JSON.parse(d||'[]').length))})")
check "applications cascaded away" 0 "$APPS_LEFT"
req DELETE /api/auth/account "$EMP_TOKEN" ;  check "delete employer"  200 "$CODE"

echo
printf '  \033[32m%d passed\033[0m, \033[31m%d failed\033[0m\n\n' "$pass" "$fail"
[ "$fail" -eq 0 ] || exit 1
