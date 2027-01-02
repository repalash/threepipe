#!/bin/bash
# End-to-end test of the local worker: sign-up, access link, agents.md, key, uploads (s a b p), serving, ownership,
# deletes, staff removal, findings (s/report/), the files page's lists, revoking, the drive (items, folders, signed URLs, links, quota), app sign-in
# (connect), the sample asset catalog and its page, the cache headers and the rate limits. Starts `teeny dev` (port 8787),
# then again with the rate limits enforced, and stops it at the end.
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
# one made before the example got a new variable: the checks of that variable would fail with no hint why
names() { grep -oE '^[A-Z][A-Z0-9_]*=' "$1" | sort -u; }
MISSING=$(comm -13 <(names .dev.vars) <(names .dev.vars.example) | tr -d '=' | tr '\n' ' ')
[ -z "$MISSING" ] || { echo "services/cloud/.dev.vars has no ${MISSING% }: copy the lines from .dev.vars.example (or delete the file: the next run makes it again)"; exit 1; }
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
echo "$MD" | grep -q "$A/api/v1/catalog/assets?kind=model" && echo "$MD" | grep -q "$A/api/v1/assets/<source>/<name>" && ok "agents.md: the sample asset catalog and its stable links" || bad "agents.md: no catalog"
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
# the edges of Range: open-ended and suffix slices, 416 (with the size) for a range past the end; several ranges or a
# malformed one are ignored (RFC 9110 14.2): the whole file
SZ=$(wc -c < $TMP/a.txt | tr -d ' ')
RH=$(curl -s -D - -o /dev/null -H 'Range: bytes=6-' "$SURL" | tr -d '\r')
echo "$RH" | grep -qi "^content-range: bytes 6-$((SZ-1))/$SZ" && [ "$(curl -s -H 'Range: bytes=-6' "$SURL")" = "share" ] && ok "open-ended and suffix ranges" || bad "open/suffix range: $RH"
[ "$(code -H "Range: bytes=$SZ-" "$SURL")" = "416" ] && curl -s -D - -o /dev/null -H "Range: bytes=$SZ-" "$SURL" | tr -d '\r' | grep -qi "^content-range: bytes \*/$SZ" && ok "416 with content-range for a range past the end" || bad "range past the end: $(code -H "Range: bytes=$SZ-" "$SURL")"
[ "$(code -H 'Range: bytes=0-1,3-4' "$SURL")" = "200" ] && [ "$(code -H 'Range: bytes=x-y' "$SURL")" = "200" ] && [ "$(code -H 'Range: bytes=5-4' "$SURL")" = "200" ] \
  && [ "$(curl -s -H 'Range: bytes=0-1,3-4' "$SURL" | wc -c | tr -d ' ')" = "$SZ" ] && ok "several ranges or a malformed one: the whole file (200)" \
  || bad "multi/malformed range: $(code -H 'Range: bytes=0-1,3-4' "$SURL") $(code -H 'Range: bytes=x-y' "$SURL") $(code -H 'Range: bytes=5-4' "$SURL")"
# a failed precondition decides before an unanswerable range (RFC 9110 13.2.2): 304 for a matching If-None-Match, 412 for a stale If-Match
ETAG=$(curl -s -o /dev/null -D - "$SURL" | tr -d '\r' | grep -i '^etag:' | cut -d' ' -f2-)
[ "$(code -H "Range: bytes=$SZ-" -H "If-None-Match: $ETAG" "$SURL")" = "304" ] && [ "$(code -H "Range: bytes=$SZ-" -H 'If-Match: "stale"' "$SURL")" = "412" ] \
  && [ "$(code -H "Range: bytes=$SZ-" -H "If-Match: $ETAG" -H "If-None-Match: $ETAG" "$SURL")" = "304" ] \
  && ok "an unanswerable range: a failed precondition first (304, 412)" || bad "range + preconditions: $(code -H "Range: bytes=$SZ-" -H "If-None-Match: $ETAG" "$SURL") $(code -H "Range: bytes=$SZ-" -H 'If-Match: "stale"' "$SURL")"
# a video opened in a browser: a player page (no script) that plays the file; <video>, curl and ?raw=1 get the bytes
head -c 4000 /dev/urandom > $TMP/clip.mp4
VURL=$(curl -s -X PUT -H "$H" -H 'content-type: video/mp4' --data-binary @$TMP/clip.mp4 "$A/api/v1/uploads/s/$U-video/clip.mp4" | j "['url']")
VPAGE=$(curl -s -H 'sec-fetch-dest: document' "$VURL")
echo "$VPAGE" | grep -q '<video controls playsinline preload="metadata" src="clip.mp4?raw=1">' && curl -sI -H 'sec-fetch-dest: document' "$VURL" | grep -qi "media-src 'self'" \
  && [ "$(curl -s -H 'sec-fetch-dest: document' "$VURL?raw=1" | wc -c | tr -d ' ')" = "4000" ] && [ "$(code -H 'sec-fetch-dest: video' -H 'Range: bytes=0-99' "$VURL")" = "206" ] \
  && ok "video: a player page for a browser, the bytes (with ranges) for <video> and ?raw=1" || bad "video page: $(head -c 300 <<< "$VPAGE")"
# a chat app's link crawler (Discord's headers) gets the video, so the chat shows a player; ?render=1 still gives the page
CRAWL=$(curl -sI -A 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' -H 'accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' "$VURL")
echo "$CRAWL" | grep -qi '^content-type: video/mp4' && curl -s "$VURL?render=1" | grep -q '<video controls' \
  && ok "video: a link crawler that looks like a browser gets the file" || bad "video for a link crawler: $CRAWL"
# the bytes vary on what asks, so a cache never hands them to a navigation; If-Range of another version gets the whole file
VH=$(curl -sI "$VURL" | tr -d '\r'); VET=$(echo "$VH" | grep -i '^etag:' | cut -d' ' -f2-)
echo "$VH" | grep -qi '^vary: accept, sec-fetch-dest' && [ "$(code -H 'Range: bytes=0-99' -H "If-Range: $VET" "$VURL")" = "206" ] \
  && [ "$(code -H 'Range: bytes=0-99' -H 'If-Range: "an-old-version"' "$VURL")" = "200" ] && [ "$(curl -s -H 'Range: bytes=0-99' -H 'If-Range: "an-old-version"' "$VURL" | wc -c | tr -d ' ')" = "4000" ] \
  && ok "video bytes: Vary, and If-Range (206 for the current version, the whole file for another)" || bad "vary / if-range: $VH"
# a Range is read from the version its size is of (If-Match its ETag, src/range.ts); the request's own conditions still apply
[ "$(code -H 'Range: bytes=0-99' -H "If-None-Match: $VET" "$VURL")" = "304" ] && [ "$(code -H 'Range: bytes=0-99' -H 'If-Match: "an-old-version"' "$VURL")" = "412" ] \
  && [ "$(code -H 'Range: bytes=0-99' -H "If-Match: $VET" "$VURL")" = "206" ] && ok "Range with If-None-Match / If-Match: 304, 412, 206" || bad "range + conditions"
# a video in a .md file plays: image syntax with a video link, or a raw <video>, and the page allows media
printf '# Clip\n\n![The clip](clip.mp4)\n' > $TMP/clip.md
CMURL=$(curl -s -X PUT -H "$H" --data-binary @$TMP/clip.md "$A/api/v1/uploads/s/$U-video/clip.md" | j "['url']")
curl -s -H 'sec-fetch-dest: document' "$CMURL" | grep -q '<video controls playsinline preload="metadata" src="clip.mp4" title="The clip"></video>' \
  && curl -sI -H 'sec-fetch-dest: document' "$CMURL" | grep -qi "media-src \* data: blob:" && ok ".md: a video link plays in the page" || bad ".md video"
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
R=$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H "$H" -H "x-content-sha256: $(printf '0%.0s' {1..64})" --data-binary @$TMP/a.txt "$A/api/v1/uploads/a/$U-bad.txt"); [ "$R" = "400" ] && [ "$(curl -s -o /dev/null -w '%{http_code}' "$A/_files/a/00000000/$U-bad.txt")" = "404" ] && ok "a/ sha mismatch -> 400, nothing stored (R2 checks the sha256)" || bad "a/ sha mismatch: $R"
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
# findings: the files under s/report/, listed and read as text by staff (src/findings.ts); the local database keeps
# earlier runs' claim of s/report, so it goes first
[ "$(admin scopes/delete "{\"where\":\"scope == 's/report'\"}")" = "200" ] || bad "fixture: free s/report"
printf '# Finding %s\n\n**Status:** open, a test\n' "$U" > $TMP/f.md
R=$(curl -s -X POST -H "Authorization: Bearer $TS" -F "$U-a.md=@$TMP/f.md" -F "$U-b.png=@$TMP/a.txt" "$A/api/v1/uploads/s/report/"); echo "$R" | grep -q "$U-a.md" || bad "findings fixture: $R"
R=$(curl -s -H "Authorization: Bearer $TS" "$A/api/v1/findings"); echo "$R" | python3 -c "import json,sys;d=json.load(sys.stdin);f={x['path']:x for x in d['files']};a=f['$U-a.md'];assert d['prefix']=='s/report/' and a['text'] and not f['$U-b.png']['text'] and a['url'].endswith('/s/report/$U-a.md') and a['size']>0" && ok "staff list the findings" || bad "findings list: ${R:0:300}"
[ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/findings")" = "403" ] && [ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/findings/text/$U-a.md")" = "403" ] && [ "$(code "$A/api/v1/findings")" = "401" ] && ok "findings: members 403, anonymous 401" || bad "findings access"
R=$(curl -s -D $TMP/fh -H "Authorization: Bearer $TS" "$A/api/v1/findings/text/$U-a.md"); FE=$(grep -i '^etag:' $TMP/fh | cut -d' ' -f2- | tr -d '\r')
[ "$R" = "$(cat $TMP/f.md)" ] && [ -n "$FE" ] && [ "$(code -H "Authorization: Bearer $TS" -H "If-None-Match: $FE" "$A/api/v1/findings/text/$U-a.md")" = "304" ] && ok "a finding as text, then 304 by its ETag" || bad "finding text: ${R:0:200}"
[ "$(code -H "Authorization: Bearer $TS" "$A/api/v1/findings/text/$U-b.png")" = "415" ] && [ "$(code -H "Authorization: Bearer $TS" "$A/api/v1/findings/text/$U-none.md")" = "404" ] && [ "$(code -H "Authorization: Bearer $TS" "$A/api/v1/findings/text/..%2Fx.md")" = "400" ] && ok "findings text: not text 415, missing 404, bad path 400" || bad "finding text refusals"
curl -s -o /dev/null -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/uploads/s/report/$U-b.png"
R=$(curl -s -H "Authorization: Bearer $TS" "$A/api/v1/findings"); R2=$(curl -s -H "Authorization: Bearer $TS" "$A/api/v1/findings?deleted=1")
! echo "$R" | grep -q "$U-b.png" && echo "$R2" | grep -q "\"path\":\"$U-b.png\"" && ok "a deleted finding is listed only with ?deleted=1" || bad "findings deleted"
SKL=$(curl -s -X POST $A/api/v1/access-links -H "Authorization: Bearer $TS" -H 'content-type: application/json' -d '{"name":"findings"}' | j "['url']"); SK=$(printf %s "${SKL#*#}" | curl -s --data-binary @- "$A/api/v1/access/key")
[ "$(code -H "Authorization: Bearer $SK" "$A/api/v1/findings")" = "200" ] && ok "a staff access key lists the findings" || bad "findings with a key"
[ "$(code "$A/findings")" = "200" ] && [ "$(code "$A/findings/page.js")" = "200" ] && ok "the findings page" || bad "findings page"
# the files page (src/fileList.ts): the upload folders with what is in them, for staff
AF="Authorization: Bearer $TS"
printf '<!doctype html><title>Demo</title>' > $TMP/index.html
curl -s -o /dev/null -X POST -H "$AF" -F "index.html=@$TMP/index.html" -F "app.js=@$TMP/a.txt" -F "preview.png=@$TMP/a.txt" -F "gone.txt=@$TMP/a.txt" "$A/api/v1/uploads/s/$U-files/"
curl -s -o /dev/null -X DELETE -H "$AF" "$A/api/v1/uploads/s/$U-files/gone.txt"
R=$(curl -s -H "$AF" "$A/api/v1/folders"); echo "$R" | python3 -c "import json,sys;d=json.load(sys.stdin)['folders'];f={x['path']:x for x in d};x=f['s/$U-files'];assert x['owner'] and x['created'] and f['s/$U-share']['owner']=='$U' and not any(p.startswith(('a/','d/')) for p in f)" && ok "staff list the upload folders" || bad "files folders: ${R:0:300}"
R=$(curl -s -H "$AF" "$A/api/v1/folders?limit=1"); N=$(echo "$R" | j "['next']"); R2=$(curl -s -H "$AF" "$A/api/v1/folders?limit=1&after=$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))" "$N")"); python3 -c "import json,sys;a=json.loads(sys.argv[1]);b=json.loads(sys.argv[2]);assert len(a['folders'])==1 and len(b['folders'])==1 and a['folders'][0]['path']!=b['folders'][0]['path'] and a['folders'][0]['created']>=b['folders'][0]['created']" "$R" "$R2" && ok "the folders in pages, newest first" || bad "folders pages: ${R:0:200} ${R2:0:200}"
[ "$(code -H "$AF" "$A/api/v1/folders?after=nonsense")" = "400" ] && ok "folders: a bad after is 400" || bad "folders bad after"
R=$(curl -s -H "$AF" "$A/api/v1/folders/summary/s/$U-files"); echo "$R" | python3 -c "import json,sys;s=json.load(sys.stdin)['summary'];assert s['files']==3 and s['entry']=='index.html' and s['thumb']=='preview.png' and s['kinds']==['page']" && ok "what is in a folder, without its deleted file" || bad "files summary: $R"
R=$(curl -s -H "$AF" "$A/api/v1/folders/list/s/$U-files"); echo "$R" | python3 -c "import json,sys;d=json.load(sys.stdin);assert [x['path'] for x in d['files']]==['app.js','index.html','preview.png'] and d['next'] is None and d['files'][1]['url'].endswith('/s/$U-files/index.html')" && ok "the files of a folder" || bad "files list: $R"
# who made an upload (src/uploads.ts madeBy): the access link through which it came, the agent's own headers; files host never sends them
curl -s -o /dev/null -X POST -H "Authorization: Bearer $SK" -H 'x-upload-agent: Test Agent' -H 'x-upload-session: https://example.com/chat/1' -H 'x-upload-note: the demo %E2%9C%93' -F "index.html=@$TMP/index.html" "$A/api/v1/uploads/s/$U-by/"
curl -s -o /dev/null -X PUT -H "Authorization: Bearer $SK" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-by/notes.txt"
R=$(curl -s -H "$AF" "$A/api/v1/folders/summary/s/$U-by"); echo "$R" | python3 -c "import json,sys;b=json.load(sys.stdin)['summary']['by'];assert len(b)==2 and b[1]=={'link':b[1]['link'],'link_name':'findings','agent':'Test Agent','session':'https://example.com/chat/1'} and b[0]['link_name']=='findings' and 'agent' not in b[0]" && ok "a folder says who made its files" || bad "made by summary: $R"
R=$(curl -s -H "$AF" "$A/api/v1/folders/list/s/$U-by"); echo "$R" | python3 -c "import json,sys;f={x['path']:x for x in json.load(sys.stdin)['files']};assert f['index.html']['by']['note']=='the demo \u2713' and 'note' not in f['notes.txt']['by']" && ok "each file's note" || bad "made by list: $R"
R=$(curl -s -D - -o /dev/null "$A/_files/s/$U-by/index.html"); echo "$R" | head -1 | grep -q " 200" && ! echo "$R" | grep -qiE "test agent|example.com/chat|findings" && ok "the files host does not send who made it" || bad "files host headers: $R"
# 250 files: more than one R2 list call gives with the metadata (100 locally), all in one answer
F=(); for i in $(seq 1 250); do F+=(-F "f$i.txt=@$TMP/a.txt"); done
curl -s -o /dev/null -X POST -H "$AF" "${F[@]}" "$A/api/v1/uploads/s/$U-many/"
N1=$(curl -s -H "$AF" "$A/api/v1/folders/summary/s/$U-many" | j "['summary']['files']"); N2=$(curl -s -H "$AF" "$A/api/v1/folders/list/s/$U-many" | python3 -c "import json,sys;d=json.load(sys.stdin);print(len({x['path'] for x in d['files']}),d['next'])")
[ "$N1 $N2" = "250 250 None" ] && ok "a folder of 250 files: all counted and listed" || bad "files of a large folder: $N1 $N2"
# the a/ files come in pages by id; the local database keeps earlier runs' files, so the check reads to the last page
echo "$U" > $TMP/asset.txt
for n in files twin; do curl -s -o /dev/null -X PUT -H "$AF" -H "x-content-sha256: $(sha256sum $TMP/asset.txt | cut -d' ' -f1)" --data-binary @$TMP/asset.txt "$A/api/v1/uploads/a/$U-$n.txt"; done
# and a folder over a page (1000 files): its summary is of all of them, here the page that sorts last
R=$(python3 - "$A" "$TS" "$U" <<'PY'
import hashlib, json, sys, urllib.request
api, token, run = sys.argv[1:]
def post(path, body, **headers):
    return json.load(urllib.request.urlopen(urllib.request.Request(api + path, body, {'Authorization': 'Bearer ' + token, **headers})))
big = [(f'data/{i:04}.glb', f'{run} {i}'.encode()) for i in range(1100)] + [('viewer/index.html', run.encode())]
folder = post('/api/v1/uploads/a/', json.dumps({'files': [{'path': n, 'sha256': hashlib.sha256(b).hexdigest(), 'size': len(b)} for n, b in big]}).encode())['path'].rstrip('/')
for i in range(0, len(big), 400):
    parts = b''.join(b'--X\r\ncontent-disposition: form-data; name="%s"; filename="f"\r\n\r\n%s\r\n' % (n.encode(), b) for n, b in big[i:i + 400])
    post(f'/api/v1/uploads/{folder}/', parts + b'--X--\r\n', **{'content-type': 'multipart/form-data; boundary=X'})
summaries = {}
ids, entries, after, pages = [], [], '', 0
while after is not None and pages < 2000:
    r = urllib.request.Request(f'{api}/api/v1/folders?prefix=a&after={after}', headers={'Authorization': 'Bearer ' + token})
    d = json.load(urllib.request.urlopen(r)); pages += 1
    ids += [f['path'] for f in d['folders']]; entries += [n for f in d['folders'] for n in f.get('names') or [f['summary']['entry']]]; after = d['next']
    summaries.update({f['path']: f['summary'] for f in d['folders']})
print('large', summaries[folder]['files'], summaries[folder]['entry'])
print('once' if len(set(ids)) == len(ids) and after is None else 'repeated', *entries)
PY
)
echo "$R" | grep -q "^once .*$U-files.txt $U-twin.txt" && ok "staff list the assets, each once over the pages, with both names of the same bytes" || bad "files assets: ${R:0:300}"
echo "$R" | grep -q "^large 1101 viewer/index.html$" && ok "an a/ folder over a page of the list: the summary of all its files" || bad "large a/ folder: ${R:0:100}"
[ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/folders") $(code -H "Authorization: Bearer $T2" "$A/api/v1/folders/summary/s/$U-files") $(code -H "Authorization: Bearer $T2" "$A/api/v1/folders/list/s/$U-files") $(code "$A/api/v1/folders")" = "403 403 403 401" ] && ok "files: members 403, anonymous 401" || bad "files access"
[ "$(code -H "$AF" "$A/api/v1/folders/list/s") $(code -H "$AF" "$A/api/v1/folders/list/b/threepipe") $(code -H "$AF" "$A/api/v1/folders/list/d/$U") $(code -H "$AF" "$A/api/v1/folders?prefix=d")" = "400 400 400 400" ] && ok "files: a whole prefix or the drives cannot be listed" || bad "files refusals"
[ "$(code "$A/files") $(code "$A/files/page.js") $(code "$A/files/page.css")" = "200 200 200" ] && ok "the files page" || bad "files page"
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
curl -s -H "$H0" "$A/api/v1/drive?folder=$FID&usage=1" | python3 -c "import json,sys;u=json.load(sys.stdin)['usage'];assert u['used']>0 and u['quota']>=u['used']" \
  && curl -s -H "$H0" "$A/api/v1/drive?folder=$FID" | python3 -c "import json,sys;assert 'usage' not in json.load(sys.stdin)" \
  && ok "drive list: the usage of the whole drive only when asked (usage=1)" || bad "drive list: usage"
# conditional writes of an item's file: two apps that read, change and write it can't overwrite each other unseen
printf '{"n":1}' > $TMP/doc.json; CI=$(curl -s -X POST -H "$H0" -H 'content-type: application/json' -d '{"name":"Doc"}' "$A/api/v1/drive/items" | j "['id']"); CF="$A/api/v1/drive/items/$CI/doc.json"
[ "$(code -X PUT -H "$H0" --data-binary @$TMP/doc.json "$CF")" = "200" ]; CE=$(curl -s -D - -o /dev/null -H "$H0" -H 'Origin: https://app.example' "$CF" | tr -d '\r' | awk 'tolower($1)=="etag:"{print $2}')
curl -s -D - -o /dev/null -H "$H0" "$CF" | grep -qiE '^access-control-expose-headers:.*(\*|etag)' && [ -n "$CE" ] || bad "drive etag: $CE"
PIDS=""; for n in 2 3; do printf "{\"n\":$n}" > $TMP/doc$n.json; { code -X PUT -H "$H0" -H "If-Match: $CE" --data-binary @$TMP/doc$n.json "$CF"; echo; } > $TMP/ifm.$n & PIDS="$PIDS $!"; done; wait $PIDS
[ "$(cat $TMP/ifm.2 $TMP/ifm.3 | sort | tr '\n' ' ')" = "200 412 " ] && [ "$(code -X PUT -H "$H0" -H "If-Match: $CE" --data-binary @$TMP/doc.json "$CF")" = "412" ] && [ "$(code -X PUT -H "$H0" --data-binary @$TMP/doc.json "$CF")" = "200" ] \
  && ok "if-match in the drive: of two writes at once one wins, the other gets 412" || bad "drive if-match: $(cat $TMP/ifm.2 $TMP/ifm.3 | tr '\n' ' ')"
curl -s -o /dev/null -X DELETE -H "$H0" "$A/api/v1/drive/items/$CI"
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
[ "$(admin files/insert "{\"values\":{\"owner_id\":\"$UID1\",\"bucket\":\"cloud\",\"prefix\":\"d\",\"path\":\"d/$U/big\",\"size\":5368709120}}")" = "200" ] || bad "fixture: big file"
[ "$(code -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=over.txt")" = "413" ] && ok "drive quota -> 413" || bad "quota"
[ "$(admin user_limits/insert "{\"values\":{\"user_id\":\"$UID1\",\"drive_quota\":6442450944,\"note\":\"e2e\"}}")" = "200" ] || bad "fixture: user limits"
[ "$(code -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=over.txt")" = "201" ] && [ "$(curl -s -H "$H0" "$A/api/v1/me" | j "['drive']['quota']")" = "6442450944" ] && ok "a user's own drive quota (user_limits)" || bad "user quota"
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
# the loading state: a picture that runs its own animation and no script, asked for again only when it changed
LH=$(curl -s -o "$TMP/loader.svg" -D - "$A/loader.svg" | tr -d '\r'); LE=$(echo "$LH" | grep -i '^etag:' | cut -d' ' -f2-)
echo "$LH" | grep -qi "^content-type: image/svg+xml" && echo "$LH" | grep -qi "content-security-policy: default-src 'none'; style-src 'unsafe-inline'" && grep -q "@keyframes" "$TMP/loader.svg" && [ -n "$LE" ] \
  && [ "$(code -H "If-None-Match: $LE" "$A/loader.svg")" = "304" ] && [ "$(code "$A/logo-outline.svg")" = "200" ] && curl -s "$A/ui.js" | grep -q 'src="/loader.svg"' && curl -s "$A/drive" | grep -q 'id="boot"' \
  && ok "the loading state (/loader.svg) and the outline of a picture" || bad "loader.svg: $LH"
R=$(curl -s -H "$H0" "$A/api/v1/me"); [ "$(echo "$R" | j "['username']")" = "$U" ] && [ "$(echo "$R" | j "['drive']['quota']")" = "5368709120" ] && echo "$R" | grep -q '"feedback":' && ok "me: the handle, the drive quota (5 GB, a member's), the feedback project" || bad "me: $R"
# a Google sign-up: teenybase made a username from the email and handle_set is empty (only SQL can clear it)
GU=g$RANDOM; GT=$(curl -s -X POST $A/api/v1/table/users/auth/sign-up -H 'content-type: application/json' -d "{\"username\":\"$GU\",\"email\":\"$GU@x.test\",\"password\":\"pass12345\",\"passwordConfirm\":\"pass12345\",\"name\":\"$GU\"}" | j "['token']")
npx wrangler d1 execute threepipe-cloud --local --persist-to .local-persist --command "UPDATE users SET handle_set = NULL WHERE username = '$GU'" > /dev/null 2>&1 || bad "fixture: a Google sign-up"
HG="Authorization: Bearer $GT"
[ "$(curl -s -H "$HG" "$A/api/v1/me" | j "['handle_pending']")" = "True" ] && [ "$(code -H "$HG" "$A/api/v1/catalog/pair")" != "403" ] && [ "$(code -H "$HG" "$A/api/v1/catalog/likes")" = "200" ] && [ "$(code -H "$HG" "$A/api/v1/catalog/assets?liked=1")" = "200" ] && [ "$(code -H "$HG" "$A/api/v1/catalog/assets?status=pending")" = "403" ] && [ "$(curl -s -H "$HG" "$A/api/v1/drive" | j "['handle']")" = "True" ] && ok "a Google sign-up picks its handle first: the drive answers 403 {handle}" || bad "handle pending"
hset() { code -X POST -H "$HG" -H 'content-type: application/json' -d "{\"handle\":\"$1\"}" "$A/api/v1/handle"; }
[ "$(hset 'Bad name')" = "400" ] && [ "$(hset threepipe-me)" = "400" ] && [ "$(hset "$U")" = "409" ] && ok "handle: checked, reserved names, taken" || bad "handle checks"
[ "$(code -H "Cookie: tp_cloud_auth=$GT" "$A/api/v1/connect?return=$(enc "http://localhost:5173/app/")")" = "302" ] && ok "connect: a pending handle goes to the handle card first" || bad "connect pending handle"
[ "$(hset "h$GU")" = "200" ] && [ "$(curl -s -H "$HG" "$A/api/v1/me" | j "['username']")" = "h$GU" ] && [ "$(code -H "$HG" "$A/api/v1/drive")" = "200" ] && [ "$(hset "x$GU")" = "409" ] && ok "handle set once, then the drive works" || bad "handle set"
[ "$(curl -s "$A/api/v1/sign-in-options" | j "['google']")" = "False" ] && ok "sign-in options (no Google OAuth app locally)" || bad "sign-in options"
[ "$(code -X DELETE -H "$H0" "$A/api/v1/drive/items/$ITEM")" = "200" ] && [ "$(code -H "$H0" "$A/api/v1/drive/items/$ITEM")" = "404" ] && ok "delete an item" || bad "delete item"

# --- invites (src/invites.ts): staff make them, a sign-in with one raises the drive quota once per account ---
GB=1073741824
newuser() { local n=$1; curl -s -X POST $A/api/v1/table/users/auth/sign-up -H 'content-type: application/json' -d "{\"username\":\"$n\",\"email\":\"$n@x.test\",\"password\":\"pass12345\",\"passwordConfirm\":\"pass12345\",\"name\":\"$n\"}"; }
uid() { echo "$1" | j "['record']['id']"; }; tok() { echo "$1" | j "['token']"; }
HS="Authorization: Bearer $TS"
mkinv() { curl -s -X POST -H "$HS" -H 'content-type: application/json' -d "$1" "$A/api/v1/invites"; }
redeem() { local h=$1 c=$2; shift 2; curl -s -w '\n%{http_code}' -X POST -H "$h" -H 'content-type: application/json' -d "{\"code\":\"$c\"}" "$@" "$A/api/v1/invites/redeem"; }
st() { tail -1 <<< "$1"; }; bodyof() { sed '$d' <<< "$1"; }
quota() { curl -s -H "$1" "$A/api/v1/me" | j "['drive']['quota']"; }
[ "$(code -X POST -H "$H0" -H 'content-type: application/json' -d '{}' "$A/api/v1/invites")" = "403" ] && [ "$(code -H "$H0" "$A/api/v1/invites")" = "403" ] && [ "$(code -X DELETE -H "$H0" "$A/api/v1/invites/x")" = "403" ] \
  && ok "invites: a member can't make, list or revoke them" || bad "invites: member allowed"
[ "$(code -H "$H0" "$A/api/v1/table/invites/list")" = "403" ] && [ "$(code -H "$H0" "$A/api/v1/table/invite_uses/list")" = "403" ] && ok "invites: not readable through the table API" || bad "invites table rules"
INV=$(mkinv '{"note":"e2e one"}'); IURL=$(echo "$INV" | j "['url']"); IID=$(echo "$INV" | j "['id']"); ICODE=${IURL#*/invite#}
[ "${IURL%%#*}" = "$A/invite" ] && [ ${#ICODE} -ge 16 ] && [ "$(echo "$INV" | j "['drive_quota']")" = "$((10 * GB))" ] && [ "$(echo "$INV" | j "['uses']")" = "1" ] && [ "$(echo "$INV" | j "['expires_at']")" = "None" ] \
  && ok "invites: staff make one: /invite#<code>, 10 GB, one sign-up, no expiry" || bad "make invite: $INV"
[ "$(code -X POST -H "$HS" -H 'content-type: application/json' -d '{"uses":0}' "$A/api/v1/invites")" = "400" ] \
  && [ "$(code -X POST -H "$HS" -H 'content-type: application/json' -d '{"days":0}' "$A/api/v1/invites")" = "400" ] && [ "$(code -X POST -H "$HS" -H 'content-type: application/json' -d '{"uses":"3"}' "$A/api/v1/invites")" = "400" ] \
  && [ "$(curl -s -X POST -H "$HS" -H 'content-type: application/json' -d "{\"uses\":5000,\"days\":1000,\"drive_quota\":$((51 * GB))}" "$A/api/v1/invites" | j "['uses'], d['drive_quota']")" = "5000 $((10 * GB))" ] \
  && ok "invites: 0 uses or days, non-numbers -> 400; no caps on uses or days; always 10 GB" || bad "invite checks"
AD=ad$RANDOM; ADR=$(newuser $AD); [ "$(admin users/update "{\"where\":\"username == '$AD'\",\"setValues\":{\"role\":\"admin\"}}")" = "200" ] || bad "fixture: make admin"
[ "$(code -X POST -H "Authorization: Bearer $(tok "$ADR")" -H 'content-type: application/json' -d '{"uses":2,"days":3}' "$A/api/v1/invites")" = "201" ] && ok "invites: admins make them too" || bad "admin invite"
# a new member: 5 GB; with the invite 10 GB, in user_limits (note: the invite)
N1=i$RANDOM$RANDOM; N1R=$(newuser $N1); HN1="Authorization: Bearer $(tok "$N1R")"; N1ID=$(uid "$N1R")
[ "$(quota "$HN1")" = "$((5 * GB))" ] || bad "a new member's quota: $(quota "$HN1")"
R=$(redeem "$HN1" "$ICODE"); [ "$(st "$R")" = "200" ] && [ "$(bodyof "$R" | j "['status']")" = "redeemed" ] && [ "$(bodyof "$R" | j "['drive']['quota']")" = "$((10 * GB))" ] && [ "$(quota "$HN1")" = "$((10 * GB))" ] \
  && curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/user_limits/select?where=$(enc "user_id == '$N1ID'")" | grep -q "\"note\":\"invite $IID\"" \
  && ok "redeem: 5 GB -> 10 GB in /api/v1/me (user_limits, note: the invite)" || bad "redeem: $R / $(quota "$HN1")"
R=$(redeem "$HN1" "$ICODE"); [ "$(st "$R")" = "200" ] && [ "$(bodyof "$R" | j "['status']")" = "already" ] && [ "$(curl -s -H "$HS" "$A/api/v1/invites" | python3 -c "import json,sys;print([i['used'] for i in json.load(sys.stdin)['invites'] if i['id']=='$IID'][0])")" = "1" ] \
  && ok "redeem again: 'already', no other seat used" || bad "redeem twice: $R"
N2=i$RANDOM$RANDOM; N2R=$(newuser $N2); HN2="Authorization: Bearer $(tok "$N2R")"; N2ID=$(uid "$N2R")
R=$(redeem "$HN2" "$ICODE"); [ "$(st "$R")" = "410" ] && bodyof "$R" | grep -q "used up" && [ "$(quota "$HN2")" = "$((5 * GB))" ] && ok "a used-up invite -> 410, the quota stays" || bad "used up: $R"
[ "$(st "$(redeem "$HN2" "unknownUnknownUnknownUnknown0123")")" = "404" ] && [ "$(st "$(redeem "$HN2" "short")")" = "400" ] && [ "$(code -X POST -H "$HN2" "$A/api/v1/invites/redeem")" = "400" ] && ok "unknown code -> 404, no code -> 400" || bad "unknown invite code"
# expired, revoked
EXP=$(mkinv '{"days":1}'); EXPC=$(echo "$EXP" | j "['url']"); EXPC=${EXPC#*#}
[ "$(admin invites/update "{\"where\":\"id == '$(echo "$EXP" | j "['id']")'\",\"setValues\":{\"expires_at\":\"2000-01-01T00:00:00.000Z\"}}")" = "200" ] || bad "fixture: an expired invite"
R=$(redeem "$HN2" "$EXPC"); [ "$(st "$R")" = "410" ] && bodyof "$R" | grep -q "expired" && ok "an expired invite -> 410" || bad "expired: $R"
REV=$(mkinv '{"uses":5}'); REVC=$(echo "$REV" | j "['url']"); REVC=${REVC#*#}; REVID=$(echo "$REV" | j "['id']")
[ "$(code -X DELETE -H "$HS" "$A/api/v1/invites/$REVID")" = "200" ] && [ "$(code -X DELETE -H "$HS" "$A/api/v1/invites/$REVID")" = "404" ] || bad "revoke invite"
R=$(redeem "$HN2" "$REVC"); [ "$(st "$R")" = "410" ] && bodyof "$R" | grep -q "revoked" && [ "$(quota "$HN2")" = "$((5 * GB))" ] && ok "a revoked invite -> 410 (revoking twice -> 404)" || bad "revoked: $R"
# never lowers; keeps the other columns of the user's row
MANY=$(mkinv '{"uses":20,"note":"e2e many"}'); MC=$(echo "$MANY" | j "['url']"); MC=${MC#*#}; MID=$(echo "$MANY" | j "['id']")
[ "$(admin user_limits/insert "{\"values\":{\"user_id\":\"$N2ID\",\"drive_quota\":$((20 * GB)),\"projects\":3,\"note\":\"e2e big\"}}")" = "200" ] || bad "fixture: a 20 GB user"
R=$(redeem "$HN2" "$MC"); [ "$(st "$R")" = "200" ] && [ "$(bodyof "$R" | j "['drive']['quota']")" = "$((20 * GB))" ] && [ "$(quota "$HN2")" = "$((20 * GB))" ] && ok "redeem never lowers a higher own quota" || bad "lowered: $R"
N3=i$RANDOM$RANDOM; N3R=$(newuser $N3); HN3="Authorization: Bearer $(tok "$N3R")"; N3ID=$(uid "$N3R")
[ "$(admin user_limits/insert "{\"values\":{\"user_id\":\"$N3ID\",\"projects\":2,\"note\":\"e2e projects\"}}")" = "200" ] || bad "fixture: a user's own projects limit"
R=$(redeem "$HN3" "$MC"); L3=$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/user_limits/select?where=$(enc "user_id == '$N3ID'")")
[ "$(st "$R")" = "200" ] && [ "$(quota "$HN3")" = "$((10 * GB))" ] && [ "$(echo "$L3" | j "[0]['projects']")" = "2" ] && [ "$(echo "$L3" | j "[0]['note']")" = "e2e projects; invite $MID" ] \
  && ok "redeem keeps the other columns of the user's row (projects, note + the invite)" || bad "user_limits columns: $R / $L3"
STID=$(curl -s -H "$HS" "$A/api/v1/table/users/select?select=id" | j "[0]['id']")
R=$(redeem "$HS" "$MC"); [ "$(st "$R")" = "200" ] && [ "$(quota "$HS")" = "$((50 * GB))" ] && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/user_limits/select?where=$(enc "user_id == '$STID'")")" = "[]" ] \
  && ok "redeem never lowers the role's quota (staff keep 50 GB, no row written)" || bad "staff redeem: $R"
# keys can't redeem; the cookie needs our Origin (CSRF)
N4=i$RANDOM$RANDOM; N4R=$(newuser $N4); T4=$(tok "$N4R"); HN4="Authorization: Bearer $T4"
K4URL=$(curl -s -X POST -H "$HN4" -H 'content-type: application/json' -d '{"name":"k"}' "$A/api/v1/access-links" | j "['url']"); K4=$(printf %s "${K4URL#*#}" | curl -s --data-binary @- "$A/api/v1/access/key")
[ "$(st "$(redeem "Authorization: Bearer $K4" "$MC")")" = "403" ] && ok "an access key can't redeem" || bad "key redeem"
[ "$(st "$(redeem "Cookie: tp_cloud_auth=$T4" "$MC")")" = "403" ] && R=$(redeem "Cookie: tp_cloud_auth=$T4" "$MC" -H "Origin: $A") && [ "$(st "$R")" = "200" ] && [ "$(quota "$HN4")" = "$((10 * GB))" ] \
  && ok "the page's redeem: cookie with our Origin -> 200, without -> 403" || bad "cookie redeem: $R"
# the last seats: of 4 users at once, 2 get one
RACE=$(mkinv '{"uses":2}'); RC=$(echo "$RACE" | j "['url']"); RC=${RC#*#}; RID=$(echo "$RACE" | j "['id']")
PIDS=""; for i in 1 2 3 4; do HR="Authorization: Bearer $(tok "$(newuser r$i$RANDOM$RANDOM)")"; { st "$(redeem "$HR" "$RC")"; } > $TMP/irace.$i & PIDS="$PIDS $!"; done; wait $PIDS
[ "$(cat $TMP/irace.* | grep -c 200)" = "2" ] && [ "$(cat $TMP/irace.* | grep -c 410)" = "2" ] \
  && [ "$(curl -s -H "$HS" "$A/api/v1/invites" | python3 -c "import json,sys;print([i['used'] for i in json.load(sys.stdin)['invites'] if i['id']=='$RID'][0])")" = "2" ] \
  && ok "parallel redeems: two seats, two users" || bad "invite race: $(cat $TMP/irace.* | tr '\n' ' ')"
L=$(curl -s -H "$HS" "$A/api/v1/invites"); echo "$L" | python3 -c "
import json,sys; l=json.load(sys.stdin)['invites']; i=[x for x in l if x['id']=='$REVID'][0]; m=[x for x in l if x['id']=='$MID'][0]
assert i['revoked_at'] and m['used']==4 and m['uses']==20 and m['note']=='e2e many' and m['created_by']=='$STAFF' and 'code_hash' not in m" && ok "list: used of uses, revoked, note, maker; no code hash" || bad "invite list: ${L:0:400}"
curl -sI "$A/invite" | grep -qi "content-security-policy: default-src 'none'; script-src 'self'" && [ "$(code "$A/invite/page.js")" = "200" ] && ok "invite page" || bad "invite page"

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
# an app's own sign-in buttons, and our own apps (OWN_APPS in .dev.vars): no consent page, no handle card, a longer key
[ "$(curl -s -o /dev/null -w '%{redirect_url}' "$CON&provider=github")" = "$A/api/v1/table/users/auth/oauth/github?redirect=$(enc "/api/v1/connect?return=$(enc "$APP")")" ] \
  && [ "$(code "$CON&provider=nobody")" = "400" ] && ok "connect: provider -> straight to it, then back here; an unknown one -> 400" || bad "connect provider"
OWN="$A/api/v1/connect?state=own-app-state&return=$(enc "http://localhost:8141/signed-in.html")"
OU=o$RANDOM$RANDOM; OT=$(tok "$(newuser $OU)")
npx wrangler d1 execute threepipe-cloud --local --persist-to .local-persist --command "UPDATE users SET handle_set = NULL WHERE username = '$OU'" > /dev/null 2>&1 || bad "fixture: a Google sign-up in our own app"
curl -s -o /dev/null -w '%{redirect_url}' -H "Cookie: tp_cloud_auth=$OT" "$OWN" | python3 -c "
import base64,json,re,sys,time,urllib.parse as u
page,h=sys.stdin.read().split('#',1); h={k:v[0] for k,v in u.parse_qs(h).items()}; c=h['tp_cloud_key'].split('.')[1]
assert page=='http://localhost:8141/signed-in.html' and h['tp_cloud_state']=='own-app-state' and h['tp_cloud_folder']!='*'
assert re.fullmatch('user-[a-z0-9]{8}',h['tp_cloud_user']),h['tp_cloud_user']
assert 29*86400 < json.loads(base64.urlsafe_b64decode(c+'='*(-len(c)%4)))['exp']-time.time() < 31*86400" \
  && ok "connect: our own app asks nothing: a random handle, its own folder, a key for 30 days" || bad "connect own app"
curl -s -H "Cookie: tp_cloud_auth=$OT" "$OWN&access=drive" | grep -q "Allow" && curl -s -H "Cookie: tp_cloud_auth=$OT" "$OWN&prompt=consent" | grep -q "Allow" \
  && ok "connect: our own app still asks for the whole drive, and when told to" || bad "connect own app consent"
W=""; for r in "http://localhost:8141/" "http://localhost:8141/other.html" "http://localhost:8141/signed-in.html?next=x" "http://localhost:8141/signed-in.html/x" "https://studio.threepipe.org/"; do
  for q in "" "&prompt=consent" "&access=drive" "&provider=github"; do W="$W $(code -H "Cookie: tp_cloud_auth=$OT" "$A/api/v1/connect?state=own-app-state&return=$(enc "$r")$q")"; done
  W="$W $(code -X POST -H "Cookie: tp_cloud_auth=$OT" -H "Origin: $A" --data-urlencode "return=$r" --data-urlencode "state=own-app-state" "$A/api/v1/connect")"
done
W="$W $(code -H "Cookie: tp_cloud_auth=$OT" "$A/api/v1/connect?return=$(enc "http://localhost:8141/signed-in.html")") $(code -X POST -H "Cookie: tp_cloud_auth=$OT" -H "Origin: $A" --data-urlencode "return=http://localhost:8141/signed-in.html" "$A/api/v1/connect")"
[ "$(echo $W | tr ' ' '\n' | sort -u)" = "400" ] && ok "connect: no other page of our own app's host gets its key, nor its page without a state, also after the app was connected" || bad "connect own app, other pages: $W"
# prompt=none, for a hidden frame: never a page. And the sign-out of our own apps, which ends the session on the server
none() { curl -s -o /dev/null -w '%{redirect_url}' "$@" | grep -oE 'tp_cloud_(error=[a-z_]+|key)' | tr '\n' ' '; }
PU=p$RANDOM$RANDOM; PT=$(tok "$(newuser $PU)")
[ "$(none "$OWN&prompt=none")" = "tp_cloud_error=login_required " ] && [ "$(none -H "Cookie: tp_cloud_auth=$OT" "$OWN&prompt=none")" = "tp_cloud_key " ] \
  && [ "$(none -H "Cookie: tp_cloud_auth=$PT" "$OWN&prompt=none&access=drive")" = "tp_cloud_error=consent_required " ] && [ "$(none -H "Cookie: tp_cloud_auth=$PT" "$CON&prompt=none")" = "tp_cloud_error=consent_required " ] \
  && ok "connect: prompt=none -> a key, or login_required, or consent_required, never a page" || bad "connect prompt=none"
npx wrangler d1 execute threepipe-cloud --local --persist-to .local-persist --command "UPDATE users SET handle_set = NULL WHERE username = '$PU'" > /dev/null 2>&1
[ "$(none -H "Cookie: tp_cloud_auth=$PT" "$OWN&prompt=none")" = "tp_cloud_error=login_required " ] && ok "connect: prompt=none gives nobody a random handle" || bad "connect prompt=none, handle pending"
python3 -c "
import base64,json,sys,time; c=sys.argv[1].split('.')[1]
assert 29*86400 < json.loads(base64.urlsafe_b64decode(c+'='*(-len(c)%4)))['exp']-time.time() < 31*86400" "$OT" && ok "a session lasts 30 days" || bad "session length"
OC="Cookie: tp_cloud_auth=$OT"
[ "$(code -X POST -H "$OC" -H "Origin: https://files.threepipe.org" "$A/api/v1/sign-out")" = "403" ] && [ "$(code -X POST -H "$OC" "$A/api/v1/sign-out")" = "403" ] \
  && [ "$(code -X POST -H "$OC" -H "Origin: http://localhost:8141" "$A/api/v1/access-links")" = "403" ] && [ "$(code -H "$OC" "$A/api/v1/drive")" = "200" ] && [ "$(code -H "$OC" "$A/api/v1/table/files/select")" = "200" ] \
  && ok "sign-out: only from our own apps and the cloud, which can do nothing else with the session" || bad "sign-out origin"
curl -s -D - -o /dev/null -X POST -H "$OC" -H "Origin: http://localhost:8141" "$A/api/v1/sign-out" | grep -qi "set-cookie: tp_cloud_auth=;.*max-age=0" \
  && [ "$(code -H "$OC" "$A/api/v1/drive")" = "401" ] && [ "$(code -H "$OC" "$A/api/v1/table/files/select")" = "401" ] && [ "$(code -H "Authorization: Bearer $OT" "$A/api/v1/drive")" = "401" ] \
  && [ "$(none -H "$OC" "$OWN&prompt=none")" = "tp_cloud_error=login_required " ] && ok "sign-out: the cookie goes, and its session works nowhere" || bad "sign-out"
# the studio's host (STUDIO_HOST in .dev.vars): its files, and nothing of the API
SH="Host: studio.localhost:8787"; S1=$(curl -s -D $TMP/st.h -H "$SH" "$A/?quick=1"); SJ=$(echo "$S1" | grep -oE 'assets/[A-Za-z0-9_.-]+\.js' | head -1)
echo "$S1" | grep -q "Light Studio" && grep -qi "content-security-policy: frame-ancestors 'self'" $TMP/st.h && grep -qi "cache-control: private, no-cache" $TMP/st.h \
  && [ "$(code -H "$SH" "$A/signed-in.html")" = "200" ] && curl -sI -H "$SH" "$A/$SJ" | grep -qi "max-age=31536000, immutable" \
  && [ "$(code -H "$SH" -H "If-None-Match: $(grep -i '^etag:' $TMP/st.h | cut -d' ' -f2- | tr -d '\r')" "$A/")" = "304" ] && ok "studio: its page, its scripts for a year, a 304" || bad "studio host: $SJ $(head -c 300 $TMP/st.h)"
[ "$(code -H "$SH" "$A/api/v1/health")" = "404" ] && [ "$(code -H "$SH" -H "$CK" "$A/api/v1/me")" = "404" ] && [ "$(code -H "$SH" "$A/drive")" = "404" ] && [ "$(code -H "$SH" "$A/../manifest.json" --path-as-is)" = "404" ] \
  && [ "$(code -X POST -H "$SH" "$A/api/v1/sign-out")" = "405" ] && [ "$(code "$A/catalog/lib/studio/index.html")" = "404" ] && [ "$(code "$A/signed-in.html")" = "404" ] \
  && ok "studio: no API on its host, and not its pages on the cloud's" || bad "studio host, others"
# the factory: its host as the studio's, with the page's own rules; its routes, and the tool its agents use (each a test of its own)
FH="Host: factory.localhost:8787"; curl -s -D $TMP/fa.h -H "$FH" "$A/" | grep -q "<title>Threepipe factory" && grep -qi "content-security-policy: default-src 'self'; script-src 'self';" $TMP/fa.h \
  && curl -s -H "$FH" "$A/agents.md" | grep -q "^# Threepipe factory" && [ "$(code -H "$FH" "$A/graph.mjs")" = "200" ] && [ "$(code -H "$FH" "$A/api/v1/factory")" = "404" ] && ok "factory: its page, its agents.md and its tool; no API on its host" || bad "factory host: $(head -c 300 $TMP/fa.h)"
node test/factory.e2e.mjs "$A" > $TMP/factory.log 2>&1 & FP=$!; node ../../apps/factory/tests/tool.mjs "$A" > $TMP/tool.log 2>&1 & TP=$!
wait $FP; R1=$?; wait $TP; R2=$?; grep -hE "^(OK|FAIL)" $TMP/factory.log $TMP/tool.log
[ $R1 -eq 0 ] && [ $R2 -eq 0 ] || bad "factory: $(grep -hvE '^OK' $TMP/factory.log $TMP/tool.log | head -c 1500)"
HA="Authorization: Bearer $AK"
[ "$(code -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=save.txt")" = "201" ] && ok "app key saves in its folder" || bad "app key write"
[ "$(code -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/drive/files?name=x.txt&folder=")" = "403" ] && [ "$(code -H "$HA" "$A/api/v1/drive/items/$NL")" = "403" ] && ok "app key: the rest of the drive -> 403" || bad "app key outside folder"
[ "$(code -X PUT -H "$HA" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-app/a.txt")" = "403" ] && ok "app key: s/ -> 403" || bad "app key s/"
[ "$(code -H "$HA" "$A/api/v1/table/files/select")" = "403" ] && ok "app key: teenybase routes -> 403" || bad "app key teenybase"
[ "$(code -X POST -H "$HA" "$A/api/v1/access-links")" = "403" ] && ok "app key: no access links" || bad "app key access links"
[ "$(code -H "$HA" "$A/api/v1/me")" = "403" ] && ok "app key: no me" || bad "app key me"
# the random handle of our own app's user can be picked once; what was saved before keeps its address, an item from before the column too
OT=$(tok "$(curl -s -X POST "$A/api/v1/table/users/auth/login-password" -H 'content-type: application/json' -d "{\"identity\":\"$OU@x.test\",\"password\":\"pass12345\"}")") # signed out above
HO="Authorization: Bearer $OT"; RH=$(curl -s -H "$HO" "$A/api/v1/me" | j "['username']")
up() { curl -s -X PUT -H "$HO" --data-binary "$2" "$A/api/v1/drive/files?name=$1&visibility=link"; }
I1=$(up before.txt one); I2=$(up older.txt two); D1=$(echo "$I1" | j "['id']"); D2=$(echo "$I2" | j "['id']")
npx wrangler d1 execute threepipe-cloud --local --persist-to .local-persist --command "UPDATE drive_items SET handle = NULL WHERE id = '$D2'" > /dev/null 2>&1 || bad "fixture: an item without its handle"
rename() { code -X POST -H "$HO" -H 'content-type: application/json' -d "{\"handle\":\"$1\"}" "$A/api/v1/handle"; }
[ "$(curl -s -H "$HO" "$A/api/v1/me" | j "['handle_random']")" = "True" ] && [ "$(rename user-abcdefgh)" = "400" ] && [ "$(rename "n$OU")" = "200" ] && [ "$(rename "m$OU")" = "409" ] \
  && [ "$(curl -s -H "$HO" "$A/api/v1/me" | j "['username'], d['handle_random']")" = "n$OU False" ] && ok "handle: a random one can be picked once; user-... is not for picking" || bad "handle: random: $(curl -s -H "$HO" "$A/api/v1/me")"
[ "$(curl -s "$(echo "$I1" | j "['url']")")" = "one" ] && [ "$(curl -s "$(echo "$I2" | j "['url']")")" = "two" ] \
  && [ "$(curl -s -H "$HO" "$A/api/v1/drive/items/$D1" | j "['url'], d['files'][0]['path'], 'handle' in d")" = "$(echo "$I1" | j "['url']") before.txt False" ] \
  && [ "$(curl -s -H "$HO" "$A/api/v1/drive/items/$D2" | j "['url'], d['files'][0]['path'], 'handle' in d")" = "$(echo "$I2" | j "['url']") older.txt False" ] \
  && [ "$(code -X PUT -H "$HO" --data-binary three "$A/api/v1/drive/items/$D1/before.txt")" = "200" ] && [ "$(curl -s -H "$HO" "$A/api/v1/drive/items/$D1/before.txt")" = "three" ] && [ "$(curl -s -H "$HO" "$A/api/v1/drive/items/$D1" | j "['files_count']")" = "1" ] \
  && ok "handle: files saved before a new handle stay at their links, and are written there" || bad "handle: old files: $(curl -s -H "$HO" "$A/api/v1/drive/items/$D1") $(curl -s -H "$HO" "$A/api/v1/drive/items/$D2")"
echo "$(up after.txt four)" | grep -q "/d/n$OU/" && [ "$(curl -s -X POST -H "$HO" "$A/api/v1/drive/items/$D2/new-id" | j "['url'].split('/d/')[1].split('/')[0]")" = "n$OU" ] && [ "$(curl -s "$(curl -s -H "$HO" "$A/api/v1/drive?folder=" | python3 -c "import json,sys;print([i['url'] for i in json.load(sys.stdin)['items'] if i['name']=='older.txt'][0])")")" = "two" ] \
  && ok "handle: new files, and an item's new address, are under the new handle" || bad "handle: new files"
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
# the catalog of sample assets (src/catalog.ts): anyone reads it through /api/v1/catalog, only the admin token writes it
# (POST /api/v1/catalog/assets: an asset's row, files, tags and parts in one batch), and the table API of its tables is admin-only.
# Assets are named <source>/<name>; a kind is the viewer that shows it (model, material, environment, texture, page, animation)
S="e2e-$U"
cat_post() { curl -s -o "$TMP/cat.out" -w '%{http_code}' -X POST -H "${2:-Authorization: Bearer $ADMIN_TOKEN}" -H 'content-type: application/json' --data-binary "@$1" "$A/api/v1/catalog/assets"; }
# check <url path> <python expression on d> <message>: GET it (no auth) and test the JSON
check() { R=$(curl -s "$A$1"); echo "$R" | python3 -c "import json,sys;d=json.load(sys.stdin);sys.exit(0 if ($2) else 1)" 2>/dev/null && ok "$3" || bad "$3: ${R:0:400}"; }
python3 - "$S" > "$TMP/assets.json" <<'PY'
import json, sys
s = sys.argv[1]
def model(name, tris, tags, lic='CC0-1.0', status='ok', commercial=1, attribution=0, label=None):
    return {'kind': 'model', 'source': s, 'name': name, 'label': label or name.capitalize(), 'license': lic, 'source_url': f'https://example.com/{name}',
            'url': f'https://example.com/{name}.glb', 'tags': tags, 'authors': [{'name': 'e2e author', 'role': 'author', 'kind': 'person'}], 'size': tris * 10,
            'triangles': tris, 'poly': 'low' if tris < 50000 else 'high', 'status': status, 'commercial': commercial, 'attribution': attribution,
            'metadata': {'views': [{'name': 'front'}]}, 'files': [{'format': 'glb', 'url': f'https://example.com/{name}.glb', 'size': tris * 10, 'triangles': tris, 'is_default': True},
                                                             {'format': 'glb', 'variant': 'draco', 'url': f'https://example.com/{name}-draco.glb', 'label': 'Draco'}]}
hdr = lambda r, fmt='hdr': {'format': fmt, 'resolution': r, 'url': f'https://example.com/sky_{r}.{fmt}', 'size': int(r[:-1]) * 1000}
assets = [
    model('small', 12, ['e2e', 'low', 'style:cycladic', 'size:large']),
    model('big', 900000, ['e2e', 'high', 'style:cycladic'], lic='CC-BY-NC-4.0', commercial=0, attribution=1),
    {'kind': 'environment', 'source': s, 'name': 'external', 'label': 'External sky', 'source_url': 'https://example.com/x', 'url': 'https://example.com/sky_2k.hdr',
     'tags': ['e2e', 'sky'], 'status': 'ok', 'commercial': None, 'attribution': 1, 'metadata': {'light': {'sunShare': 0.4}},
     'files': [{**hdr('2k'), 'is_default': True}, hdr('1k'), hdr('4k'), hdr('1k', 'exr'),
               {'format': 'maps', 'resolution': '1k', 'map_urls': {'color': 'https://example.com/c.jpg'}, 'normal_convention': 'directx', 'width': 1024, 'height': 2048}]},
    model('broken', 1, ['e2e'], status='broken'),
    {'kind': 'page', 'source': s, 'name': 'gallery', 'label': 'Gallery page', 'url': 'https://example.com/gallery/index.html', 'tags': ['e2e', 'gallery'],
     'status': 'ok', 'commercial': None, 'attribution': 1, 'files': [{'format': 'page', 'url': 'https://example.com/gallery/index.html', 'is_default': True}]},
]
# the textures inside the models' files: parts, one per texture and slot (the same image in two models is a part of each)
tex = lambda name, role, h, w=1024: {'kind': 'texture', 'name': name, 'role': role, 'width': w, 'height': w, 'thumb_url': f'https://example.com/t/{h}.webp', 'metadata': {'hash': h}}
assets[0]['parts'] = [tex('wood_diff', 'baseColor', 'a1'), tex('wood_nor', 'normal', 'a2'), tex('wood_orm', 'occlusion', 'a3'), tex('wood_orm', 'metallicRoughness', 'a3')]
assets[1]['parts'] = [tex('stone_nor', 'normal', 'b1', 2048), tex('wood_nor', 'normal', 'a2')]
assets[3]['parts'] = [tex('broken_nor', 'normal', 'c1')]
# versions of a file: an asset link without ?version takes the default, else the latest (numeric order)
assets[1]['files'] += [{'format': 'glb', 'version': 'v1', 'url': 'https://example.com/big-v1.glb'}, {'format': 'glb', 'version': 'v10', 'url': 'https://example.com/big-v10.glb', 'lod': 1},
                       {'format': 'glb', 'version': 'v2', 'url': 'https://example.com/big-v2.glb', 'lod': 1}]
print(json.dumps({'assets': assets}))
PY
[ "$(cat_post "$TMP/assets.json")" = "200" ] && grep -q '"written":5' "$TMP/cat.out" && grep -q '"parts":7' "$TMP/cat.out" && ok "the admin token writes assets with their files, tags and parts" || bad "catalog write: $(cat "$TMP/cat.out")"
[ "$(cat_post "$TMP/assets.json" "Authorization: Bearer $T2")" = "403" ] && ok "a member cannot write the catalog" || bad "catalog: member write: $(cat "$TMP/cat.out")"
[ "$(cat_post "$TMP/assets.json" "X-None: 1")" = "401" ] && ok "nor anyone without a key" || bad "catalog: anonymous write: $(cat "$TMP/cat.out")"
for bad_asset in "{'kind': 'hdri'}" "{'kind': 'scene'}" "{'set_name': 'x'}" "{'source': 'Bad Source'}" "{'parts': [{'kind': 'mesh', 'name': 'x'}]}" "{'parts': [{'kind': 'texture'}]}" "{'parts': [{'kind': 'texture', 'name': 'x', 'url': 'https://example.com/x.png'}]}" "{'id': 'x y'}" "{'metadata': {'files': []}}" "{'files': [{'format': 'glb', 'url': 'https://example.com/a.glb', 'is_default': True}, {'format': 'glb', 'url': 'https://example.com/b.glb', 'is_default': True}]}" "{'files': [{'format': 'glb', 'url': 'https://example.com/other.glb', 'is_default': True}]}" "{'status': 'gone'}" "{'name': '../x'}" "{'files': [{'format': 'glb', 'url': 'https://example.com/a.glb', 'zip': True}]}"; do
    python3 -c "import json,sys;a=json.load(open(sys.argv[1]))['assets'][0];a['url']='https://example.com/a.glb';a['files']=[{'format':'glb','url':'https://example.com/a.glb','is_default':True}];a.update($bad_asset);print(json.dumps({'assets':[a]}))" "$TMP/assets.json" > "$TMP/bad.json"
    [ "$(cat_post "$TMP/bad.json")" = "400" ] || bad "catalog: a bad asset was written ($bad_asset): $(cat "$TMP/cat.out")"
done; ok "a bad asset is refused (an old kind hdri or scene, set_name, a source, a part's kind, name or field, an id, files in metadata, two defaults, a default that isn't the url, a status, a name, a file field)"
# what a write must be (src/catalogRules.ts): http(s) URLs everywhere, an SPDX licence, authors as objects, known facets,
# a file's format the loader's extension and one default file, links of a known relation to an asset that exists
D1F="'files': [{'format': 'glb', 'url': 'https://example.com/a.glb', 'is_default': True}]"
for bad_asset in "{'url': 'javascript:alert(1)', 'files': [{'format': 'glb', 'url': 'javascript:alert(1)', 'is_default': True}]}" "{'thumb_url': '/relative.webp'}" "{'source_url': 'data:text/html,x'}" \
    "{'files': [{'format': 'glb', 'url': 'https://example.com/a.glb', 'is_default': True}, {'format': 'glb', 'url': 'ftp://example.com/b.glb'}]}" "{'video_url': 'https://example.com/a\\r\\nx: y'}" \
    "{'license': 'CC0-1.0; environment map CC-BY-3.0'}" "{'license': 'Public domain'}" "{'authors': [1, 'a', {'evil': True}]}" "{'authors': [{'name': 'x', 'role': 'author', 'kind': 'person', 'url': 'javascript:x'}]}" \
    "{'tags': ['style:not-a-style']}" "{'tags': ['colour:red']}" "{'tags': ['rig:Not A Slug']}" "{'files': []}" "{'files': [{'format': 'glb', 'url': 'https://example.com/a.glb'}]}" \
    "{'files': [{'format': 'GLB', 'url': 'https://example.com/a.glb', 'is_default': True}]}" "{'files': [{'format': 'glb', 'variant': 'Draco Big', 'url': 'https://example.com/a.glb', 'is_default': True}]}" \
    "{'metadata': {'links': [{'label': 'x', 'url': 'javascript:x'}]}}" "{'parts': [{'kind': 'texture', 'name': 'x', 'thumb_url': 'javascript:x'}]}" "{'status': 'deleted'}" "{'owner': 'x y'}" \
    "{'metadata': {'generator': {'url': 'https://example.com/a/m.js'}}}" "{'metadata': {'generator': {'url': 'https://example.com/a/m.js', 'sha256': '$(printf 'a%.0s' {1..64})', 'chunks': [{'url': 'https://example.com/a/c.js'}]}}}" "{'links': [{'relation': 'plays-on', 'asset': '$S/big'}]}" "{'links': [{'relation': 'uses', 'asset': '$S/nothing-here'}]}" "{'links': [{'relation': 'uses', 'asset': 'not a key'}]}" "{'links': [{'relation': 'uses', 'asset': '$S/small'}]}"; do
    python3 -c "import json,sys;a=json.load(open(sys.argv[1]))['assets'][0];a['url']='https://example.com/a.glb';a.update({$D1F});a.update($bad_asset);print(json.dumps({'assets':[a]}))" "$TMP/assets.json" > "$TMP/bad.json"
    [ "$(cat_post "$TMP/bad.json")" = "400" ] && grep -q '"code":400' "$TMP/cat.out" || bad "catalog: a bad asset was written ($bad_asset): $(cat "$TMP/cat.out")"
done; ok "a write is checked: http(s) URLs only (url, previews, source, files, authors, metadata, parts), SPDX licences, author objects, facets, one default file, formats, variants, statuses, owners, link relations and targets, a generator pinned by sha256 (and its chunks)"
python3 -c "import json,sys;a=json.load(open(sys.argv[1]))['assets'][0];a.update({'name':'gen','url':'https://example.com/a.glb',$D1F,'parts':[],'metadata':{'generator':{'url':'https://example.com/a/0123456789abcdef/model-x.js','sha256':'b'*64,'chunks':[{'url':'https://example.com/a/0123456789abcdef/chunks/c.js','sha256':'c'*64}],'seed':1}}});print(json.dumps({'assets':[a]}))" "$TMP/assets.json" > "$TMP/gen.json"
[ "$(cat_post "$TMP/gen.json")" = "200" ] && [ "$(curl -s "$A/api/v1/catalog/assets/$S/gen" | j "['metadata']['generator']['sha256'][:4]")" = "bbbb" ] && ok "a generator pinned by sha256 is written" || bad "catalog: pinned generator: $(cat "$TMP/cat.out")"
curl -s -o /dev/null -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$S/gen" # out of the lists below
# tags are stored as they are searched: trimmed, one space, lower case, each once; a status of later (hidden, pending) is written
python3 -c "import json,sys;a=json.load(open(sys.argv[1]))['assets'][0];a.update({'name':'norm','url':'https://example.com/a.glb',$D1F,'parts':[],'status':'hidden','tags':['  Wood   Floor ','WOOD floor','Style:Cycladic','rig:rocketbox-female']});print(json.dumps({'assets':[a]}))" "$TMP/assets.json" > "$TMP/norm.json"
[ "$(cat_post "$TMP/norm.json")" = "200" ] && [ "$(curl -s "$A/api/v1/catalog/assets/$S/norm" | j "['tags']")" = "['rig:rocketbox-female', 'style:cycladic', 'wood floor']" ] \
  && [ "$(curl -s "$A/api/v1/catalog/assets/$S/norm" | j "['status']")" = "hidden" ] && ok "tags normalised (trim, case, each once), an open facet (rig:), status hidden" || bad "catalog: tag normalisation: $(cat "$TMP/cat.out") $(curl -s "$A/api/v1/catalog/assets/$S/norm" | head -c 300)"
# a pending asset (sent, not reviewed) is an admin's: anyone else gets no such asset (detail, files, its link), and an
# asset that links it does not list it
python3 -c "import json,sys;a=json.load(open(sys.argv[1]))['assets'][0];a.update({'name':'pend','url':'https://example.com/a.glb',$D1F,'parts':[],'status':'pending'});print(json.dumps({'assets':[a]}))" "$TMP/assets.json" > "$TMP/pend.json"
python3 -c "import json,sys;a=json.load(open(sys.argv[1]))['assets'][0];a.update({'name':'pendlink','url':'https://example.com/a.glb',$D1F,'parts':[],'links':[{'relation':'uses','asset':sys.argv[2]+'/pend'}]});print(json.dumps({'assets':[a]}))" "$TMP/assets.json" "$S" > "$TMP/pendlink.json"
[ "$(cat_post "$TMP/pend.json")" = "200" ] && [ "$(cat_post "$TMP/pendlink.json")" = "200" ] \
  && [ "$(code "$A/api/v1/catalog/assets/$S/pend")" = "404" ] && [ "$(code "$A/api/v1/catalog/assets/$S/pend/files")" = "404" ] && [ "$(code "$A/api/v1/assets/$S/pend")" = "404" ] \
  && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$S/pend" | j "['status']")" = "pending" ] \
  && [ "$(curl -s "$A/api/v1/catalog/assets/$S/pendlink" | j "['links']['uses']")" = "[]" ] \
  && ok "a pending asset: 404 on its detail, files and asset link (an admin reads the detail), left out of links" || bad "catalog: pending asset: $(code "$A/api/v1/catalog/assets/$S/pend") $(code "$A/api/v1/assets/$S/pend") $(curl -s "$A/api/v1/catalog/assets/$S/pendlink" | head -c 300)"
for n in pend pendlink; do curl -s -o /dev/null -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$S/$n"; done
ID1=$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/threepipe_assets/select?where=$(enc "key == '$S/small'")&select=id,created" | j "[0]['id']")
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][0];a['label']='Small again';a['files']=a['files'][:1];a['tags']=['e2e','low'];a['parts']=a['parts'][:1];a['id']='AAAAAAAAAAAAAAAAAAAAAA';print(json.dumps({'assets':[a]}))" "$TMP/assets.json" > "$TMP/again.json"
[ "$(cat_post "$TMP/again.json")" = "200" ] && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/threepipe_assets/select?where=$(enc "key == '$S/small'")&select=id" | j "[0]['id']")" = "$ID1" ] \
    && check "/api/v1/catalog/assets/$S/small" "d['label']=='Small again' and len(d['files'])==1 and d['tags']==['e2e','low'] and [p['name'] for p in d['parts']]==['wood_diff']" "writing an asset again keeps its id (an id sent is for a new row), replaces its files, tags and parts" || bad "catalog: rewrite"
# a new asset with an id: the row takes it (a copy of the catalog keeps its ids)
NEWID="e2eId${U}xyz"
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][3];a['name']='withid';a['id']=sys.argv[2];a['parts']=[];print(json.dumps({'assets':[a]}))" "$TMP/assets.json" "$NEWID" > "$TMP/withid.json"
[ "$(cat_post "$TMP/withid.json")" = "200" ] && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/threepipe_assets/select?where=$(enc "key == '$S/withid'")&select=id" | j "[0]['id']")" = "$NEWID" ] \
    && ok "a new asset written with an id keeps it" || bad "catalog: write with an id: $(cat "$TMP/cat.out")"
cat_post "$TMP/assets.json" > /dev/null # back to the fixtures
# an animation (a clip) plays on a model with its skeleton: the rig: tag on both, and one preview_on link to the model its
# preview uses (a key, no URL); the model is checked: it exists, is a model, has the clip's rig
python3 - "$S-anim" > "$TMP/anim.json" <<'PY'
import json, sys
s = sys.argv[1]
avatar = {'kind': 'model', 'source': s, 'name': 'avatar', 'label': 'Avatar', 'url': 'https://example.com/avatar.glb', 'tags': ['e2e', f'rig:{s}-female'], 'status': 'ok',
          'commercial': 1, 'attribution': 1, 'license': 'MIT', 'files': [{'format': 'glb', 'url': 'https://example.com/avatar.glb', 'is_default': True}]}
other = {**avatar, 'name': 'other', 'label': 'Other', 'tags': ['e2e', f'rig:{s}-male'], 'url': 'https://example.com/other.glb', 'files': [{'format': 'glb', 'url': 'https://example.com/other.glb', 'is_default': True}]}
clip = {'kind': 'animation', 'source': s, 'name': 'walk', 'label': 'Walk', 'url': 'https://example.com/walk.glb', 'tags': ['e2e', 'animation', f'rig:{s}-female'], 'status': 'ok',
        'commercial': 1, 'attribution': 1, 'license': 'MIT', 'size': 34000, 'metadata': {'duration': 1.2, 'root_motion': 'xy', 'loop': True},
        'links': [{'relation': 'preview_on', 'asset': f'{s}/avatar'}], 'files': [{'format': 'glb', 'url': 'https://example.com/walk.glb', 'size': 34000, 'is_default': True}]}
print(json.dumps({'assets': [clip, avatar, other]}))
PY
[ "$(cat_post "$TMP/anim.json")" = "200" ] && check "/api/v1/catalog/assets?source=$S-anim&kind=animation" "[i['name'] for i in d['items']]==['walk']" "an animation is written and listed by its kind (its model in the same request)" || bad "catalog: animation write: $(cat "$TMP/cat.out")"
check "/api/v1/catalog/assets/$S-anim/walk" "d['links']['uses']==[{'relation':'preview_on','asset':'$S-anim/avatar'}]" "an animation: its preview_on link"
check "/api/v1/catalog/assets/$S-anim/avatar" "d['links']['used_by']==[{'relation':'preview_on','asset':'$S-anim/walk'}]" "a model: the animations previewed on it (used_by)"
check "/api/v1/catalog/assets?kind=model&tag=rig:$S-anim-female" "[i['name'] for i in d['items']]==['avatar']" "the models a clip plays on: by its rig: tag"
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));d['assets']=[d['assets'][0]];print(json.dumps(d))" "$TMP/anim.json" > "$TMP/anim1.json"
[ "$(cat_post "$TMP/anim1.json")" = "200" ] && ok "an animation written alone, its model already there" || bad "catalog: animation alone: $(cat "$TMP/cat.out")"
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][0];a.pop('links');a['label']='Walk again';d['assets']=[a];print(json.dumps(d))" "$TMP/anim.json" > "$TMP/anim2.json"
[ "$(cat_post "$TMP/anim2.json")" = "200" ] && check "/api/v1/catalog/assets/$S-anim/walk" "d['label']=='Walk again' and d['links']['uses']==[{'relation':'preview_on','asset':'$S-anim/avatar'}]" "an animation written again without links keeps its preview_on link" || bad "catalog: animation without links: $(cat "$TMP/cat.out")"
# the stored preview_on link holds after a write: a clip written without links but another rig, or its model with another rig, is refused
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][0];a.pop('links');a['tags']=['e2e','rig:$S-anim-male'];d['assets']=[a];print(json.dumps(d))" "$TMP/anim.json" > "$TMP/bad.json"
C1=$(cat_post "$TMP/bad.json")
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][1];a['tags']=['e2e','rig:$S-anim-male'];d['assets']=[a];print(json.dumps(d))" "$TMP/anim.json" > "$TMP/bad.json"
C2=$(cat_post "$TMP/bad.json")
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][1];a['label']='Avatar again';d['assets']=[a];print(json.dumps(d))" "$TMP/anim.json" > "$TMP/ok.json"
C3=$(cat_post "$TMP/ok.json")
# the clip rewritten as a model, without links (its stored preview_on kept): refused, the link is an animation's
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][0];a.pop('links');a['kind']='model';d['assets']=[a];print(json.dumps(d))" "$TMP/anim.json" > "$TMP/bad.json"
C4=$(cat_post "$TMP/bad.json")
[ "$C1 $C2 $C3 $C4" = "400 400 200 400" ] && ok "a stored preview_on link holds: the clip's or the model's rig can't change under it, nor the clip become another kind (the model rewritten with its rig: fine)" || bad "catalog: stored preview_on rigs: $C1 $C2 $C3 $C4 $(cat "$TMP/cat.out")"
for bad_anim in "{'links': []}" "{'tags': ['e2e']}" "{'links': [{'relation': 'preview_on', 'asset': '$S-anim/other'}]}" "{'links': [{'relation': 'preview_on', 'asset': '$S-anim/nothing'}]}" \
    "{'links': [{'relation': 'preview_on', 'asset': '$S/external'}], 'tags': ['e2e', 'rig:$S-anim-female']}" "{'metadata': {'preview_model': {'key': '$S-anim/avatar', 'url': 'https://example.com/avatar.glb'}}}" \
    "{'links': [{'relation': 'preview_on', 'asset': '$S-anim/avatar'}, {'relation': 'preview_on', 'asset': '$S-anim/other'}]}"; do
    python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][0];a.update($bad_anim);a={k: v for k, v in a.items() if v is not None};d['assets']=[a];print(json.dumps(d))" "$TMP/anim.json" > "$TMP/bad.json"
    [ "$(cat_post "$TMP/bad.json")" = "400" ] || bad "catalog: a bad animation was written ($bad_anim): $(cat "$TMP/cat.out")"
done
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));a=d['assets'][1];a['links']=[{'relation':'preview_on','asset':'$S-anim/other'}];d['assets']=[a];print(json.dumps(d))" "$TMP/anim.json" > "$TMP/bad.json"
[ "$(cat_post "$TMP/bad.json")" = "400" ] && ok "an animation needs its rig: tag and, when its links are sent, one preview_on link to a model with that rig (not another rig, kind or a missing one; no metadata.preview_model); only an animation has one" || bad "catalog: preview_on on a model: $(cat "$TMP/cat.out")"
# the table API of the catalog tables: the admin token only
for t in threepipe_assets threepipe_asset_files threepipe_asset_tags threepipe_asset_parts threepipe_asset_links; do
    [ "$(code "$A/api/v1/table/$t/select?limit=1")" != "200" ] && [ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/table/$t/select?limit=1")" != "200" ] \
        && [ "$(code -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/$t/select?limit=1")" = "200" ] || bad "catalog: table API of $t is not admin-only"
done; ok "the catalog tables' table API is admin-only (anyone, a member, the admin token)"
[ "$(code -X POST -H "Authorization: Bearer $T2" -H 'content-type: application/json' -d '{"values":{"kind":"model","source":"x","name":"y","label":"y","url":"https://example.com/y.glb"}}' "$A/api/v1/table/threepipe_assets/insert")" != "200" ] && ok "a member cannot insert through the table API" || bad "catalog: member table insert"
LINK="{\"values\":{\"from_asset\":\"$S/big\",\"relation\":\"uses\",\"to_asset\":\"$S/external\"}}"
[ "$(admin threepipe_asset_links/insert "$LINK")" = "200" ] && [ "$(admin threepipe_asset_links/insert "$LINK")" != "200" ] && ok "a link between assets is stored once (admin)" || bad "catalog: link insert"
# links written with their asset (POST, `links`: its outgoing links replaced), to an asset written before or in the same request
python3 - "$S" "$TMP/assets.json" > "$TMP/links.json" <<'PY'
import json, sys
s, d = sys.argv[1], json.load(open(sys.argv[2]))
g = [a for a in d['assets'] if a['name'] == 'gallery'][0]
new = {**g, 'name': 'gallery2', 'url': 'https://example.com/g2/index.html', 'files': [{'format': 'page', 'url': 'https://example.com/g2/index.html', 'is_default': True}]}
g['links'] = [{'relation': 'uses', 'asset': f'{s}/small'}, {'relation': 'uses', 'asset': f'{s}/gallery2'}, {'relation': 'variant_of', 'asset': f'{s}/gallery2'}]
print(json.dumps({'assets': [g, new]}))
PY
[ "$(cat_post "$TMP/links.json")" = "200" ] && grep -q '"links":3' "$TMP/cat.out" \
  && check "/api/v1/catalog/assets/$S/gallery" "sorted((l['relation'],l['asset']) for l in d['links']['uses'])==[('uses','$S/gallery2'),('uses','$S/small'),('variant_of','$S/gallery2')]" "links: written with their asset, to one in the same request" \
  || bad "catalog: links write: $(cat "$TMP/cat.out")"
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));d['assets']=[d['assets'][0]];d['assets'][0]['links']=[{'relation':'uses','asset':'$S/small'}];print(json.dumps(d))" "$TMP/links.json" > "$TMP/links2.json"
[ "$(cat_post "$TMP/links2.json")" = "200" ] && check "/api/v1/catalog/assets/$S/gallery" "d['links']['uses']==[{'relation':'uses','asset':'$S/small'}]" "links: written again, replaced" || bad "catalog: links replace"
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));d['assets']=[d['assets'][0]];d['assets'][0].pop('links');print(json.dumps(d))" "$TMP/links.json" > "$TMP/links3.json"
[ "$(cat_post "$TMP/links3.json")" = "200" ] && check "/api/v1/catalog/assets/$S/gallery" "d['links']['uses']==[{'relation':'uses','asset':'$S/small'}]" "links: an asset written without links keeps them" || bad "catalog: links kept"
# delete: the asset with its files, tags, parts and links (both ways); the admin token only
[ "$(code -X DELETE -H "Authorization: Bearer $T2" "$A/api/v1/catalog/assets/$S/gallery2")" = "403" ] && [ "$(code -X DELETE "$A/api/v1/catalog/assets/$S/gallery2")" = "401" ] \
  && [ "$(curl -s -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$S/gallery2" | j "['deleted']")" = "$S/gallery2" ] \
  && [ "$(code "$A/api/v1/catalog/assets/$S/gallery2")" = "404" ] && [ "$(code -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$S/gallery2")" = "404" ] \
  && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/threepipe_asset_files/select?where=$(enc "asset == '$S/gallery2'")" | j "")" = "[]" ] \
  && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/threepipe_asset_tags/select?where=$(enc "asset == '$S/gallery2'")" | j "")" = "[]" ] \
  && ok "delete: an asset with its files, tags and links (the admin token; a member 403, anyone 401, again 404)" || bad "catalog: delete"
python3 -c "import json,sys;d=json.load(open(sys.argv[1]));d['assets']=[d['assets'][1]];print(json.dumps(d))" "$TMP/links.json" > "$TMP/links4.json"
cat_post "$TMP/links4.json" > /dev/null; python3 -c "import json,sys;d=json.load(open(sys.argv[1]));d['assets']=[d['assets'][0]];print(json.dumps(d))" "$TMP/links.json" > "$TMP/links5.json"; cat_post "$TMP/links5.json" > /dev/null
[ "$(curl -s -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$S/gallery2" | j "['links']")" = "2" ] && check "/api/v1/catalog/assets/$S/gallery" "d['links']['uses']==[{'relation':'uses','asset':'$S/small'}]" "delete: the links to it go too" || bad "catalog: delete links"
# staff write the catalog too (a session's access link of a staff account): write and delete; a member 403
[ "$(cat_post "$TMP/links4.json" "Authorization: Bearer $T2")" = "403" ] && [ "$(cat_post "$TMP/links4.json" "Authorization: Bearer $TS")" = "200" ] \
  && [ "$(curl -s -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/catalog/assets/$S/gallery2" | j "['deleted']")" = "$S/gallery2" ] \
  && ok "staff write and delete catalog assets (a member 403)" || bad "catalog: staff writes: $(cat "$TMP/cat.out")"
# a link (a book, a paper, a tutorial: read or watched elsewhere): its metadata.resource is checked; only a link has one
link_json() { python3 - "$S" "$1" > "$TMP/link.json" <<'PY'
import json, sys
s, case = sys.argv[1], sys.argv[2]
a = {'kind': 'link', 'source': s, 'name': 'book', 'label': 'A book', 'license': 'LicenseRef-Proprietary', 'source_url': 'https://example.com/book',
     'url': 'https://example.com/book', 'tags': ['e2e', 'book'], 'authors': [{'name': 'e2e author', 'role': 'author', 'kind': 'person'}],
     'status': 'ok', 'commercial': None, 'attribution': 1, 'metadata': {'resource': {'type': 'book', 'year': 2024, 'publisher': 'Example Press', 'isbn': '978-0-306-40615-7', 'cost': 'paid'}},
     'files': [{'format': 'html', 'url': 'https://example.com/book', 'is_default': True}]}
if case == 'none': del a['metadata']['resource']
if case == 'isbn': a['metadata']['resource']['isbn'] = '978-0-306-40615-8'  # the check digit is 7
if case == 'model': a['kind'] = 'model'
print(json.dumps({'assets': [a]}))
PY
}
link_json ok; C0=$(cat_post "$TMP/link.json")
link_json none; C1=$(cat_post "$TMP/link.json"); link_json isbn; C2=$(cat_post "$TMP/link.json"); link_json model; C3=$(cat_post "$TMP/link.json")
[ "$C0 $C1 $C2 $C3" = "200 400 400 400" ] \
  && check "/api/v1/catalog/assets/$S/book" "d['kind']=='link' and d['metadata']['resource']['type']=='book' and d['metadata']['resource']['year']==2024" "links: a book with its resource; refused without one, with a wrong ISBN check digit, and on a model" \
  || bad "catalog links: $C0 $C1 $C2 $C3 $(cat "$TMP/cat.out")"
[ "$(curl -s "$A/api/v1/catalog/assets?source=$S&kind=link" | j "['items'][0]['name'], len(d['items'])")" = "book 1" ] && [ "$(code -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$S/book")" = "200" ] \
  && ok "links: listed by kind=link; deleted" || bad "catalog links: list or delete"
# images and files (scripts/sample-assets/kind-files.mjs): an image is a picture in a browser image format, several files
# its other sizes or, with metadata.frames {count, fps}, a sequence's frames in order (more than 100 of them); a file is any
# format, the extension of its url, and the Worker marks how a browser shows it (metadata.view)
SI="$S-if"
imgfile_json() { python3 - "$SI" "$1" > "$TMP/if.json" <<'PY'
import json, sys
s, case = sys.argv[1], sys.argv[2]
F = 'https://files.threepipe.org/a/e2e'
au = [{'name': 'e2e author', 'role': 'author', 'kind': 'person'}]
def asset(kind, name, label, files, metadata=None, tags=(), lic='MIT'):
    return {'kind': kind, 'source': s, 'name': name, 'label': label, 'license': lic, 'authors': au, 'url': files[0]['url'], 'size': sum(f.get('size', 0) for f in files),
            'tags': ['e2e', *tags], 'status': 'ok', 'commercial': 1, 'attribution': 0 if lic == 'CC0-1.0' else 1, 'metadata': metadata or {},
            'files': [{**f, 'is_default': i == 0} for i, f in enumerate(files)]}
frames = [{'format': 'png', 'url': f'{F}/crash/frame_{i:04d}.png', 'size': 1000 + i, 'label': f'frame {i}'} for i in range(1, 113)]
assets = {
    'concept': asset('image', 'concept', 'Desert concept', [{'format': 'png', 'url': f'{F}/concept.png', 'size': 3000, 'width': 1774, 'height': 887},
                                                             {'format': 'webp', 'resolution': '1024', 'url': f'{F}/concept-1024.webp', 'size': 900}], {'width': 1774, 'height': 887}, ['concept-art']),
    'hud': asset('image', 'hud', 'HUD sketch', [{'format': 'svg', 'url': f'{F}/hud.svg', 'size': 400}], tags=['ui-concept'], lic='CC0-1.0'),
    'crash': asset('image', 'crash', 'Crash render', frames, {'frames': {'count': 112, 'fps': 24}}, ['render-frame']),
    'readme': asset('file', 'readme', 'README', [{'format': 'md', 'url': f'{F}/README.md', 'size': 865}], tags=['documentation']),
    'bundle': asset('file', 'bundle', 'Desert bundle', [{'format': 'zip', 'url': f'{F}/Desert_Highway_v3.zip', 'size': 75451415}], tags=['archive']),
    'clip': asset('file', 'clip', 'Crash clip', [{'format': 'mp4', 'url': f'{F}/crash.mp4', 'size': 5216248}], tags=['video']),
    'rig': asset('preset', 'rig', 'Dark field', [{'format': 'json', 'url': f'{F}/dark-field.json', 'size': 900}], {'preset': {'app': 'photo-studio', 'type': 'lighting'}}, ['lighting']),
    'sound': asset('file', 'sound', 'Crash sound', [{'format': 'mp3', 'url': f'{F}/crash.mp3', 'size': 95204}], tags=['audio']),
}
out = list(assets.values())
if case != 'ok':
    a = json.loads(json.dumps(assets['concept' if case.startswith('image') else 'crash' if case.startswith('seq') else 'bundle']))
    if case == 'image-zip': a['files'][0]['format'] = 'zip'; a['files'][0]['url'] = f'{F}/concept.zip'; a['url'] = a['files'][0]['url']
    if case == 'image-hdr': a['files'][1] = {'format': 'hdr', 'url': f'{F}/concept.hdr', 'is_default': False}
    if case == 'seq-count': a['metadata']['frames']['count'] = 100
    if case == 'seq-fps': a['metadata']['frames'] = {'count': 112}
    if case == 'seq-none': del a['metadata']['frames']  # 112 files without frames: over the 100 of an asset
    if case == 'seq-order': a['files'][0]['is_default'] = False; a['files'][5]['is_default'] = True; a['url'] = a['files'][5]['url']
    if case == 'file-format': a['files'][0]['format'] = 'glb'
    if case == 'preset-app': a = json.loads(json.dumps(assets['rig'])); del a['metadata']['preset']['app']
    if case == 'file-view': a['metadata']['view'] = 'text'  # a view stored before FILE_VIEWS changed: replaced, not refused
    if case == 'files-cap':  # five sequences of 1,000 frames: 5,000 files in one write, over its 4,000
        seq = lambda n: asset('image', f'long{n}', f'Long {n}', [{'format': 'png', 'url': f'{F}/long{n}/f{i:04d}.png'} for i in range(1000)], {'frames': {'count': 1000, 'fps': 24}})
        out = [seq(n) for n in range(5)]
        print(json.dumps({'assets': out})); sys.exit()
    out = [a]
print(json.dumps({'assets': out}))
PY
}
imgfile_json ok
[ "$(cat_post "$TMP/if.json")" = "200" ] && grep -q '"written":8' "$TMP/cat.out" && ok "images, files and a preset are written: a picture with another size, an SVG, a sequence of 112 frames, md, zip, mp4, mp3" || bad "images and files: write: $(cat "$TMP/cat.out")"
for c in image-zip image-hdr seq-count seq-fps seq-none seq-order file-format preset-app files-cap; do
    imgfile_json $c; C=$(cat_post "$TMP/if.json")
    [ "$C" = "400" ] && grep -q '"code":400' "$TMP/cat.out" || bad "images and files: $c was written: $C $(cat "$TMP/cat.out")"
done
imgfile_json image-zip; cat_post "$TMP/if.json" > /dev/null; grep -q 'format zip: an image is png, jpg' "$TMP/cat.out" && imgfile_json seq-count && cat_post "$TMP/if.json" > /dev/null && grep -q 'metadata.frames.count: the number of frames, its files (112)' "$TMP/cat.out" \
  && imgfile_json file-format && cat_post "$TMP/if.json" > /dev/null && grep -q "format glb: a file's format is the extension of its url (zip)" "$TMP/cat.out" \
  && imgfile_json files-cap && cat_post "$TMP/if.json" > /dev/null && grep -q 'assets: 5000 files in one write, at most 4000: split it into several writes' "$TMP/cat.out" \
  && ok "a wrong image or file is refused, saying what to send (a zip or an hdr as an image; a sequence's count, fps, frames without metadata.frames, its first frame not the default; a file's format not its extension; over 4,000 files in one write)" || bad "images and files: messages: $(cat "$TMP/cat.out")"
# a file's metadata.view sent (a copy written before FILE_VIEWS changed) is replaced by its format's, not refused
imgfile_json file-view; [ "$(cat_post "$TMP/if.json")" = "200" ] && [ "$(curl -s "$A/api/v1/catalog/assets/$SI/bundle" | j "['metadata']['view']")" = "download" ] \
  && ok "a file's stale metadata.view is replaced by its format's (a zip: download)" || bad "file view replaced: $(cat "$TMP/cat.out")"
# the panel's data: a sequence's frames in order, its first the default (and its stable link); a file's view
check "/api/v1/catalog/assets/$SI/crash" "d['kind']=='image' and d['metadata']['frames']=={'count':112,'fps':24} and len(d['files'])==112 and [f['label'] for f in d['files'][:3]]==['frame 1','frame 2','frame 3'] and d['files'][-1]['url'].endswith('frame_0112.png') and d['files'][0]['is_default'] and not any(f['is_default'] for f in d['files'][1:])" "an image sequence: its 112 frames in order, the first the default"
[ "$(curl -s -o /dev/null -w '%{redirect_url}' "$A/api/v1/assets/$SI/crash")" = "https://files.threepipe.org/a/e2e/crash/frame_0001.png" ] && ok "a sequence's stable link: its first frame" || bad "sequence stable link: $(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$A/api/v1/assets/$SI/crash")"
check "/api/v1/catalog/assets/$SI/concept" "d['metadata']=={'width':1774,'height':887} and [f['format'] for f in d['files']]==['png','webp'] and d['files'][0]['width']==1774" "an image: its size and its other sizes"
R=$(for n in readme bundle clip sound; do curl -s "$A/api/v1/catalog/assets/$SI/$n" | j "['metadata']['view']"; done | tr '\n' ' ')
[ "$R" = "markdown download video audio " ] && ok "a file: metadata.view from its format (md markdown, zip download, mp4 video, mp3 audio)" || bad "file views: $R"
# the filters: kind, search, licence, the card's format and size
check "/api/v1/catalog/assets?source=$SI&kind=preset" "[i['name'] for i in d['items']]==['rig'] and d['items'][0]['url'].endswith('/dark-field.json')" "list: kind=preset"
check "/api/v1/catalog/assets?source=$SI&kind=image" "[i['name'] for i in d['items']]==['concept','crash','hud']" "list: kind=image"
check "/api/v1/catalog/assets?source=$SI&kind=file&order=-size" "[i['name'] for i in d['items']]==['bundle','clip','sound','readme'] and d['items'][0]['files_main'][0]['format']=='zip' and d['items'][0]['size']==75451415" "list: kind=file, by size, a card with its format and size"
check "/api/v1/catalog/assets?source=$SI&q=crash" "sorted(i['name'] for i in d['items'])==['clip','crash','sound']" "list: q finds images and files by their label"
check "/api/v1/catalog/assets?source=$SI&tag=render-frame" "[i['name'] for i in d['items']]==['crash']" "list: an image by its tag"
check "/api/v1/catalog/assets?source=$SI&commercial=1&attribution=0" "[i['name'] for i in d['items']]==['hud']" "list: an image by its licence (CC0)"
check "/api/v1/catalog/tags?source=$SI&kind=file&order=tag" "[t['tag'] for t in d['items']]==['archive','audio','documentation','e2e','video']" "tags: of the files"
check "/api/v1/catalog/summary" "d['kinds'].get('image',0)>=3 and d['kinds'].get('file',0)>=4" "summary: images and files counted"
# what search engines read of an image and a file (src/catalogSeo.ts)
P1=$(curl -s "$A/catalog?a=$(enc "$SI/concept")"); P2=$(curl -s "$A/catalog?a=$(enc "$SI/bundle")"); P3=$(curl -s "$A/catalog?a=$(enc "$SI/clip")")
echo "$P1" | grep -q '<title>Desert concept · Image by e2e author · threepipe catalog</title>' && echo "$P1" | grep -q '"@type":"ImageObject"' && echo "$P1" | grep -q '"encodingFormat":"image/png"' \
  && echo "$P1" | grep -q '<meta property="og:image" content="https://files.threepipe.org/a/e2e/concept.png">' && ! echo "$P1" | grep -q 'live 3D view' \
  && echo "$P2" | grep -q '"@type":"DataDownload"' && echo "$P2" | grep -q '"encodingFormat":"application/zip"' && echo "$P3" | grep -q '"@type":"VideoObject"' \
  && ok "catalog SEO: an image is an ImageObject (its own picture the link preview), a zip a DataDownload, an mp4 a VideoObject" || bad "catalog SEO of images and files: $(echo "$P1" | grep -oE '"@type":"[A-Za-z]*"' | head -2)"
for n in concept hud crash readme bundle clip sound rig; do curl -s -o /dev/null -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$SI/$n"; done
# each write and delete of the catalog is a line in the worker's log: who, what, which assets (review of 46bbeff)
grep -q '"catalog_audit":{"action":"write","by":"admin-token","keys":\["'"$S"'/book"\]' "$TMP/dev.log" && grep -q '"catalog_audit":{"action":"delete","by":"admin-token","keys":\["'"$S"'/book"\]' "$TMP/dev.log" \
  && grep -q '"catalog_audit":{"action":"write","by":"user:' "$TMP/dev.log" \
  && ok "catalog audit: a log line for each write and delete, with who (the admin token, a staff user)" || bad "catalog audit: no log line"
# lists: status ok by default, filters, counts, order and paging
check "/api/v1/catalog/assets?source=$S&count=1" "[i['name'] for i in d['items']]==['big','external','gallery','small'] and d['total']==4 and d['next'] is None and 'metadata' not in d['items'][0] and d['items'][0]['source']=='$S' and 'set_name' not in d['items'][0]" "list: a source's ok assets by name, counted, cards without metadata"
check "/api/v1/catalog/assets?source=$S&status=broken" "sorted(i['name'] for i in d['items'])==['broken','withid']" "list: status=broken"
[ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets?source=$S&status=all&count=1" | j "['total']")" = "7" ] \
  && [ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets?source=$S&status=hidden" | j "['items'][0]['name'], len(d['items'])")" = "norm 1" ] \
  && [ "$(code "$A/api/v1/catalog/assets?source=$S&status=all")" = "401" ] && [ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/catalog/assets?source=$S&status=hidden")" = "403" ] \
  && [ "$(code "$A/api/v1/catalog/tags?status=pending")" = "401" ] && [ "$(code -H "Authorization: Bearer $T2" "$A/api/v1/catalog/parts?status=all")" = "403" ] \
  && [ "$(curl -s -H "Authorization: Bearer $TS" "$A/api/v1/catalog/assets?source=$S&status=hidden" | j "['items'][0]['name'], len(d['items'])")" = "norm 1" ] \
  && ok "list: status=all and hidden for catalog writers only (staff see them; anyone 401, a member 403)" || bad "list: admin statuses"
check "/api/v1/catalog/assets?source=$S&q=cycladic" "sorted(i['name'] for i in d['items'])==['big','small']" "list: q matches a facet's value (style:cycladic)"
check "/api/v1/catalog/assets?source=$S&q=LOW" "[i['name'] for i in d['items']]==['small']" "list: q matches a whole tag, in any case"
check "/api/v1/catalog/assets?source=$S&tag=Style:Cycladic" "sorted(i['name'] for i in d['items'])==['big','small']" "list: a tag asked as it is stored (case)"
# the tags in use with their counts (ok assets by default), a facet's values by prefix, the facets' vocabulary
check "/api/v1/catalog/tags?source=$S" "d['items'][0]=={'tag':'e2e','n':4} and {'tag':'style:cycladic','n':2} in d['items'] and 'wood floor' not in [t['tag'] for t in d['items']] and 'gothic' in d['facets']['style'] and d['facets']['rig'] is None" "tags: counts of the ok assets, the facets' vocabulary"
check "/api/v1/catalog/tags?source=$S&prefix=style:" "d['items']==[{'tag':'style:cycladic','n':2}]" "tags: a facet's values (prefix)"
check "/api/v1/catalog/tags?source=$S&kind=environment&order=tag" "d['items']==[{'tag':'e2e','n':1},{'tag':'sky','n':1}]" "tags: of a kind, by tag"
[ "$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/tags?source=$S&status=hidden&prefix=rig:" | j "['items']")" = "[{'tag': 'rig:rocketbox-female', 'n': 1}]" ] && [ "$(code "$A/api/v1/catalog/tags?limit=1001")" = "400" ] && [ "$(code "$A/api/v1/catalog/tags?order=x")" = "400" ] \
  && ok "tags: status hidden for the admin; a bad limit or order 400" || bad "tags: admin and bad parameters"
check "/api/v1/catalog/assets?source=$S&kind=environment" "[i['name'] for i in d['items']]==['external']" "list: kind environment"
check "/api/v1/catalog/assets?source=$S&kind=page" "[i['name'] for i in d['items']]==['gallery']" "list: kind page"
check "/api/v1/catalog/assets?source=$S&kind=model&order=-triangles" "[i['name'] for i in d['items']]==['big','small']" "list: kind and order"
check "/api/v1/catalog/assets?source=$S&order=-size" "[i['name'] for i in d['items']]==['big','small','gallery','external']" "list: a missing size sorts last (then by key, in the order's direction)"
check "/api/v1/catalog/assets?source=$S&tag=style:cycladic" "[i['name'] for i in d['items']]==['big','small']" "list: by a facet tag"
check "/api/v1/catalog/assets?source=$S&tag=style:cycladic&tag=size:large" "[i['name'] for i in d['items']]==['small']" "list: several tags, all of them"
check "/api/v1/catalog/assets?source=$S&not_tag=high&not_tag=sky&not_tag=gallery" "[i['name'] for i in d['items']]==['small']" "list: not_tag, none of them"
check "/api/v1/catalog/assets?source=$S&commercial=1&attribution=0" "[i['name'] for i in d['items']]==['small']" "list: commercial and attribution"
check "/api/v1/catalog/assets?source=$S&commercial=unknown" "[i['name'] for i in d['items']]==['external','gallery']" "list: commercial unknown"
check "/api/v1/catalog/assets?source=$S&q=sky" "[i['name'] for i in d['items']]==['external']" "list: q searches the label"
check "/api/v1/catalog/assets?key=$S/small&key=$S/external" "sorted(i['name'] for i in d['items'])==['external','small']" "list: by keys"
# 100 keys with more filters: each list is one bound value, under D1's 100 bound parameters
KEYS100="key=$S/small&key=$S/external$(for i in $(seq 1 98); do printf '&key=%s/none%s' "$S" "$i"; done)"
check "/api/v1/catalog/assets?$KEYS100&status=ok&commercial=1&tag=a&tag=b&not_tag=c&q=s&limit=100" "isinstance(d.get('items'), list)" "list: 100 keys with tag, not_tag, q and licence filters"
check "/api/v1/catalog/assets?$KEYS100" "sorted(i['name'] for i in d['items'])==['external','small']" "list: 100 keys"
check "/api/v1/catalog/assets?source=$S&q=%25" "d['items']==[]" "list: q is literal (% matches only %)"
# asset links: a 302 to the file wherever it is, picked by format, res and lod; counted, so never stored at the edge
loc() { curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$A/api/v1/assets/$1"; }
[ "$(loc "$S/external")" = "302 https://example.com/sky_2k.hdr" ] && [ "$(loc "$S/external?res=4k")" = "302 https://example.com/sky_4k.hdr" ] \
  && [ "$(loc "$S/external?format=exr")" = "302 https://example.com/sky_1k.exr" ] && [ "$(loc "$S/small?variant=draco")" = "302 https://example.com/small-draco.glb" ] \
  && [ "$(loc "$S/small")" = "302 https://example.com/small.glb" ] && [ "$(loc "$S/small?format=glb")" = "302 https://example.com/small.glb" ] \
  && [ "$(loc "$S/big?version=v1")" = "302 https://example.com/big-v1.glb" ] && [ "$(loc "$S/big?lod=1")" = "302 https://example.com/big-v10.glb" ] \
  && ok "asset links: the default file, or by res, format" || bad "asset links: $(loc "$S/external") / $(loc "$S/external?res=4k") / $(loc "$S/external?format=exr")"
# with a path: the asset's name and format (a loader finds the extension), or a file next to the default one
[ "$(loc "$S/small/small.glb")" = "302 https://example.com/small.glb" ] && [ "$(loc "$S/small/small.glb?variant=draco")" = "302 https://example.com/small-draco.glb" ] \
  && [ "$(loc "$S/external/external.exr")" = "302 https://example.com/sky_1k.exr" ] && [ "$(loc "$S/external/external.hdr?res=4k")" = "302 https://example.com/sky_4k.hdr" ] \
  && ok "asset links: <name>.<format>, with the parameters" || bad "asset links by name: $(loc "$S/small/small.glb") / $(loc "$S/external/external.exr") / $(loc "$S/external/external.hdr?res=4k")"
N="next-$S"
curl -s -o /dev/null -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d "{\"assets\":[{\"kind\":\"model\",\"source\":\"$N\",\"name\":\"m\",\"label\":\"M\",\"url\":\"https://example.com/m/m.glb\",\"attribution\":0,\"tags\":[],\"files\":[{\"format\":\"glb\",\"url\":\"https://example.com/m/m.glb\",\"is_default\":true}]}]}" "$A/api/v1/catalog/assets"
[ "$(loc "$N/m/Textures/colour%20map.png")" = "302 https://example.com/m/Textures/colour%20map.png" ] && [ "$(loc "$N/m/%2e%2e%2f%2e%2e%2fx.png" | cut -d' ' -f1)" = "404" ] && [ "$(loc "$S/small/Textures/x.png" | cut -d' ' -f1)" = "404" ] \
  && [ "$(loc "$S/external/Textures/x.png" | cut -d' ' -f1)" = "404" ] && [ "$(loc "$S/nothing/x.png" | cut -d' ' -f1)" = "404" ] \
  && ok "asset links: a model's files next to it, never out of its folder, none for a file at a host's root; an environment has none" || bad "asset link siblings: $(loc "$N/m/Textures/colour%20map.png") / $(loc "$N/m/%2e%2e%2f%2e%2e%2fx.png") / $(loc "$S/small/Textures/x.png") / $(loc "$S/external/Textures/x.png")"
admin threepipe_asset_files/delete "{\"where\":\"asset == '$N/m'\"}" > /dev/null; admin threepipe_assets/delete "{\"where\":\"source == '$N'\"}" > /dev/null
R=$(curl -s "$A/api/v1/assets/$S/external?format=exr&res=4k"); [ "$(loc "$S/external?format=exr&res=4k" | cut -d' ' -f1)" = "404" ] && echo "$R" | j "['code'], d['message'], d['data']['files'][0]" | grep -q "'format': 'hdr'" && [ "$(loc "$S/nothing" | cut -d' ' -f1)" = "404" ] && [ "$(loc "$S/external?lod=x" | cut -d' ' -f1)" = "400" ] \
  && ok "asset links: no such file lists the files (data.files); no such asset 404; a bad lod 400" || bad "asset links 404: $R"
HM=$(curl -s -o /dev/null -D - "$A/api/v1/assets/$S/nothing" | tr -d '\r'); HM2=$(curl -s -o /dev/null -D - "$A/api/v1/assets/$S/external?res=9k" | tr -d '\r')
echo "$HM" | grep -qi '^cloudflare-cdn-cache-control: no-store' && echo "$HM2" | grep -qi '^cloudflare-cdn-cache-control: no-store' && echo "$HM" | grep -qi '^cache-control: no-store' \
  && ok "asset links: a miss is not stored at the edge either (each one is counted)" || bad "asset link miss headers: $HM"
# an access key (an agent with TP_CLOUD_KEY) uses asset links and the catalog like anyone
[ "$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' -H "Authorization: Bearer $KEY" "$A/api/v1/assets/$S/small")" = "302 https://example.com/small.glb" ] \
  && [ "$(code -H "Authorization: Bearer $KEY" "$A/api/v1/catalog/assets?source=$S")" = "200" ] && ok "asset links and the catalog with an access key" || bad "asset link with a key: $(code -H "Authorization: Bearer $KEY" "$A/api/v1/assets/$S/small")"
# one error shape in the whole API: {code, message, data}
E1=$(curl -s "$A/api/v1/catalog/assets/$S/nothing"); E2=$(curl -s "$A/api/v1/catalog/assets?kind=x"); E3=$(curl -s "$A/api/v1/catalog/assets/Bad%20Source/x")
for e in "$E1" "$E2" "$E3"; do echo "$e" | python3 -c "import json,sys;d=json.load(sys.stdin);sys.exit(0 if sorted(d)==['code','data','message'] and isinstance(d['code'],int) else 1)" || bad "error shape: $e"; done
[ "$(echo "$E1" | j "['code']")" = "404" ] && [ "$(echo "$E2" | j "['code']")" = "400" ] && ok "catalog errors: one shape, {code, message, data}" || bad "error shape: $E1 / $E2"
HL=$(curl -s -o /dev/null -D - "$A/api/v1/assets/$S/external" | tr -d '\r')
echo "$HL" | grep -qi '^cloudflare-cdn-cache-control: no-store' && echo "$HL" | grep -qi '^access-control-allow-origin: \*' && echo "$HL" | grep -qi '^cache-control: public, max-age=300' \
  && ok "asset links: not stored at the edge (each one counted), CORS, 5 minutes in browsers" || bad "asset link headers: $HL"
# what the page reports: from this origin only, counted or not the answer is the same; then the nightly run adds up the days
ev() { curl -s -o /dev/null -w '%{http_code}' -X POST -H "Origin: ${2:-$A}" -H 'content-type: text/plain' -A 'Mozilla/5.0 (X11; Linux) Chrome/143' -d "$1" "$A/api/v1/catalog/events"; }
[ "$(ev "{\"events\":[{\"type\":\"seen\",\"asset\":\"$S/small\",\"place\":\"list\",\"position\":0}]}")" = "204" ] && [ "$(ev '{"events":[]}' https://example.com)" = "403" ] \
  && [ "$(ev 'not json')" = "400" ] && [ "$(ev '{"events":3}')" = "400" ] && [ "$(ev "$(printf '%040000d' 0)")" = "400" ] && ok "catalog events: 204; another origin 403; a bad or large body 400" || bad "catalog events"
# the local database stays between runs: the days an earlier one added up would not be added up again
for t in daily domains; do [ "$(admin threepipe_asset_$t/delete "{\"where\":\"asset != ''\"}")" = "200" ] || bad "fixture: clear threepipe_asset_$t"; done
# 20 days of our own site only, and hits from before a request's caller was recorded: no rows, and they don't hold up D1
OWN=$(for i in $(seq 10 29); do printf '"%s":{"links":[{"asset":"%s/small","site":"threepipe.org","caller":"browser","n":"4"},{"asset":"%s/small","site":"","caller":"","n":"8"}]},' "$(date -u -d "-$i days" +%F)" "$S" "$S"; done)
D1=$(date -u -d '-3 days' +%F); D2=$(date -u -d yesterday +%F); D3=$(date -u +%F)
stats() { echo "$1" > "$TMP/analytics.json"; curl -s -o /dev/null -w '%{http_code}' "$A/cdn-cgi/handler/scheduled"; }
rows() { curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/$1/select?limit=100" ; }
DAY1="\"$D1\":{\"events\":[{\"asset\":\"$S/small\",\"type\":\"seen\",\"n\":\"9\"},{\"asset\":\"$S/small\",\"type\":\"download\",\"n\":\"2\"},{\"asset\":\"$S/small\",\"type\":\"like\",\"n\":\"3\"},{\"asset\":\"$S/small\",\"type\":\"play\",\"n\":\"2\",\"seconds\":\"340\"},{\"asset\":\"$S/made-up\",\"type\":\"seen\",\"n\":\"1\"}],\"links\":[{\"asset\":\"$S/small\",\"site\":\"shop.example.com\",\"caller\":\"browser\",\"n\":\"5\"},{\"asset\":\"$S/small\",\"site\":\"threepipe.org\",\"caller\":\"browser\",\"n\":\"70\"},{\"asset\":\"$S/small\",\"site\":\"\",\"caller\":\"script\",\"n\":\"6\"}]}"
DAY2="\"$D2\":{\"links\":[{\"asset\":\"$S/small\",\"site\":\"shop.example.com\",\"caller\":\"browser\",\"n\":\"2\"},{\"asset\":\"$S/small\",\"site\":\"\",\"caller\":\"browser\",\"n\":\"1\"}]}"
node test/analyticsServer.mjs 8799 "$TMP/analytics.json" e2e-analytics & AE=$!
sleep 1
stats "{$OWN$DAY1}" > /dev/null; stats "{$OWN$DAY1,$DAY2,\"$D3\":{\"links\":[{\"asset\":\"$S/small\",\"site\":\"shop.example.com\",\"caller\":\"browser\",\"n\":\"99\"}]}}" > /dev/null; stats "{$DAY1,$DAY2}" > /dev/null
kill $AE
rows threepipe_asset_daily > "$TMP/daily.json"; rows threepipe_asset_domains > "$TMP/domains.json"
python3 - "$TMP/daily.json" "$TMP/domains.json" "$S" "$D1" "$D2" <<'PY' && ok "the nightly run: each day once however often it runs, not today, no made-up asset, not our own sites, however many days have only those" || bad "nightly run: $(head -c 600 "$TMP/daily.json") $(head -c 400 "$TMP/domains.json") $(grep -i 'catalog.stats' "$TMP/dev.log" | tail -3)"
import json, sys
daily, domains = [(lambda d: d if isinstance(d, list) else d['items'])(json.load(open(f))) for f in sys.argv[1:3]]
s, d1, d2 = sys.argv[3:]
got = sorted((r['asset'], r['day'], r['seen'], r['downloads'], r['link_hits'], r['script_hits'], r['likes'], r['plays'], r['play_seconds']) for r in daily if r['asset'].startswith(s + '/'))
assert got == [(s + '/small', d1, 9, 2, 5, 6, 3, 2, 340), (s + '/small', d2, 0, 0, 3, 0, 0, 0, 0)], got
got = [(r['asset'], r['domain'], r['first_day'], r['last_day'], r['hits']) for r in domains if r['asset'].startswith(s + '/')]
assert got == [(s + '/small', 'shop.example.com', d1, d2, 7)], got
PY
# votes: a pair of a kind with a signed ticket, one vote per voter and pair, and the nightly run ranks by them
pair() { curl -s -A 'Mozilla/5.0' "$A/api/v1/catalog/pair?kind=model"; }
vote() { curl -s -o "$TMP/vote.json" -w '%{http_code}' -X POST -H "Origin: ${3:-$A}" -H 'content-type: application/json' ${4:+-H "$4"} -d "{\"ticket\":\"$1\",\"winner\":\"$2\"}" "$A/api/v1/catalog/votes"; }
admin threepipe_asset_votes/delete "{\"where\":\"voter != ''\"}" > /dev/null
admin threepipe_assets/update "{\"where\":\"source == '$S' & kind == 'model'\",\"setValues\":{\"thumb_url\":\"https://example.com/thumb-512.webp\"}}" > /dev/null
P=$(pair); TK=$(echo "$P" | j "['ticket']")
[ "$(echo "$P" | python3 -c "import json,sys;d=json.load(sys.stdin);p=d['pair'];print(len(p)==2 and p[0]['key']!=p[1]['key'] and 'rank' not in p[0] and 'votes' not in p[0] and d['voted']==0)")" = "True" ] \
  && [ "$(code "$A/api/v1/catalog/pair?kind=page")" = "400" ] && ok "votes: a pair of two assets, without their rank" || bad "votes: pair: ${P:0:300}"
[ "$(vote "$TK" a)" = "200" ] && [ "$(j "['voted']" < "$TMP/vote.json")" = "1" ] && [ "$(vote "$TK" b)" = "200" ] && [ "$(rows threepipe_asset_votes | j "[0]['winner']")" = "b" ] && [ "$(rows threepipe_asset_votes | python3 -c 'import json,sys;print(len(json.load(sys.stdin)))')" = "1" ] \
  && ok "votes: a second vote on a pair replaces the first" || bad "votes: $(cat "$TMP/vote.json") $(rows threepipe_asset_votes | head -c 400)"
# at the day's limit: the last vote can still be changed, a new pair can't
VOTER=$(rows threepipe_asset_votes | j "[0]['voter']")
for i in 0 50 100 150 200 250; do admin threepipe_asset_votes/insert "$(python3 -c "
import json,sys
i=int(sys.argv[2]); print(json.dumps({'values':[{'voter':sys.argv[1],'who':'anon','asset_a':f'limit/{k}','asset_b':'limit/x','winner':'a','origin':'vote'} for k in range(i,i+50)]}))" "$VOTER" $i)" > /dev/null; done
[ "$(vote "$TK" a)" = "200" ] && admin threepipe_asset_votes/delete "{\"where\":\"asset_a !~ 'limit/%'\"}" > /dev/null && [ "$(vote "$TK" b)" = "429" ] && ok "votes: at the day's limit a vote can be changed, not added" || bad "votes: limit: $(cat "$TMP/vote.json") $(rows threepipe_asset_votes | python3 -c 'import json,sys;print(len(json.load(sys.stdin)))')"
admin threepipe_asset_votes/delete "{\"where\":\"asset_a ~ 'limit/%'\"}" > /dev/null
[ "$(vote "$TK" a https://example.com)" = "403" ] && [ "$(vote "x$TK" a)" = "400" ] && [ "$(vote "nope" a)" = "400" ] && [ "$(vote "$TK" c)" = "400" ] && ok "votes: another origin 403; a made-up ticket or winner 400" || bad "votes: refusals"
[ "$(vote "$(pair | j "['ticket']")" bad "$A" "Authorization: Bearer $ADMIN_TOKEN")" = "200" ] && ! rows threepipe_asset_votes | grep -qE '"voter":"(127|::1)' && ok "votes: no IP in a vote" || bad "votes: voter: $(rows threepipe_asset_votes | head -c 300)"
# a choice in a game of ours: the picked asset beats the others, only among the assets the game says it uses
curl -s -o /dev/null -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d "{\"assets\":[{\"kind\":\"page\",\"source\":\"threepipe\",\"name\":\"$S-game\",\"label\":\"G\",\"url\":\"https://example.com/g.html\",\"attribution\":0,\"tags\":[\"game\"],\"files\":[{\"format\":\"html\",\"url\":\"https://example.com/g.html\",\"is_default\":true}],\"links\":[{\"relation\":\"uses\",\"asset\":\"$S/small\"},{\"relation\":\"uses\",\"asset\":\"$S/big\"}]}]}" "$A/api/v1/catalog/assets"
choice() { curl -s -o "$TMP/choice.json" -w '%{http_code}' -X POST -H "Origin: ${3:-$A}" -H 'content-type: application/json' -d "{\"game\":\"threepipe/$S-game\",\"shown\":$1,\"picked\":\"$2\"}" "$A/api/v1/catalog/choices"; }
admin threepipe_asset_votes/delete "{\"where\":\"voter != ''\"}" > /dev/null
[ "$(choice "[\"$S/small\",\"$S/big\"]" "$S/big")" = "200" ] && [ "$(rows threepipe_asset_votes | j "[0]['asset_a'], d[0]['winner'], d[0]['origin']")" = "$S/big a game:threepipe/$S-game" ] \
  && [ "$(choice "[\"$S/small\",\"$S/external\"]" "$S/small")" = "400" ] && [ "$(choice "[\"$S/small\"]" "$S/small")" = "400" ] && [ "$(choice "[\"$S/small\",\"$S/big\"]" "$S/x")" = "400" ] && [ "$(choice "[\"$S/small\",\"$S/big\"]" "$S/big" https://example.com)" = "403" ] \
  && ok "choices: a pick in a game is a vote, only between the assets it uses" || bad "choices: $(cat "$TMP/choice.json") $(rows threepipe_asset_votes | head -c 300)"
UPD=$(curl -s "$A/api/v1/catalog/assets/$S/small" | j "['updated']")
admin threepipe_asset_votes/delete "{\"where\":\"voter != ''\"}" > /dev/null
for i in 1 2 3 4 5 6; do admin threepipe_asset_votes/insert "{\"values\":{\"voter\":\"u:e2e$i\",\"who\":\"user\",\"asset_a\":\"$S/big\",\"asset_b\":\"$S/small\",\"winner\":\"a\",\"origin\":\"vote\"}}" > /dev/null; done
sleep 1; stats '{}' > /dev/null
BEST=$(curl -s "$A/api/v1/catalog/assets?source=$S&kind=model&order=best&limit=100" | python3 -c "import json,sys;print([i['name'] for i in json.load(sys.stdin)['items']])")
echo "$BEST" | python3 -c "import ast,sys;l=ast.literal_eval(sys.stdin.read());sys.exit(0 if l[0]=='big' and l[-1]=='small' else 1)" && ok "order=best: what won its votes first, what lost them last, the rest between" || bad "order=best: $BEST $(grep -i 'catalog.scores' "$TMP/dev.log" | tail -2)"
tagof() { curl -s -D - -o /dev/null "$A/api/v1/catalog/assets?$1limit=1" | tr -d '\r' | sed -n 's/^cache-tag: //Ip'; }
[ "$(tagof "order=best&")" = "catalog,catalog-rank" ] && [ "$(tagof "")" = "catalog" ] && ok "order=best: its lists have their own cache tag, all that a ranking run purges" || bad "order=best: cache tag: $(tagof "order=best&") / $(tagof "")"
[ "$(curl -s "$A/api/v1/catalog/assets?order=nope" | j "['message']")" = "order: one of name, -name, created, -created, size, -size, triangles, -triangles" ] && ok "order=best is not in the documented orders" || bad "order message: $(curl -s "$A/api/v1/catalog/assets?order=nope")"
[ "$(curl -s "$A/api/v1/catalog/assets/$S/small" | j "['updated']")" = "$UPD" ] && [ "$(rows threepipe_asset_scores | python3 -c "import json,sys;print({r['asset'].split('/')[1]:r['votes'] for r in json.load(sys.stdin) if r['asset'].startswith('$S/')}.get('big'))")" = "6" ] \
  && ok "the nightly rank: the votes counted, an asset's updated date left alone" || bad "nightly rank: updated $UPD -> $(curl -s "$A/api/v1/catalog/assets/$S/small" | j "['updated']") $(rows threepipe_asset_scores | head -c 300)"
# the front page's large picks: what won its votes, not what lost them or has none; kept at the edge until midnight (UTC) at most
FEAT=$(curl -s -D "$TMP/feat.txt" "$A/api/v1/catalog/featured"); FEAT_AGE=$(tr -d '\r' < "$TMP/feat.txt" | sed -n 's/^cloudflare-cdn-cache-control: max-age=//Ip')
[ "$(echo "$FEAT" | python3 -c "import json,sys;print([i['key'] for i in json.load(sys.stdin)['items'] if i['source']=='$S'])")" = "['$S/big']" ] && [ "$FEAT_AGE" -gt 0 ] && [ "$FEAT_AGE" -le "$((86401 - $(date -u +%s) % 86400))" ] && tr -d '\r' < "$TMP/feat.txt" | grep -qix 'cache-tag: catalog' \
  && ok "featured: the model that won its votes, and only until midnight" || bad "featured: age $FEAT_AGE ${FEAT:0:300}"
admin threepipe_asset_votes/delete "{\"where\":\"voter != ''\"}" > /dev/null; admin threepipe_asset_daily/delete "{\"where\":\"asset != ''\"}" > /dev/null; stats '{}' > /dev/null
[ "$(rows threepipe_asset_scores)" = "[]" ] && ok "the nightly run: an asset without votes or use any more keeps no score" || bad "stale scores: $(rows threepipe_asset_scores | head -c 300)"
ROLE1=$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/table/users/select?where=$(enc "id == '$UID1'")&select=role" | j "[0]['role'] or 'member'")
[ "$(admin users/update "{\"where\":\"id == '$UID1'\",\"setValues\":{\"role\":\"blocked\"}}")" = "200" ] && [ "$(vote "$TK" a "$A" "Authorization: Bearer $TOK")" = "403" ] && admin users/update "{\"where\":\"id == '$UID1'\",\"setValues\":{\"role\":\"$ROLE1\"}}" > /dev/null \
  && [ "$(vote "$TK" a "$A" "Authorization: Bearer $TOK")" = "200" ] && [ "$(rows threepipe_asset_votes | j "[0]['who']")" != "anon" ] && ok "votes: a blocked account can't vote" || bad "votes: blocked: $(cat "$TMP/vote.json") $(rows threepipe_asset_votes | head -c 300)"
# the crowd's share, told after the vote: of the pair that comes, the first has won three votes
P=$(pair); PA=$(echo "$P" | j "['pair'][0]['key']"); PB=$(echo "$P" | j "['pair'][1]['key']"); TK=$(echo "$P" | j "['ticket']")
[ "$(vote "$TK" b)" = "200" ] && ! grep -q crowd "$TMP/vote.json" && for i in 1 2 3; do admin threepipe_asset_votes/insert "{\"values\":{\"voter\":\"u:crowd$i\",\"who\":\"user\",\"asset_a\":\"$PA\",\"asset_b\":\"$PB\",\"winner\":\"a\",\"origin\":\"vote\"}}" > /dev/null; done; stats '{}' > /dev/null
[ "$(vote "$TK" b)" = "200" ] && python3 -c "import json,sys;sys.exit(0 if 0.5 < json.load(open(sys.argv[1])).get('crowd', 0) < 1 else 1)" "$TMP/vote.json" && ok "votes: how the crowd picks, told after the vote, once both have three" || bad "crowd: $(cat "$TMP/vote.json")"
[ "$(code "$A/catalog/vote")" = "200" ] && curl -s -D - -o /dev/null "$A/catalog/vote" | grep -qi "script-src 'self' https://static.cloudflareinsights.com;" && [ "$(code "$A/catalog/vote.js")" = "200" ] && ok "the voting page: scripts from this origin only" || bad "voting page"
# a run that was stopped leaves its kits in the local database
for t in tags files; do admin threepipe_asset_$t/delete "{\"where\":\"asset ~ 'kits-%'\"}" > /dev/null; done; admin threepipe_assets/delete "{\"where\":\"source ~ 'kits-%'\"}" > /dev/null
# sets: two kits, six pictures of each; one vote per voter and pair; the run ranks the sets and every asset in them
KITS=$(python3 -c "
import json,sys
s=sys.argv[1]
# ka and kb; one in both is in the first by name; kc has six but five pictures, so it is no set to vote on, nor are its five with the one outside any kit
row=lambda n,tags,pic=True:{'kind':'environment','source':s,'name':n,'label':n,'url':f'https://example.com/{n}.hdr','thumb_url':'https://example.com/t.webp' if pic else None,'attribution':0,'tags':tags,'files':[{'format':'hdr','url':f'https://example.com/{n}.hdr','is_default':True}]}
kit=lambda k:f'kit:{s}-{k}'
print(json.dumps({'assets':[row(f'{k}-{i}',[kit(k)]) for k in ('ka','kb') for i in range(6)]+[row('both',[kit('ka'),kit('kb')])]+[row(f'kc-{i}',[kit('kc')],i>0) for i in range(6)]+[row('alone',[])]}))" "kits-$S")
curl -s -o /dev/null -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d "$KITS" "$A/api/v1/catalog/assets"
admin threepipe_set_votes/delete "{\"where\":\"voter != ''\"}" > /dev/null
[ "$(code -X POST "$A/api/v1/catalog/score")" = "401" ] && [ "$(code -X POST -H "$H0" "$A/api/v1/catalog/score")" = "403" ] && [ "$(code -X POST -H "Authorization: Bearer $TS" "$A/api/v1/catalog/score")" = "200" ] && ok "ranking now: staff only" || bad "score: $(curl -s -X POST -H "Authorization: Bearer $TS" "$A/api/v1/catalog/score" | head -c 300)"
P=$(curl -s "$A/api/v1/catalog/pair?kind=environment&of=sets"); TK=$(echo "$P" | j "['ticket']"); SA=$(echo "$P" | j "['sets'][0]['name']"); SB=$(echo "$P" | j "['sets'][1]['name']")
[ "$(echo "$P" | python3 -c "import json,sys;d=json.load(sys.stdin);print(sorted(x['name'] for x in d['sets'])==['kit:kits-$S-ka','kit:kits-$S-kb'] and all(x['assets']==(7 if x['name'][-1]=='a' else 6) and len({c['key'] for c in x['cards']})==6 and 'rank' not in x['cards'][0] and 'score' not in x for x in d['sets']))")" = "True" ] \
  && [ "$(code "$A/api/v1/catalog/pair?kind=page&of=sets")" = "400" ] && [ "$(curl -s "$A/api/v1/catalog/sets?kind=environment" | python3 -c "import json,sys;print(sorted((x['name'][-2:],x['assets']) for x in json.load(sys.stdin)['sets']))")" = "[('ka', 7), ('kb', 6)]" ] \
  && [ "$(for i in $(seq 1 12); do curl -s "$A/api/v1/catalog/pair?kind=environment&of=sets"; echo; done | python3 -c "import json,sys;print(any(c['label']=='both' for l in sys.stdin if l.strip() for x in json.loads(l)['sets'] if x['name'][-1]=='b' for c in x['cards']))")" = "False" ] \
  && ok "sets: the kits the ranking knows, six different pictures of each and only its own, without their score" || bad "sets: ${P:0:400}"
[ "$(vote "$TK" b "$A" "Authorization: Bearer $TS")" = "200" ] && [ "$(vote "$TK" a "$A" "Authorization: Bearer $TS")" = "200" ] && [ "$(rows threepipe_set_votes | python3 -c 'import json,sys;d=json.load(sys.stdin);print(len(d),d[0]["winner"],d[0]["kind"])')" = "1 a environment" ] && [ "$(vote "$TK" a https://example.com)" = "403" ] \
  && ok "sets: a second vote on a pair replaces the first (undo)" || bad "sets: vote: $(cat "$TMP/vote.json") $(rows threepipe_set_votes | head -c 300)"
[ "$(code -X POST -H "Authorization: Bearer $TS" "$A/api/v1/catalog/score")" = "200" ]
[ "$(curl -s "$A/api/v1/catalog/sets?kind=environment" | python3 -c "import json,sys;d=json.load(sys.stdin)['sets'];print([x['name'] for x in d if x['votes']], d[0]['score']>0>d[-1]['score'])")" = "['$SA', '$SB'] True" ] \
  && [ "$(curl -s "$A/api/v1/catalog/assets?source=kits-$S&kind=environment&order=best" | python3 -c "import json,sys;d=['$SA' in x['tags'] for x in json.load(sys.stdin)['items']];print(d[0], sum(d[:6])>3, not all(d[:7]))")" = "True True True" ] \
  && ok "sets: one vote ranks both, and the list by rank starts with the better one and mixes them" || bad "sets: scores: $(curl -s "$A/api/v1/catalog/sets?kind=environment" | head -c 300)"
# in the day it runs only when someone voted
curl -s -o /dev/null "$A/cdn-cgi/handler/scheduled?cron=53+*%2F3+*+*+*"; sleep 1; RUNS=$(grep -c '"catalog_scores"' "$TMP/dev.log")
admin threepipe_set_votes/delete "{\"where\":\"voter != ''\"}" > /dev/null; admin threepipe_asset_votes/delete "{\"where\":\"voter != ''\"}" > /dev/null
curl -s -o /dev/null "$A/cdn-cgi/handler/scheduled?cron=53+*%2F3+*+*+*"; sleep 1; RUNS2=$(grep -c '"catalog_scores"' "$TMP/dev.log"); stats '{}' > /dev/null; sleep 1
[ "$RUNS" -gt 0 ] && [ "$RUNS" = "$RUNS2" ] && [ "$(grep -c '"catalog_scores"' "$TMP/dev.log")" = "$((RUNS2 + 1))" ] && ok "the run in the day: only when someone voted; at night always" || bad "day run: $RUNS $RUNS2 $(grep -c '"catalog_scores"' "$TMP/dev.log")"
for t in tags files; do admin threepipe_asset_$t/delete "{\"where\":\"asset ~ 'kits-$S/%'\"}" > /dev/null; done; admin threepipe_assets/delete "{\"where\":\"source == 'kits-$S'\"}" > /dev/null
# likes: the signed-in user's own list
lk() { curl -s -o "$TMP/like.json" -w '%{http_code}' -X "$1" -H "Authorization: Bearer $TOK" ${3:+-H 'content-type: application/json' -d "$3"} "$A/api/v1/catalog/likes$2"; }
mine() { curl -s -H "Authorization: Bearer $TOK" "$A/api/v1/catalog/likes" | j "['items']"; }
[ "$(lk PUT "/$S/small")" = "200" ] && [ "$(lk PUT "/$S/small")" = "200" ] && [ "$(lk PUT "/$S/big")" = "200" ] && [ "$(mine)" = "['$S/big', '$S/small']" ] && [ "$(lk PUT "/$S/nothing")" = "404" ] && [ "$(lk PUT "/$S/pend")" = "404" ] \
  && [ "$(code "$A/api/v1/catalog/likes")" = "401" ] && [ "$(code "$A/api/v1/catalog/assets?liked=1")" = "401" ] && ok "likes: once each, newest first; no such or a pending asset 404; signed out 401" || bad "likes: $(mine) $(cat "$TMP/like.json")"
LL=$(curl -s -D "$TMP/like.h" -H "Authorization: Bearer $TOK" "$A/api/v1/catalog/assets?liked=1&order=name&count=1")
[ "$(echo "$LL" | j "['total'], [i['name'] for i in d['items']]")" = "2 ['big', 'small']" ] && grep -qi '^cache-control: private' "$TMP/like.h" && ok "likes: the list of them, with filters and order, never cached for others" || bad "likes list: ${LL:0:300} $(cat "$TMP/like.h")"
[ "$(lk DELETE "/$S/small")" = "200" ] && [ "$(lk POST "" "{\"assets\":[\"$S/small\",\"$S/big\",\"$S/nothing\",\"x\"]}")" = "200" ] && [ "$(j "['added'], d['full']" < "$TMP/like.json")" = "1 False" ] && [ "$(mine)" = "['$S/small', '$S/big']" ] && [ "$(lk POST "" '{"assets":3}')" = "400" ] \
  && ok "likes: taken back, and several at once (a browser's, at sign-in)" || bad "likes: $(mine) $(cat "$TMP/like.json")"
# a renamed source keeps how much its assets were used
curl -s -o /dev/null -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d "{\"assets\":[{\"kind\":\"model\",\"source\":\"old-$S\",\"name\":\"a\",\"label\":\"A\",\"url\":\"https://example.com/a.glb\",\"attribution\":1,\"tags\":[],\"files\":[{\"format\":\"glb\",\"url\":\"https://example.com/a.glb\",\"is_default\":true}]}]}" "$A/api/v1/catalog/assets"
admin threepipe_asset_daily/insert "{\"values\":{\"asset\":\"old-$S/a\",\"day\":\"$D1\",\"seen\":4}}" > /dev/null; admin threepipe_asset_domains/insert "{\"values\":{\"asset\":\"old-$S/a\",\"domain\":\"x.com\",\"first_day\":\"$D1\",\"last_day\":\"$D1\",\"hits\":2}}" > /dev/null
RN=$(node ../../scripts/sample-assets/assets.mjs rename-source --from "old-$S" --to "new-$S" --api "$A" --token-file .dev.vars --apply 2>&1)
moved() { rows "$1" | python3 -c "import json,sys;print(sorted(r['asset'] for r in json.load(sys.stdin) if r['asset'].endswith('-$S/a')))"; }
[ "$(moved threepipe_asset_daily)" = "['new-$S/a']" ] && [ "$(moved threepipe_asset_domains)" = "['new-$S/a']" ] && ok "rename-source: an asset's use moves with it" || bad "rename-source: $(moved threepipe_asset_daily) $(moved threepipe_asset_domains) $RN"
[ "$(code "$A/api/v1/table/threepipe_asset_daily/select")" != "200" ] || [ "$(curl -s "$A/api/v1/table/threepipe_asset_daily/select" | tr -d ' \n')" = "[]" ] && ok "the counts are not public" || bad "asset counts are public"
# paging: one at a time, by name and by size from largest, every asset once
for order in name -size; do
    N=""; CUR=""; for i in 1 2 3 4 5; do
        R=$(curl -s "$A/api/v1/catalog/assets?source=$S&order=$order&limit=1${CUR:+&cursor=$CUR}")
        N="$N$(echo "$R" | j "['items'][0]['name']" 2>/dev/null),"; CUR=$(echo "$R" | j "['next'] or ''"); [ -z "$CUR" ] && break
    done
    [ "$N" = "$([ $order = name ] && echo big,external,gallery,small, || echo big,small,gallery,external,)" ] && ok "paging by $order: each asset once, in order" || bad "paging by $order: $N"
done
[ "$(code "$A/api/v1/catalog/assets?limit=101")" = "400" ] && [ "$(code "$A/api/v1/catalog/assets?order=bogus")" = "400" ] && [ "$(code "$A/api/v1/catalog/assets?kind=x")" = "400" ] && [ "$(code "$A/api/v1/catalog/assets?kind=hdri")" = "400" ] && [ "$(code "$A/api/v1/catalog/assets?kind=scene")" = "400" ] && [ "$(code "$A/api/v1/catalog/assets?source=Bad%20Source")" = "400" ] && [ "$(code "$A/api/v1/catalog/assets?cursor=bad")" = "400" ] && ok "list: a limit over 100, an unknown order, kind (hdri and scene are gone), source or cursor -> 400" || bad "list: bad parameters"
HDR=$(curl -sI "$A/api/v1/catalog/assets?source=$S"); echo "$HDR" | grep -qi "cache-control: public" && echo "$HDR" | grep -qi "access-control-allow-origin: \*" && ok "catalog responses: public, any origin" || bad "catalog headers: $HDR"
# one asset: its metadata, files (the default first), files_main, tags and links
check "/api/v1/catalog/assets/$S/external" "d['key']=='$S/external' and d['metadata']=={'light':{'sunShare':0.4}} and d['files'][0]['is_default'] and len(d['files'])==5 and [f['resolution'] for f in d['files_main']]==['1k','2k','4k'] and d['files'][4]['map_urls']['color'].endswith('c.jpg') and d['tags']==['e2e','sky'] and d['links']['used_by']==[{'relation':'uses','asset':'$S/big'}]" "an asset: metadata, files, files_main (the default format's resolutions), tags, links"
check "/api/v1/catalog/assets/$S/big" "d['links']['uses']==[{'relation':'uses','asset':'$S/external'}] and [(f['format'],f.get('variant'),f.get('version')) for f in d['files']]==[('glb',None,None),('glb','draco',None),('glb',None,'v1'),('glb',None,'v10'),('glb',None,'v2')] and d['files_main']==[{'resolution':None,'size':9000000,'url':'https://example.com/big.glb','format':'glb'}]" "a model: files_main is its default file"
check "/api/v1/catalog/assets/$S/small" "[(p['name'],p['role']) for p in d['parts']]==[('wood_diff','baseColor'),('wood_nor','normal'),('wood_orm','occlusion'),('wood_orm','metallicRoughness')] and d['parts'][0]['width']==1024 and d['parts'][0]['metadata']=={'hash':'a1'} and 'asset' not in d['parts'][0]" "an asset: its parts (the textures in its file), in the order written"
check "/api/v1/catalog/assets/$S/big" "[(p['name'],p['role']) for p in d['parts']]==[('stone_nor','normal'),('wood_nor','normal')]" "an asset: parts in the order written"
# the parts across assets: by kind and role, of ok assets, by asset, with the asset's label and licence; paged
check "/api/v1/catalog/parts?kind=texture&role=normal&asset=$S/big&count=1" "[(p['asset'],p['name']) for p in d['items']]==[('$S/big','stone_nor'),('$S/big','wood_nor')] and d['total']==2 and d['items'][0]['asset_label']=='Big' and d['items'][0]['license']=='CC-BY-NC-4.0' and d['items'][0]['asset_kind']=='model'" "parts: by kind, role and asset, with the asset's label and licence"
check "/api/v1/catalog/parts?role=normal&asset=$S/broken" "d['items']==[]" "parts: not of a broken asset (status ok by default)"
# the list's filters on a part's asset (the Textures tab of /catalog): source, the licence's terms, tags (all of them)
check "/api/v1/catalog/parts?role=normal&source=$S" "[(p['asset'],p['name']) for p in d['items']]==[('$S/big','stone_nor'),('$S/big','wood_nor'),('$S/small','wood_nor')]" "parts: source, on the part's asset"
check "/api/v1/catalog/parts?role=normal&source=$S&commercial=1&attribution=0" "[(p['asset'],p['name']) for p in d['items']]==[('$S/small','wood_nor')]" "parts: the licence's terms (commercial, no credit) leave out a CC-BY-NC model's"
check "/api/v1/catalog/parts?role=normal&source=$S&tag=high" "[p['asset'] for p in d['items']]==['$S/big','$S/big']" "parts: a tag of the asset"
check "/api/v1/catalog/parts?role=normal&source=$S&tag=style:cycladic&tag=low" "[p['asset'] for p in d['items']]==['$S/small']" "parts: every tag given"
[ "$(code "$A/api/v1/catalog/parts?source=Bad%20Source")" = "400" ] && [ "$(code "$A/api/v1/catalog/parts?commercial=2")" = "400" ] && ok "parts: a bad source or commercial -> 400" || bad "parts: bad filters"
check "/api/v1/catalog/parts?role=normal&asset=$S/broken&status=broken" "[p['name'] for p in d['items']]==['broken_nor']" "parts: status=broken"
check "/api/v1/catalog/parts?asset=$S/big&q=stone" "[p['name'] for p in d['items']]==['stone_nor']" "parts: q in the name"
N=""; CUR=""; for i in 1 2 3; do
    R=$(curl -s "$A/api/v1/catalog/parts?kind=texture&asset=$S/big&limit=1${CUR:+&cursor=$CUR}")
    N="$N$(echo "$R" | j "['items'][0]['name']" 2>/dev/null),"; CUR=$(echo "$R" | j "['next'] or ''"); [ -z "$CUR" ] && break
done
[ "$N" = "stone_nor,wood_nor," ] && ok "parts: paging, each part once, in order" || bad "parts paging: $N"
[ "$(code "$A/api/v1/catalog/parts?kind=mesh")" = "400" ] && [ "$(code "$A/api/v1/catalog/parts?limit=0")" = "400" ] && [ "$(code "$A/api/v1/catalog/parts?cursor=bad")" = "400" ] && ok "parts: an unknown kind, a bad limit or cursor -> 400" || bad "parts: bad parameters"
check "/api/v1/catalog/assets/$S/external/files" "[f.get('resolution') for f in d['files']]==['2k','1k','4k','1k','1k']" "an asset's files, in the order written"
[ "$(code "$A/api/v1/catalog/assets/$S/nothing")" = "404" ] && [ "$(code "$A/api/v1/catalog/assets/$S/nothing/files")" = "404" ] && ok "an unknown asset -> 404" || bad "catalog: unknown asset"
# the summary (the page's counts): ok assets per kind and set, and every status
# sources and licences are rows: a name, terms and a note without a deploy; staff only
sl() { curl -s -o "$TMP/sl.json" -w '%{http_code}' -X POST -H "Authorization: Bearer ${3:-$TS}" -H 'content-type: application/json' -d "$2" "$A/api/v1/catalog/$1"; }
LI="LicenseRef-e2e-$S"
[ "$(sl sources "{\"sources\":[{\"source\":\"$S\",\"label\":\"The $S set\",\"url\":\"https://example.com/\",\"note\":\"Made for tests\"}]}")" = "200" ] && [ "$(sl sources '{"sources":[{"source":"x","label":"X"}]}' "$TOK")" = "403" ] \
  && [ "$(sl sources '{"sources":[{"source":"x"}]}')" = "400" ] && [ "$(sl sources '{"sources":[{"source":"x","label":"X","url":"javascript:alert(1)"}]}')" = "400" ] && [ "$(sl sources '{"sources":[{"source":"x","label":"X","urll":"https://a.b"}]}')" = "400" ] \
  && [ "$(curl -s "$A/api/v1/catalog/summary" | j "['source_info']['$S']")" = "{'label': 'The $S set', 'url': 'https://example.com/', 'note': 'Made for tests'}" ] && [ "$(curl -s "$A/api/v1/catalog/assets/$S/small" | j "['source_label']")" = "The $S set" ] \
  && ok "sources: a name is a row, staff write it" || bad "sources: $(cat "$TMP/sl.json")"
LA="{\"assets\":[{\"kind\":\"file\",\"source\":\"li-$S\",\"name\":\"a\",\"label\":\"A\",\"license\":\"$LI\",\"commercial\":null,\"attribution\":1,\"url\":\"https://example.com/a.zip\",\"tags\":[],\"files\":[{\"format\":\"zip\",\"url\":\"https://example.com/a.zip\",\"is_default\":true}]}]}"
terms() { curl -s "$A/api/v1/catalog/assets/li-$S/a?$RANDOM" | j "['commercial'], d['attribution'], (d['license_info'] or {}).get('label')"; }
[ "$(sl assets "$LA")" = "200" ] && [ "$(terms)" = "None 1 None" ] && [ "$(sl licenses "{\"licenses\":[{\"license\":\"$LI\",\"label\":\"Test terms\",\"commercial\":0,\"attribution\":0}]}")" = "200" ] && [ "$(j "['assets']" < "$TMP/sl.json")" = "1" ] && [ "$(terms)" = "0 0 Test terms" ] \
  && [ "$(sl assets "$LA")" = "200" ] && [ "$(terms)" = "0 0 Test terms" ] && [ "$(sl licenses '{"licenses":[{"license":"MIT","label":"x","commercial":1,"attribution":1}]}')" = "400" ] && [ "$(sl licenses "{\"licenses\":[{\"license\":\"$LI\",\"label\":\"x\",\"commercial\":2,\"attribution\":1}]}")" = "400" ] \
  && ok "licences: a row says what one allows, on the assets there and on new ones" || bad "licences: $(terms) $(cat "$TMP/sl.json")"
[ "$(code -X DELETE -H "Authorization: Bearer $TOK" "$A/api/v1/catalog/licenses/$LI")" = "403" ] && [ "$(code -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/catalog/licenses/$LI")" = "200" ] && [ "$(code -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/catalog/sources/$S")" = "200" ] \
  && [ "$(code -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/catalog/sources/$S")" = "404" ] && [ "$(code -X DELETE -H "Authorization: Bearer $TS" "$A/api/v1/catalog/assets/li-$S/a")" = "200" ] && [ "$(curl -s "$A/api/v1/catalog/sources" | j "['items']" | grep -c "$S")" = "0" ] \
  && ok "sources, licences: deleted by staff" || bad "sources: delete"
check "/api/v1/catalog/summary" "d['sources'].get('$S')==4 and d['kinds'].get('environment',0)>=1 and d['kinds'].get('page',0)>=1 and d['statuses'].get('broken',0)>=2 and d['total']>=4 and d['source_info']['$S']['label']=='$S' and 'sets' not in d" "summary: counts per kind and source (ok only) and per status"
[ "$(code "$A/api/v1/samples/summary")" = "404" ] && ok "the old samples summary is gone (the catalog's replaces it)" || bad "samples summary still answers"
# the public page of the catalog (src/catalogPage.ts, /catalog): every script it runs is this Worker's (no CDN, no upload; locally no
# generator folder; and Cloudflare's analytics beacon, which Cloudflare injects), the import map
# allowed by its hash; the scripts built with it (samples-lib/, npm run build:samples) under /catalog/lib/, kept a year
HDR=$(curl -sI "$A/catalog" | tr -d '\r'); PAGE=$(curl -s "$A/catalog")
echo "$HDR" | grep -qi "^content-security-policy: default-src 'none'; script-src 'self' https://static.cloudflareinsights.com 'wasm-unsafe-eval' 'sha256-[^ ]*'; worker-src 'self' blob:;" && echo "$PAGE" | grep -q '<meta name="files-a" content="/_files/a/">' && ! echo "$HDR" | grep -qi "unsafe-inline\|unpkg\|jsdelivr\|files.threepipe.org" \
  && [ "$(code "$A/catalog/page.js")" = "200" ] && [ "$(code "$A/catalog/page.css")" = "200" ] && ok "catalog page: scripts from this origin only, no inline script" || bad "catalog page: $HDR"
LIBS=$(echo "$PAGE" | python3 -c "import sys,re,json;m=json.loads(re.search(r'<script type=\"importmap\">(.*?)</script>',sys.stdin.read(),re.S).group(1));print(' '.join(m['imports'].values()));assert set(m['imports'])>={'threepipe','@threepipe/plugins-extra-importers','@threepipe/webgi-plugins','material-studio','@samples/draco/','@samples/basis/','@samples/meshopt-decoder','three-mesh-bvh'} and all(u.startswith('/catalog/lib/') for u in m['imports'].values()) and len(m['integrity'])==6")
LIBOK=1; for u in $LIBS; do
    case "$u" in */) u="${u}$( [ "${u#*draco}" != "$u" ] && echo draco_decoder.wasm || echo basis_transcoder.js)";; esac
    H=$(curl -s -o /dev/null -D - "$A$u" | tr -d '\r'); echo "$H" | head -1 | grep -q 200 && echo "$H" | grep -qi '^cache-control: public, max-age=31536000, immutable' && echo "$H" | grep -qi '^content-type: \(text/javascript\|application/javascript\|application/wasm\)' || { LIBOK=0; bad "catalog lib $u: $H"; }
done
[ -n "$LIBS" ] && [ $LIBOK = 1 ] && [ "$(code "$A/catalog/lib/manifest.json")" = "404" ] && [ "$(code "$A/catalog/lib/nothing-123.mjs")" = "404" ] && [ "$(code "$A/catalog/lib/..%2Fwrangler.jsonc")" = "404" ] \
  && ok "catalog page: its import map names the scripts built with the Worker, each served for a year" || bad "catalog import map: $LIBS"
SI=$(curl -s "$A/catalog/lib/$(echo "$LIBS" | tr ' ' '\n' | grep -m1 '/threepipe-' | sed 's|/catalog/lib/||')" | openssl dgst -sha384 -binary | base64)
echo "$PAGE" | grep -q "sha384-$SI" && ok "catalog page: the import map's integrity matches the script served" || bad "catalog integrity: $SI"
ET=$(curl -s -o /dev/null -D - "$A/catalog/page.js" | tr -d '\r' | grep -i '^etag:' | cut -d' ' -f2-); ETP=$(curl -s -o /dev/null -D - "$A/catalog" | tr -d '\r' | grep -i '^etag:' | cut -d' ' -f2-)
[ -n "$ET" ] && [ "$(code -H "If-None-Match: $ET" "$A/catalog/page.js")" = "304" ] && [ "$(code -H "If-None-Match: $ETP" "$A/catalog")" = "304" ] && [ "$(code -H 'If-None-Match: "x"' "$A/catalog/page.js")" = "200" ] \
  && ok "catalog page and its script: 304 when unchanged (ETag)" || bad "catalog etag: $ET"
# what search engines and link previews read (src/catalogSeo.ts): an asset's own title, Open Graph, canonical URL and
# JSON-LD at /catalog?a=; the catalog's; robots.txt and the sitemap
PA=$(curl -s "$A/catalog?a=$(enc "$S/small")"); PD=$(curl -s "$A/catalog")
echo "$PA" | grep -q '<title>Small · 3D model by e2e author · threepipe catalog</title>' && echo "$PA" | grep -q '<meta property="og:title" content="Small · 3D model by e2e author · threepipe catalog">' \
  && echo "$PA" | grep -q "<link rel=\"canonical\" href=\"$A/catalog?a=$S%2Fsmall\">" && echo "$PA" | grep -q '"@type":"3DModel"' && echo "$PA" | grep -q '<meta property="og:image"' \
  && echo "$PD" | grep -q '"@type":"DataCatalog"' && echo "$PD" | grep -q "<link rel=\"canonical\" href=\"$A/catalog\">" \
  && echo "$PD" | grep -q '<meta property="og:image" content="https://files.threepipe.org/p/catalog/og.jpg">' && echo "$PD" | grep -q '<meta property="og:video" content="https://files.threepipe.org/p/catalog/og.mp4">' \
  && [ "$(curl -s "$A/catalog?a=$(enc "$S/nothing-here")" | grep -c '"@type":"DataCatalog"')" = "1" ] \
  && curl -s "$A/robots.txt" | grep -q "^Sitemap: $A/sitemap.xml" && curl -s "$A/robots.txt" | grep -q "^Disallow: /files$" && curl -s "$A/sitemap.xml" | grep -q "<loc>$A/sitemaps/catalog-0.xml</loc>" \
  && curl -s "$A/sitemaps/catalog-0.xml" | grep -q "<loc>$A/catalog?a=$S%2Fsmall</loc>" && [ "$(code "$A/sitemaps/catalog-5000.xml")" = "404" ] \
  && ok "catalog SEO: an asset's title, Open Graph and JSON-LD; the catalog's; robots.txt and the sitemap" || bad "catalog SEO: $(echo "$PA" | grep -oE '<title>[^<]*' | head -1)"
# an asset whose doc isn't text (metadata is free JSON) still has its page; a compound licence gives no one licence URL
python3 - "$S" > "$TMP/odd.json" <<'PY'
import json, sys
s = sys.argv[1]
print(json.dumps({'assets': [{'kind': 'model', 'source': s, 'name': 'odd', 'label': 'Odd', 'license': 'CC-BY-4.0 AND CC-BY-NC-4.0', 'url': 'https://example.com/odd.glb',
    'source_url': 'https://example.com/odd', 'tags': ['e2e'], 'status': 'ok', 'commercial': 0, 'attribution': 1, 'metadata': {'doc': 42},
    'files': [{'format': 'glb', 'url': 'https://example.com/odd.glb', 'is_default': True}]}]}))
PY
PO=$(curl -s -w '\n%{http_code}' "$A/catalog?a=$(enc "$S/odd")")
[ "$(cat_post "$TMP/odd.json")" = "200" ] && PO=$(curl -s -w '\n%{http_code}' "$A/catalog?a=$(enc "$S/odd")") && [ "$(echo "$PO" | tail -1)" = "200" ] \
  && echo "$PO" | grep -q '<title>Odd · 3D model' && ! echo "$PO" | grep -q 'spdx.org/licenses' && echo "$PO" | grep -q 'CC-BY-4.0 AND CC-BY-NC-4.0' \
  && [ "$(code -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/assets/$S/odd")" = "200" ] \
  && ok "catalog SEO: a doc that isn't text still has its page; a compound licence has no single licence URL" || bad "catalog SEO odd: $(echo "$PO" | tail -1)"
# /samples, the page's name before 2026-12-20: a link to it (a shared asset, a cached page's scripts) lands on /catalog
R1=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$A/samples?a=khronos%2FFox&kind=model"); R2=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$A/samples/lib/threepipe-x.mjs")
[ "$R1" = "301 $A/catalog?a=khronos%2FFox&kind=model" ] && [ "$R2" = "301 $A/catalog/lib/threepipe-x.mjs" ] && [ "$(code -L "$A/samples")" = "200" ] && ok "/samples and /samples/... redirect (301) to /catalog, the query kept" || bad "samples redirect: $R1 / $R2"
R3=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$A/samples/x%0d%0aSet-Cookie:%20a=b")
[ "$R3" = "301 $A/catalog/x%0d%0aSet-Cookie:%20a=b" ] && ok "/samples/<encoded CR LF> redirects with the path still encoded (no 500)" || bad "samples redirect of an encoded path: $R3"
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
# a member declares up to 100 new folders a day (each a manifest row that stays); a folder that exists still answers.
# the names have the member's: the local database keeps the folders of earlier runs, and one of those is not a new one
fake() { python3 -c "import json,sys,hashlib;print(json.dumps({'files':[{'path':sys.argv[1],'sha256':hashlib.sha256(sys.argv[1].encode()).hexdigest(),'size':int(sys.argv[2])}]}))" "$1" "$2"; }
HM="Authorization: Bearer $T2"; C=""
for i in $(seq 1 100); do C="$C$(code -X POST -H "$HM" -H 'content-type: application/json' -d "$(fake day-$U2-$i.bin 1)" "$A/api/v1/uploads/a/") "; done
C101=$(code -X POST -H "$HM" -H 'content-type: application/json' -d "$(fake day-$U2-101.bin 1)" "$A/api/v1/uploads/a/")
CAGAIN=$(code -X POST -H "$HM" -H 'content-type: application/json' -d "$FBODY" "$A/api/v1/uploads/a/")
[ "$(echo $C | tr ' ' '\n' | grep -c 200)" = "100" ] && [ "$C101" = "429" ] && [ "$CAGAIN" = "200" ] \
  && ok "a/ folder: 100 new folders a day for a member, the 101st -> 429; a folder that exists still answers" || bad "a/ folder daily cap: $(echo $C | tr ' ' '\n' | sort | uniq -c | tr '\n' ' ') 101st $C101, again $CAGAIN"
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
# a video: the file varies like a .md file, but the User-Agent never decides, so a crawler's answer is stored too; the player page is private; a 416 is private (the edge slices ranges itself)
HV=$(hdr "$VURL"); HVP=$(hdr -H 'sec-fetch-dest: document' "$VURL"); HVU=$(hdr -H 'accept: text/html' -A 'Mozilla/5.0' "$VURL")
echo "$HV" | hv vary | grep -qi 'Accept, Sec-Fetch-Dest' && echo "$HV" | hv vary | grep -qi host && [ "$(echo "$HV" | hv cloudflare-cdn-cache-control)" = "max-age=60" ] \
  && echo "$HVP" | hv cache-control | grep -q '^private' && echo "$HVP" | hv vary | grep -qi 'user-agent' && [ "$(echo "$HVU" | hv cloudflare-cdn-cache-control)" = "max-age=60" ] \
  && [ "$(hdr -H 'Range: bytes=999999-' "$VURL" | hv cache-control)" = "private" ] \
  && ok "video: the file varies like a .md file, the player page is private, a 416 too" || bad "video headers: $HV / $HVP / $HVU"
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
CQ="$A/api/v1/catalog/assets?source=$S"
HCA=$(hdr "$CQ")
[ "$(echo "$HCA" | hv cache-control)" = "public, max-age=60" ] && [ "$(echo "$HCA" | hv cloudflare-cdn-cache-control)" = "max-age=86400, stale-while-revalidate=3600" ] && [ "$(echo "$HCA" | hv cache-tag)" = "catalog" ] && echo "$HCA" | hv vary | grep -qi host \
  && [ "$(hdr "$A/api/v1/catalog/assets/$S/big" | hv cache-tag)" = "catalog" ] && [ "$(hdr "$A/api/v1/catalog/summary" | hv cache-tag)" = "catalog" ] \
  && ok "catalog reads: a minute in browsers, a day at the edge, tag catalog" || bad "catalog headers: $HCA"
[ "$(hdr -H "$CK" "$CQ" | hv cache-control)" = "private" ] && [ "$(hdr -H "Authorization: Bearer $ADMIN_TOKEN" "$CQ" | hv cache-control)" = "private" ] && [ "$(hdr "$A/api/v1/catalog/assets?order=nope" | hv cache-control)" = "private" ] \
  && ok "catalog reads with a cookie or the admin token, and errors: private" || bad "catalog private"
C1=$(code -X POST "$A/api/v1/catalog/purge"); C2=$(code -X POST -H "$H0" "$A/api/v1/catalog/purge"); C3=$(code -X POST -H "Authorization: Bearer $TS" "$A/api/v1/catalog/purge")
R=$(curl -s -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "$A/api/v1/catalog/purge")
[ "$C1 $C2 $C3" = "401 403 200" ] && echo "$R" | grep -q '"tags":\["catalog"\]' && ok "POST /catalog/purge: the admin token or staff (anonymous 401, member 403, staff 200)" || bad "catalog purge: $C1 $C2 $C3 $R"
# what purges the catalog (a `cache_purge` log line each, also locally with no cache): a write in the admin panel (not the
# admin token), the purge route; not the admin token's batch writes, not a POST /select (a read anyone may send)
curl -s -o /dev/null -c $TMP/pocket.jar -X POST -H 'content-type: application/json' -d '{"username":"editor","password":"editor"}' "$A/api/v1/pocket/login"
PC=$(code -b $TMP/pocket.jar -X POST -H 'content-type: application/json' -d "{\"where\":\"source == 'e2e-$U' & name == 'small'\",\"setValues\":{\"label\":\"Small one\"}}" "$A/api/v1/table/threepipe_assets/update")
code -X POST -H 'content-type: application/json' -d "{\"where\":\"source == 'e2e-$U'\"}" "$A/api/v1/table/threepipe_assets/select" > /dev/null; sleep 1
grep -q '"cache_purge":\["catalog"\],"purged":false,"path":"/api/v1/table/threepipe_assets/update"' "$TMP/dev.log" && [ "$PC" = "200" ] \
  && grep -q '"cache_purge":\["catalog"\],"purged":false,"path":"/api/v1/catalog/purge"' "$TMP/dev.log" && grep -q "\"cache_purge\":\[\"a/${ESHA:0:8}/$U-edge.txt\"\]" "$TMP/dev.log" \
  && ! grep '"cache_purge"' "$TMP/dev.log" | grep -q '/insert\|/select' \
  && ok "purges: an admin panel write, the purge route and an a/ removal; not admin token writes or POST /select" || bad "purges ($PC): $(grep cache_purge "$TMP/dev.log" | tail -5)"
# rate limits in log mode (the default): a burst over AUTH_RL (20 a minute) goes through and is logged
BURST=""; for i in $(seq 1 24); do BURST="$BURST $(printf 'nope' | code --data-binary @- "$A/api/v1/access/key")"; done
! echo "$BURST" | grep -q 429 && sleep 1 && grep -q '"rate_limit":"AUTH_RL","mode":"log"' "$TMP/dev.log" && ok "log mode: a burst over a limit is logged, not refused" || bad "log mode:$BURST / $(grep rate_limit "$TMP/dev.log" | tail -2)"
# no log line, wrangler's own request lines included, holds a code sent the new way
! grep -qF "$CODE" "$TMP/dev.log" && ok "logs never hold the code of a new link" || bad "access code in the logs: $(grep -F "$CODE" "$TMP/dev.log" | head -2)"
! grep -qF "$ICODE" "$TMP/dev.log" && ok "logs never hold an invite's code" || bad "invite code in the logs: $(grep -F "$ICODE" "$TMP/dev.log" | head -2)"
grep -q "GET /api/v1/access/…/key" "$TMP/dev.log" && ! grep -F "$OLDCODE" "$TMP/dev.log" | grep -qv '\[wrangler:' && ok "logs show a code in a path as …" || bad "access code in the logs: $(grep -F "$OLDCODE" "$TMP/dev.log" | grep -v '\[wrangler:' | head -2)"
# --- big files in parts (src/parts.ts): start, the parts, complete, to every URL that takes one file with PUT ---
MBY=$((1024 * 1024))
head -c $((55 * MBY)) /dev/urandom > $TMP/big.bin # two parts: 50 MB and 5 MB
BIGSZ=$((55 * MBY)); BIGSHA=$(sha256sum $TMP/big.bin | cut -d' ' -f1)
head -c $((50 * MBY)) $TMP/big.bin > $TMP/big.1; tail -c +$((50 * MBY + 1)) $TMP/big.bin > $TMP/big.2
# start <auth> <url> [curl args]: the start's answer
start() { local h="$1" u="$2"; shift 2; local s='?'; [[ "$u" == *\?* ]] && s='&'; curl -s -X PUT -H "$h" "$@" "$u${s}upload=start&size=$BIGSZ"; }
# parts <auth> <url> [curl args: the PUT's headers]: start, both parts, complete; the complete's answer (or the start's,
# when it has no upload)
parts() {
  local h="$1" u="$2"; shift 2; local s='?'; [[ "$u" == *\?* ]] && s='&'
  local st; st=$(start "$h" "$u" "$@"); local up; up=$(echo "$st" | j "['upload']" 2>/dev/null) || { echo "$st"; return; }
  local q="$u${s}upload=$(enc "$up")"
  local e1 e2; e1=$(curl -s -X PUT -H "$h" --data-binary @$TMP/big.1 "$q&part=1" | j "['etag']"); e2=$(curl -s -X PUT -H "$h" --data-binary @$TMP/big.2 "$q&part=2" | j "['etag']")
  curl -s -X PUT -H "$h" "$@" -d "{\"parts\":[{\"part\":1,\"etag\":\"$e1\"},{\"part\":2,\"etag\":\"$e2\"}]}" "$q&complete"
}
R=$(start "$H0" "$A/api/v1/uploads/s/$U-big/big.bin"); [ "$(echo "$R" | j "['part_size'], d['part_count']")" = "$((50 * MBY)) 2" ] && echo "$R" | j "['upload']" | grep -qE '^[0-9a-f]{32}\.' && ok "parts: a start -> {upload, part_size, part_count}" || bad "parts start: $R"
R=$(parts "$H0" "$A/api/v1/uploads/s/$U-big/big.bin"); [ "$(echo "$R" | j "['size'], d['sha256']")" = "$BIGSZ $BIGSHA" ] && [ "$(curl -s "$(echo "$R" | j "['url']")" | sha256sum | cut -d' ' -f1)" = "$BIGSHA" ] \
  && ok "parts: s/ 55 MB in 2 parts -> one file, served whole" || bad "parts s/: ${R:0:300}"
R=$(parts "$H0" "$A/api/v1/uploads/a/$U-big.bin" -H "x-content-sha256: $BIGSHA"); [ "$(echo "$R" | j "['path']")" = "a/${BIGSHA:0:8}/$U-big.bin" ] && [ "$(curl -s "$(echo "$R" | j "['url']")" | sha256sum | cut -d' ' -f1)" = "$BIGSHA" ] \
  && ok "parts: a/ with its sha256" || bad "parts a/: ${R:0:300}"
R=$(start "$H0" "$A/api/v1/uploads/a/$U-big.bin" -H "x-content-sha256: $BIGSHA"); [ "$(echo "$R" | j "['existed']")" = "True" ] && ok "parts: a start of an a/ file that is there -> the PUT's answer (existed), nothing to send" || bad "parts a/ existed: $R"
Z=$(printf '0%.0s' {1..64}); R=$(parts "$H0" "$A/api/v1/uploads/a/$U-bigbad.bin" -H "x-content-sha256: $Z")
echo "$R" | grep -q "does not match" && [ "$(code "$A/_files/a/00000000/$U-bigbad.bin")" = "404" ] && ok "parts: a/ joined bytes that are not its sha256 -> 400, nothing stored" || bad "parts a/ mismatch: ${R:0:300}"
# a/ folder: a staff member (no daily cap) declares a folder with the big file, and sends it in parts
R=$(curl -s -X POST -H "$HS" -H 'content-type: application/json' -d "{\"files\":[{\"path\":\"$U/big.bin\",\"sha256\":\"$BIGSHA\",\"size\":$BIGSZ}]}" "$A/api/v1/uploads/a/"); BFID=$(echo "$R" | j "['id']")
R=$(parts "$HS" "$A/api/v1/uploads/a/$BFID/$U/big.bin" -H "x-content-sha256: $BIGSHA"); [ "$(echo "$R" | j "['size']")" = "$BIGSZ" ] && [ "$(curl -s "$A/_files/a/$BFID/$U/big.bin" | sha256sum | cut -d' ' -f1)" = "$BIGSHA" ] \
  && ok "parts: a file of an a/ folder (1 GB in a manifest)" || bad "parts a/ folder ($BFID): ${R:0:300}"
# drive: a start makes no item; the complete makes it
R=$(start "$HS" "$A/api/v1/drive/files?name=start-only-$U.bin"); echo "$R" | grep -q '"upload"' && [ "$(code -H "$HS" "$A/api/v1/drive/resolve?path=$(enc "/start-only-$U.bin")")" = "404" ] && ok "parts: a drive start makes no item" || bad "parts drive start: $R"
R=$(parts "$HS" "$A/api/v1/drive/files?name=big-$U.bin"); DID=$(echo "$R" | j "['id']")
[ "$(curl -s -H "$HS" "$A/api/v1/drive/items/$DID" | j "['files'][0]['size']")" = "$BIGSZ" ] && [ "$(curl -s -H "$HS" "$A/api/v1/drive/items/$DID/big-$U.bin" | sha256sum | cut -d' ' -f1)" = "$BIGSHA" ] \
  && ok "parts: a drive item of 55 MB" || bad "parts drive: ${R:0:300}"
R=$(curl -s -X PUT -H "$HS" "$A/api/v1/drive/files?name=huge.bin&upload=start&size=$((60 * 1024 * MBY))"); echo "$R" | grep -q "max 1 GB" && ok "parts: over 1 GB -> 413" || bad "parts 1 GB: $R"
# staff bucket (write-once): in parts, then a start of the same path answers it, as a PUT would
R=$(parts "$HS" "$A/api/v1/buckets/e2e/blobs/$BIGSHA.bin" -H "x-content-sha256: $BIGSHA"); [ "$(echo "$R" | j "['size']")" = "$BIGSZ" ] \
  && [ "$(start "$HS" "$A/api/v1/buckets/e2e/blobs/$BIGSHA.bin" -H "x-content-sha256: $BIGSHA" | j "['existed']")" = "True" ] && ok "parts: a staff bucket, and a start of a path that is there -> existed" || bad "parts bucket: ${R:0:300}"
# the edges: one request over 90 MB, a part too big, a part number out of range, another user's upload, a drop, bad etags
head -c $((91 * MBY)) /dev/zero > $TMP/z91.bin; R=$(curl -s -w '\n%{http_code}' -X PUT -H "$H0" --data-binary @$TMP/z91.bin "$A/api/v1/uploads/s/$U-big/z.bin")
[ "$(echo "$R" | tail -1)" = "413" ] && echo "$R" | grep -q "upload=start" && ok "one PUT over 90 MB -> 413 that says how to send parts" || bad "PUT over 90 MB: ${R:0:300}"
UP=$(start "$H0" "$A/api/v1/uploads/s/$U-big/e.bin" | j "['upload']"); Q="$A/api/v1/uploads/s/$U-big/e.bin?upload=$(enc "$UP")"
head -c $((51 * MBY)) /dev/zero > $TMP/z51.bin
[ "$(code -X PUT -H "$H0" --data-binary @$TMP/z51.bin "$Q&part=1")" = "413" ] && [ "$(code -X PUT -H "$H0" --data-binary @$TMP/big.2 "$Q&part=0")" = "400" ] && [ "$(code -X PUT -H "$H0" --data-binary @$TMP/big.2 "$Q&part=22")" = "400" ] \
  && ok "parts: a part over 50 MB -> 413, part 0 or 22 -> 400" || bad "parts limits"
[ "$(code -X PUT -H "Authorization: Bearer $T2" --data-binary @$TMP/big.2 "$Q&part=1")" = "400" ] && ok "parts: another user's upload takes no parts" || bad "parts other user"
[ "$(code -X PUT -H "$H0" -d '{"parts":[{"part":1,"etag":"nope"}]}' "$Q&complete")" = "400" ] && [ "$(code "$A/_files/s/$U-big/e.bin")" = "404" ] && ok "parts: a complete with wrong etags -> 400, no file" || bad "parts bad etag"
[ "$(code -X DELETE -H "$H0" "$Q")" = "200" ] && [ "$(code -X PUT -H "$H0" --data-binary @$TMP/big.2 "$Q&part=1")" = "400" ] \
  && [ "$(curl -s "$A/_files/s/$U-big/big.bin" | sha256sum | cut -d' ' -f1)" = "$BIGSHA" ] && ok "parts: DELETE ?upload= drops the upload (and only that: the file stays)" || bad "parts drop"
# the drop's answer when nothing was dropped: R2's own (404 for its NoSuchUpload: on production, another user's id or one
# R2 never gave; a second drop, or one after the complete, is a 200 there as here, 2026-12-22): never a 200 for another
# user's upload (the local R2 answers it with a 500)
UP2=$(start "$H0" "$A/api/v1/uploads/s/$U-big/f.bin" | j "['upload']")
R=$(code -X DELETE -H "Authorization: Bearer $T2" "$A/api/v1/uploads/s/$U-big/f.bin?upload=$(enc "$UP2")")
# the upload survived the other user's drop: its owner still sends a part to it
[ "$R" != "200" ] && [ "$(code -X PUT -H "$H0" --data-binary @$TMP/big.1 "$A/api/v1/uploads/s/$U-big/f.bin?upload=$(enc "$UP2")&part=1")" = "200" ] \
  && [ "$(code -X DELETE -H "$H0" "$A/api/v1/uploads/s/$U-big/f.bin?upload=$(enc "$UP2")")" = "200" ] && ok "parts: another user's drop of an upload is not a 200 ($R) and leaves it (its owner still sends a part); its own drop is" || bad "parts: another user's drop -> $R"
curl -s -o /dev/null -X PUT -H "$H0" --data-binary @$TMP/a.txt "$A/api/v1/uploads/s/$U-big/stray.txt"
[ "$(code -X DELETE -H "$H0" "$A/api/v1/uploads/s/$U-big/stray.txt?upload=x")" = "400" ] && [ "$(code "$A/_files/s/$U-big/stray.txt")" = "200" ] && ok "parts: a DELETE with ?upload= that is no upload id -> 400, the file stays (never a delete by a mistyped id)" || bad "parts: a mistyped upload id on a DELETE"
rm -f $TMP/big.* $TMP/z91.bin $TMP/z51.bin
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
# the sender (src/env.ts ipSender): an IPv4-mapped IPv6 address is its IPv4 client, in any spelling, not one key for all
B="$(burst 5 -H 'cf-connecting-ip: ::ffff:198.51.100.1' "$CQ")$(code -H 'cf-connecting-ip: 198.51.100.1' "$CQ") $(code -H 'cf-connecting-ip: ::FFFF:C633:6401' "$CQ") $(code -H 'cf-connecting-ip: ::ffff:198.51.100.2' "$CQ") $(code -H 'cf-connecting-ip: 64:ff9b::198.51.100.3' "$CQ")"
[ "$B" = "200 200 200 200 200 429 429 200 200" ] && ok "enforce: IPv4-mapped and NAT64 senders are keyed by their IPv4 address" || bad "enforce mapped IPv4: $B"
grep -q '"rate_limit":"PUBLIC_DB_RL","mode":"enforce"' "$TMP/dev2.log" && ok "enforce: logged too" || bad "enforce log: $(grep rate_limit "$TMP/dev2.log" | tail -2)"
echo "failures: $FAILS"
# what the worker logged, to see why a check failed
[ $FAILS -eq 0 ] || grep -E '\[cloud\]|ERROR|Error' "$TMP/dev.log" | tail -20
[ $FAILS -eq 0 ]
