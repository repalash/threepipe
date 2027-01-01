set -euo pipefail

# Builds what it copies: since npm workspaces (#93) nothing is built during npm install, and docs-all builds only the
# packages other packages' docs need (not the core), so a fresh checkout (Cloudflare Pages runs only this script) has no
# dist. Core and plugins come from the turbo cache when already built (GitHub Pages restores it).
npm run build:all
# the generators package: examples load its modules and grammar files (examples/shape-grammar)
npm run build:generators
npm run docs-all
rm -rf _site
mkdir _site
cp -r src docs dist examples README.md LICENSE NOTICE _site
# The examples page and its scripts belong together. Browsers keep files of threepipe.org for hours, so the scripts' folder
# is named after what is in it: a new page never runs with the scripts of the one before.
index="_index-$(cd examples/_index && find . -type f | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256 | cut -c1-10)"
cp -r examples/_index "_site/examples/$index"
(cd examples/_index && find . -type f | sed 's#^\./##' | LC_ALL=C sort) > "_site/examples/$index/files.txt"
sed "s#\./_index/#./$index/#g" examples/index.html > _site/examples/index.html
if grep -q '/_index/' _site/examples/index.html; then echo 'examples/index.html still has a path to _index' >&2; exit 1; fi
# A page from before this build, in a cache or an open tab, still finds its own: _index stays (pages of website 1.0.6),
# and so does the folder of the page that is live now. Without a connection the build goes on with a warning.
live=https://threepipe.org/examples
if [ -n "${CF_PAGES_BRANCH:-${WORKERS_CI_BRANCH:-}}" ]; then live=https://dev.threepipe.org/examples; fi
keep_previous() {
  local page previous file
  page=$(curl -fsSL --max-time 20 "$live/index.html") || return 1
  previous=$(grep -oE '_index-[0-9a-f]{10}' <<< "$page" | head -n 1) || return 0
  if [ "$previous" = "$index" ]; then return 0; fi
  curl -fsSL --max-time 20 "$live/$previous/files.txt" | { grep -E '^[A-Za-z0-9_@-][A-Za-z0-9_./@-]*$' || true; } | { grep -vF '..' || true; } | while read -r file; do
    curl -fsSL --max-time 20 --create-dirs -o "_site/examples/$previous/$file" "$live/$previous/$file" || return 1
  done
}
keep_previous || echo "the examples page's previous scripts are not kept: $live could not be read" >&2
cp -r website/.vitepress/dist/* _site
mkdir -p _site/plugins
find plugins -maxdepth 2 -type d \( -name dist -o -name docs -o -name src \) -exec sh -c "mkdir -p _site/{} && cp -r {} _site/{}/.." \;
mkdir -p _site/generators
cp -r generators/dist generators/grammars _site/generators

# threepipe.org is GitHub Pages (deploy-pages.yml). Every build on Cloudflare (dev.threepipe.org, from
# master, and its per-deployment addresses) is a copy of it: keep them out of search results. Crawling
# stays allowed, so that crawlers see the noindex header. Cloudflare Pages sets CF_PAGES_BRANCH and
# Workers Builds WORKERS_CI_BRANCH; local and GitHub Actions builds set neither.
branch="${CF_PAGES_BRANCH:-${WORKERS_CI_BRANCH:-}}"
if [ -n "$branch" ]; then
  printf 'User-agent: *\nAllow: /\n' > _site/robots.txt
  printf '/*\n  X-Robots-Tag: noindex\n' > _site/_headers
fi
