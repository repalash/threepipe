set -euo pipefail

# Builds what it copies: since npm workspaces (#93) nothing is built during npm install, and docs-all builds only the
# packages other packages' docs need (not the core), so a fresh checkout (Cloudflare Pages runs only this script) has no
# dist. Core and plugins come from the turbo cache when already built (GitHub Pages restores it).
npm run build:all
# the generators package: examples load its modules and grammar files (examples/grammar-explorer)
npm run build:generators
npm run docs-all
rm -rf _site
mkdir _site
cp -r src docs dist examples README.md LICENSE NOTICE _site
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
