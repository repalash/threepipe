// The agents' tool (public/graph.mjs) against a running local cloud: every command, and six agents at once.
// scripts/e2e.sh of services/cloud runs it; on its own: npm run dev:cloud at the root, then npm test here.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const API = (process.argv[2] ?? 'http://127.0.0.1:8787') + '/api/v1', R = Math.random().toString(36).slice(2, 8), G = 'tool' + R
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-')), tool = path.join(import.meta.dirname, '../public/graph.mjs')
const post = (p, body, key) => fetch(API + p, {method: 'POST', headers: {'content-type': 'application/json', ...key ? {authorization: 'Bearer ' + key} : {}}, body: typeof body === 'string' ? body : JSON.stringify(body)})
const u = 'tool' + R, {token} = await post('/table/users/auth/sign-up', {username: u, name: u, email: u + '@x.test', password: 'pass12345', passwordConfirm: 'pass12345'}).then(r => r.json())
const {url} = await post('/access-links', {name: 'Codex'}, token).then(r => r.json()), KEY = (await post('/access/key', url.split('#')[1]).then(r => r.text())).trim()
const run = (key, ...a) => new Promise(ok => execFile(process.execPath, [tool, ...a], {cwd: dir, env: {...process.env, HOME: dir, TP_CLOUD_KEY: key, FACTORY_API: API, FACTORY_PAGE: 'https://f.test/'}}, (e, out, err) => ok({ok: !e, out: out + err})))
const t = async(...a) => { const r = await run(KEY, ...a, '--by', 'Codex, test'); assert.ok(r.ok, a.join(' ') + ': ' + r.out); return r.out }
const no = async(re, ...a) => { const r = await run(KEY, ...a); assert.ok(!r.ok, a.join(' ') + ' was accepted'); assert.match(r.out, re) }
const show = async id => JSON.parse(await t(G, 'show', id)), put = (name, v) => fs.writeFileSync(path.join(dir, name), typeof v === 'string' ? v : JSON.stringify(v))
let failed = 0
const test = async(name, f) => { try { await f(); console.log('OK   factory tool: ' + name) } catch (e) { failed++; console.log(`FAIL factory tool: ${name}: ${e.message.slice(0, 500)}`) } }
fs.writeFileSync(path.join(dir, 'p.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))

await test('a project, filled from a file, and read without a key', async() => {
    assert.match(await t(G, 'new', '--type', 'game', '--name', 'Tool', '--says', 'A game.', '--look', 'Like clay.', '--minute', 'One digs.'), /An empty game: https:\/\/f\.test\/\?project=tool/)
    put('n.json', [{id: 'log', kind: 'thing', name: 'Log', says: 'A log.', in: 'world', uses: ['bark'], now: {says: 'A tube'}}, {id: 'bark', kind: 'surface', name: 'Bark', says: 'Bark.', in: 'look', now: {says: 'Flat'}}, {id: 'moss', kind: 'surface', name: 'Moss', says: 'Moss.', in: 'look'}])
    assert.match(await t(G, 'fill', 'n.json'), /3 nodes/)
    const r = await run('', G)
    assert.ok(r.ok && /Tool, 12 nodes\. You are not in it/.test(r.out) && /    log  Log  \n|log  Log/.test(r.out), r.out)
    assert.deepEqual([(await show('look')).decided[0].says, (await show('play')).decided[0].who, (await show('running')).ask.slice(0, 13)], ['Like clay.', 'person', 'Who is it for'])
    await no(/There is|taken/, G, 'new', '--name', 'x', '--says', 'x')
    assert.ok((await run('not-a-key', G, 'show', 'log')).ok, 'a bad key keeps nobody from reading')
    assert.ok(!(await run('', G, 'note', 'log', '--says', 'x')).ok)
})
await test('claim, version, use, release: one at a time', async() => {
    await t(G, 'claim', 'bark', '--where', 'a PR')
    await no(/Codex, test.* works on bark/, G, 'claim', 'bark', '--by', 'Another')
    await no(/works on bark/, G, 'version', 'bark', '--says', 'x', '--picture', 'p.png', '--by', 'Another')
    assert.match(await t(G, 'version', 'bark', '--says', 'Strips', '--picture', 'p.png', '--missing', 'moss; cracks', '--with', 'catalog, fit'), /version 2/)
    assert.match(await t(G, 'version', 'bark', '--says', 'Worse', '--picture', 'https://x.test/a.jpg', '--worse'), /version 3, tried and not used/)
    let b = await show('bark')
    assert.deepEqual(b.now.with, ['catalog', 'fit'])
    assert.deepEqual([b.now.says, b.now.v, b.now.missing, b.tried.map(v => v.says)], ['Strips', 2, ['moss', 'cracks'], ['Worse', 'Strips', 'Flat']])
    assert.match(b.now.picture, /p\/factory-/)
    await t(G, 'use', 'bark', '1')
    await t(G, 'release', 'bark')
    b = await show('bark')
    assert.deepEqual([b.now.says, b.claim], ['Flat', undefined])
})
await test('state, also of everything in it', async() => {
    await t(G, 'state', 'moss', 'final')
    await t(G, 'state', 'log', 'not-ready', '--with-parts')
    assert.deepEqual([(await show('log')).state, (await show('bark')).state, (await show('moss')).state], ['not-ready', 'not-ready', 'final'])
    await no(/state <node>/, G, 'state', 'log', 'great')
})
await test('decisions, notes, references and the goal', async() => {
    await t(G, 'decide', 'log', '--says', 'Two metres.', '--who', 'agent')
    await t(G, 'confirm', 'log', '1', '--name', 'Maya')
    await t(G, 'note', 'log', '--says', 'Look at the end of it.')
    await t(G, 'reference', 'log', '--picture', 'p.png', '--says', 'the moss')
    await t(G, 'goal', 'log', '--picture', 'https://x.test/g.jpg', '--width', '1000', '--height', '500', '--cut', '0.1,0.2,0.6,0.8')
    const n = await show('log'), by = `Codex, test (an agent of ${u})`
    assert.deepEqual([n.decided[0].who, n.decided[0].name, n.decided[0].by, n.notes[0].says, n.references[0].says], ['person', 'Maya', by, 'Look at the end of it.', 'the moss'])
    assert.deepEqual([n.goal.cut_pixels, n.goal.chosen_by], [{left: 100, top: 100, width: 500, height: 300}, by])
    await no(/--cut/, G, 'goal', 'log', '--picture', 'https://x.test/g.jpg', '--width', '1', '--height', '1', '--cut', '0.6,0,0.1,1')
    await no(/has 1 lines/, G, 'confirm', 'log', '4')
})
await test('edit, remove and restore', async() => {
    put('e.json', {says: 'A fallen log.', keep: 'The top line.'})
    assert.match(await t(G, 'edit', 'log', 'e.json'), /log changed/)
    put('e.json', {kind: 'thing', name: 'Fern', says: 'A fern.', in: 'world'})
    assert.match(await t(G, 'edit', 'fern', 'e.json'), /fern added/)
    const back = (await t(G, 'remove', 'fern')).match(/restore fern (\d+)/)[1]
    await no(/no node fern/, G, 'show', 'fern')
    await t(G, 'restore', 'fern', back)
    assert.equal((await show('fern')).says, 'A fern.')
    put('e.json', {in: 'nowhere'})
    await no(/has to be a node/, G, 'edit', 'log', 'e.json')
})
await test('six agents decide on one node at once, and nothing is lost', async() => {
    await Promise.all([1, 2, 3, 4, 5, 6].map(i => t(G, 'decide', 'world', '--says', 'Line ' + i, '--who', 'agent')))
    assert.equal(new Set((await show('world')).decided.map(l => l.says)).size, 6)
})
fs.rmSync(dir, {recursive: true})
await fetch(`${API}/factory/${G}`, {method: 'DELETE', headers: {authorization: 'Bearer ' + token}})
process.exit(failed ? 1 : 0)
