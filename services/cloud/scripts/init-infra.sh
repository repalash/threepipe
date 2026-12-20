#!/bin/bash
# Creates the R2 buckets named in wrangler.jsonc that do not exist yet (cloud files, samples, e2e snapshots), for a first
# deploy on a new Cloudflare account, and the cloud bucket's one lifecycle rule. Nothing the cloud serves expires (s/ shares
# included, since 2026-12-04; the account's rule expire-s was removed then): the rule `parts-staging` only clears the
# staging of part uploads (src/parts.ts), `.parts/`, after a day: a joined file a complete request did not get to delete
# (the client left, the Worker stopped), and parts never completed (R2's own default waits 7 days).
# The D1 database is made by the first `npm run deploy` (TEENY_AUTO_CREATE).
# Needs `wrangler login` or CLOUDFLARE_API_TOKEN. Usage: npm run init-infra
set -euo pipefail
cd "$(dirname "$0")/.."
for bucket in $(grep -o '"bucket_name": *"[^"]*"' wrangler.jsonc | sed 's/.*"\([^"]*\)"$/\1/'); do
    if wrangler r2 bucket info "$bucket" > /dev/null 2>&1; then echo "exists: $bucket"
    else wrangler r2 bucket create "$bucket"; fi
done
cloud=$(grep -o '"binding": *"CLOUD_BUCKET", *"bucket_name": *"[^"]*"' wrangler.jsonc | sed 's/.*"\([^"]*\)"$/\1/')
# the list read whole first: `wrangler … | grep -q` under pipefail fails when grep stops reading early, and adds the rule twice
rules=$(wrangler r2 bucket lifecycle list "$cloud")
if grep -q 'parts-staging' <<< "$rules"; then echo "exists: $cloud lifecycle rule parts-staging"
else wrangler r2 bucket lifecycle add "$cloud" parts-staging .parts/ --expire-days 1 --abort-multipart-days 1 --force; fi
echo "Done. An existing account: run it again when a bucket or a rule is added here (each is made once)."
echo "A new account only, the first time: the public domains of the samples and e2e buckets (R2 > bucket > Settings >"
echo "Custom Domains), cp .prod.vars.example .prod.vars (fill it in), npm run secrets-upload, npm run deploy"
