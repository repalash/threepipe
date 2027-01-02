// The factory's routes on a running local worker (src/factory.ts): what each role may do, that an agent is told from a person by
// its key, that nothing is lost when many write at once, and that everything can be undone. scripts/e2e.sh runs it; on its own:
//   npm run dev, then node test/factory.e2e.mjs
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const A = process.argv[2] ?? 'http://127.0.0.1:8787', API = A + '/api/v1', R = Math.random().toString(36).slice(2, 8)
const ADMIN = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^ADMIN_SERVICE_TOKEN=(.*)$/m)[1]
const admin = (path, body) => call(ADMIN, 'POST', '/table/' + path, body)
let failed = 0
const test = async(name, f) => { try { await f(); console.log('OK   factory: ' + name) } catch (e) { failed++; console.log(`FAIL factory: ${name}: ${e.message.slice(0, 600)}`) } }
async function call(key, method, path, body, headers = {}) {
    const raw = body instanceof Uint8Array
    const r = await fetch(API + path, {method, redirect: 'manual', headers: {...key ? {authorization: 'Bearer ' + key} : {}, ...body && !raw ? {'content-type': 'application/json'} : {}, ...headers}, body: raw ? body : body && JSON.stringify(body)})
    const t = await r.text()
    return {status: r.status, headers: r.headers, ...(() => { try { return JSON.parse(t) } catch { return {text: t} } })()}
}
const is = (r, status) => { assert.equal(r.status, status, `${r.status} instead of ${status}: ${r.message ?? r.text ?? ''}`); return r }

/** A person: a session, an agent's key, and the key of the factory's page */
async function person(name) {
    const u = name + R
    const s = await call('', 'POST', '/table/users/auth/sign-up', {username: u, email: u + '@x.test', password: 'pass12345', passwordConfirm: 'pass12345', name})
    assert.ok(s.token, 'sign-up: ' + JSON.stringify(s).slice(0, 200))
    return {name: u, id: s.record?.id, key: s.token, cookie: {cookie: 'tp_cloud_auth=' + s.token}}
}
async function agentKey(p, name) {
    const l = await call(p.key, 'POST', '/access-links', {name}), code = l.url.split('#')[1]
    return {id: l.id, key: (await fetch(API + '/access/key', {method: 'POST', body: code}).then(r => r.text())).trim()}
}
async function pageKey(p) {
    const page = 'http://factory.localhost:8787/signed-in.html'
    const r = await fetch(`${API}/connect?state=factory-state&return=${encodeURIComponent(page)}`, {redirect: 'manual', headers: p.cookie})
    const at = r.headers.get('location') ?? ''
    assert.ok(at.startsWith(page + '#'), 'connect: ' + at.slice(0, 120))
    return new URLSearchParams(at.split('#')[1]).get('tp_cloud_key')
}

const ann = await person('ann'), ben = await person('ben'), eve = await person('eve')
const codex = await agentKey(ann, 'Codex'), claude = await agentKey(ann, 'Claude'), bens = await agentKey(ben, 'Ben\'s Claude')
const annPage = await pageKey(ann), benPage = await pageKey(ben)
const G = 'game' + R, P = `/factory/${G}`, get = async(key, id) => is(await call(key, 'GET', `${P}/nodes/${id}`), 200)
const ev = (key, id, b) => call(key, 'POST', `${P}/nodes/${id}/events`, b)
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), c => c.charCodeAt(0))

await test('an agent starts a game: eight branches, and it says who did', async() => {
    is(await call(codex.key, 'POST', '/factory', {slug: G, name: 'A game', says: 'One drives.', as: 'Codex, test'}), 201)
    const d = is(await call('', 'GET', P), 200)
    assert.equal(d.nodes.length, 9)
    assert.deepEqual([d.nodes[0].id, d.nodes[0].kind, d.project.role, d.me], [G, 'game', null, null])
    assert.deepEqual(d.nodes[0].changed.by, {user: ann.name, agent: 'Codex', as: 'Codex, test'})
    is(await call(codex.key, 'POST', '/factory', {slug: G, name: 'x', says: 'x'}), 409)
    is(await call(codex.key, 'POST', '/factory', {slug: 'idea', name: 'x', says: 'x'}), 400)
    is(await call(codex.key, 'POST', '/factory', {slug: 'links', name: 'x', says: 'x'}), 400)
    is(await call('', 'POST', '/factory', {slug: G + 'x', name: 'x', says: 'x'}), 401)
})
await test('the first questions: an answer is the person\'s first decision, and the others stay open', async() => {
    const H = 'quest' + R, make = (b, k = codex.key) => call(k, 'POST', '/factory', {slug: H, name: 'Quest', says: 'A farm.', ...b})
    for (const answers of [{world: 'x'}, {actions: 'x'}, {constructor: 'x'}]) is(await make({answers}), 400)
    is(await make({answers: {look: 'Like clay. ', play: '  '}}), 201)
    const d = is(await call('', 'GET', '/factory/' + H), 200), at = new Map(d.nodes.map(n => [n.id, n])), l = at.get('look')
    assert.deepEqual([l.decided.length, l.decided[0].says, l.decided[0].who, l.decided[0].name, l.decided[0].by.agent, l.ask], [1, 'Like clay.', 'person', ann.name, 'Codex', undefined])
    assert.deepEqual(d.nodes.filter(n => n.ask).map(n => n.id), ['idea', 'play', 'running'])
    assert.ok(d.nodes.every(n => n.question === undefined))
    is(await call(ann.key, 'DELETE', '/factory/' + H), 200)
    is(await make({type: 'app', answers: {actions: 'One brings a photo.'}}, annPage), 201)
    is(await call(ann.key, 'DELETE', '/factory/' + H), 200)
})
await test('roles: a visitor and a stranger only look, a reader too, a member works, and nobody else adds people', async() => {
    const add = [{id: 'log', rev: 0, set: {kind: 'thing', name: 'Log', says: 'A log.', in: 'world'}}]
    is(await call('', 'PUT', P + '/nodes', {nodes: add}), 401)
    is(await call(eve.key, 'PUT', P + '/nodes', {nodes: add}), 403)
    is(await call(annPage, 'POST', `/projects/${G}/members`, {username: ben.name, role: 'reader'}), 200)
    is(await call(ben.key, 'PUT', P + '/nodes', {nodes: add}), 403)
    is(await call(annPage, 'POST', `/projects/${G}/members`, {username: ben.name, role: 'member'}), 200)
    is(await call(benPage, 'PUT', P + '/nodes', {nodes: add}), 200)
    is(await call(ben.key, 'POST', `/projects/${G}/members`, {username: eve.name, role: 'member'}), 403)
    is(await call(ben.key, 'PATCH', P, {name: 'Mine'}), 403)
    is(await call(ben.key, 'DELETE', P), 403)
    is(await call(benPage, 'GET', `/projects/${G}/members`), 200)
})
await test('an agent works like its person, but does not add people, make private or delete', async() => {
    is(await ev(bens.key, 'log', {type: 'state', state: 'final', as: 'Claude, log'}), 200)
    const {node} = await get('', 'log')
    assert.equal(node.state, 'final')
    assert.deepEqual(node.moved.by, {user: ben.name, agent: 'Ben\'s Claude', as: 'Claude, log'})
    for (const [m, path, b] of [['POST', `/projects/${G}/members`, {username: eve.name, role: 'member'}], ['DELETE', `/projects/${G}/members/${ben.name}`], ['PATCH', P, {graph: 'private'}], ['DELETE', P]])
        is(await call(codex.key, m, path, b), 403)
})
await test('the page\'s key is a person; it cannot claim another name, and works nowhere else', async() => {
    is(await ev(annPage, 'log', {type: 'note', says: 'The bark is too flat.', as: 'Somebody else'}), 200)
    const n = (await get(annPage, 'log')).node.notes[0]
    assert.deepEqual([n.says, n.by], ['The bark is too flat.', {user: ann.name}])
    is(await call(annPage, 'GET', '/projects'), 403)
    is(await call(annPage, 'GET', `/projects/${G}/reports`), 403)
    is(await call(annPage, 'GET', '/me'), 403)
    const studio = await fetch(`${API}/connect?state=studio-state&return=${encodeURIComponent('http://localhost:8141/signed-in.html')}`, {redirect: 'manual', headers: ann.cookie})
    const key = new URLSearchParams(studio.headers.get('location').split('#')[1]).get('tp_cloud_key')
    is(await call(key, 'GET', '/factory'), 403)
    is(await call(key, 'PUT', P + '/nodes', {nodes: []}), 403)
    const d = is(await call(annPage, 'GET', '/factory'), 200)
    assert.deepEqual(d.me, {user: ann.name, person: true})
    assert.deepEqual(is(await call(codex.key, 'GET', '/factory'), 200).me, {user: ann.name, person: false, agent: 'Codex'})
})
await test('two people and three agents write at once: nothing is lost, and every line says who wrote it', async() => {
    const all = [[annPage, 'ann'], [benPage, 'ben'], [codex.key, 'codex'], [claude.key, 'claude'], [bens.key, 'bens']]
    // all on one node, by events: each is saved over what is there
    const notes = await Promise.all(all.flatMap(([k, n]) => [0, 1].map(i => ev(k, 'world', {type: 'note', says: n + i}))))
    notes.forEach(r => is(r, 200))
    const {node, history} = await get(annPage, 'world')
    assert.equal(new Set(node.notes.map(n => n.says)).size, 10)
    assert.equal(node.rev, 11)
    assert.deepEqual(history.map(h => h.rev), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1])
    assert.deepEqual(new Set(node.notes.map(n => `${n.by.user} ${n.by.agent ?? ''}`)).size, 5)
    // each on a node of its own
    const own = await Promise.all(all.map(([k, n]) => call(k, 'PUT', P + '/nodes', {nodes: [{id: n, rev: 0, set: {kind: 'thing', name: n, says: n, in: 'world'}}]})))
    own.forEach(r => is(r, 200))
    // all over the same rev of one node: one wins, the others are told, and none of their other nodes is saved either
    const same = await Promise.all(all.map(([k, n]) => call(k, 'PUT', P + '/nodes', {nodes: [{id: 'log', rev: 3, set: {keep: n}}, {id: n, rev: 1, set: {says: 'changed'}}]})))
    assert.deepEqual(same.map(r => r.status).sort(), [200, 409, 409, 409, 409])
    assert.deepEqual(same.find(r => r.status === 409).nodes, ['log'])
    const d = is(await call('', 'GET', P), 200)
    assert.equal(d.nodes.filter(n => n.says === 'changed').length, 1)
})
await test('versions: each is kept with who made it, one that was not better is not used, and one goes back', async() => {
    const made = [is(await ev(codex.key, 'log', {type: 'version', says: 'A tube', picture: 'https://x.test/1.jpg'}), 200), is(await ev(claude.key, 'log', {type: 'version', says: 'Strips', missing: ['moss'], model: 'threepipe/log'}), 200),
        is(await ev(claude.key, 'log', {type: 'version', says: 'Worse', used: false}), 200)]
    assert.equal(made[2].nodes[0].now.says, 'Strips')
    let n = await get('', 'log')
    assert.deepEqual(n.versions.map(v => [v.v, v.says, v.by.agent, v.used]), [[3, 'Worse', 'Claude', false], [2, 'Strips', 'Claude', undefined], [1, 'A tube', 'Codex', undefined]])
    is(await ev(benPage, 'log', {type: 'use', v: 1}), 200)
    n = await get('', 'log')
    assert.deepEqual([n.node.now.v, n.node.now.says, n.node.versions, n.versions.length], [1, 'A tube', 3, 3])
    is(await ev(benPage, 'log', {type: 'use', v: 9}), 404)
})
await test('anything can be undone: an old state of a node, and one that was taken out, with who wrote what in it', async() => {
    const before = (await get('', 'log')).node
    is(await call(bens.key, 'PUT', P + '/nodes', {nodes: [{id: 'log', rev: before.rev, set: {says: 'Broken', notes: null, mine: {a: 1}}}]}), 200)
    is(await ev(annPage, 'log', {type: 'restore', rev: before.rev}), 200)
    const same = n => ({...n, changed: 0, rev: 0})
    assert.deepEqual(same((await get('', 'log')).node), same(before))
    const cur = (await get('', 'log')).node.rev
    is(await call(bens.key, 'PUT', P + '/nodes', {nodes: [{id: 'log', rev: cur, remove: true}]}), 200)
    is(await call('', 'GET', `${P}/nodes/log`), 404)
    is(await ev(annPage, 'log', {type: 'restore', rev: cur}), 200)
    assert.equal((await get('', 'log')).node.notes[0].by.user, ann.name)
    is(await call(bens.key, 'PUT', P + '/nodes', {nodes: [{id: 'world', rev: 11, remove: true}]}), 400) // others are in it
})
await test('a version number is never given twice, whatever was undone, taken out or sent', async() => {
    const v = async() => (await get('', 'well')).versions.map(x => [x.v, x.says]), well = {kind: 'thing', name: 'Well', says: 'x', in: 'world'}
    is(await call(annPage, 'PUT', P + '/nodes', {nodes: [{id: 'well', rev: 0, set: well}]}), 200)
    is(await ev(annPage, 'well', {type: 'version', says: 'tried', used: false}), 200)
    is(await ev(annPage, 'well', {type: 'use', v: 1}), 200)
    assert.deepEqual([await v(), (await get('', 'well')).node.now], [[[1, 'tried']], {v: 1, says: 'tried'}])
    is(await ev(annPage, 'well', {type: 'version', says: 'two'}), 200)
    is(await ev(annPage, 'well', {type: 'restore', rev: 1}), 200)
    is(await ev(annPage, 'well', {type: 'version', says: 'three'}), 200)
    is(await call(annPage, 'PUT', P + '/nodes', {nodes: [{id: 'well', rev: 6, set: {versions: 1}}]}), 200)
    is(await ev(annPage, 'well', {type: 'version', says: 'four'}), 200)
    is(await call(annPage, 'PUT', P + '/nodes', {nodes: [{id: 'well', rev: 7, remove: true}]}), 200)
    is(await call(annPage, 'PUT', P + '/nodes', {nodes: [{id: 'well', rev: 0, set: {...well, now: {says: 'five'}}}]}), 200)
    assert.deepEqual(await v(), [[5, 'five'], [4, 'four'], [3, 'three'], [2, 'two'], [1, 'tried']])
    is(await ev(annPage, 'well', {type: 'use', v: 2}), 200)
    const {node} = await get('', 'well')
    assert.deepEqual([node.now, node.versions], [{v: 2, says: 'two'}, 5])
})
await test('nodes that move at once never end up inside each other, and none is left without the one it is in', async() => {
    const set = (id, x) => ({id, rev: 0, set: {kind: 'group', name: id, says: 'x', in: 'play', ...x}}), put = (k, nodes) => call(k, 'PUT', P + '/nodes', {nodes}), pairs = Array.from({length: 12}, (_, i) => i)
    is(await put(annPage, pairs.flatMap(i => [set('a' + i), set('b' + i), set('c' + i)])), 200)
    const r = await Promise.all(pairs.flatMap(i => [put(codex.key, [{id: 'a' + i, rev: 1, set: {in: 'b' + i}}]), put(bens.key, [{id: 'b' + i, rev: 1, set: {in: 'a' + i}}]),
        put(claude.key, [{id: 'c' + i, rev: 1, remove: true}]), put(benPage, [set('d' + i, {in: 'c' + i})])]))
    const {nodes} = is(await call('', 'GET', P), 200), at = new Map(nodes.map(n => [n.id, n]))
    for (const n of nodes) { let x = n, steps = 0; while (x && x.id !== G && steps++ < 20) x = at.get(x.in); assert.equal(x?.id, G, `${n.id} does not lead to the project`) }
    for (const i of pairs) assert.deepEqual([r.slice(i * 4, i * 4 + 2), r.slice(i * 4 + 2, i * 4 + 4)].map(l => l.filter(x => x.status === 200).length), [1, 1])
    is(await ev(annPage, 'play', {type: 'note', says: 'Still works.'}), 200)
})
await test('fields nobody knows are kept; what is not a graph is refused', async() => {
    const put = nodes => call(annPage, 'PUT', P + '/nodes', {nodes})
    is(await put([{id: 'moon', rev: 0, set: {kind: 'galaxy', name: 'Moon', says: 'Far.', in: 'world', tides: {high: 2}}}]), 200)
    is(await put([{id: 'moon', rev: 1, set: {says: 'Near.'}}]), 200)
    assert.deepEqual((await get('', 'moon')).node.tides, {high: 2})
    for (const set of [{in: 'nowhere'}, {in: 'moon'}, {says: null}, {state: 'great'}, {notes: 'x'}, {big: 'x'.repeat(200_000)}]) is(await put([{id: 'moon', rev: 2, set}]), 400)
    for (const n of [{id: 'Ä', rev: 0, set: {}}, {id: 'moon', set: {}}, {id: G, rev: 1, remove: true}]) is(await put([n]), 400)
    is(await put([{id: 'big', rev: 0, set: {x: 'x'.repeat(1_100_000)}}]), 413)
    assert.equal((await get('', 'moon')).node.rev, 2)
})
await test('since: only what changed, and what was taken out', async() => {
    const a = is(await call('', 'GET', P), 200)
    await new Promise(r => setTimeout(r, 10_100)) // an answer goes ten seconds back
    const b = is(await call('', 'GET', P), 200)
    is(await ev(annPage, 'hero', {type: 'state', state: 'not-ready'}), 200)
    is(await call(annPage, 'PUT', P + '/nodes', {nodes: [{id: 'moon', rev: 2, remove: true}]}), 200)
    const c = is(await call('', 'GET', `${P}?since=${b.at}`), 200)
    assert.deepEqual([c.nodes.map(n => n.id), c.removed], [['hero'], ['moon']])
    assert.ok(a.nodes.length > 10)
})
await test('looks: of each person and of all agents, seen only by people of the project', async() => {
    for (const k of [annPage, annPage, benPage, codex.key, bens.key]) is(await ev(k, 'log', {type: 'look'}), 200)
    is(await ev(eve.key, 'log', {type: 'look'}), 403)
    is(await ev(annPage, 'nothing', {type: 'look'}), 404)
    const l = is(await call(ben.key, 'GET', P), 200).looks.log
    assert.deepEqual([l.people[ann.name].count, l.people[ben.name].count, l.agents], [2, 1, 2])
    assert.deepEqual(is(await call(eve.key, 'GET', P), 200).looks, {})
    // only one of them looks again: the answer since then still has all of them
    await new Promise(r => setTimeout(r, 10_100))
    const {at} = is(await call(ben.key, 'GET', P), 200)
    is(await ev(benPage, 'log', {type: 'look'}), 200)
    const again = is(await call(ben.key, 'GET', `${P}?since=${at}`), 200).looks.log
    assert.deepEqual([again.people[ann.name].count, again.people[ben.name].count, again.agents], [2, 2, 2])
    // a name that every object has already
    is(await call(annPage, 'PUT', P + '/nodes', {nodes: [{id: 'constructor', rev: 0, set: {kind: 'constructor', name: 'Constructor', says: 'x', in: 'world'}}]}), 200)
    is(await ev(annPage, 'constructor', {type: 'look'}), 200)
    assert.equal(is(await call(annPage, 'GET', P), 200).looks.constructor.people[ann.name].count, 1)
})
await test('links lead to the same kind of thing in other projects, and never into a private one', async() => {
    const H = 'other' + R
    is(await call(ben.key, 'POST', '/factory', {slug: H, name: 'Other', says: 'x', type: 'app', graph: 'private'}), 201)
    const d = is(await call(ben.key, 'GET', '/factory/' + H), 200)
    assert.equal(d.nodes.length, 7)
    is(await call(ben.key, 'PUT', `/factory/${H}/nodes`, {nodes: [{id: 'log', rev: 0, set: {kind: 'thing', name: 'Their log', says: 'x', in: 'things', family: 'log' + R, now: {says: 'x', model: 'm/' + R}}}]}), 200)
    const rev = (await get('', 'log')).node.rev
    is(await call(ann.key, 'PUT', P + '/nodes', {nodes: [{id: 'log', rev, set: {family: 'log' + R}}]}), 200)
    const q = async(key, t) => is(await call(key, 'GET', `/factory/links?target=${encodeURIComponent(t)}`), 200).links.map(l => l.project + '/' + l.node)
    assert.deepEqual(await q(ben.key, 'log' + R), [G + '/log', H + '/log'])
    assert.deepEqual(await q(ann.key, 'log' + R), [G + '/log'])
    assert.deepEqual(await q('', 'm/' + R), [])
    assert.ok((await q('', G + '/world')).includes(G + '/log'))
    for (const k of ['', ann.key, annPage]) for (const path of ['', '/nodes/log', '/events']) is(await call(k, 'GET', `/factory/${H}${path}`), 404)
    is(await call(ann.key, 'PUT', `/factory/${H}/nodes`, {nodes: [{id: 'x', rev: 0, set: {}}]}), 404)
    const home = async k => is(await call(k, 'GET', '/factory'), 200)
    assert.ok(!(await home('')).projects.some(p => p.slug === H) && (await home(ben.key)).projects.some(p => p.slug === H && p.role === 'owner' && p.made === 1))
    assert.equal((await home(ben.key)).shared.filter(s => s.target === 'log' + R).length, 2)
    assert.equal((await home('')).shared.filter(s => s.target === 'log' + R).length, 0)
    is(await call(benPage, 'PATCH', '/factory/' + H, {graph: 'public'}), 200)
    is(await call('', 'GET', '/factory/' + H), 200)
})
await test('the workflows: only staff make them, only their people write in them, and every node gets its own', async() => {
    const W = '/factory/workflows', make = k => call(k, 'POST', '/factory', {slug: 'workflows', name: 'Workflows', says: 'How things are made.', type: 'app'})
    is(await make(eve.key), 403) // every agent is told to follow what stands there
    is(await call(eve.key, 'POST', '/projects', {slug: 'workflows'}), 403)
    const boss = await person('boss')
    is(await admin('users/update', {where: `username == '${boss.name}'`, setValues: {role: 'staff'}}), 200)
    const made = await make(boss.key)
    assert.ok([201, 409].includes(made.status)) // another run of the test made it
    const {nodes} = is(await call('', 'GET', W), 200), rev = id => nodes.find(n => n.id === id)?.rev ?? 0
    const tool = (id, kinds) => ({id, rev: rev(id), set: {kind: 'tool', name: id, says: 'x', in: 'workflows', for: kinds, learned: []}})
    is(await call(boss.key, 'PUT', W + '/nodes', {nodes: [{id: 'model', rev: rev('model'), set: {kind: 'way', name: 'A model', says: 'x', in: 'workflows', for: ['thing'], steps: ['Look.'], learned: []}}, tool('fit', ['thing', 'part']), tool('tone', ['sound'])]}), 200)
    // also when the real workflows are in this database already (the move, tried here)
    is(await call(annPage, 'PUT', P + '/nodes', {nodes: [{id: 'log', rev: (await get('', 'log')).node.rev, set: {way: 'model'}}]}), 200)
    const lesson = (k, b, id = 'log') => ev(k, id, {type: 'lesson', says: 'Strips ' + R, ...b})
    is(await lesson(bens.key), 403) // Ben works in the game, and not in the workflows
    is(await call(boss.key, 'POST', '/projects/workflows/members', {username: ben.name, role: 'member'}), 200)
    is(await lesson(bens.key), 200)
    is(await lesson(bens.key, {tool: 'fit'}), 200)
    const d = await get('', 'log'), said = l => [l.says, l.from, l.by.user]
    assert.deepEqual([said(d.way.learned.at(-1)), said(d.tools.find(t => t.id === 'fit').learned[0]), d.tools.some(t => t.id === 'tone')], [['Strips ' + R, G + '/log', ben.name], ['Strips ' + R, G + '/log', ben.name], false])
    is(await lesson(bens.key, {}, 'hero'), 404) // no workflow for a branch
    for (const t of ['none', 'model']) is(await lesson(bens.key, {tool: t}), 404)
    // the newest fifty stay
    is(await call(boss.key, 'PUT', W + '/nodes', {nodes: [{id: 'tone', rev: (await call('', 'GET', W + '/nodes/tone')).node.rev, set: {learned: Array.from({length: 50}, (_, i) => ({says: 'old ' + i}))}}]}), 200)
    is(await lesson(bens.key, {tool: 'tone'}), 200)
    const {learned} = is(await call('', 'GET', W + '/nodes/tone'), 200).node
    assert.deepEqual([learned.length, learned[0].says, learned[49].says], [50, 'old 1', 'Strips ' + R])
    // what was made with a tool, as long as it is in use
    const stays = async() => is(await call('', 'GET', '/factory/links?type=with&target=workflows/fit'), 200).links.map(x => x.project + '/' + x.node).filter(x => x.startsWith(G))
    is(await ev(bens.key, 'log', {type: 'version', says: 'Fitted', with: ['fit']}), 200)
    assert.deepEqual([(await get('', 'log')).versions[0].with, await stays()], [['fit'], [G + '/log']])
    is(await ev(bens.key, 'log', {type: 'use', v: 1}), 200)
    assert.deepEqual(await stays(), [])
    // private: only for its people
    const page = await pageKey(boss)
    is(await call(page, 'PATCH', W, {graph: 'private'}), 200)
    assert.deepEqual([(await get('', 'log')).way, (await get(eve.key, 'log')).way, (await get(ben.key, 'log')).way.id], [null, null, 'model'])
    is(await call(page, 'PATCH', W, {graph: 'public'}), 200)
})
await test('a wrong number is refused, and a project that changes too much in a day waits', async() => {
    for (const b of [{type: 'use', v: 'x'}, {type: 'use'}, {type: 'restore', rev: 1.5}, {type: 'restore', rev: null}]) is(await ev(annPage, 'log', b), 400)
    const H = 'busy' + R
    is(await call(ann.key, 'POST', '/factory', {slug: H, name: 'Busy', says: 'x'}), 201)
    const note = () => call(ann.key, 'POST', `/factory/${H}/nodes/world/events`, {type: 'note', says: 'x'})
    is(await note(), 200)
    const project_id = is(await admin('projects/select', {where: `slug == "${H}"`, select: 'id'}), 200)[0].id
    // 20 nodes of 90 KB, and 49 MB of history in letters of two bytes each: the limit is in bytes
    const big = Array.from({length: 20}, (_, i) => ({id: 'big' + i, rev: 0, set: {kind: 'thing', name: 'Big', says: 'x', in: 'world', text: 'x'.repeat(90_000)}})), put = nodes => call(ann.key, 'PUT', `/factory/${H}/nodes`, {nodes})
    for (const half of [big.slice(0, 10), big.slice(10)]) is(await put(half), 200)
    const history = n => admin('graph_events/insert', {values: {project_id, node: 'x' + n, rev: 1, at: Date.now(), data: JSON.stringify({x: 'ü'.repeat(980_000)})}})
    for (let n = 0; n < 25; n++) is(await history(n), 200)
    // a small request that changes them all would keep all of them once more
    is(await put(big.map(({id}) => ({id, rev: 1, set: {keep: 'x'}}))), 429)
    is(await put([{id: 'big0', rev: 1, set: {keep: 'x'}}]), 200)
    // nor many at the same moment, each on its own node: together they would be over it
    const many = await Promise.all(big.slice(1).map(({id}) => put([{id, rev: 1, set: {keep: 'x'}}])))
    assert.ok(many.some(r => r.status === 429) && many.every(r => [200, 429].includes(r.status)), many.map(r => r.status).join())
    is(await history(25), 200)
    is(await note(), 429)
    is(await call('', 'GET', '/factory/' + H), 200)
    is(await call(ann.key, 'DELETE', '/factory/' + H), 200)
})
await test('pictures: from a member, at an address nobody can guess', async() => {
    const r = is(await call(benPage, 'POST', P + '/files', PNG, {'content-type': 'image/png'}), 201)
    assert.match(r.url, /\/p\/factory-[0-9a-f]{16}\/[\w-]{16}\.png$/)
    const f = await fetch(r.url)
    assert.deepEqual([f.status, f.headers.get('content-type')], [200, 'image/png'])
    is(await call(eve.key, 'POST', P + '/files', PNG, {'content-type': 'image/png'}), 403)
    for (const t of ['image/svg+xml', 'constructor']) is(await call(benPage, 'POST', P + '/files', PNG, {'content-type': t}), 400)
    is(await call(eve.key, 'PUT', '/uploads/' + r.url.match(/p\/factory-.*/)[0], PNG), 403)
})
await test('what happened, page by page', async() => {
    const many = Array.from({length: 250}, (_, i) => ({id: 'n' + i, rev: 0, set: {kind: 'thing', name: 'N' + i, says: 'x', in: 'things2'}}))
    is(await call(annPage, 'PUT', P + '/nodes', {nodes: [{id: 'things2', rev: 0, set: {kind: 'group', name: 'T', says: 'x', in: 'world'}}, ...many]}), 200)
    const a = is(await call('', 'GET', P + '/events'), 200), seen = new Set(a.events.map(e => e.node + e.rev))
    assert.equal(a.events.length, 200)
    assert.ok(!('node' in a.events[0] && typeof a.events[0].node !== 'string') && a.events[0].by.user === ann.name)
    const b = is(await call('', 'GET', P + '/events?before=' + a.next), 200)
    assert.ok(b.events.every(e => !seen.has(e.node + e.rev)))
    assert.ok(b.events.length > 51)
    const one = is(await call('', 'GET', P + '/events?node=log'), 200).events
    assert.ok(one.length > 8 && one.every(e => e.node === 'log'))
})
await test('a full project takes no more nodes, but everything in it can still be changed', async() => {
    const H = 'full' + R, put = nodes => call(ann.key, 'PUT', `/factory/${H}/nodes`, {nodes}), node = i => ({id: 'n' + i, rev: 0, set: {kind: 'thing', name: 'N', says: 'x', in: 'world'}})
    is(await call(ann.key, 'POST', '/factory', {slug: H, name: 'Full', says: 'x'}), 201)
    for (let i = 0; i < 2990; i += 1495) is(await put(Array.from({length: 1495}, (_, k) => node(i + k))), 200) // and its 9: one is free
    is(await put([node('last')]), 200)
    // two agents that add a node at the same moment can take it over the limit. Made here by hand, with the admin's key
    const row = is(await admin('projects/select', {where: `slug == "${H}"`, select: 'id'}), 200), project_id = row[0]?.id ?? Object.values(row).find(x => x?.id).id
    is(await admin('graph_nodes/insert', {values: {project_id, node: 'over', rev: 1, data: JSON.stringify({kind: 'thing', name: 'O', says: 'x', in: 'world'})}}), 200)
    is(await admin('graph_links/insert', {values: {project_id, node: 'over', type: 'in', target: H + '/world'}}), 200)
    assert.equal(is(await call('', 'GET', '/factory/' + H), 200).nodes.length, 3001)
    is(await put([node('c')]), 400)
    is(await put([{id: 'n1', rev: 1, set: {says: 'changed'}}]), 200)
    is(await call(ann.key, 'POST', `/factory/${H}/nodes/n3/events`, {type: 'note', says: 'x'}), 200)
    is(await put([{id: 'n2', rev: 1, remove: true}]), 200)
    is(await call(ann.key, 'DELETE', '/factory/' + H), 200)
})
await test('a stopped agent is out at once, and so is somebody who was taken out of the project', async() => {
    is(await call(ann.key, 'DELETE', '/access-links/' + codex.id).then(r => r.status === 404 ? call(ann.key, 'POST', '/table/access_links/delete', {where: `id == "${codex.id}"`}) : r), 200)
    is(await ev(codex.key, 'log', {type: 'look'}), 401)
    is(await call(annPage, 'DELETE', `/projects/${G}/members/${ben.name}`), 200)
    is(await ev(bens.key, 'log', {type: 'note', says: 'x'}), 403)
})
await test('a project is deleted by its owner, with its pictures', async() => {
    const {url} = is(await call(annPage, 'POST', P + '/files', PNG, {'content-type': 'image/png'}), 201)
    is(await call(annPage, 'DELETE', P), 200)
    is(await call(annPage, 'GET', P), 404)
    await new Promise(r => setTimeout(r, 500))
    assert.equal((await fetch(url)).status, 404)
    is(await call(annPage, 'POST', '/factory', {slug: G, name: 'Again', says: 'x'}), 201)
    is(await call(annPage, 'DELETE', P), 200)
})
console.log(`factory: ${failed} failed`)
process.exit(failed ? 1 : 0)
