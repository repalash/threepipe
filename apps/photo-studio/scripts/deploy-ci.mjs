// Deploys from CI (.github/workflows/deploy-studio.yml, after the approval). CLOUDFLARE_API_TOKEN is a token for this Worker only, and
// wrangler sends every domain of wrangler.jsonc with each deploy, which needs access to the zone. So it deploys with a copy of the
// config without them: the domain stays as it is. A first deploy, or another domain, is by hand: npm run deploy.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {experimental_readRawConfig as readConfig} from 'wrangler'

const app = path.resolve(import.meta.dirname, '..')
// next to the real one: the paths in it are relative
const copy = path.join(app, '.tmp.wrangler-ci.json')
const run = (...args) => execFileSync('npx', ['--no-install', 'wrangler', ...args], {cwd: app, stdio: ['ignore', 'inherit', 'inherit']})

const {rawConfig: {routes, ...config}} = readConfig({config: path.join(app, 'wrangler.jsonc')})
fs.writeFileSync(copy, JSON.stringify(config, null, 2))
try {
    if (!process.argv.includes('--dry-run')) {
        try {
            execFileSync('npx', ['--no-install', 'wrangler', 'deployments', 'list', '--config', copy, '--json'], {cwd: app, stdio: ['ignore', 'ignore', 'inherit']})
        } catch {
            throw new Error(`No deployed Worker ${config.name} to update, or the token cannot see it. The first deploy is by hand: npm run deploy`)
        }
    }
    run('deploy', '--config', copy, ...process.argv.slice(2))
    console.log('Left as it is: ' + routes.map(r => r.pattern).join(', '))
} finally {
    fs.rmSync(copy, {force: true})
}
