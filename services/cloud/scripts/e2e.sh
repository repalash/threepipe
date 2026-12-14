#!/bin/bash
# End-to-end test of the local worker: sign-up, access link, agents.md, key, uploads (s a b p), serving, ownership,
# deletes, staff removal, revoking, the drive (items, folders, signed URLs, links, quota), app sign-in (connect), the cache
# headers and the rate limits. Starts `teeny dev` (port 8787), then again with the rate limits enforced, and stops it at the end.
# Usage: npm test
set -u
# the local environment of wrangler.jsonc (no custom-domain routes)
cd "$(dirname "$0")/.."
A=http://127.0.0.1:8787
TMP=$(mktemp -d)
j() { python3 -c "import json,sys;d=json.load(sys.stdin);print(d$1)"; }
enc() { python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1],safe=''))" "$1"; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
ok() { echo "OK   $1"; }; bad() { echo "FAIL $1"; FAILS=$((FAILS+1)); }; FAILS=0
# fixtures through teenybase's admin API (ADMIN_SERVICE_TOKEN of .dev.vars): admin <table>/<insert|update|delete> <json>
admin() { curl -s -o /dev/null -w '%{http_code}' -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d "$2" "$A/api/v1/table/$1"; }

if curl -s -o /dev/null "$A/api/v1/health"; then echo "port 8787 is in use: stop the other dev server first"; exit 1; fi
[ -f .dev.vars ] || cp .dev.vars.example .dev.vars
ADMIN_TOKEN=$(grep '^ADMIN_SERVICE_TOKEN=' .dev.vars | cut -d= -f2-)
npx teenybase deploy --local --yes > "$TMP/migrate.log" 2>&1 || { cat "$TMP/migrate.log"; exit 1; }
# its own process group, so the cleanup stops teenybase, wrangler and workerd together
setsid npx teenybase dev > "$TMP/dev.log" 2>&1 &
DEV=$!
trap 'kill -- -$DEV 2>/dev/null; rm -rf "$TMP"' EXIT
for i in $(seq 1 60); do curl -s -o /dev/null "$A/api/v1/health" && break; sleep 1; done
curl -s -o /dev/null "$A/api/v1/health" || { echo "dev server did not start"; cat "$TMP/dev.log"; exit 1; }

U=u$RANDOM$RANDOM
SIGN=$(curl -s -X POST $A/api/v1/table/users/auth/sign-up -H 'content-type: application/json' -d "{\"username\":\"$U\",\"email\":\"$U@x.test\",\"password\":\"pass12345\",\"passwordConfirm\":\"pass12345\",\"name\":\"$U\"}")
TOK=$(echo "$SIGN" | j "['token']" 2>/dev/null) && ok "sign-up" || { bad "sign-up: $SIGN"; exit 1; }
LINK=$(curl -s -X POST $A/api/v1/access-links -H "Authorization: Bearer $TOK" -H 'content-type: application/json' -d '{"name":"laptop"}')
URL=$(echo "$LINK" | j "['url']") && ok "access link: $URL" || bad "access link: $LINK"
LID=$(echo "$LINK" | j "['id']")
CODE=${URL#*/api/v1/access/agents.md#}; [ "$CODE" != "$URL" ] && [ ${#CODE} -ge 16 ] && ok "the code is the link's fragment" || bad "link: $URL"
MD=$(curl -s "$URL"); echo "$MD" | head -1 | grep -q "threepipe cloud" && echo "$MD" | grep -q "valid for 30 days" && echo "$MD" | grep -q "(max 90 MB)" && echo "$MD" | grep -q "$A/api/v1/access/key" && ok "agents.md (limits from src/limits.ts)" || bad "agents.md: $MD"
KEY=$(printf %s "$CODE" | curl -s --data-binary @- "$A/api/v1/access/key"); [ ${#KEY} -gt 50 ] && ok "key (${#KEY} chars)" || bad "key: $KEY"
[ "$(printf %s "{\"code\":\"$CODE\"}" | code --data-binary @- "$A/api/v1/access/key")" = "404" ] && curl -s -X POST "$A/api/v1/access/key" | grep -q "send only the code" && ok "wrong body -> 404 that says what to send" || bad "wrong body"
# the old form, the code in the path: 410 with the new form; the worker's log lines (not wrangler's own, which production does not have) show the code as …
OLDURL=$(curl -s -X POST $A/api/v1/access-links -H "Authorization: Bearer $TOK" -H 'content-type: application/json' -d '{"name":"old"}' | j "['url']"); OLDCODE=${OLDURL#*#}
[ "$(code "$A/api/v1/access/$OLDCODE/agents.md")" = "410" ] && curl -s "$A/api/v1/access/$OLDCODE/key" | grep -q "format has changed: it is now $A/api/v1/access/agents.md#<code>" && ok "old form -> 410 with the new form" || bad "old form"
H="Authorization: Bearer $KEY"
echo "hello share" > $TMP/a.txt
R=$(curl -s -X PUT -H "$H" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-share/a.txt"); SURL=$(echo "$R" | j "['url']") && ok "upload s/ -> $SURL" || bad "upload s/: $R"
[ "$(curl -s "$SURL")" = "hello share" ] && ok "serve s/" || bad "serve s/"
# a .md file: a page in a browser (no script runs), the file as it is for curl and with ?raw=1
printf '# Notes\n\nSome **bold** text.\n\n<script>alert(1)</script>\n' > $TMP/notes.md
MURL=$(curl -s -X PUT -H "$H" --data-binary @$TMP/notes.md "$A/api/v1/uploads/s/$U-md/notes.md" | j "['url']")
MD_PAGE=$(curl -s -D $TMP/md.h -H 'sec-fetch-dest: document' "$MURL")
grep -qi "content-type: text/html" $TMP/md.h && grep -qi "script-src 'none'" $TMP/md.h && echo "$MD_PAGE" | grep -q '<h1 id="notes">Notes' && echo "$MD_PAGE" | grep -q '<strong>bold</strong>' \
  && [ "$(curl -s "$MURL")" = "$(cat $TMP/notes.md)" ] && [ "$(curl -s -H 'sec-fetch-dest: document' "$MURL?raw=1")" = "$(cat $TMP/notes.md)" ] \
  && ok ".md: rendered for a browser, raw for curl and ?raw=1" || bad ".md render: $(head -c 300 <<< "$MD_PAGE")"
# names in any language: NFC-normalized (here the é comes decomposed, as macOS sends it), URLs percent-encoded
NFD=$(python3 -c "import urllib.parse;print(urllib.parse.quote('cafe\u0301 モデル.txt'))")
R=$(curl -s -X PUT -H "$H" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-uni/$NFD"); UURL=$(echo "$R" | j "['url']")
[ "$(curl -s "$UURL")" = "hello share" ] && [ "$(curl -s "$A/_files/s/$U-uni/$(python3 -c "import urllib.parse;print(urllib.parse.quote('caf\u00e9 モデル.txt'))")")" = "hello share" ] && ok "unicode file names (NFC)" || bad "unicode: $R"
[ "$(code -X PUT -H "$H" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-uni/$(python3 -c "import urllib.parse;print(urllib.parse.quote('x\u202egnp.exe'))")")" = "400" ] && [ "$(code -X PUT -H "$H" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-uni/a%23b.txt")" = "400" ] && ok "control/format characters and # are refused" || bad "bad names"
[ "$(code "$SURL")" = "200" ] && [ "$(code -H 'Range: bytes=0-4' "$SURL")" = "206" ] && [ "$(curl -s -H 'Range: bytes=0-4' "$SURL")" = "hello" ] && ok "200, and 206 for a Range request" || bad "status / range"
printf '<h1>page</h1>' > $TMP/index.html
R=$(curl -s -X PUT -H "$H" -H 'content-type: text/html' --data-binary @$TMP/index.html "$A/api/v1/uploads/p/$U-page/index.html"); PURL=$(echo "$R" | j "['url']") && ok "upload p/" || bad "upload p/: $R"
HDR=$(curl -sI "${PURL%index.html}"); echo "$HDR" | grep -qi "content-security-policy: sandbox" && ok "p/ folder serves index.html with sandbox CSP" || bad "p/ headers: $HDR"
[ "$(curl -s -o /dev/null -w '%{http_code}' "${PURL%/index.html}")" = "301" ] && ok "folder without slash redirects" || bad "folder redirect"
# conditional writes: If-Match <etag> / If-None-Match * (src/uploads.ts writeCondition)
CU="$A/api/v1/uploads/p/$U-cond/inv.json"; echo v1 > $TMP/v1.txt; echo v2 > $TMP/v2.txt; echo v3 > $TMP/v3.txt
R=$(curl -s -X PUT -H "$H" -H 'if-none-match: *' --data-binary @$TMP/v1.txt "$CU"); E1=$(echo "$R" | j "['etag']"); CURL=$(echo "$R" | j "['url']")
[ "$(code -X PUT -H "$H" -H 'if-none-match: *' --data-binary @$TMP/v2.txt "$CU")" = "412" ] && [ -n "$E1" ] && ok "if-none-match *: writes a new file, 412 over an existing one" || bad "if-none-match: $R"
[ "$(curl -sI "$CURL?fresh=1" | tr -d '\r' | grep -i '^etag:' | cut -d' ' -f2-)" = "$E1" ] && ok "the files host serves the same etag" || bad "served etag"
E2=$(curl -s -X PUT -H "$H" -H "if-match: $E1" --data-binary @$TMP/v2.txt "$CU" | j "['etag']")
[ -n "$E2" ] && [ "$E2" != "$E1" ] && [ "$(code -X PUT -H "$H" -H "if-match: $E1" --data-binary @$TMP/v3.txt "$CU")" = "412" ] && [ "$(curl -s "$CURL?fresh=2")" = "v2" ] && ok "if-match: writes over that version only; a stale etag gets 412 and changes nothing" || bad "if-match ($E1 -> $E2)"
E3=$(curl -s -X PUT -H "$H" -H "if-match: W/$E2" --data-binary @$TMP/v3.txt "$CU" | j "['etag']")
[ -n "$E3" ] && [ "$E3" != "$E2" ] && [ "$(curl -s "$CURL?fresh=weak")" = "v3" ] && ok "if-match: the weak etag of a compressed response (W/...) matches its file" || bad "weak if-match (W/$E2)"
[ "$(code -X PUT -H "$H" -H 'if-none-match: "x"' --data-binary @$TMP/v3.txt "$CU")" = "400" ] && [ "$(code -X PUT -H "$H" -H 'if-match: abc' --data-binary @$TMP/v3.txt "$CU")" = "400" ] && ok "bad condition headers -> 400" || bad "condition headers"
curl -s -o /dev/null -X DELETE -H "$H" "$CU"; [ "$(code -X PUT -H "$H" -H 'if-match: *' --data-binary @$TMP/v3.txt "$CU")" = "412" ] && ok "if-match *: a removed file counts as none" || bad "if-match * over a tombstone"
[ "$(code -X PUT -H "$H" -H 'if-none-match: *' --data-binary @$TMP/v3.txt "$CU")" = "200" ] && [ "$(curl -s "$CURL?fresh=3")" = "v3" ] && ok "if-none-match *: a removed file counts as none" || bad "if-none-match over a tombstone"
R=$(curl -s -X PUT -H "$H" -H 'content-type: Text/HTML' --data-binary @$TMP/index.html "$A/api/v1/uploads/p/$U-page/noext"); NURL=$(echo "$R" | j "['url']")
HDR=$(curl -sI "$NURL"); echo "$HDR" | grep -qi "content-security-policy: sandbox" && ! curl -sI "$SURL" | grep -qi "content-security-policy" && ok "a type given at upload (Text/HTML, no extension) gets the sandbox; text/plain does not" || bad "given type sandbox: $HDR"
# media, fonts and models are passive, but any +xml type parses as XML, which can run scripts
PASSIVE_BAD=""; for t in video/mp4 audio/mpeg font/woff2 model/gltf-binary 'video/mp4; codecs=avc1' model/gltf+json; do
  R=$(curl -s -X PUT -H "$H" -H "content-type: $t" --data-binary @$TMP/a.txt "$A/api/v1/uploads/p/$U-page/passive-$RANDOM"); curl -sI "$(echo "$R" | j "['url']")" | grep -qi "content-security-policy" && PASSIVE_BAD="$PASSIVE_BAD $t"
done
for t in model/x3d+xml video/x+xml font/x+xml; do
  R=$(curl -s -X PUT -H "$H" -H "content-type: $t" --data-binary @$TMP/a.txt "$A/api/v1/uploads/p/$U-page/active-$RANDOM"); curl -sI "$(echo "$R" | j "['url']")" | grep -qi "content-security-policy: sandbox" || PASSIVE_BAD="$PASSIVE_BAD $t"
done
[ -z "$PASSIVE_BAD" ] && ok "video, audio, font, model have no sandbox; their +xml types do" || bad "passive types:$PASSIVE_BAD"
SHA=$(sha256sum $TMP/a.txt | cut -d' ' -f1)
R=$(curl -s -X PUT -H "$H" -H "x-content-sha256: $SHA" --data-binary @$TMP/a.txt "$A/api/v1/uploads/a/$U.txt"); AURL=$(echo "$R" | j "['url']") && ok "upload a/ -> $AURL" || bad "upload a/: $R"
curl -sI "$AURL" | grep -qi "immutable" && ok "a/ cached immutable" || bad "a/ cache header"
R=$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H "$H" -H "x-content-sha256: $(printf '0%.0s' {1..64})" --data-binary @$TMP/a.txt "$A/api/v1/uploads/a/$U-bad.txt"); [ "$R" = "400" ] && ok "a/ sha mismatch -> 400" || bad "a/ sha mismatch: $R"
R=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "$H" "$A/api/v1/uploads/${AURL#*/_files/}"); [ "$R" = "403" ] && ok "owner cannot delete a/" || bad "delete a/ as owner: $R"
R=$(curl -s -X PUT -H "$H" --data-binary @$TMP/a.txt "$A/api/v1/uploads/b/demo/pr-$U/examples/a.txt"); echo "$R" | grep -q '"url"' && ok "upload b/" || bad "upload b/: $R"
# many files in one POST (multipart, field name = path under the folder): one key check, no database writes
echo "two" > $TMP/b.txt; echo "<p>hi</p>" > $TMP/i.html
R=$(curl -s -X POST -H "$H" -F "examples/a.txt=@$TMP/a.txt" -F "examples/sub/b.txt=@$TMP/b.txt" -F "index.html=@$TMP/i.html" "$A/api/v1/uploads/b/demo/pr-$U/")
[ "$(echo "$R" | j "['files'].__len__()")" = "3" ] && BURL=$(echo "$R" | j "[\"files\"][1][\"url\"]") && [ "$(curl -s "$BURL")" = "two" ] \
  && curl -s -D - -o /dev/null "$(echo "$R" | j "[\"files\"][2][\"url\"]")" | grep -qi "content-type: text/html" && ok "POST b/: 3 files in one request, served" || bad "POST b/: $R"
[ "$(code -X POST -H "$H" -F "a.txt=@$TMP/a.txt" "$A/api/v1/uploads/a/x/")" = "400" ] && ok "POST a/ -> 400 (one PUT per file)" || bad "POST a/"
[ "$(code -X POST -H "$H" -F "x/a.txt=@$TMP/a.txt" -F "x/a.txt=@$TMP/b.txt" "$A/api/v1/uploads/s/$U-dup/")" = "400" ] && ok "POST: a path twice -> 400" || bad "POST duplicate path"
[ "$(code -X POST -H "$H" -F "pr-$U-1/a.txt=@$TMP/a.txt" -F "pr-$U-2/a.txt=@$TMP/a.txt" "$A/api/v1/uploads/b/demo/")" = "400" ] && ok "POST: files of two scopes -> 400" || bad "POST two scopes"
R=$(curl -s -X POST -H "$H" -F "a.txt=@$TMP/a.txt" "$A/api/v1/uploads/s/$U-ttl/?ttl=2"); TTLURL=$(echo "$R" | j "['files'][0]['url']"); [ "$(echo "$R" | j "['files'][0]['expires_at']")" = "None" ] && ok "POST s/: shares never expire (an old ?ttl is ignored)" || bad "POST s/ ttl: $R"
R=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE -H "$H" "$A/api/v1/uploads/s/$U-share/a.txt"); [ "$R" = "200" ] && ok "delete s/" || bad "delete s/: $R"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$SURL")" = "410" ] && ok "deleted -> 410" || bad "deleted status"
# another user cannot write into the first user's scope
U2=v$RANDOM
T2RAW=$(curl -s -X POST $A/api/v1/table/users/auth/sign-up -H 'content-type: application/json' -d "{\"username\":\"$U2\",\"email\":\"$U2@x.test\",\"password\":\"pass12345\",\"passwordConfirm\":\"pass12345\",\"name\":\"$U2\"}"); T2=$(echo "$T2RAW" | j "['token']" 2>/dev/null) || bad "fixture: second user: ${T2RAW:0:300}"
R=$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/a.txt "$A/api/v1/uploads/p/$U-page/x.txt"); [ "$R" = "403" ] && ok "scope owned by first uploader" || bad "scope check: $R"
[ "$(code -X POST -H "Authorization: Bearer $T2" -F "x.txt=@$TMP/a.txt" "$A/api/v1/uploads/b/demo/pr-$U/")" = "403" ] && ok "POST: scope owned by first uploader" || bad "POST scope check"
# a share stays its owner's, also one with an expiry from when shares still expired, and its files are still served
[ "$(admin scopes/update "{\"where\":\"scope == 's/$U-ttl'\",\"setValues\":{\"expires_at\":\"2000-01-01T00:00:00.000Z\"}}")" = "200" ] || bad "fixture: an old share expiry"
[ "$(code -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-ttl/b.txt")" = "403" ] && [ "$(code -X PUT -H "$H" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-ttl/c.txt")" = "200" ] && [ "$(curl -s "$TTLURL")" = "hello share" ] && ok "an old share stays its owner's and is still served" || bad "old share: claim or serving"
[ "$(code -H "$H" "$A/api/v1/table/files/select")" = "403" ] && [ "$(code -X POST -H "$H" -H 'content-type: application/json' -d '{"password":"other12345","passwordConfirm":"other12345"}' "$A/api/v1/table/users/auth/change-password")" = "403" ] && [ "$(code -X POST -H "$H" -H 'content-type: application/json' -d "{\"where\":\"id == '$LID'\"}" "$A/api/v1/table/access_links/delete")" = "403" ] && ok "an access key can't use teenybase routes" || bad "key on teenybase routes"
[ "$(code -X PUT -H "$H" --data-binary @$TMP/a.txt "$A/api/v1/uploads/p/$U-one")" = "400" ] && ok "p/ needs a name and a file path" || bad "p/ one segment"
# revoke the link: the key stops working
R=$(curl -s -X POST -H "Authorization: Bearer $TOK" -H 'content-type: application/json' -d "{\"where\":\"id == '$LID'\",\"returning\":[\"id\"]}" "$A/api/v1/table/access_links/delete"); echo "$R" | grep -q "$LID" && ok "revoke link (teenybase delete)" || bad "revoke: $R"
R=$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H "$H" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-share2/a.txt"); [ "$R" = "401" ] && ok "revoked key -> 401" || bad "revoked key: $R"
[ "$(printf %s "$CODE" | code --data-binary @- "$A/api/v1/access/key")" = "404" ] && ok "revoked link -> 404" || bad "revoked link"

# staff removes a permanent asset
STAFF=st$RANDOM
TS=$(curl -s -X POST $A/api/v1/table/users/auth/sign-up -H 'content-type: application/json' -d "{\"username\":\"$STAFF\",\"email\":\"$STAFF@x.test\",\"password\":\"pass12345\",\"passwordConfirm\":\"pass12345\",\"name\":\"$STAFF\"}" | j "['token']")
[ "$(admin users/update "{\"where\":\"username == '$STAFF'\",\"setValues\":{\"role\":\"staff\"}}")" = "200" ] || bad "fixture: make staff"
R=$(curl -s -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/${AURL#*/_files/}?reason=copyright"); echo "$R" | grep -q copyright && ok "staff removes a/" || bad "staff delete: $R"
C1=$(code -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/a.txt "$A/api/v1/uploads/b/threepipe/pr-$U/a.txt"); C2=$(code -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/a.txt "$A/api/v1/uploads/p/threepipe-$U/a.txt")
[ "$C1 $C2" = "403 403" ] && ok "b/threepipe/… and p/threepipe… are for staff" || bad "reserved scopes: $C1 $C2"
C1=$(code -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/ThreePipe-$U/a.txt"); C2=$(code -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/a.txt "$A/api/v1/uploads/b/THREEPIPE/pr-$U/a.txt")
[ "$C1 $C2" = "403 403" ] && ok "lookalikes in another case (s/ThreePipe-…, b/THREEPIPE/…) are for staff too" || bad "reserved scopes, case: $C1 $C2"
R=$(curl -s -X PUT -H "Authorization: Bearer $TS" --data-binary @$TMP/a.txt "$A/api/v1/uploads/b/threepipe/pr-$U/a.txt"); echo "$R" | grep -q '"url"' && ok "staff upload a PR build to b/threepipe/" || bad "staff b/threepipe: $R"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$AURL")" = "410" ] && ok "removed a/ -> 410" || bad "removed a/ status"
[ "$(code -X PUT -H "Authorization: Bearer $TOK" -H "x-content-sha256: $SHA" --data-binary @$TMP/a.txt "$A/api/v1/uploads/a/$U.txt")" = "410" ] && ok "a removed a/ cannot be uploaded again -> 410" || bad "a/ over a removal"
# staff buckets (write-once, content-addressed for e2e)
BSHA=$(sha256sum $TMP/a.txt | cut -d' ' -f1)
R=$(curl -s -X PUT -H "Authorization: Bearer $TS" -H "x-content-sha256: $BSHA" --data-binary @$TMP/a.txt "$A/api/v1/buckets/e2e/blobs/$BSHA.txt"); echo "$R" | grep -q "e2e-snapshots.threepipe.org/blobs/$BSHA.txt" && ok "staff uploads an e2e blob" || bad "e2e blob: $R"
curl -s -X PUT -H "Authorization: Bearer $TS" -H "x-content-sha256: $BSHA" --data-binary @$TMP/a.txt "$A/api/v1/buckets/e2e/blobs/$BSHA.txt" | grep -q '"existed":true' && ok "same blob again -> existed" || bad "e2e blob again"
[ "$(code -X PUT -H "Authorization: Bearer $TS" -H "x-content-sha256: $BSHA" --data-binary @$TMP/a.txt "$A/api/v1/buckets/e2e/blobs/$(printf '1%.0s' {1..64}).txt")" = "400" ] && ok "e2e blob name must be its sha256" || bad "e2e blob name"
[ "$(code -X PUT -H "Authorization: Bearer $T2" -H "x-content-sha256: $BSHA" --data-binary @$TMP/a.txt "$A/api/v1/buckets/samples/x/a.txt")" = "403" ] && ok "members cannot write staff buckets" || bad "member staff bucket"
# an admin blocks an account (role 'blocked'): its requests are refused; back to member for the rest of the run
[ "$(admin users/update "{\"where\":\"username == '$U2'\",\"setValues\":{\"role\":\"blocked\"}}")" = "200" ] || bad "fixture: block"
[ "$(code -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U2-blocked/a.txt")" = "403" ] && [ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/drive")" = "403" ] && ok "a blocked account is refused" || bad "blocked account"
[ "$(admin users/update "{\"where\":\"username == '$U2'\",\"setValues\":{\"role\":\"member\"}}")" = "200" ] || bad "fixture: unblock"
R=$(curl -s -X POST -H "Authorization: Bearer $TS" -H 'content-type: application/json' -d "{\"paths\":[\"blobs/$BSHA.txt\",\"blobs/$(printf 'a%.0s' {1..64}).png\"]}" "$A/api/v1/buckets/e2e/missing")
echo "$R" | grep -q "aaaa" && ! echo "$R" | grep -q "$BSHA" && ok "missing blobs" || bad "missing: $R"
# --- drive (items, folders) ---
H0="Authorization: Bearer $TOK"
R=$(curl -s -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=shared-$U.txt&visibility=link"); [ "$(echo "$R" | j "['visibility']")" = "link" ] && [ "$(curl -s "$(echo "$R" | j "['url']")")" = "hello share" ] && ok "drive: saved shared at once (visibility=link)" || bad "drive save shared: $R"
UID1=$(echo "$SIGN" | j "['record']['id']")
echo '{"asset":{"version":"2.0"}}' > $TMP/scene.gltf; echo "bin" > $TMP/scene.bin
R=$(curl -s -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=chair.glb"); ITEM=$(echo "$R" | j "['id']"); IURL=$(echo "$R" | j "['url']")
echo "$R" | grep -q '"visibility":"private"' && ok "save a file: a private item" || bad "save: $R"
[ "$(code "$IURL")" = "404" ] && ok "a private item is not served" || bad "private served: $IURL"
R=$(curl -s -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=chair.glb"); echo "$R" | grep -q '"name":"chair (2).glb"' && ok "same name in a folder -> chair (2).glb" || bad "free name: $R"
FID=$(curl -s -X POST -H "$H0" -H 'content-type: application/json' -d '{"name":"furniture"}' "$A/api/v1/drive/folders" | j "['id']")
LID=$(curl -s -X POST -H "$H0" -H 'content-type: application/json' -d "{\"name\":\"lamp\",\"entry\":\"scene.gltf\",\"folder\":\"$FID\"}" "$A/api/v1/drive/items" | j "['id']")
curl -s -o /dev/null -X PUT -H "$H0" --data-binary @$TMP/scene.gltf "$A/api/v1/drive/items/$LID/scene.gltf"
curl -s -o /dev/null -X PUT -H "$H0" --data-binary @$TMP/scene.bin "$A/api/v1/drive/items/$LID/tex/scene.bin"
curl -s -H "$H0" "$A/api/v1/drive/items/$LID" | grep -q '"files_count":2' && ok "a folder item with 2 files" || bad "folder item"
SURL=$(curl -s -X POST -H "$H0" "$A/api/v1/drive/items/$LID/sign" | j "['url']")
curl -s "${SURL}scene.gltf" | grep -q asset && [ "$(curl -s "${SURL}tex/scene.bin")" = "bin" ] && ok "signed item URL serves the entry and its relative files" || bad "signed item: $SURL"
[ "$(code "${SURL%$LID/}$ITEM/chair.glb")" = "403" ] && ok "a signature covers one item only" || bad "signature scope"
[ "$(code "$(echo "$SURL" | sed -E 's#(/t/[0-9]+\.)x#\1y#; t; s#(/t/[0-9]+\.)[A-Za-z0-9_-]#\1x#')scene.gltf")" = "403" ] && ok "tampered signature -> 403" || bad "tampered"
LURL=$(curl -s -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"visibility":"link"}' "$A/api/v1/drive/items/$LID" | j "['url']")
[ "$(code "$LURL")" = "200" ] && [ "$(curl -s "${LURL%scene.gltf}tex/scene.bin")" = "bin" ] && ok "link: anyone with the item URL" || bad "link: $LURL"
curl -s -o /dev/null -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"visibility":"private"}' "$A/api/v1/drive/items/$LID"
[ "$(code "$LURL")" = "404" ] && ok "private again" || bad "private again"
# uploads that stream while the item changes (writeFile reads the item again after registering the file)
head -c 800000 /dev/urandom > $TMP/slow.bin
slow() { curl -s -o /dev/null -w '%{http_code}' --limit-rate 200k -X PUT -H "$H0" --data-binary @$TMP/slow.bin "$A/api/v1/drive/items/$1/slow.bin"; }
RL=$(curl -s -X POST -H "$H0" -H 'content-type: application/json' -d '{"name":"race","entry":"slow.bin"}' "$A/api/v1/drive/items" | j "['id']")
RURL=$(curl -s -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"visibility":"link"}' "$A/api/v1/drive/items/$RL" | j "['url']")
slow "$RL" > $TMP/slow.code & SLOW=$!; sleep 1.5
curl -s -o /dev/null -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"visibility":"private"}' "$A/api/v1/drive/items/$RL"; wait $SLOW
[ "$(cat $TMP/slow.code)" = "200" ] && [ "$(code "$RURL")" = "404" ] && ok "made private during an upload: the new file is private too" || bad "visibility race: $(cat $TMP/slow.code) $(code "$RURL")"
curl -s -o /dev/null -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"visibility":"link"}' "$A/api/v1/drive/items/$RL"
slow "$RL" > $TMP/slow.code & SLOW=$!; sleep 1.5
curl -s -o /dev/null -X DELETE -H "$H0" "$A/api/v1/drive/items/$RL"; wait $SLOW
[ "$(cat $TMP/slow.code)" = "409" ] && [ "$(code "$RURL")" = "404" ] && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/files/select?where=item_id%20%3D%3D%20'$RL'")" = "[]" ] && ok "deleted during an upload: nothing of it stays" || bad "delete race: $(cat $TMP/slow.code) $(code "$RURL")"
# two uploads to one path at once: the row describes the bytes R2 serves, whichever registers last
RO=$(curl -s -X POST -H "$H0" -H 'content-type: application/json' -d '{"name":"overwrite","entry":"f.bin"}' "$A/api/v1/drive/items" | j "['id']")
head -c 300000 /dev/urandom > $TMP/big.bin; head -c 1000 /dev/urandom > $TMP/small.bin
curl -s -o /dev/null --limit-rate 300k -X PUT -H "$H0" --data-binary @$TMP/big.bin "$A/api/v1/drive/items/$RO/f.bin" & P1=$!
sleep 0.3; curl -s -o /dev/null -X PUT -H "$H0" --data-binary @$TMP/small.bin "$A/api/v1/drive/items/$RO/f.bin"; wait $P1
ROWSIZE=$(curl -s -H "$H0" "$A/api/v1/drive/items/$RO" | j "['files'][0]['size']"); BYTES=$(curl -s -H "$H0" "$A/api/v1/drive/items/$RO/f.bin" | wc -c)
[ -n "$ROWSIZE" ] && [ "$ROWSIZE" = "$BYTES" ] && ok "two uploads to one path: the row matches the served file ($BYTES bytes)" || bad "overwrite race: row $ROWSIZE, served $BYTES"
R=$(curl -s -X PATCH -H "$H0" -H 'content-type: application/json' -d "{\"name\":\"armchair.glb\",\"folder\":\"$FID\"}" "$A/api/v1/drive/items/$ITEM")
[ "$(echo "$R" | j "['url']")" = "$IURL" ] && curl -s -H "$H0" "$A/api/v1/drive?folder=$FID" | grep -q armchair.glb && ok "rename and move: only the label changes, the URL stays" || bad "rename: $R"
[ "$(curl -s -H "$H0" "$A/api/v1/drive/resolve?path=/furniture/armchair.glb" | j "['item']['id']")" = "$ITEM" ] && ok "resolve a path" || bad "resolve"
curl -s -o /dev/null -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"name":"Möbel 2"}' "$A/api/v1/drive/folders/$FID"
[ "$(curl -s -H "$H0" "$A/api/v1/drive/resolve?path=$(enc '/Möbel 2/lamp')" | j "['item']['id']")" = "$LID" ] && ok "rename a folder (one row), paths follow" || bad "folder rename"
SUB=$(curl -s -X POST -H "$H0" -H 'content-type: application/json' -d "{\"name\":\"sub\",\"parent\":\"$FID\"}" "$A/api/v1/drive/folders" | j "['id']")
[ "$(code -X PATCH -H "$H0" -H 'content-type: application/json' -d "{\"parent\":\"$SUB\"}" "$A/api/v1/drive/folders/$FID")" = "400" ] && ok "a folder cannot move into itself" || bad "folder cycle"
PIDS=""; for i in 1 2 3 4; do { code -X POST -H "$H0" -H 'content-type: application/json' -d '{"name":"race"}' "$A/api/v1/drive/folders"; echo; } > $TMP/frace.$i & PIDS="$PIDS $!"; done; wait $PIDS
[ "$(cat $TMP/frace.* | grep -c 201)" = "1" ] && [ "$(cat $TMP/frace.* | grep -c 409)" = "3" ] && ok "the same folder name at the same time: one made, the others 409 (no 500)" || bad "folder race: $(cat $TMP/frace.* | tr '\n' ' ')"
[ "$(code -X DELETE -H "$H0" "$A/api/v1/drive/folders/$FID")" = "409" ] && ok "a folder that is not empty is not deleted" || bad "delete non-empty"
# a folder deleted while an item is made in it: one of the two wins, nothing is left in a folder that is gone
for i in 1 2 3; do
  EF=$(curl -s -X POST -H "$H0" -H 'content-type: application/json' -d "{\"name\":\"gone-$i\"}" "$A/api/v1/drive/folders" | j "['id']")
  code -X DELETE -H "$H0" "$A/api/v1/drive/folders/$EF" > $TMP/fdel.$i & P1=$!
  code -X POST -H "$H0" -H 'content-type: application/json' -d "{\"name\":\"x\",\"folder\":\"$EF\"}" "$A/api/v1/drive/items" > $TMP/fadd.$i; wait $P1
  echo "$(cat $TMP/fdel.$i) $(cat $TMP/fadd.$i)" >> $TMP/frace2
done
! grep -q "^200 201$" $TMP/frace2 && [ "$(grep -cE '^(200 (404|409)|409 201)$' $TMP/frace2)" = "3" ] && ok "delete a folder while adding to it: one wins" || bad "folder delete race: $(tr '\n' ',' < $TMP/frace2)"
[ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/drive/items/$ITEM")" = "404" ] && [ "$(code -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/a.txt "$A/api/v1/drive/items/$ITEM/x.txt")" = "404" ] && ok "another user's items do not exist for you" || bad "other user item"
NL=$(curl -s -X POST -H "$H0" "$A/api/v1/drive/items/$LID/new-id" | j "['id']")
[ -n "$NL" ] && [ "$NL" != "$LID" ] && [ "$(code "${SURL}scene.gltf")" = "404" ] && curl -s "$(curl -s -X POST -H "$H0" "$A/api/v1/drive/items/$NL/sign" | j "['url']")tex/scene.bin" | grep -q bin && ok "new id: the old URLs stop working, the item stays" || bad "new id: $NL"
# the batch of a new id keeps the old objects as pending rows until they are deleted: none is left after a new id that finished
PEND=$(npx wrangler d1 execute threepipe-cloud --local --persist-to .local-persist --json --command "SELECT COUNT(*) AS n FROM files WHERE item_id = '$NL' AND deleted_at IS NOT NULL" 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin)[0]['results'][0]['n'])" 2>/dev/null)
[ "$PEND" = "0" ] && ok "new id: no pending rows are left once the old objects are deleted" || bad "new id: pending rows left: $PEND"
# while a new id still copies from the old objects (its rows "new id: running", from its batch until its re-copy ends),
# a visibility change or another new id of the item would delete them (purgePending): those get a 409 and the object
# stays; rows of a new id that stopped (older than the lock) are deleted with their objects as before
LK=$(curl -s -X POST -H "$H0" -H 'content-type: application/json' -d '{"name":"locked","entry":"k.txt"}' "$A/api/v1/drive/items" | j "['id']")
curl -s -o /dev/null -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/drive/items/$LK/k.txt"
[ "$(admin files/update "{\"where\":\"path == 'd/$U/$LK/k.txt'\",\"setValues\":{\"deleted_at\":\"$(date -u +%Y-%m-%dT%H:%M:%S.000Z)\",\"deleted_reason\":\"new id: running\"}}")" = "200" ] || bad "fixture: a running new id"
[ "$(code -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"visibility":"link"}' "$A/api/v1/drive/items/$LK")" = "409" ] && [ "$(code -X POST -H "$H0" "$A/api/v1/drive/items/$LK/new-id")" = "409" ] \
  && [ "$(curl -s -H "$H0" "$A/api/v1/drive/items/$LK/k.txt")" = "hello share" ] && [ "$(curl -s -H "$H0" "$A/api/v1/drive/items/$LK" | j "['visibility']")" = "private" ] \
  && ok "new id running: a visibility change and another new id -> 409, its source object stays" || bad "new id lock"
[ "$(admin files/update "{\"where\":\"path == 'd/$U/$LK/k.txt'\",\"setValues\":{\"deleted_at\":\"2000-01-01T00:00:00.000Z\"}}")" = "200" ] || bad "fixture: a new id that stopped"
[ "$(code -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"visibility":"link"}' "$A/api/v1/drive/items/$LK")" = "200" ] && [ "$(code -H "$H0" "$A/api/v1/drive/items/$LK/k.txt")" = "404" ] \
  && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/files/select?where=item_id%20%3D%3D%20'$LK'")" = "[]" ] \
  && ok "a new id that stopped: its rows expire, the next visibility change deletes the objects and the rows" || bad "new id lock expiry"
[ "$(admin files/insert "{\"values\":{\"owner_id\":\"$UID1\",\"bucket\":\"cloud\",\"prefix\":\"d\",\"path\":\"d/$U/big\",\"size\":1073741824}}")" = "200" ] || bad "fixture: big file"
[ "$(code -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=over.txt")" = "413" ] && ok "drive quota -> 413" || bad "quota"
[ "$(admin user_limits/insert "{\"values\":{\"user_id\":\"$UID1\",\"drive_quota\":2147483648,\"note\":\"e2e\"}}")" = "200" ] || bad "fixture: user limits"
[ "$(code -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=over.txt")" = "201" ] && [ "$(curl -s -H "$H0" "$A/api/v1/me" | j "['drive']['quota']")" = "2147483648" ] && ok "a user's own drive quota (user_limits)" || bad "user quota"
[ "$(code -H "$H0" "$A/api/v1/table/user_limits/list")" = "403" ] && [ "$(code -X POST -H "$H0" -H 'content-type: application/json' -d "{\"values\":{\"user_id\":\"$UID1\",\"projects\":99}}" "$A/api/v1/table/user_limits/insert")" = "403" ] && ok "users cannot read or set their limits" || bad "user_limits rules"
# parallel uploads cannot each spend the same free space: room for one of three 2 MB files
USED=$(curl -s -H "$H0" "$A/api/v1/me" | j "['drive']['used']"); head -c 2000000 /dev/urandom > $TMP/two.bin
[ "$(admin user_limits/update "{\"where\":\"user_id == '$UID1'\",\"setValues\":{\"drive_quota\":$((USED + 3000000))}}")" = "200" ] || bad "fixture: tight quota"
PIDS=""; for i in 1 2 3; do { code -X PUT -H "$H0" --data-binary @$TMP/two.bin "$A/api/v1/drive/files?name=par$i.bin"; echo; } > $TMP/qrace.$i & PIDS="$PIDS $!"; done; wait $PIDS
[ "$(cat $TMP/qrace.* | grep -c 201)" = "1" ] && [ "$(cat $TMP/qrace.* | grep -c 413)" = "2" ] && [ "$(curl -s -H "$H0" "$A/api/v1/me" | j "['drive']['used']")" = "$((USED + 2000000))" ] && ok "parallel uploads: the quota holds" || bad "quota race: $(cat $TMP/qrace.* | tr '\n' ' ')"
admin user_limits/delete "{\"where\":\"user_id == '$UID1'\"}" > /dev/null
admin files/delete "{\"where\":\"path == 'd/$U/big'\"}" > /dev/null
[ "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$A/")" = "302 $A/drive" ] && ok "the home page opens the drive" || bad "home page: $(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$A/")"
curl -sI "$A/drive" | grep -qi "content-security-policy: default-src 'none'; script-src 'self'" && [ "$(code "$A/drive/page.js")" = "200" ] && ok "drive page" || bad "drive page"
[ "$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$A/ui.css")" = "200 text/css; charset=utf-8" ] && [ "$(code "$A/ui.js")" = "200" ] && ok "the pages' look (/ui.css, /ui.js)" || bad "ui.css"
[ "$(curl -s -o /dev/null -w '%{http_code} %{content_type}' "$A/favicon.svg")" = "200 image/svg+xml" ] && [ "$(code "$A/favicon.ico")" = "301" ] && curl -s "$A/drive" | grep -q 'rel="icon" href="/favicon.svg"' && ok "favicon" || bad "favicon"
R=$(curl -s -H "$H0" "$A/api/v1/me"); [ "$(echo "$R" | j "['username']")" = "$U" ] && [ "$(echo "$R" | j "['drive']['quota']")" = "1073741824" ] && echo "$R" | grep -q '"feedback":' && ok "me: the handle, the drive quota, the feedback project" || bad "me: $R"
# a Google sign-up: teenybase made a username from the email and handle_set is empty (only SQL can clear it)
GU=g$RANDOM; GT=$(curl -s -X POST $A/api/v1/table/users/auth/sign-up -H 'content-type: application/json' -d "{\"username\":\"$GU\",\"email\":\"$GU@x.test\",\"password\":\"pass12345\",\"passwordConfirm\":\"pass12345\",\"name\":\"$GU\"}" | j "['token']")
npx wrangler d1 execute threepipe-cloud --local --persist-to .local-persist --command "UPDATE users SET handle_set = NULL WHERE username = '$GU'" > /dev/null 2>&1 || bad "fixture: a Google sign-up"
HG="Authorization: Bearer $GT"
[ "$(curl -s -H "$HG" "$A/api/v1/me" | j "['handle_pending']")" = "True" ] && [ "$(curl -s -H "$HG" "$A/api/v1/drive" | j "['handle']")" = "True" ] && ok "a Google sign-up picks its handle first: the drive answers 403 {handle}" || bad "handle pending"
hset() { code -X POST -H "$HG" -H 'content-type: application/json' -d "{\"handle\":\"$1\"}" "$A/api/v1/handle"; }
[ "$(hset 'Bad name')" = "400" ] && [ "$(hset threepipe-me)" = "400" ] && [ "$(hset "$U")" = "409" ] && ok "handle: checked, reserved names, taken" || bad "handle checks"
[ "$(code -H "Cookie: tp_cloud_auth=$GT" "$A/api/v1/connect?return=$(enc "http://localhost:5173/app/")")" = "302" ] && ok "connect: a pending handle goes to the handle card first" || bad "connect pending handle"
[ "$(hset "h$GU")" = "200" ] && [ "$(curl -s -H "$HG" "$A/api/v1/me" | j "['username']")" = "h$GU" ] && [ "$(code -H "$HG" "$A/api/v1/drive")" = "200" ] && [ "$(hset "x$GU")" = "409" ] && ok "handle set once, then the drive works" || bad "handle set"
[ "$(curl -s "$A/api/v1/sign-in-options" | j "['google']")" = "False" ] && ok "sign-in options (no Google OAuth app locally)" || bad "sign-in options"
[ "$(code -X DELETE -H "$H0" "$A/api/v1/drive/items/$ITEM")" = "200" ] && [ "$(code -H "$H0" "$A/api/v1/drive/items/$ITEM")" = "404" ] && ok "delete an item" || bad "delete item"

# --- app sign-in (connect) ---
CK="Cookie: tp_cloud_auth=$TOK"
APP="$A/_files/p/$U-page/index.html"
CON="$A/api/v1/connect?return=$(enc "$APP")"
curl -s "$CON" | grep -q "Continue with GitHub" && ok "connect: signed out -> sign-in page" || bad "connect signed out"
curl -s -H "$CK" "$CON" | grep -q "Connect p/$U-page" && ok "connect: consent page" || bad "connect consent"
[ "$(code -X POST -H "$CK" --data-urlencode "return=$APP" "$A/api/v1/connect")" = "403" ] && ok "connect: cookie post without our Origin -> 403" || bad "connect csrf"
LOC=$(curl -s -o /dev/null -w '%{redirect_url}' -X POST -H "$CK" -H "Origin: $A" --data-urlencode "return=$APP" "$A/api/v1/connect")
AK=$(python3 -c "import sys,urllib.parse as u;print(u.parse_qs(sys.argv[1].split('#',1)[1])['tp_cloud_key'][0])" "$LOC" 2>/dev/null) && ok "connect: approve -> back to the app with a key" || bad "connect approve: $LOC"
AF=$(python3 -c "import sys,urllib.parse as u;print(u.parse_qs(sys.argv[1].split('#',1)[1])['tp_cloud_folder'][0])" "$LOC" 2>/dev/null)
[ -n "$AF" ] && [ "$AF" != "*" ] && curl -s -H "$H0" "$A/api/v1/drive?folder=$AF" | grep -q '"name":"Apps"' && ok "connect: the app's folder Apps/<app>" || bad "connect folder: $LOC"
HA="Authorization: Bearer $AK"
[ "$(code -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=save.txt")" = "201" ] && ok "app key saves in its folder" || bad "app key write"
[ "$(code -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=x.txt&folder=")" = "403" ] && [ "$(code -H "$HA" "$A/api/v1/drive/items/$NL")" = "403" ] && ok "app key: the rest of the drive -> 403" || bad "app key outside folder"
[ "$(code -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-app/a.txt")" = "403" ] && ok "app key: s/ -> 403" || bad "app key s/"
[ "$(code -H "$HA" "$A/api/v1/table/files/select")" = "403" ] && ok "app key: teenybase routes -> 403" || bad "app key teenybase"
[ "$(code -X POST -H "$HA" "$A/api/v1/access-links")" = "403" ] && ok "app key: no access links" || bad "app key access links"
[ "$(code -H "$HA" "$A/api/v1/me")" = "403" ] && ok "app key: no me" || bad "app key me"
R=$(curl -s -H "$HA" "$A/api/v1/drive"); echo "$R" | grep -q save.txt && ! echo "$R" | grep -q 'Möbel' && ok "app key lists only its folder" || bad "app key list: $R"
[ "$(code -H "$HA" "$A/api/v1/drive/resolve?path=%2FM%C3%B6bel")" = "404" ] && ok "app key: a folder outside its own resolves to 404 (no probing)" || bad "app key resolve outside"
curl -s -o /dev/null -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"name":"My page app"}' "$A/api/v1/drive/folders/$AF"
[ "$(code -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=after-rename.txt")" = "201" ] && ok "the user renames the app's folder, the app still works" || bad "app folder rename"
# the user empties and deletes the app's folder: the app's next save makes it again (same key)
for it in $(curl -s -H "$H0" "$A/api/v1/drive?folder=$AF" | python3 -c "import json,sys;print(' '.join(i['id'] for i in json.load(sys.stdin)['items']))"); do curl -s -o /dev/null -X DELETE -H "$H0" "$A/api/v1/drive/items/$it"; done
[ "$(code -X DELETE -H "$H0" "$A/api/v1/drive/folders/$AF")" = "200" ] || bad "fixture: delete the app's folder"
R=$(curl -s -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=again.txt"); echo "$R" | grep -q '"name":"again.txt"' && [ "$(echo "$R" | j "['folder_id']")" != "$AF" ] && ok "the app's folder was deleted: made again on the next save" || bad "app folder recreate: $R"
AF=$(echo "$R" | j "['folder_id']")
LOC2=$(curl -s -o /dev/null -w '%{redirect_url}' -H "$CK" "$CON"); echo "$LOC2" | grep -q "#tp_cloud_key=" && ok "connect: approved before -> straight back with a key" || bad "connect silent: $LOC2"
LOC2=$(curl -s -o /dev/null -w '%{redirect_url}' -H "$CK" "$CON&state=st-$U-abc"); echo "$LOC2" | grep -q "tp_cloud_state=st-$U-abc" && ok "connect: the state comes back with the key" || bad "connect state: $LOC2"
curl -s -H "$CK" "$CON&state=st-$U-abc&prompt=consent" | grep -q "name=\"state\" value=\"st-$U-abc\"" && ok "connect: the consent form keeps the state" || bad "connect consent state"
[ "$(code -H "$CK" "$CON&state=bad%20state")" = "400" ] && ok "connect: a malformed state -> 400" || bad "connect bad state"
UID2=$(curl -s -H "Authorization: Bearer $T2" "$A/api/v1/table/users/select?select=id" | python3 -c "import json,sys;print(json.load(sys.stdin)[0]['id'])")
[ "$(code -H "$CK" "$A/api/v1/connect?return=$(enc "$A/_files/p/none-$U/")")" = "400" ] && ok "connect: unknown app -> 400" || bad "connect unknown app"
[ "$(code -H "$CK" "$A/api/v1/connect?return=$(enc "https://example.com/app/")")" = "400" ] && ok "connect: other sites -> 400" || bad "connect other site"
[ "$(code -H "$CK" "$A/api/v1/connect?return=$(enc "https://app@editor.threepipe.org/")")" = "400" ] && [ "$(code -H "$CK" "$A/api/v1/connect?return=$(enc "${A/\/\//\/\/x@}/_files/p/$U-page/")")" = "400" ] && ok "connect: a user name in the return URL -> 400" || bad "connect userinfo"
curl -s -H "$CK" "$A/api/v1/connect?return=$(enc "https://editor.threepipe.org/")" | grep -q "Apps/editor.threepipe.org" && ok "connect: our apps on threepipe.org" || bad "connect threepipe.org"
[ "$(code -H "$CK" "$A/api/v1/connect?return=$(enc "http://editor.threepipe.org/")")" = "400" ] && [ "$(code -H "$CK" "$A/api/v1/connect?return=$(enc "https://threepipe.org.evil.example/")")" = "400" ] && ok "connect: http or look-alike threepipe.org -> 400" || bad "connect threepipe.org look-alike"
curl -s -H "$CK" "$A/api/v1/connect?return=$(enc "http://localhost:5173/")" | grep -q "Apps/localhost:5173" && ok "connect: localhost app" || bad "connect localhost"
curl -s -H "$CK" "$A/api/v1/connect?return=$(enc "http://5173.me.aibox.localhost/x/")" | grep -q "Apps/5173.me.aibox.localhost:80" && ok "connect: *.localhost app" || bad "connect *.localhost"
R=$(curl -s -H "$H0" "$A/api/v1/access-links"); GID=$(echo "$R" | python3 -c "import json,sys;print([l for l in json.load(sys.stdin)['links'] if l.get('app')=='p/$U-page'][0]['id'])" 2>/dev/null)
[ -n "$GID" ] && echo "$R" | grep -q '"access":"folder"' && ok "access links list the connected app and its folder" || bad "list access links: $R"
[ "$(code -H "$HA" "$A/api/v1/access-links")" = "403" ] && [ "$(code -X DELETE -H "$HA" "$A/api/v1/access-links/$GID")" = "403" ] && ok "app key: cannot list or revoke links" || bad "app key links"
[ "$(code -X DELETE -H "Authorization: Bearer $T2" "$A/api/v1/access-links/$GID")" = "404" ] && ok "revoke someone else's link -> 404" || bad "revoke other"
[ "$(code -X DELETE -H "$H0" "$A/api/v1/access-links/$GID")" = "200" ] && ok "revoke the app (DELETE /api/v1/access-links/<id>)" || bad "revoke app"
[ "$(code -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=late.txt")" = "401" ] && ok "revoked app -> 401" || bad "revoked app"
LOC3=$(curl -s -o /dev/null -w '%{redirect_url}' -X POST -H "$CK" -H "Origin: $A" --data-urlencode "return=$APP" "$A/api/v1/connect")
echo "$LOC3" | grep -q "tp_cloud_folder=$AF" && ok "approved again: the same folder" || bad "re-approve folder: $LOC3"
# --- local sign-in (DEV_LOGIN) ---
DU=dev$RANDOM
R=$(curl -s -o /dev/null -D - -X POST --data-urlencode "username=$DU" --data-urlencode "password=pass12345" --data-urlencode "redirect=/api/v1/drive" "$A/login")
echo "$R" | grep -qi "set-cookie: tp_cloud_auth=" && echo "$R" | grep -qi "location: /api/v1/drive" && ok "local sign-in signs up and sets the session cookie" || bad "dev login: $R"
DCK=$(echo "$R" | grep -i "set-cookie: tp_cloud_auth=" | sed -E 's/.*tp_cloud_auth=([^;]*).*/\1/' | tr -d '\r')
curl -s -H "Cookie: tp_cloud_auth=$DCK" "$A/api/v1/drive" | grep -q '"items"' && ok "the cookie signs in" || bad "dev cookie"
[ "$(code -X POST --data-urlencode "username=$DU" --data-urlencode "password=wrongpass1" "$A/login")" = "303" ] && curl -s -o /dev/null -w '%{redirect_url}' -X POST --data-urlencode "username=$DU" --data-urlencode "password=wrongpass1" "$A/login" | grep -q "wrong%20password" && ok "wrong password" || bad "dev login wrong password"
LOCR=$(curl -s -o /dev/null -w '%{redirect_url}' -X POST --data-urlencode "username=$DU" --data-urlencode "password=pass12345" --data-urlencode "redirect=//evil.example/" "$A/login")
[ "$LOCR" = "$A/reports" ] && ok "redirect stays on this host" || bad "dev login redirect: $LOCR"
# --- projects and reports ---
# the local database keeps earlier runs' reports (same IP): they no longer count towards today's caps
[ "$(admin reports/update '{"where":"id != null","setValues":{"created_at":"2000-01-01T00:00:00.000Z"}}')" = "200" ] || bad "fixture: older reports"
P=p-$U
[ "$(code -X POST -H "$H0" -H 'content-type: application/json' -d "{\"slug\":\"$P\",\"name\":\"My app\"}" "$A/api/v1/projects")" = "201" ] && ok "create a project" || bad "create project"
[ "$(code -X POST -H "$H0" -H 'content-type: application/json' -d "{\"slug\":\"$P\"}" "$A/api/v1/projects")" = "409" ] && ok "slug taken -> 409" || bad "slug taken"
[ "$(code -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -d '{"slug":"threepipe-x"}' "$A/api/v1/projects")" = "403" ] && ok "threepipe* slugs are for staff" || bad "threepipe slug"
admin user_limits/insert "{\"values\":{\"user_id\":\"$UID2\",\"projects\":1}}" > /dev/null
PIDS=""; for i in 1 2 3; do { code -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -d "{\"slug\":\"$P-race$i\"}" "$A/api/v1/projects"; echo; } > $TMP/prace.$i & PIDS="$PIDS $!"; done; wait $PIDS
[ "$(cat $TMP/prace.* | grep -c 201)" = "1" ] && [ "$(cat $TMP/prace.* | grep -c 403)" = "2" ] && ok "projects created at the same time: the cap holds" || bad "project race: $(cat $TMP/prace.* | tr '\n' ' ')"
admin user_limits/delete "{\"where\":\"user_id == '$UID2'\"}" > /dev/null
curl -s -H "$H0" "$A/api/v1/projects" | grep -q "\"$P\"" && ok "list my projects" || bad "list projects"
admin user_limits/insert "{\"values\":{\"user_id\":\"$UID2\",\"projects\":0}}" > /dev/null
[ "$(code -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -d "{\"slug\":\"$P-limited\"}" "$A/api/v1/projects")" = "403" ] && ok "a user's own project limit (user_limits)" || bad "user project limit"
admin user_limits/delete "{\"where\":\"user_id == '$UID2'\"}" > /dev/null
R=$(curl -s -H "$H0" "$A/api/v1/projects/$P"); echo "$R" | grep -q '"role":"manager"' && echo "$R" | grep -q '"discord_webhook":false' && echo "$R" | grep -q "\"owner\":\"$U\"" && ok "a project's settings" || bad "project get: $R"
[ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/projects/$P")" = "404" ] && ok "non-members: no such project" || bad "project get non-member"
curl -s -H "Authorization: Bearer $TS" "$A/api/v1/projects/$P" | grep -q '"role":"manager"' && ok "staff open any project (the reports page's #slug)" || bad "staff project get"
curl -s -o /dev/null -X POST -H "$H0" -H 'content-type: application/json' -d "{\"username\":\"$STAFF\",\"role\":\"reader\"}" "$A/api/v1/projects/$P/members"
R=$(curl -s -H "Authorization: Bearer $TS" "$A/api/v1/projects"); echo "$R" | grep -q "\"slug\":\"$P\",\"name\":\"My app\",\"role\":\"manager\"" && ok "staff listed as a reader: their list says manager, as they can" || bad "staff list role: $R"
curl -s -o /dev/null -X DELETE -H "$H0" "$A/api/v1/projects/$P/members/$STAFF"
RJ='{"type":"bug","surface":"examples","text":"it broke","email":"me@x.test","log":["GET https://a.test/x?token=abcdefgh12345678 failed","at /Users/jane/app.js:1:2"],"versions":{"threepipe":"0.4.0"},"context":{"auth":{"access_token":"abcdef123456","password":"correct-horse-battery"}}}'
[ "$(code -X POST -H 'content-type: application/json' -H "Idempotency-Key: key-$U-0" -d "$RJ" "$A/api/v1/projects/$P/reports")" = "401" ] && ok "anonymous report without Turnstile -> 401" || bad "no turnstile"
R=$(curl -s -X POST -H 'content-type: application/json' -H "Idempotency-Key: key-$U-1" -H 'cf-turnstile-response: test' -H "Origin: https://files.threepipe.org" -d "$RJ" "$A/api/v1/projects/$P/reports"); RID=$(echo "$R" | j "['id']") && ok "anonymous report with Turnstile -> $RID" || bad "anon report: $R"
R=$(curl -s -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -H "Idempotency-Key: key-$U-2" -d '{"type":"other","surface":"editor","text":"signed in","image":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="}' "$A/api/v1/projects/$P/reports"); RID2=$(echo "$R" | j "['id']") && ok "signed-in report (type other), no Turnstile -> $RID2" || bad "signed-in report: $R"
admin user_limits/insert "{\"values\":{\"user_id\":\"$UID2\",\"reports_daily\":1}}" > /dev/null
[ "$(code -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -H "Idempotency-Key: key-$U-limited" -d "$RJ" "$A/api/v1/projects/$P/reports")" = "429" ] && ok "a user's own daily report cap (user_limits)" || bad "user report cap"
admin user_limits/delete "{\"where\":\"user_id == '$UID2'\"}" > /dev/null
SID=$(curl -s -H "Authorization: Bearer $TS" "$A/api/v1/table/users/select?select=id" | j "[0]['id']")
admin user_limits/insert "{\"values\":{\"user_id\":\"$SID\",\"reports_daily\":1}}" > /dev/null
curl -s -o /dev/null -X POST -H "$H0" -H 'content-type: application/json' -d "{\"slug\":\"$P-burst\"}" "$A/api/v1/projects"
# big files: their uploads keep the requests between the checks and the INSERT long enough to overlap
head -c 3000000 /dev/urandom > $TMP/big.glb; echo '{"type":"bug","surface":"examples","text":"burst"}' > $TMP/burst.json
PIDS=""; for i in 1 2 3 4; do curl -s -o $TMP/burst-body.$i -w '%{http_code}\n' -X POST -H "Authorization: Bearer $TS" -H "Idempotency-Key: key-$U-burst-$i" -F "report=<$TMP/burst.json" \
    -F "file=@$TMP/big.glb;filename=a.glb" -F "file=@$TMP/big.glb;filename=b.glb" -F "file=@$TMP/big.glb;filename=c.glb" "$A/api/v1/projects/$P-burst/reports" > $TMP/burst.$i & PIDS="$PIDS $!"; done; wait $PIDS
[ "$(cat $TMP/burst.[0-9] | grep -c 201)" = "1" ] && [ "$(cat $TMP/burst.[0-9] | grep -c 429)" = "3" ] && ok "a burst of reports at the same time: the cap holds (one of four)" || bad "report burst: $(cat $TMP/burst.[0-9] | tr '\n' ' ') $(cat $TMP/burst-body.1)"
admin user_limits/delete "{\"where\":\"user_id == '$SID'\"}" > /dev/null
curl -s -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -H "Idempotency-Key: key-$U-2" -d '{"type":"idea","surface":"editor"}' "$A/api/v1/projects/$P/reports" | grep -q '"repeat":true' && ok "same Idempotency-Key -> the same report" || bad "idempotency"
echo "$RJ" > $TMP/report.json
R=$(curl -s -X POST -H "Authorization: Bearer $T2" -H "Idempotency-Key: key-$U-3" -F "report=<$TMP/report.json" -F "file=@$TMP/a.txt;filename=scene.glb" "$A/api/v1/projects/$P/reports"); RID3=$(echo "$R" | j "['id']") && ok "multipart report with a file" || bad "multipart: $R"
[ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/projects/$P/reports")" = "404" ] && ok "non-members cannot read reports" || bad "non-member read"
R=$(curl -s -H "$H0" "$A/api/v1/projects/$P/reports"); [ "$(echo "$R" | python3 -c "import json,sys;print(len(json.load(sys.stdin)['rows']))")" = "3" ] && ok "owner lists 3 reports" || bad "list: $R"
R=$(curl -s -H "$H0" "$A/api/v1/projects/$P/reports/$RID"); echo "$R" | grep -q 'https://a.test/x failed' && echo "$R" | grep -q '/Users/<user>' && ! echo "$R" | grep -q abcdefgh12345678 && ! echo "$R" | grep -q -e abcdef123456 -e correct-horse && ok "redacted on the server (query strings, home folders, secret-named context values)" || bad "redaction: $R"
[ "$(curl -s -o /dev/null -w '%{http_code} %{content_type}' -H "$H0" "$A/api/v1/projects/$P/reports/$RID2/image")" = "200 image/png" ] && ok "screenshot" || bad "screenshot"
curl -s -D - -o /dev/null -H "$H0" "$A/api/v1/projects/$P/reports/$RID3/files/0" | grep -qi 'attachment; filename="scene.glb"' && ok "attached file download" || bad "file download"
curl -s -o /dev/null -X POST -H "$H0" -H 'content-type: application/json' -d "{\"username\":\"$U2\",\"role\":\"reader\"}" "$A/api/v1/projects/$P/members"
[ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/projects/$P/reports")" = "200" ] && ok "reader lists reports" || bad "reader list"
[ "$(code -X PATCH -H "Authorization: Bearer $T2" -H 'content-type: application/json' -d '{"status":"closed"}' "$A/api/v1/projects/$P/reports/$RID")" = "403" ] && ok "reader cannot change a report" || bad "reader patch"
curl -s -X PATCH -H "$H0" -H 'content-type: application/json' -d '{"status":"in_progress","note":"looking"}' "$A/api/v1/projects/$P/reports/$RID" | grep -q "\"status_by\":\"$U\"" && ok "manager sets status" || bad "manager patch"
curl -s -X DELETE -H "$H0" "$A/api/v1/projects/$P/reports/$RID2" | grep -q deleted_at && [ "$(code -H "$H0" "$A/api/v1/projects/$P/reports/$RID2/image")" = "404" ] && ok "delete a report (tombstone)" || bad "delete report"
[ "$(code -H "$H0" "$A/api/v1/projects/p-none-$U/reports")" = "404" ] && ok "unknown project -> 404" || bad "unknown project"
curl -sI "$A/reports" | grep -qi "content-security-policy: default-src 'none'; script-src 'self'" && [ "$(code "$A/reports/page.js")" = "200" ] && ok "reports page" || bad "reports page"
# the catalog of sample assets: anyone reads and filters it, only the admin token writes
AROW() { echo "{\"values\":{\"kind\":\"model\",\"set_name\":\"e2e-$U\",\"name\":\"$1\",\"label\":\"$1\",\"license\":\"CC0-1.0\",\"source_url\":\"https://example.com/$1\",\"url\":\"https://example.com/$1.glb\",\"tags\":\"[\\\"$3\\\",\\\"e2e\\\"]\",\"authors\":\"[\\\"e2e author\\\"]\",\"size\":10,\"triangles\":$2,\"poly\":\"$3\"}}"; }
[ "$(admin threepipe_assets/insert "$(AROW small 12 low)")" = "200" ] && [ "$(admin threepipe_assets/insert "$(AROW big 900000 high)")" = "200" ] && ok "the admin token adds assets" || bad "assets: admin insert"
[ "$(admin threepipe_assets/insert "$(AROW small 12 low)")" != "200" ] && ok "a set has one asset of a name" || bad "assets: duplicate name"
[ "$(admin threepipe_assets/insert "{\"values\":{\"kind\":\"hdri\",\"set_name\":\"e2e-$U\",\"name\":\"external\",\"label\":\"External\",\"source_url\":\"https://example.com/x\",\"url\":\"https://example.com/x.hdr\",\"metadata\":\"{}\"}}")" = "200" ] && ok "an external asset needs only its links, and an HDRI no triangles" || bad "assets: external insert"
[ "$(admin threepipe_assets/insert "{\"values\":{\"kind\":\"model\",\"set_name\":\"e2e-$U\",\"name\":\"badjson\",\"label\":\"Bad\",\"url\":\"https://example.com/b.glb\",\"tags\":\"not json\"}}")" != "200" ] && ok "tags, authors and metadata must be valid JSON" || bad "assets: invalid JSON in tags was stored"
[ "$(code -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -d "$(AROW other 1 low)" "$A/api/v1/table/threepipe_assets/insert")" != "200" ] && ok "a member cannot add an asset" || bad "assets: member insert"
MQ=$(python3 -c "import urllib.parse,sys;print(urllib.parse.urlencode({'where':sys.argv[1],'order':'-triangles'}))" "set_name == 'e2e-$U' & triangles > 100")
R=$(curl -s "$A/api/v1/table/threepipe_assets/select?$MQ"); echo "$R" | python3 -c "import json,sys;d=json.load(sys.stdin);r=d if isinstance(d,list) else d.get('items',d);sys.exit(0 if len(r)==1 and r[0]['name']=='big' else 1)" && ok "anyone can filter the assets, no sign-in" || bad "assets: public select: $R"
MQ=$(python3 -c "import urllib.parse,sys;print(urllib.parse.urlencode({'where':sys.argv[1]}))" "set_name == 'e2e-$U' & json_contains(tags, 'high')")
R=$(curl -s "$A/api/v1/table/threepipe_assets/select?$MQ"); echo "$R" | python3 -c "import json,sys;d=json.load(sys.stdin);r=d if isinstance(d,list) else d.get('items',d);sys.exit(0 if len(r)==1 and r[0]['name']=='big' else 1)" && ok "anyone can filter the assets by a tag" || bad "assets: filter by tag: $R"
MQ=$(python3 -c "import urllib.parse,sys;print(urllib.parse.urlencode({'where':sys.argv[1]}))" "set_name == 'e2e-$U'")
R=$(curl -s "$A/api/v1/table/threepipe_assets/list?$MQ"); echo "$R" | python3 -c "import json,sys;d=json.load(sys.stdin);sys.exit(0 if d['total']==3 and len(d['items'])==3 else 1)" && ok "anyone can list the assets with a total" || bad "assets: public list: $R"
LINK="{\"values\":{\"from_asset\":\"e2e-$U/big\",\"relation\":\"uses\",\"to_asset\":\"e2e-$U/external\"}}"
[ "$(admin threepipe_asset_links/insert "$LINK")" = "200" ] && [ "$(admin threepipe_asset_links/insert "$LINK")" != "200" ] && ok "a link between assets is stored once" || bad "assets: link insert"
[ "$(code -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -d "$LINK" "$A/api/v1/table/threepipe_asset_links/insert")" != "200" ] && ok "a member cannot add a link" || bad "assets: member link"
MQ=$(python3 -c "import urllib.parse,sys;print(urllib.parse.urlencode({'where':sys.argv[1]}))" "to_asset == 'e2e-$U/external'")
R=$(curl -s "$A/api/v1/table/threepipe_asset_links/select?$MQ"); echo "$R" | python3 -c "import json,sys;d=json.load(sys.stdin);r=d if isinstance(d,list) else d.get('items',d);sys.exit(0 if len(r)==1 and r[0]['from_asset'].endswith('/big') else 1)" && ok "anyone can read what uses an asset" || bad "assets: reverse link: $R"
# --- the edge cache (Workers Cache works only deployed; these check the headers it acts on: src/cache.ts, src/files.ts) ---
hdr() { curl -s -o /dev/null -D - "$@" | tr -d '\r'; }
hv() { grep -i "^$1:" | head -1 | cut -d' ' -f2-; }
HP=$(hdr "$PURL")
[ "$(echo "$HP" | hv cache-control)" = "public, max-age=60" ] && [ "$(echo "$HP" | hv cloudflare-cdn-cache-control)" = "max-age=60" ] && [ "$(echo "$HP" | hv cache-tag)" = "p/$U-page" ] && echo "$HP" | hv vary | grep -qi '\bHost\b' \
  && ok "p/ file: a minute in browsers and at the edge, tagged with its scope, Vary: Host" || bad "p/ headers: $HP"
echo "edge" > $TMP/edge.txt; ESHA=$(sha256sum $TMP/edge.txt | cut -d' ' -f1)
EURL=$(curl -s -X PUT -H "Authorization: Bearer $TS" -H "x-content-sha256: $ESHA" --data-binary @$TMP/edge.txt "$A/api/v1/uploads/a/$U-edge.txt" | j "['url']"); HA2=$(hdr "$EURL")
[ "$(echo "$HA2" | hv cache-control)" = "public, max-age=31536000, immutable" ] && [ -z "$(echo "$HA2" | hv cloudflare-cdn-cache-control)" ] && [ "$(echo "$HA2" | hv cache-tag)" = "a/${ESHA:0:8}/$U-edge.txt" ] \
  && ok "a/ file: a year, tagged with its key" || bad "a/ headers: $HA2"
[ "$(code -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/a/${ESHA:0:8}/$U-edge.txt")" = "200" ] && [ "$(code "$EURL")" = "410" ] && ok "staff removes an a/ file (purges it at the edge)" || bad "a/ removal"
# --- uploads: a/ folders (src/assetFolders.ts): declare the manifest, upload the files it lists, sealed; staff remove the whole folder ---
# the declare body of a local folder and the folder id it should get (sha256 of the sorted `<path>\t<sha256>\t<size>\n` lines)
manifest() { python3 - "$1" <<'PY'
import hashlib, json, os, sys
root = sys.argv[1]; files = []
for d, _, names in os.walk(root):
    for n in names:
        p = os.path.join(d, n); b = open(p, 'rb').read()
        files.append({'path': os.path.relpath(p, root).replace(os.sep, '/'), 'sha256': hashlib.sha256(b).hexdigest(), 'size': len(b)})
text = ''.join(f"{f['path']}\t{f['sha256']}\t{f['size']}\n" for f in sorted(files, key=lambda f: f['path']))
print(hashlib.sha256(text.encode()).hexdigest()[:16], json.dumps({'files': files}))
PY
}
FH="Authorization: Bearer $TOK"; FD=$TMP/folder; mkdir -p $FD/textures
printf '{"asset":{"version":"2.0"},"buffers":[{"uri":"scene.bin","byteLength":3000}]}' > $FD/scene.gltf
head -c 3000 /dev/urandom > $FD/scene.bin; head -c 2000 /dev/urandom > $FD/textures/wood.png
read -r FID FBODY <<< "$(manifest $FD)"
R=$(curl -s -X POST -H "$FH" -H 'content-type: application/json' -d "$FBODY" "$A/api/v1/uploads/a/")
[ "$(echo "$R" | j "['id']")" = "$FID" ] && [ "$(echo "$R" | j "['existed']")" = "False" ] && [ "$(echo "$R" | j "['missing'].__len__()")" = "3" ] && [ "$(echo "$R" | j "['url']")" = "$A/_files/a/$FID/" ] \
  && ok "a/ folder: declare -> its id (the manifest's sha256), the 3 files missing" || bad "a/ folder declare ($FID): $R"
R=$(curl -s -X POST -H "$FH" -F "scene.gltf=@$FD/scene.gltf" -F "textures/wood.png=@$FD/textures/wood.png" "$A/api/v1/uploads/a/$FID/")
[ "$(echo "$R" | j "['files'].__len__()")" = "2" ] && ok "a/ folder: 2 files in one POST" || bad "a/ folder POST: $R"
FSHA=$(sha256sum $FD/scene.bin | cut -d' ' -f1)
R=$(curl -s -X PUT -H "$FH" -H "x-content-sha256: $FSHA" --data-binary @$FD/scene.bin "$A/api/v1/uploads/a/$FID/scene.bin")
[ "$(echo "$R" | j "['path']")" = "a/$FID/scene.bin" ] && ok "a/ folder: a file with PUT" || bad "a/ folder PUT: $R"
R=$(curl -s -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -d "$FBODY" "$A/api/v1/uploads/a/")
[ "$(echo "$R" | j "['existed']")" = "True" ] && [ "$(echo "$R" | j "['missing']")" = "[]" ] && [ "$(echo "$R" | j "['id']")" = "$FID" ] && ok "a/ folder: the same folder again (another user) -> existed, nothing missing" || bad "a/ folder existed: $R"
FBAD=""; for f in scene.gltf scene.bin textures/wood.png; do
  HF=$(hdr "$A/_files/a/$FID/$f")
  { echo "$HF" | head -1 | grep -q 200 && [ "$(echo "$HF" | hv cache-control)" = "public, max-age=31536000, immutable" ] && [ -z "$(echo "$HF" | hv cloudflare-cdn-cache-control)" ] && [ "$(echo "$HF" | hv cache-tag)" = "a/$FID" ] \
    && cmp -s <(curl -s "$A/_files/a/$FID/$f") "$FD/$f"; } || FBAD="$FBAD $f: $HF"
done
[ -z "$FBAD" ] && ok "a/ folder: every file served as it was, a year, immutable, Cache-Tag a/<id>" || bad "a/ folder serving:$FBAD"
# sealed: nothing outside the manifest, nothing written over, every file's bytes the manifest's
echo extra > $TMP/extra.txt
C1=$(code -X POST -H "$FH" -F "extra.txt=@$TMP/extra.txt" "$A/api/v1/uploads/a/$FID/"); C2=$(code -X PUT -H "$FH" -H "x-content-sha256: $(sha256sum $TMP/extra.txt | cut -d' ' -f1)" --data-binary @$TMP/extra.txt "$A/api/v1/uploads/a/$FID/extra.txt")
[ "$C1 $C2" = "400 400" ] && [ "$(code "$A/_files/a/$FID/extra.txt")" = "404" ] && ok "a/ folder: a file outside the manifest is refused (POST, PUT)" || bad "a/ folder outside the manifest: $C1 $C2"
head -c 3000 /dev/urandom > $TMP/other.bin
C1=$(code -X POST -H "$FH" -F "scene.bin=@$TMP/other.bin" "$A/api/v1/uploads/a/$FID/"); C2=$(code -X PUT -H "$FH" -H "x-content-sha256: $(sha256sum $TMP/other.bin | cut -d' ' -f1)" --data-binary @$TMP/other.bin "$A/api/v1/uploads/a/$FID/scene.bin")
R=$(curl -s -X POST -H "$FH" -F "scene.bin=@$FD/scene.bin" "$A/api/v1/uploads/a/$FID/")
[ "$C1 $C2" = "400 400" ] && [ "$(curl -s -X PUT -H "$FH" -H "x-content-sha256: $FSHA" --data-binary @$FD/scene.bin "$A/api/v1/uploads/a/$FID/scene.bin" | j "['existed']")" = "True" ] && [ "$(echo "$R" | j "['files'][0]['existed']")" = "True" ] \
  && cmp -s <(curl -s "$A/_files/a/$FID/scene.bin?fresh=1") $FD/scene.bin && ok "a/ folder: other bytes over a file are refused, the same bytes answer existed; the file stays" || bad "a/ folder overwrite: $C1 $C2 $R"
# a folder of its own for the mismatches (its file not uploaded yet): other bytes of the declared size, another size, another x-content-sha256
FD2=$TMP/folder2; mkdir -p $FD2; head -c 1000 /dev/urandom > $FD2/model.obj; head -c 1000 /dev/urandom > $TMP/model2.obj
read -r FID2 FBODY2 <<< "$(manifest $FD2)"
curl -s -o /dev/null -X POST -H "$FH" -H 'content-type: application/json' -d "$FBODY2" "$A/api/v1/uploads/a/"
MSHA=$(sha256sum $FD2/model.obj | cut -d' ' -f1)
C1=$(code -X POST -H "$FH" -F "model.obj=@$TMP/model2.obj" "$A/api/v1/uploads/a/$FID2/"); C2=$(code -X PUT -H "$FH" -H "x-content-sha256: $MSHA" --data-binary @$TMP/model2.obj "$A/api/v1/uploads/a/$FID2/model.obj")
C3=$(code -X PUT -H "$FH" -H "x-content-sha256: $MSHA" --data-binary @$TMP/extra.txt "$A/api/v1/uploads/a/$FID2/model.obj"); C4=$(code -X PUT -H "$FH" -H "x-content-sha256: $FSHA" --data-binary @$FD2/model.obj "$A/api/v1/uploads/a/$FID2/model.obj")
C5=$(code -X PUT -H "$FH" --data-binary @$FD2/model.obj "$A/api/v1/uploads/a/$FID2/model.obj")
[ "$C1 $C2 $C3 $C4 $C5" = "400 400 400 400 400" ] && [ "$(code "$A/_files/a/$FID2/model.obj")" = "404" ] && [ "$(code -X PUT -H "$FH" -H "x-content-sha256: $MSHA" --data-binary @$FD2/model.obj "$A/api/v1/uploads/a/$FID2/model.obj")" = "200" ] \
  && ok "a/ folder: bytes that don't match the manifest are refused and not kept (POST; PUT streamed, another size, another or no x-content-sha256); the right ones go in" || bad "a/ folder sha mismatch: $C1 $C2 $C3 $C4 $C5"
# the same id with another manifest -> 409 (an id is 16 hex: the stored manifest is changed to make one), an undeclared id -> 404, an id of
# another length (an a/ file's 8) -> 400
[ "$(admin scopes/update "{\"where\":\"scope == 'a/$FID2'\",\"setValues\":{\"manifest\":\"other.obj\\t$FSHA\\t3000\\n\"}}")" = "200" ] || bad "fixture: another manifest"
[ "$(code -X POST -H "$FH" -H 'content-type: application/json' -d "$FBODY2" "$A/api/v1/uploads/a/")" = "409" ] && [ "$(code -X POST -H "$FH" -F "x=@$TMP/extra.txt" "$A/api/v1/uploads/a/0badf00d0badf00d/")" = "404" ] \
  && [ "$(code -X POST -H "$FH" -F "x=@$TMP/extra.txt" "$A/api/v1/uploads/a/0badf00d/")" = "400" ] \
  && ok "a/ folder: the same id with another manifest -> 409; an id never declared -> 404" || bad "a/ folder 409/404"
# an a/ file next to a folder: its short hash has 8 hex, a folder's id 16, so they never share a prefix
echo "short hash $U" > $TMP/sh.txt; SHSHA=$(sha256sum $TMP/sh.txt | cut -d' ' -f1)
[ "$(curl -s -X PUT -H "$FH" -H "x-content-sha256: $SHSHA" --data-binary @$TMP/sh.txt "$A/api/v1/uploads/a/sh.txt" | j "['path']")" = "a/${SHSHA:0:8}/sh.txt" ] && ok "a/ file: its own 8-hex prefix, never a folder's" || bad "a/ file short hash"
C1=$(code -X POST -H "$FH" -H 'content-type: application/json' -d '{"files":[{"path":"../x.bin","sha256":"'$FSHA'","size":1}]}' "$A/api/v1/uploads/a/")
C2=$(code -X POST -H "$FH" -H 'content-type: application/json' -d '{"files":[{"path":".hidden/x.bin","sha256":"'$FSHA'","size":1}]}' "$A/api/v1/uploads/a/")
C3=$(code -X POST -H "$FH" -H 'content-type: application/json' -d '{"files":[{"path":"/x.bin","sha256":"'$FSHA'","size":1}]}' "$A/api/v1/uploads/a/")
C4=$(code -X POST -H "$FH" -H 'content-type: application/json' -d '{"files":[{"path":"x.bin","sha256":"'$FSHA'","size":1},{"path":"x.bin","sha256":"'$FSHA'","size":1}]}' "$A/api/v1/uploads/a/")
C5=$(code -X POST -H "$FH" -H 'content-type: application/json' -d '{"files":[{"path":"x.bin","sha256":"nope","size":1}]}' "$A/api/v1/uploads/a/")
[ "$C1 $C2 $C3 $C4 $C5" = "400 400 400 400 400" ] && ok "a/ folder: .., dot, absolute and repeated paths, a bad sha256 -> 400" || bad "a/ folder bad manifests: $C1 $C2 $C3 $C4 $C5"
# the uploader: a local folder to a/ --folder, again (nothing to upload)
FD3=$TMP/folder3; mkdir -p $FD3/tex; echo "mtllib m.mtl" > $FD3/m.obj; echo "newmtl a" > $FD3/m.mtl; head -c 500 /dev/urandom > $FD3/tex/a.png
UP1=$(TP_CLOUD_API=$A TP_CLOUD_KEY=$TOK node ../../scripts/cloud-upload.mjs $FD3 a/ --folder 2>&1); UP2=$(TP_CLOUD_API=$A TP_CLOUD_KEY=$TOK node ../../scripts/cloud-upload.mjs $FD3 a/ --folder 2>&1)
FID3=$(manifest $FD3 | cut -d' ' -f1)
echo "$UP1" | grep -q "3 of 3 uploaded" && echo "$UP1" | grep -q "The folder: $A/_files/a/$FID3/" && echo "$UP2" | grep -q "a/$FID3/: there already" && [ "$(curl -s "$A/_files/a/$FID3/m.mtl")" = "newmtl a" ] \
  && ok "uploader: npm run cloud:upload -- <folder> a/ --folder, and again (there already)" || bad "uploader --folder: $UP1 / $UP2"
# removal: staff only, the whole folder: every file 410 (one purge of a/<id>), declares and uploads too
C1=$(code -X DELETE -H "$FH" "$A/api/v1/uploads/a/$FID/"); C2=$(code -X DELETE -H "Authorization: Bearer $T2" "$A/api/v1/uploads/a/$FID/"); C3=$(code -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/a/$FID/scene.bin")
[ "$C1 $C2 $C3" = "403 403 400" ] && [ "$(code "$A/_files/a/$FID/scene.bin")" = "200" ] && ok "a/ folder: members can't remove it (its owner neither); staff can't remove one file of it" || bad "a/ folder member removal: $C1 $C2 $C3"
R=$(curl -s -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/a/$FID/?reason=copyright"); sleep 1
FGONE=""; for f in scene.gltf scene.bin textures/wood.png; do [ "$(curl -s -w ' %{http_code}' "$A/_files/a/$FID/$f")" = "gone: copyright 410" ] || FGONE="$FGONE $f"; done
[ "$(echo "$R" | j "['files']")" = "3" ] && [ -z "$FGONE" ] && grep -q "\"cache_purge\":\[\"a/$FID\"\]" "$TMP/dev.log" && [ "$(grep -c "\"cache_purge\":\[\"a/$FID" "$TMP/dev.log")" = "1" ] \
  && ok "a/ folder: staff removal -> every file 410 with the reason, one purge of a/<id>" || bad "a/ folder removal: $R,$FGONE / $(grep cache_purge "$TMP/dev.log" | tail -3)"
C1=$(code -X POST -H "$FH" -H 'content-type: application/json' -d "$FBODY" "$A/api/v1/uploads/a/"); C2=$(code -X POST -H "$FH" -F "scene.bin=@$FD/scene.bin" "$A/api/v1/uploads/a/$FID/")
C3=$(code -X PUT -H "$FH" -H "x-content-sha256: $FSHA" --data-binary @$FD/scene.bin "$A/api/v1/uploads/a/$FID/scene.bin")
[ "$C1 $C2 $C3" = "410 410 410" ] && ok "a/ folder: a removed folder can't be declared or uploaded again -> 410" || bad "a/ folder after removal: $C1 $C2 $C3"
# removal is resumable: DELETE again writes the tombstones still missing (none here) and purges again
R2=$(curl -s -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/a/$FID/"); sleep 1
[ "$(echo "$R2" | j "['removed_now']")" = "0" ] && [ "$(echo "$R2" | j "['reason']")" = "copyright" ] && [ "$(code "$A/_files/a/$FID/scene.bin")" = "410" ] && [ "$(grep -c "\"cache_purge\":\[\"a/$FID" "$TMP/dev.log")" = "2" ] \
  && ok "a/ folder: removing again finishes a removal (nothing left: removed_now 0, the first reason kept, purged again)" || bad "a/ folder removal again: $R2"
# a big folder goes in parts: 2000 tombstones per DELETE (every path of the manifest, uploaded or not), `remaining` until 0
python3 -c "import json,hashlib;print(json.dumps({'files':[{'path':f'f{i:05d}.bin','sha256':hashlib.sha256(b'$U%d' % i).hexdigest(),'size':1} for i in range(2001)]}))" > $TMP/big-folder.json
BFID=$(curl -s -X POST -H "$FH" -H 'content-type: application/json' --data-binary @$TMP/big-folder.json "$A/api/v1/uploads/a/" | j "['id']")
R1=$(curl -s -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/a/$BFID/"); R2=$(curl -s -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/a/$BFID/"); R3=$(curl -s -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/a/$BFID/")
[ "$(echo "$R1" | j "['removed_now'], d['remaining']")" = "2000 1" ] && [ "$(echo "$R2" | j "['removed_now'], d['remaining']")" = "1 0" ] && [ "$(echo "$R3" | j "['removed_now'], d['remaining']")" = "0 0" ] \
  && [ "$(code "$A/_files/a/$BFID/f02000.bin")" = "410" ] && [ "$(code "$A/_files/a/$BFID/f00000.bin")" = "410" ] \
  && ok "a/ folder: a removal of 2001 files in two DELETEs (2000, then 1: remaining)" || bad "a/ folder big removal: $R1 / $R2 / $R3"
H404=$(hdr "$A/_files/p/$U-page/missing.txt")
echo "$H404" | head -1 | grep -q 404 && [ "$(echo "$H404" | hv cache-control)" = "no-store" ] && [ "$(echo "$H404" | hv cloudflare-cdn-cache-control)" = "max-age=60" ] && [ "$(echo "$H404" | hv cache-tag)" = "p/$U-page" ] && echo "$H404" | hv vary | grep -qi host \
  && ok "404 of a public path: not in browsers, a minute at the edge" || bad "404 headers: $H404"
H410=$(hdr "$A/_files/s/$U-share/a.txt")
echo "$H410" | head -1 | grep -q 410 && [ "$(echo "$H410" | hv cache-control)" = "no-store" ] && [ "$(echo "$H410" | hv cloudflare-cdn-cache-control)" = "max-age=60" ] && [ "$(echo "$H410" | hv cache-tag)" = "s/$U-share" ] \
  && ok "410 of a deleted file: the same" || bad "410 headers: $H410"
HMD=$(hdr "$MURL"); HMDR=$(hdr -H 'sec-fetch-dest: document' "$MURL")
echo "$HMD" | hv vary | grep -qi 'Accept, Sec-Fetch-Dest' && echo "$HMD" | hv vary | grep -qi host && echo "$HMDR" | hv cache-control | grep -q '^private' \
  && ok ".md: the file varies on Accept and Sec-Fetch-Dest; the rendered page is private" || bad ".md headers: $HMD / $HMDR"
# an HTML Accept without Sec-Fetch-Dest is decided by the User-Agent: that raw answer is not stored at the edge
HMDU=$(hdr -H 'accept: text/html' -A 'curl/8' "$MURL")
echo "$HMDU" | hv cloudflare-cdn-cache-control | grep -q 'no-store' && ! (echo "$HMD" | hv cloudflare-cdn-cache-control | grep -q 'no-store') \
  && ok ".md: an answer decided by the User-Agent is not stored at the edge" || bad ".md UA-decided headers: $HMDU"
HSG=$(hdr "$(curl -s -X POST -H "$H0" "$A/api/v1/drive/items/$NL/sign" | j "['url']")scene.gltf")
echo "$HSG" | head -1 | grep -q 200 && [ "$(echo "$HSG" | hv cache-control)" = "private, max-age=60" ] && [ -z "$(echo "$HSG" | hv cache-tag)$(echo "$HSG" | hv cloudflare-cdn-cache-control)" ] \
  && ok "signed drive file: private, never at the edge" || bad "signed drive headers: $HSG"
[ "$(hdr "$A/_files/nothing-here" | hv cache-control)" = "private" ] && ok "files host, not a file path: private" || bad "files host other path"
UNI=$(python3 -c "import urllib.parse;print(urllib.parse.quote('$U-café'))")
UNIURL=$(curl -s -X PUT -H "Authorization: Bearer $TOK" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$UNI/a.txt" | j "['url']")
[ "$(hdr "$UNIURL" | hv cache-tag)" = "s/$U-caf%C3%A9" ] && ok "a tag is printable ASCII (the scope percent-encoded)" || bad "unicode tag: $(hdr "$UNIURL" | hv cache-tag)"
# no Cache-Control -> private (never stored at the edge for others), the cookie's own answers included
HC1=$(hdr -H "$CK" "$A/api/v1/drive"); HC2=$(hdr -H "$CK" "$A/api/v1/table/access_links/select"); HC3=$(hdr "$A/api/v1/me")
[ "$(echo "$HC1" | hv cache-control)" = "private" ] && [ "$(echo "$HC2" | hv cache-control)" = "private" ] && [ "$(echo "$HC3" | hv cache-control)" = "private" ] && ! echo "$HC1$HC2" | hv vary | grep -qi host \
  && ok "a response without Cache-Control is private (cookie GETs of /drive and the table API, a 401)" || bad "private default: $HC1 / $HC2 / $HC3"
# the catalog: anonymous reads at the edge for a day (purged on write), a minute in browsers; with a key or a cookie: private
CQ="$A/api/v1/table/threepipe_assets/select?$(python3 -c "import urllib.parse,sys;print(urllib.parse.urlencode({'where':sys.argv[1]}))" "set_name == 'e2e-$U'")"
HCA=$(hdr "$CQ")
[ "$(echo "$HCA" | hv cache-control)" = "public, max-age=60" ] && [ "$(echo "$HCA" | hv cloudflare-cdn-cache-control)" = "max-age=86400, stale-while-revalidate=3600" ] && [ "$(echo "$HCA" | hv cache-tag)" = "catalog" ] && echo "$HCA" | hv vary | grep -qi host \
  && [ "$(hdr "$A/api/v1/table/threepipe_asset_links/select" | hv cache-tag)" = "catalog" ] \
  && ok "catalog reads: a minute in browsers, a day at the edge, tag catalog" || bad "catalog headers: $HCA"
[ "$(hdr -H "$CK" "$CQ" | hv cache-control)" = "private" ] && [ "$(hdr -H "Authorization: Bearer $ADMIN_TOKEN" "$CQ" | hv cache-control)" = "private" ] && [ "$(hdr "$A/api/v1/table/threepipe_assets/select?where=nope%20%3D%3D" | hv cache-control)" = "private" ] \
  && ok "catalog reads with a cookie or the admin token, and errors: private" || bad "catalog private"
C1=$(code -X POST "$A/api/v1/catalog/purge"); C2=$(code -X POST -H "$H0" "$A/api/v1/catalog/purge"); C3=$(code -X POST -H "Authorization: Bearer $TS" "$A/api/v1/catalog/purge")
R=$(curl -s -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/purge")
[ "$C1 $C2 $C3" = "401 403 403" ] && echo "$R" | grep -q '"tags":\["catalog"\]' && ok "POST /catalog/purge: the admin token only (anonymous 401, member and staff 403)" || bad "catalog purge: $C1 $C2 $C3 $R"
# what purges the catalog (a `cache_purge` log line each, also locally with no cache): a write in the admin panel (not the
# admin token), the purge route; not the admin token's batch writes, not a POST /select (a read anyone may send)
curl -s -o /dev/null -c $TMP/pocket.jar -X POST -H 'content-type: application/json' -d '{"username":"editor","password":"editor"}' "$A/api/v1/pocket/login"
PC=$(code -b $TMP/pocket.jar -X POST -H 'content-type: application/json' -d "{\"where\":\"set_name == 'e2e-$U' & name == 'small'\",\"setValues\":{\"label\":\"Small one\"}}" "$A/api/v1/table/threepipe_assets/update")
code -X POST -H 'content-type: application/json' -d "{\"where\":\"set_name == 'e2e-$U'\"}" "$A/api/v1/table/threepipe_assets/select" > /dev/null; sleep 1
grep -q '"cache_purge":\["catalog"\],"purged":false,"path":"/api/v1/table/threepipe_assets/update"' "$TMP/dev.log" && [ "$PC" = "200" ] \
  && grep -q '"cache_purge":\["catalog"\],"purged":false,"path":"/api/v1/catalog/purge"' "$TMP/dev.log" && grep -q "\"cache_purge\":\[\"a/${ESHA:0:8}/$U-edge.txt\"\]" "$TMP/dev.log" \
  && ! grep '"cache_purge"' "$TMP/dev.log" | grep -q '/insert\|/select' \
  && ok "purges: an admin panel write, the purge route and an a/ removal; not admin token writes or POST /select" || bad "purges ($PC): $(grep cache_purge "$TMP/dev.log" | tail -5)"
# rate limits in log mode (the default): a burst over AUTH_RL (20 a minute) goes through and is logged
BURST=""; for i in $(seq 1 24); do BURST="$BURST $(printf 'nope' | code --data-binary @- "$A/api/v1/access/key")"; done
! echo "$BURST" | grep -q 429 && sleep 1 && grep -q '"rate_limit":"AUTH_RL","mode":"log"' "$TMP/dev.log" && ok "log mode: a burst over a limit is logged, not refused" || bad "log mode:$BURST / $(grep rate_limit "$TMP/dev.log" | tail -2)"
# no log line, wrangler's own request lines included, holds a code sent the new way
! grep -qF "$CODE" "$TMP/dev.log" && ok "logs never hold the code of a new link" || bad "access code in the logs: $(grep -F "$CODE" "$TMP/dev.log" | head -2)"
grep -q "GET /api/v1/access/…/key" "$TMP/dev.log" && ! grep -F "$OLDCODE" "$TMP/dev.log" | grep -qv '\[wrangler:' && ok "logs show a code in a path as …" || bad "access code in the logs: $(grep -F "$OLDCODE" "$TMP/dev.log" | grep -v '\[wrangler:' | head -2)"
# --- rate limits in enforce mode: the worker again with RATE_LIMITS=enforce and a limit of 5 a minute for every binding ---
# wrangler takes a few seconds to stop (and restarts its runtime meanwhile): wait until its whole process group is gone
kill -- -$DEV 2>/dev/null
for i in $(seq 1 60); do kill -0 -- -$DEV 2>/dev/null || break; sleep 0.5; done
kill -9 -- -$DEV 2>/dev/null
E2E_CONFIG=.tmp.wrangler-e2e.json
node --input-type=module -e "
import fs from 'node:fs'
import {experimental_readRawConfig as read} from 'wrangler'
const {rawConfig: config} = read({config: 'wrangler.jsonc'})
config.vars.RATE_LIMITS = 'enforce'
for (const r of config.ratelimits) r.simple.limit = 5
fs.writeFileSync(process.argv[1], JSON.stringify(config, null, 2))
" "$E2E_CONFIG"
setsid npx teenybase dev -w "$E2E_CONFIG" > "$TMP/dev2.log" 2>&1 &
DEV=$!
trap 'kill -- -$DEV 2>/dev/null; rm -rf "$TMP" "$E2E_CONFIG"' EXIT
# waits with the admin token: it has no limit
AH="Authorization: Bearer $ADMIN_TOKEN"
for i in $(seq 1 60); do curl -s -o /dev/null -H "$AH" "$A/api/v1/health" && break; sleep 1; done
# the answers below come from this server (another dev server could have taken the port meanwhile)
grep -q 'Ready on http://localhost:8787' "$TMP/dev2.log" && grep -q 'RATE_LIMITS ("enforce")' "$TMP/dev2.log" || bad "the enforce server is not on port 8787: $(tail -5 "$TMP/dev2.log")"
burst() { local n=$1; shift; for i in $(seq 1 $n); do code "$@"; echo; done | tr '\n' ' '; }
# local counters are kept with the database (.local-persist) in windows of the clock's minute: the requests of the first
# server count until the minute ends, so the bursts start in a new one
sleep $((61 - $(date +%s) % 60))
B=$(burst 6 "$CQ")
[ "$B" = "200 200 200 200 200 429 " ] && ok "enforce: anonymous reads over PUBLIC_DB_RL -> 429" || bad "enforce anonymous: $B"
H429=$(hdr "$CQ")
echo "$H429" | head -1 | grep -q 429 && [ "$(echo "$H429" | hv retry-after)" = "60" ] && [ "$(echo "$H429" | hv cache-control)" = "no-store" ] && [ "$(echo "$H429" | hv access-control-allow-origin)" = "*" ] \
  && ok "429: Retry-After 60, no-store, CORS" || bad "429 headers: $H429"
B=$(burst 8 -H "$AH" "$CQ"); [ "$B" = "200 200 200 200 200 200 200 200 " ] && ok "enforce: the admin token has no limit" || bad "enforce admin: $B"
B=$(burst 6 -H "$H0" "$A/api/v1/me"); [ "$B" = "200 200 200 200 200 429 " ] && ok "enforce: a member over USER_RL -> 429" || bad "enforce member: $B"
B=$(burst 11 -H "Authorization: Bearer $TS" "$A/api/v1/me"); [ "$B" = "200 200 200 200 200 200 200 200 200 200 429 " ] && ok "enforce: staff get STAFF_RL after USER_RL" || bad "enforce staff: $B"
B=$(burst 6 "$PURL"); [ "$B" = "200 200 200 200 200 429 " ] && ok "enforce: the files host over FILES_RL -> 429" || bad "enforce files: $B"
grep -q '"rate_limit":"PUBLIC_DB_RL","mode":"enforce"' "$TMP/dev2.log" && ok "enforce: logged too" || bad "enforce log: $(grep rate_limit "$TMP/dev2.log" | tail -2)"
echo "failures: $FAILS"
# what the worker logged, to see why a check failed
[ $FAILS -eq 0 ] || grep -E '\[cloud\]|ERROR|Error' "$TMP/dev.log" | tail -20
[ $FAILS -eq 0 ]
