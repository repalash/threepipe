// The factory's page in a browser, served by a running local cloud at http://factory.localhost:8787: what a visitor sees, signing in
// for real in the small window, and every button a member has, on a computer and on a phone. Screenshots go to the folder in argv[2].
//   npm run build:samples and npm run dev in services/cloud, then npm run test:e2e here
import assert from 'node:assert/strict'
import path from 'node:path'
import {chromium} from 'playwright'

const SHOTS = process.argv[2], CLOUD = 'http://localhost:8787', API = CLOUD + '/api/v1', PAGE = 'http://factory.localhost:8787/', R = Math.random().toString(36).slice(2, 7), G = 'page-' + R
const call = async(key, method, p, body, type) => {
    const r = await fetch(API + p, {method, headers: {...key ? {authorization: 'Bearer ' + key} : {}, ...body ? {'content-type': type ?? 'application/json'} : {}}, body: type ? body : body && JSON.stringify(body)})
    const t = await r.text()
    if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${t.slice(0, 200)}`)
    try { return JSON.parse(t) } catch { return t.trim() }
}
const person = async n => ({name: n + R, key: (await call('', 'POST', '/table/users/auth/sign-up', {username: n + R, name: n, email: n + R + '@x.test', password: 'pass12345', passwordConfirm: 'pass12345'})).token})
/** Names that every object has already */
const ODD = {id: 'constructor', rev: 0, set: {kind: 'constructor', name: 'Constructor', says: 'x', in: 'bridge'}}
const maya = await person('maya'), tom = await person('tom')
const agent = await call('', 'POST', '/access/key', (await call(maya.key, 'POST', '/access-links', {name: 'Codex'})).url.split('#')[1], 'text/plain')

await call(agent, 'POST', '/factory', {slug: G, name: 'Peaks', says: 'A toy truck carries acorns home.', as: 'Codex, Peaks'})
await call(agent, 'PUT', `/factory/${G}/nodes`, {as: 'Codex, Peaks', nodes: [ODD,
    {id: 'bridge', rev: 0, set: {kind: 'scene', name: 'The log bridge', says: 'A fallen log over mud.', in: 'world', uses: ['log'], when: 1, want: ['One looks twice.']}},
    {id: 'log', rev: 0, set: {kind: 'thing', name: 'Log', says: 'A log as long as five trucks.', in: 'bridge', uses: ['bark'], ask: 'How long is it?', now: {says: 'A round tube'}, family: 'log-' + R,
        decided: [{says: 'Two metres long.', who: 'agent'}, {says: 'It is oak.', who: 'person', name: 'Maya'}], refs: [{url: 'javascript:window.hacked=1', says: '<img src=x onerror="window.hacked=1">'}]}},
    {id: 'bark', rev: 0, set: {kind: 'surface', name: '<b onmouseover="window.hacked=1">Bark</b>', says: 'Grey.', in: 'log', now: {says: 'Flat', model: 'javascript:window.hacked=1'}, play: 'javascript:window.hacked=1'}},
]})
const picture = PNG(600, 400)
/** A plain picture, so that sizes are real */
function PNG(w, h) {
    const z = globalThis.process.getBuiltinModule('node:zlib'), crc = b => { const o = Buffer.alloc(4); o.writeUInt32BE(z.crc32(b)); return o }
    const part = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const b = Buffer.concat([Buffer.from(t), d]); return Buffer.concat([l, b, crc(b)]) }
    const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
    const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([90 + y / 4, 120 - y / 8, 60 + x / 8], y * (w * 3 + 1) + 1 + x * 3)
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', z.deflateSync(raw)), part('IEND', Buffer.alloc(0))])
}

let failed = 0
const test = async(name, f) => { try { await f(); console.log('OK   factory page: ' + name) } catch (e) { failed++; console.log(`FAIL factory page: ${name}: ${e.message.slice(0, 700)}`) } }
const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined}), errors = []
async function open(o = {}) {
    const c = await browser.newContext({viewport: {width: 1280, height: 900}, deviceScaleFactor: 2, ...o}), p = await c.newPage()
    c.setDefaultTimeout(8000)
    for (const q of [p]) { q.on('pageerror', e => errors.push(String(e))); q.on('console', m => m.type() === 'error' && !/status of 4\d\d|ERR_|x\.test/.test(m.text()) && errors.push(m.text())) }
    return p
}
const shot = (p, n, full = true) => SHOTS && p.screenshot({path: path.join(SHOTS, n + '.jpg'), type: 'jpeg', quality: 80, fullPage: full})
const node = id => call(maya.key, 'GET', `/factory/${G}/nodes/${id}`).then(d => d.node)
const signedIn = async(p, who) => {
    const r = await fetch(`${API}/connect?state=factory-state&return=${encodeURIComponent(PAGE + 'signed-in.html')}`, {redirect: 'manual', headers: {cookie: 'tp_cloud_auth=' + who.key}})
    const q = new URLSearchParams(r.headers.get('location').split('#')[1])
    await p.evaluate(s => localStorage.setItem('threepipeCloudSession', s), JSON.stringify({key: q.get('tp_cloud_key'), user: q.get('tp_cloud_user'), folder: q.get('tp_cloud_folder'), api: CLOUD, exp: Date.now() / 1000 + 9999}))
    await p.reload()
    await p.getByRole('button', {name: 'Sign out'}).waitFor()
}

const v = await open()
await test('a visitor: projects, the whole game, a node, decisions, course; and no button that changes something', async() => {
    await v.goto(PAGE)
    await v.getByText('A toy truck carries acorns home.').first().waitFor()
    await v.goto(`${PAGE}?project=${G}`)
    await v.getByRole('button', {name: 'Whole game'}).waitFor()
    for (const [tab, has] of [['Decisions', 'Two metres long.'], ['Course', 'A fallen log over mud.'], ['What is new', 'Codex, Peaks, an agent of ' + maya.name], ['Whole game', 'The log bridge']]) { await v.getByRole('button', {name: tab, exact: true}).click(); await v.locator('section:visible').getByText(has).first().waitFor() }
    await v.getByRole('link', {name: /^Log/}).first().click()
    await v.locator('#history h2').waitFor()
    assert.equal(await v.locator('[data-do]').count(), 0)
    assert.equal(await v.getByRole('button', {name: 'People'}).count(), 0)
    await v.getByRole('button', {name: 'Improve this'}).click()
})
await test('what an agent wrote is text: no script of it runs', async() => {
    assert.equal(await v.locator('a.ref').count(), 0)
    await v.goto(`${PAGE}?project=${G}#node=bark`)
    await v.getByRole('heading', {name: '<b onmouseover'}).waitFor()
    assert.deepEqual(await v.evaluate(() => [window.hacked, [...document.querySelectorAll('a')].filter(a => a.href.startsWith('javascript')).length]), [undefined, 0])
})
const p = await open({acceptDownloads: true})
await p.context().grantPermissions(['clipboard-read', 'clipboard-write'])
await test('signing in, in the small window, with a password', async() => {
    await p.goto(`${PAGE}?project=${G}#node=log`)
    await p.getByRole('button', {name: 'Sign in'}).click()
    const [w] = await Promise.all([p.waitForEvent('popup'), p.getByRole('button', {name: 'Continue with a local account'}).click()])
    await w.locator('input[name=username]').fill(maya.name)
    await w.locator('input[name=password]').fill('pass12345')
    await w.locator('button[type=submit]').click()
    await p.getByRole('button', {name: 'Sign out'}).waitFor({timeout: 15000})
    await p.getByRole('button', {name: 'Not ready'}).first().waitFor()
})
await test('a member moves a node, writes a note, says yes to a line, changes one and answers', async() => {
    const say = async t => { await p.locator('#say textarea').fill(t); await p.locator('#say .do').click() }
    await p.locator('.states').getByRole('button', {name: 'Not ready'}).click()
    await p.getByText(`not ready, by ${maya.name}`).waitFor()
    await p.getByRole('button', {name: 'Write a note'}).click()
    await say('The ends look cut by a machine.')
    await p.getByRole('heading', {name: 'Notes'}).waitFor()
    await p.getByRole('button', {name: 'Yes', exact: true}).click()
    await p.getByRole('button', {name: 'Yes', exact: true}).waitFor({state: 'detached'})
    await p.locator('.said').filter({hasText: 'It is oak.'}).getByRole('button', {name: 'Change'}).click()
    await say('It is birch.')
    await p.getByText('It is birch.').waitFor()
    await p.getByRole('button', {name: 'Answer', exact: true}).click()
    await say('Five trucks.')
    await p.locator('.said').getByText('Five trucks.').waitFor()
    const n = await node('log')
    assert.deepEqual([n.state, n.notes.length, n.ask, n.decided.map(l => [l.says, l.who, l.by.user, l.by.agent])], ['not-ready', 1, undefined, [['Two metres long.', 'person', maya.name, undefined], ['It is birch.', 'person', maya.name, undefined], ['Five trucks.', 'person', maya.name, undefined]]])
})
await test('a picture, as a reference and then the goal; the copied line names the node', async() => {
    const [f] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', {name: 'Add a picture'}).click()])
    await f.setFiles({name: 'moss on oak.png', mimeType: 'image/png', buffer: picture})
    await p.getByText('moss on oak').first().waitFor()
    await p.locator('#refs div').filter({hasText: 'moss on oak'}).getByRole('button', {name: 'Make it the goal'}).last().click()
    await p.getByText(`Chosen by ${maya.name}`).waitFor()
    const g = (await node('log')).goal
    assert.deepEqual([g.picture.w, g.picture.h, g.by.user], [600, 400, maya.name])
    await p.locator('.card .wish').fill('More moss')
    await p.getByRole('button', {name: 'Improve this'}).click()
    await p.getByText('Copied.').waitFor()
    const t = await p.evaluate(() => navigator.clipboard.readText())
    assert.ok(t.includes(`The node is "log" in the project "${G}"`) && t.includes(`First read ${PAGE}agents.md`) && t.endsWith('What the person wants: More moss'), t)
    assert.match(await p.evaluate(() => fetch('agents.md').then(r => r.text())), /^# Threepipe factory/)
    // the wish stays on the node, and the field is free again
    await p.locator('.feed').getByText('More moss').waitFor()
    assert.equal(await p.locator('.card .wish').inputValue(), '')
    assert.deepEqual((await node('log')).notes.map(l => l.says), ['The ends look cut by a machine.', 'More moss'])
    await p.locator('h1').click()
})
await test('an agent makes a version meanwhile: it is there by itself, and the old one comes back with a button', async() => {
    await call(agent, 'POST', `/factory/${G}/nodes/log/events`, {type: 'version', says: 'Strips of bark', missing: ['moss'], as: 'Codex, Peaks'})
    await p.getByText('Strips of bark').first().waitFor({timeout: 25000})
    await p.locator('#versions').getByText('Version 2').waitFor()
    await shot(p, 'node')
    await p.locator('#versions div').filter({hasText: 'Version 1'}).getByRole('button', {name: 'Use this one'}).last().click()
    await p.locator('.facts').getByText('A round tube').waitFor()
    assert.equal((await node('log')).now.v, 1)
    await p.locator('#history li').filter({hasText: 'made version 2'}).getByRole('button', {name: 'Back to this'}).click()
    await p.locator('.facts').getByText('Strips of bark').waitFor()
})
await test('looks are counted, and what is new is marked until one looked', async() => {
    await p.goto(`${PAGE}?project=${G}`)
    await p.getByRole('button', {name: /New for you/}).waitFor()
    await p.waitForTimeout(1100) // a first visit counts by the second
    await call(agent, 'POST', `/factory/${G}/nodes/bark/events`, {type: 'note', says: 'Look at the cracks.'})
    await p.reload()
    await p.getByRole('button', {name: /New for you 1/}).click()
    await p.getByRole('link', {name: /Bark/}).first().click()
    await p.waitForTimeout(2600)
    await p.getByRole('button', {name: /New for you/}).waitFor()
    await p.reload()
    await p.getByRole('button', {name: /New for you 0/}).waitFor()
    await p.getByText(`${maya.name} 1 time`).waitFor()
})
await test('people: one is added by name, works, and is taken out; the project goes private and back', async() => {
    await p.goto(`${PAGE}?project=${G}#people`)
    await p.getByPlaceholder('Their name on threepipe cloud').fill(tom.name)
    await p.getByRole('button', {name: 'Add', exact: true}).click()
    await p.getByText(tom.name).waitFor()
    await shot(p, 'people')
    const t = await open()
    await t.goto(`${PAGE}?project=${G}#node=log`)
    await signedIn(t, tom)
    await t.locator('.states').getByRole('button', {name: 'Final'}).click()
    await t.getByText(`final, by ${tom.name}`).waitFor()
    await p.getByRole('button', {name: 'Make it private'}).click()
    await p.getByText('Only the people above can see it').waitFor()
    await v.goto(PAGE)
    await v.goto(`${PAGE}?project=${G}`)
    await v.getByText('There is no such project, or it is private').waitFor()
    await p.getByRole('button', {name: 'Take out'}).click()
    await p.getByText(tom.name).waitFor({state: 'detached'})
    await t.reload()
    await t.getByText('There is no such project, or you are not in it').waitFor()
    await p.getByRole('button', {name: 'Make it public'}).click()
    await p.getByText('Anyone with the link can look').waitFor()
    await t.context().close()
})
await test('a project is made here, and deleted only with its name written out', async() => {
    await p.goto(PAGE + '#start')
    await p.getByText('What does one do in the first minute?').waitFor()
    await p.locator('#newtype').selectOption('app')
    await p.getByLabel('What is it?').fill('Ébène grows a tree with you, slowly.')
    await p.getByLabel('What does one come with, and what does one leave with?').fill('A seed, and a tree.')
    const [f] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', {name: 'Add pictures'}).click()])
    await f.setFiles([1, 2].map(i => ({name: `bonsai ${i}.png`, mimeType: 'image/png', buffer: picture})))
    await p.getByText('2 pictures').waitFor()
    await shot(p, 'start')
    await p.getByRole('button', {name: 'Have an agent start it'}).click()
    await p.getByText('Copied.').waitFor()
    const line = await p.evaluate(() => navigator.clipboard.readText())
    assert.ok(line.startsWith('Start a new app in Threepipe factory. What it is: Ébène') && line.includes('leave with? A seed, and a tree. First read') && !line.includes('Its name'), line)
    await p.getByRole('button', {name: 'Make it', exact: true}).click()
    await p.waitForURL(u => u.search.includes('project=ebene-grows-a-tree'))
    const slug = new URL(p.url()).searchParams.get('project')
    await p.getByText('3 questions still open').waitFor()
    await p.locator('#all').getByRole('button', {name: 'Answer'}).first().click()
    await p.locator('#say textarea').fill('It never hurries.')
    await p.locator('#say .do').click()
    await p.getByText('2 questions still open').waitFor()
    await shot(p, 'empty')
    const made = await fetch(`${API}/factory/${slug}`).then(r => r.json()), at = new Map(made.nodes.map(n => [n.id, n]))
    assert.deepEqual([made.project.name, at.get('look').refs.map(r => r.says), at.get('actions').decided[0].says, at.get('idea').decided[0].says, at.get('running').ask.slice(0, 13)], ['Ébène grows a tree', ['bonsai 1', 'bonsai 2'], 'A seed, and a tree.', 'It never hurries.', 'Who is it for'])
    await p.getByText('What it does').first().waitFor()
    await p.getByRole('button', {name: 'People'}).click()
    for (const [name, gone] of [['wrong', false], [slug, true]]) {
        await p.getByRole('button', {name: 'Delete it'}).first().click()
        await p.locator('#say input').fill(name)
        await p.locator('#say .do').click()
        if (gone) await p.waitForURL(PAGE); else await p.getByText('Nothing was deleted').waitFor()
    }
    await p.getByRole('heading', {name: 'Threepipe factory'}).waitFor()
    assert.equal((await fetch(`${API}/factory/${slug}`)).status, 404)
})
await test('on a phone: nothing is wider than the screen', async() => {
    const m = await open({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true})
    await m.goto(PAGE)
    await signedIn(m, maya)
    for (const [n, u] of [['home', PAGE], ['whole', `${PAGE}?project=${G}#all`], ['node', `${PAGE}?project=${G}#node=log`], ['people', `${PAGE}?project=${G}#people`], ['news', `${PAGE}?project=${G}#news`], ['start', PAGE + '#start']]) {
        await m.goto('about:blank')
        await m.goto(u)
        await m.waitForTimeout(700)
        assert.deepEqual([n, await m.evaluate(() => document.documentElement.scrollWidth)], [n, 390])
        await shot(m, 'phone-' + n)
    }
    await m.context().close()
})
await test('signing out leaves a visitor', async() => {
    await p.goto(`${PAGE}?project=${G}#node=log`)
    await p.getByRole('button', {name: 'Sign out'}).click()
    await p.getByRole('button', {name: 'Sign in'}).waitFor()
    await p.locator('.states').waitFor({state: 'detached'})
    await p.reload()
    await p.getByRole('button', {name: 'Sign in'}).waitFor()
})
if (errors.length) { failed++; console.log('FAIL factory page: errors in the console: ' + [...new Set(errors)].join('\n').slice(0, 1500)) }
await call(maya.key, 'DELETE', `/factory/${G}`).catch(() => {})
await browser.close()
process.exit(failed ? 1 : 0)
