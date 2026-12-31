// This page at an address of its own, https://<app>.app.teenyapp.com: there it has the microphone, WebGPU in its workers, and room to keep the models. Only the
// page itself lies there; all it loads comes from the files host (publish.mjs first: what is new there is new here too, without this).
//   node examples/grammar-sandbox/teenyapp.mjs <app> <name at files.threepipe.org/p/>
// The app's access, as teenyapp.com gave it when it was made, is in ~/.config/teenyapp/<app>.agents.md: never in the repository.
import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

const [app, name] = process.argv.slice(2), url = `https://${app}.app.teenyapp.com`, files = `https://files.threepipe.org/p/${name}/examples/grammar-sandbox/`
if (![app, name].every(n => /^[a-z0-9-]+$/.test(n ?? ''))) throw new Error('usage: teenyapp.mjs <app> <name>')
const page = readFileSync(join(import.meta.dirname, 'index.html'), 'utf8').replace('<meta charset="UTF-8">', `$&\n    <base href="${files}">`)
if (!page.includes('<base ')) throw new Error('no place for the base in index.html')
if (!(await fetch(files + 'script.js')).ok) throw new Error(files + ' is not there: publish.mjs first')
const password = /EDITOR_PASSWORD='([^']+)'/.exec(readFileSync(join(homedir(), `.config/teenyapp/${app}.agents.md`), 'utf8'))?.[1]
if (!password) throw new Error('no access to ' + app)

const ask = async(path, init) => { const r = await fetch(url + '/api/v1/' + path, init); if (!r.ok && r.status !== 302) throw new Error(`${path}: ${r.status} ${(await r.text()).slice(0, 200)}`); return r }
const login = await ask('pocket/login', {method: 'POST', redirect: 'manual', body: new URLSearchParams({username: 'editor', password})}), cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
if (!cookie) throw new Error('the login gave nothing')
await ask('table/assets/delete', {method: 'POST', headers: {cookie, 'content-type': 'application/json'}, body: JSON.stringify({where: "path == 'index.html'"})})
const form = new FormData()
form.append('@jsonPayload', JSON.stringify({values: {path: 'index.html', file: '@filePayload.0'}}))
form.append('@filePayload', new File([page], 'index.html', {type: 'text/html'}))
await ask('table/assets/insert', {method: 'POST', headers: {cookie}, body: form})
const there = await (await fetch(url + '/?' + Date.now())).text()
if (there !== page) throw new Error('another page is there than was sent')
console.log(url)
