// Puts the games' own pages on teenyapp: cloud/play.ts.txt with cloud/worker.ts.txt (gablecrown: also the saves of both games) or
// cloud/everytown.ts.txt (everytown). Each app's link for agents is in ~/.config/teenyapp/<app>.json, never in the repo.
//   node examples/grammar-rts/tools/pages.mjs gablecrown|everytown [--publish]     (saved: live at once; --publish keeps it for good)
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

const app = process.argv[2], worker = {gablecrown: 'worker.ts.txt', everytown: 'everytown.ts.txt'}[app]
if (!worker) throw new Error('usage: pages.mjs gablecrown|everytown [--publish]')
const cloud = new URL('../cloud/', import.meta.url), link = JSON.parse(readFileSync(join(homedir(), `.config/teenyapp/${app}.json`), 'utf8')).agent_link
const token = /Authorization: Bearer ([\w.-]{20,})/.exec(await (await fetch(link)).text())?.[1]
if (!token) throw new Error('no access: ask for a new agent link from the project\'s page')
const base = `https://teenyapp.com/api/v1/projects/${app}`, call = async(method, path, body, more = {}) => { const r = await fetch(base + path, {method, body, headers: {authorization: 'Bearer ' + token, ...more}}); return r.json() }
let version = (await call('GET', '/files?path=worker.ts')).result.etag
for (const [to, from] of [['play.ts', 'play.ts.txt'], ['worker.ts', worker]]) {
    const {success, result, error, errors} = await call('PUT', '/files?path=' + to, readFileSync(new URL(from, cloud), 'utf8'), {'content-type': 'text/plain', 'if-match': String(version)})
    if (!success) throw new Error(`${to}: ${JSON.stringify(error ?? errors)} ${JSON.stringify(result?.bundle?.output ?? '').slice(0, 600)}`)
    version = result.version
}
if (process.argv.includes('--publish')) { const r = await call('POST', '/commit', JSON.stringify({message: 'The page of the game'}), {'content-type': 'application/json'}); if (!r.success) throw new Error('publish: ' + JSON.stringify(r.error ?? r.errors)) }
console.log(`${app}: https://${app}.app.teenyapp.com/`, (await (await fetch(`https://${app}.app.teenyapp.com/?${Date.now()}`)).text()).match(/<title>[^<]*/)?.[0].slice(7))
