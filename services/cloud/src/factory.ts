import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {type CloudEnv, fileUrl, jsonBody, randomCode} from './env'
import {assertProjects, type CloudUser, hasSession, isPerson, isStaff, requireUser} from './auth'
import {createProject, type Role, WORKFLOWS} from './projects'
import {BRANCHES} from './factoryStart'
import {FACTORY_BODY_BYTES, FACTORY_DAILY_BYTES, FACTORY_LESSONS, FACTORY_LIST_MAX, FACTORY_NODE_BYTES, FACTORY_NODES_MAX, FACTORY_PICTURE_BYTES, LABEL_MAX, sizeText} from './limits'

/**
 * Threepipe factory (factory.threepipe.org, apps/factory): games and apps made by people and their agents together. A project
 * (src/projects.ts) with `graph` set is a graph of nodes: a node is one thing that can be made better by itself.
 *
 *   GET    /api/v1/factory                                   who asks, and the projects they may see
 *   POST   /api/v1/factory {slug, name, says, type?, graph?, answers?}   a new project, with its empty branches and the first questions
 *                                                          (src/factoryStart.ts). `answers`: what the person said, {look: '…', play: '…'}
 *   GET    /api/v1/factory/links?target=&type=               what leads to a target, in every project one may see
 *   GET    /api/v1/factory/<project>?since=                  the whole graph; `since` (an answer's `at`): only what changed after it
 *   PATCH  /api/v1/factory/<project> {name?, graph?}         manager, a person: its name, public or private
 *   DELETE /api/v1/factory/<project>                         the owner, a person
 *   PUT    /api/v1/factory/<project>/nodes {nodes, as?}      member: [{id, rev, set: {field: value, or null to take it out}} | {id, rev, remove: true}]
 *   GET    /api/v1/factory/<project>/nodes/<node>            one node with its versions, its history, its workflow and the tools that may help
 *   POST   /api/v1/factory/<project>/nodes/<node>/events     member: {type, as?, …}, see {@link event}
 *   GET    /api/v1/factory/<project>/events?node=&before=    what happened, newest first
 *   POST   /api/v1/factory/<project>/files                   member: a picture (the body), → {url}
 *
 * The only right checked is the role in the project ({@link open}): a reader looks, a member works on everything in it, a manager
 * also changes people and settings. An agent has the role of its person, without the last. Everything else is written down with
 * who did it ({@link Who}) and can be undone: an event keeps the whole node after each change.
 * A change is saved only over the `rev` it was made from; a 409 names the nodes that somebody else changed meanwhile.
 * A field this file does not know is kept as it is.
 */
type Data = Record<string, unknown>
/** `user`: whose key it was. `agent`: the access link's name, when it was an agent. `as`: what the agent calls itself. */
interface Who {user: string, agent?: string, as?: string}
interface Change {id: string, rev?: number, set?: Data, remove?: boolean, /** the whole node is replaced by `set` */ whole?: boolean}
interface Opened {id: string, slug: string, name: string, graph: 'public' | 'private', role: Role | 'owner' | null, user?: CloudUser, person: boolean}

const RANK = {reader: 1, member: 2, manager: 3, owner: 4}
const ID = /^[a-z0-9][a-z0-9-]{0,79}$/
const STATES = ['scratch', 'not-ready', 'final']
const LISTS = ['decided', 'refs', 'learned', 'notes']
const PICTURES: Record<string, string> = {'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif'}

const bad = (message: string) => new HTTPException(400, {message})
const text = (v: unknown, max = 5000) => typeof v === 'string' ? v.trim().slice(0, max) : ''
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : []
const isObject = (v: unknown): v is Data => !!v && typeof v === 'object' && !Array.isArray(v)

/** The user of a request, or none: public projects need no account. */
async function asker(c: Context<CloudEnv>): Promise<CloudUser | undefined> {
    if (!hasSession(c)) return
    const user = await requireUser(c)
    assertProjects(c, user)
    return user
}

/** The project in the URL (or `slug`) for someone with at least the role `need` (none: may see it). A private one does not exist for others. */
async function open(c: Context<CloudEnv>, need?: keyof typeof RANK, onlyPerson = false, slug = c.req.param('project')!): Promise<Opened> {
    const user = await asker(c)
    const p = await c.env.PRIMARY_DB.prepare(`SELECT p.id, p.slug, p.name, p.graph, CASE WHEN p.owner_id = ?2 THEN 'owner' WHEN ?3 THEN 'manager' ELSE m.role END AS role
            FROM projects p LEFT JOIN project_members m ON m.project_id = p.id AND m.user_id = ?2 WHERE p.slug = ?1 AND p.graph IS NOT NULL`)
        .bind(slug, user?.id ?? null, user && isStaff(user) ? 1 : 0).first<Omit<Opened, 'user' | 'person'>>()
    if (!p || !p.role && p.graph !== 'public') throw new HTTPException(404, {message: 'no such project'})
    if (need && !user) throw new HTTPException(401, {message: 'sign in, or send an access key (Authorization: Bearer <key>)'})
    if (need && (!p.role || RANK[p.role] < RANK[need])) throw new HTTPException(403, {message: `for a ${need} of ${p.slug}: ask one of its managers`})
    const person = !!user && isPerson(c, user)
    if (onlyPerson && !person) throw new HTTPException(403, {message: 'a person does this on the page, not an agent'})
    return {...p, user, person}
}

const who = (p: Opened, as: unknown): Who => ({user: p.user!.username, ...p.person ? {} : {agent: p.user!.linkName ?? 'agent', ...text(as) ? {as: text(as, LABEL_MAX)} : {}}})

/** The body of a change, up to FACTORY_BODY_BYTES */
async function body<T>(c: Context<CloudEnv>): Promise<Partial<T>> {
    const raw = await c.req.text()
    if (raw.length > FACTORY_BODY_BYTES) throw new HTTPException(413, {message: `at most ${sizeText(FACTORY_BODY_BYTES)} at once: send fewer nodes`})
    try {
        const v = JSON.parse(raw)
        if (isObject(v)) return v as Partial<T>
    } catch { /* below */ }
    throw bad('the body is a JSON object')
}

/** Rows as JSON texts for json_each, each below what D1 takes as one parameter (2 MB) */
function packs(rows: unknown[]): string[] {
    const out: string[][] = []
    let size = Infinity
    for (const r of rows.map(x => JSON.stringify(x))) {
        if (size + r.length > 600_000) { out.push([]); size = 0 } // characters: up to 3 bytes each
        out.at(-1)!.push(r)
        size += r.length
    }
    return out.map(p => `[${p.join(',')}]`)
}

/** What a node leads to, read from its data (graph_links) */
function links(slug: string, d: Data): {t: string, to: string}[] {
    const at = (v: unknown) => typeof v === 'string' && v ? v.includes('/') ? v : `${slug}/${v}` : undefined
    const plain = (v: unknown) => typeof v === 'string' && v ? v.slice(0, 1000) : undefined
    const all: [string, string | undefined][] = [['in', at(d.in)], ...list(d.uses).map(u => ['uses', at(u)] as [string, string | undefined]), ...list(d.next).map(u => ['next', at(u)] as [string, string | undefined]),
        ['family', plain(d.family)], ['lead', plain(d.lead)], ['model', isObject(d.now) ? plain(d.now.model) : undefined],
        ...isObject(d.now) ? list(d.now.with).map(t => ['with', typeof t === 'string' && t ? `${WORKFLOWS}/${t}` : undefined] as [string, string | undefined]) : []]
    return [...new Map(all.filter(([, to]) => to).map(([t, to]) => [t + ' ' + to, {t, to: to!}])).values()]
}

/**
 * Who did it and when, on what is new in a node: its state, its goal, who works on it, and each new line of a list. A `by` that is
 * already there as plain text stays: it came with the line from somewhere else (an import), and is shown as text, not as who did it here.
 * `back`: an earlier version of the node comes back, with who did what in it.
 */
function stamp(old: Data, d: Data, by: Who, date: string, back = false) {
    const mark = (x: unknown) => isObject(x) ? typeof x.by === 'string' ? x : {...x, by, date} : x
    if (d.state !== old.state && d.state !== undefined) d.moved = {by, date}
    d.changed = {by, at: Date.parse(date)}
    if (back) return
    for (const k of ['goal', 'claim']) if (d[k] && !same(d[k], old[k])) d[k] = mark(d[k])
    for (const k of LISTS) if (d[k] !== undefined) {
        const had = new Set(list(old[k]).map(x => JSON.stringify(x)))
        d[k] = list(d[k]).map(x => had.has(JSON.stringify(x)) ? x : mark(x))
    }
}

/** What is wrong with a node's data, or nothing */
function wrong(id: string, d: Data): string | undefined {
    if (!ID.test(id)) return `"${id}": an ID is up to 80 small letters, digits and dashes`
    if (!text(d.name) || !text(d.says) || !/^[a-z][a-z-]{0,39}$/.test(String(d.kind))) return `${id}: needs a name, says and a kind`
    if (d.state !== undefined && !STATES.includes(d.state as string)) return `${id}: state is ${STATES.join(', ')}`
    for (const k of [...LISTS, 'uses', 'next', 'want', 'steps', 'for']) if (d[k] !== undefined && !Array.isArray(d[k])) return `${id}: ${k} is a list`
    for (const k of ['goal', 'now', 'claim', 'places']) if (d[k] !== undefined && !isObject(d[k])) return `${id}: ${k} is an object`
    if (new TextEncoder().encode(JSON.stringify(d)).length > FACTORY_NODE_BYTES) return `${id}: at most ${FACTORY_NODE_BYTES / 1024} KB; a picture or a file goes to an address`
}

interface Row {node: string, rev: number, data: string}

/**
 * Saves changes of one project, all or none, and returns the nodes as they are then. `make` gets the nodes as they are (an
 * absent one is not in the map) and says what changes; it runs again when somebody else saved one of them meanwhile. Each
 * change is an event with what happened (`more`: fields of its own).
 */
async function save(c: Context<CloudEnv>, p: Pick<Opened, 'id' | 'slug'>, by: Who, ids: string[], make: (now: Map<string, Data & {rev: number}>) => Change[], more: Data = {}) {
    const db = c.env.PRIMARY_DB
    for (let go = 0; go < 8; go++) {
        const wanted = JSON.stringify(ids)
        const [rows, heads, tree] = await db.batch<Row & {up: string | null, v: number | null}>([
            db.prepare('SELECT node, rev, data FROM graph_nodes WHERE project_id = ? AND node IN (SELECT value FROM json_each(?))').bind(p.id, wanted),
            db.prepare('SELECT node, MAX(rev) AS rev, MAX(data ->> \'$.version.v\') AS v FROM graph_events WHERE project_id = ? AND node IN (SELECT value FROM json_each(?)) GROUP BY node').bind(p.id, wanted),
            db.prepare('SELECT node, data ->> \'$.in\' AS up FROM graph_nodes WHERE project_id = ?').bind(p.id),
        ])
        const now = new Map(rows.results.map(r => [r.node, {...JSON.parse(r.data) as Data, rev: r.rev}]))
        const head = new Map(heads.results.map(r => [r.node, r.rev])), made = new Map(heads.results.map(r => [r.node, r.v ?? 0])), up = new Map(tree.results.map(r => [r.node, r.up]))
        const changes = make(now)
        const late = changes.filter(x => x.rev !== undefined && x.rev !== (now.get(x.id)?.rev ?? 0)).map(x => x.id)
        if (late.length) return c.json({message: `changed by somebody else since you read it: ${late.join(', ')}. Read it again`, nodes: late}, 409)

        const at = Date.now(), date = new Date(at).toISOString()
        let moved = false // what is in what changes
        const events: unknown[] = [], nodes: unknown[] = [], lines: unknown[] = [], gone: string[] = [], out: Data[] = []
        for (const x of changes) {
            const old: Data = {...now.get(x.id)}
            delete old.rev
            const rev = (head.get(x.id) ?? 0) + 1
            if (x.remove) {
                if (!now.has(x.id)) throw new HTTPException(404, {message: `no node ${x.id}`})
                if (x.id === p.slug) throw bad('the project itself is not taken out like a node')
                moved = true
                gone.push(x.id)
                up.delete(x.id)
                events.push({n: x.id, r: rev, d: {type: 'removed', by, ...more, node: old}})
                continue
            }
            const d: Data = x.whole ? {...x.set} : {...old, ...x.set}
            for (const k of Object.keys(d)) if (d[k] === null || ['id', 'rev', 'changed'].includes(k)) delete d[k]
            // version numbers come from the history, never from a node that was changed, restored or made again: none is given twice. The first
            // `now` of a node is a version; a change of it by hand corrects the version in use
            const high = made.get(x.id) ?? 0, current = d.now as Data | undefined, first = isObject(current) && !old.now && !more.version && !(Number(current.v) <= high)
            if (!more.version) d.versions = first ? high + 1 : high || undefined
            if (isObject(current) && !more.version) d.now = {...current, v: first ? d.versions : current.v ?? (old.now as Data | undefined)?.v}
            const fields = [...new Set([...Object.keys(old), ...Object.keys(d)])].filter(k => k !== 'changed' && !same(old[k], d[k]))
            if (now.has(x.id) && !fields.length) { out.push({id: x.id, rev: rev - 1, ...old}); continue } // nothing new
            const not = wrong(x.id, d)
            if (not) throw bad(not)
            stamp(old, d, by, date, x.whole)
            moved ||= fields.includes('in')
            up.set(x.id, x.id === p.slug ? null : d.in as string ?? null)
            events.push({n: x.id, r: rev, d: {type: now.has(x.id) ? 'changed' : 'added', by, fields, ...first ? {version: d.now} : {}, ...more, node: d}})
            nodes.push({n: x.id, r: rev, d})
            for (const l of links(p.slug, d)) lines.push({n: x.id, ...l})
            out.push({id: x.id, rev, ...d})
        }
        // only who adds nodes is stopped: two at once may add one too many, and everything there can still be changed
        if (up.size > FACTORY_NODES_MAX && up.size > tree.results.length) throw bad(`at most ${FACTORY_NODES_MAX} nodes in a project`)
        for (const [id, parent] of up) {
            if (id === p.slug) continue
            if (!parent || !up.has(parent)) throw bad(`${id}: "in" has to be a node that is there${parent ? `, and ${parent} is not` : ''}`)
            let x: string | null | undefined = parent
            for (let steps = 0; x && x !== p.slug; x = up.get(x)) if (x === id || ++steps > 100) throw bad(`${id} is inside itself`)
        }
        if (!events.length) return c.json({at, nodes: out})
        const touched = packs([...nodes.map(n => (n as {n: string}).n), ...gone])
        try {
            await db.batch([
                // first: somebody saved the same rev meanwhile → UNIQUE fails, and nothing of the batch stays
                ...packs(events).map(j => db.prepare(`INSERT INTO graph_events (id, project_id, node, rev, at, data)
                    SELECT lower(hex(randomblob(16))), ?1, value ->> 'n', value ->> 'r', ?2, value -> 'd' FROM json_each(?3)`).bind(p.id, at, j)),
                // every change is kept whole, in the database that the whole cloud shares: too much in a day, with this one and all that are saved
                // at the same moment → the row without a project fails, and nothing of the batch stays
                db.prepare(`INSERT INTO graph_nodes (id, project_id, node, rev, data) SELECT '', NULL, '', 0, '{}'
                    WHERE (SELECT SUM(LENGTH(CAST(data AS BLOB))) FROM graph_events WHERE project_id = ? AND at > ?) > ?`).bind(p.id, at - 86_400_000, FACTORY_DAILY_BYTES),
                ...packs(nodes).map(j => db.prepare(`INSERT INTO graph_nodes (id, project_id, node, rev, data)
                    SELECT lower(hex(randomblob(16))), ?1, value ->> 'n', value ->> 'r', value -> 'd' FROM json_each(?2) WHERE true
                    ON CONFLICT (project_id, node) DO UPDATE SET rev = excluded.rev, data = excluded.data`).bind(p.id, j)),
                ...touched.map(j => db.prepare('DELETE FROM graph_links WHERE project_id = ? AND node IN (SELECT value FROM json_each(?))').bind(p.id, j)),
                ...packs(lines).map(j => db.prepare(`INSERT INTO graph_links (id, project_id, node, type, target)
                    SELECT lower(hex(randomblob(16))), ?1, value ->> 'n', value ->> 't', value ->> 'to' FROM json_each(?2)`).bind(p.id, j)),
                ...gone.length ? [db.prepare('DELETE FROM graph_nodes WHERE project_id = ? AND node IN (SELECT value FROM json_each(?))').bind(p.id, JSON.stringify(gone))] : [],
                // last: others moved nodes meanwhile, and the two together leave one that no longer leads to the project (in a loop, or in one that
                // was taken out) → the row without an ID fails, and nothing of the batch stays
                ...moved ? [db.prepare(`WITH RECURSIVE tree (at) AS (SELECT ?2 || '/' || ?2 UNION
                        SELECT ?2 || '/' || l.node FROM tree JOIN graph_links l ON l.target = tree.at AND l.type = 'in' AND l.project_id = ?1)
                    INSERT INTO graph_nodes (id, project_id, node, rev, data) SELECT NULL, ?1, '', 0, '{}'
                    WHERE (SELECT COUNT(*) FROM tree) <> (SELECT COUNT(*) FROM graph_nodes WHERE project_id = ?1)`).bind(p.id, p.slug)] : [],
            ])
            return c.json({at, nodes: out})
        } catch (e) {
            if (/NOT NULL constraint failed: graph_nodes\.project_id/.test(String(e))) throw new HTTPException(429, {message: `more than ${sizeText(FACTORY_DAILY_BYTES)} of changes in this project in 24 hours: try again tomorrow`})
            if (!/UNIQUE|NOT NULL constraint failed: graph_nodes\.id/.test(String(e))) throw e // else: look at it again as it is now
            await new Promise(r => setTimeout(r, 20 + Math.random() * 80 * (go + 1)))
        }
    }
    throw new HTTPException(503, {message: 'others keep changing the same node: try again'})
}

/**
 * What the project of the workflows has for a node, if the user may see it: its workflow (the one it names, else the one for its kind),
 * and the tools that may help with its kind. Tools are only named, never asked for: an agent uses what suits the node, or none.
 */
async function helpFor(c: Context<CloudEnv>, user: CloudUser | undefined, d: Data) {
    const {results} = await c.env.PRIMARY_DB.prepare(`SELECT n.node, n.rev, n.data FROM graph_nodes n JOIN projects p ON p.id = n.project_id
            WHERE p.slug = ?3 AND ${VISIBLE} AND n.data ->> '$.kind' IN ('way', 'tool') ORDER BY n.created, n.rowid`).bind(user?.id ?? null, user && isStaff(user) ? 1 : 0, WORKFLOWS).all<Row>()
    const all: (Data & {id: string})[] = results.map(nodeOf), fits = (x: Data) => list(x.for).includes(d.kind)
    return {all, way: all.find(x => x.kind === 'way' && (d.way ? x.id === d.way : fits(x))), tools: all.filter(x => x.kind === 'tool' && fits(x))}
}

/**
 * One thing that happened to a node. All but a look are saved over the node as it is at that moment, so an agent needs no `rev`.
 *
 *   version {says, picture?, model?, missing?, where?, with?, used?}  a new version; `used: false`: tried, and the old one stays; `with`: the tools
 *   use     {v}                                                version v is in use again
 *   state   {state}                                            scratch, not-ready, final
 *   note    {says}
 *   lesson  {says, tool?}                                      goes to the workflow of this node, or to a tool, for every project. Agents
 *                                                              follow these, so it takes a member of the project `workflows`
 *   restore {rev}                                              the whole node as it was after the change `rev`, also one taken out
 *   look    {}                                                 one look, of the person or of their agents
 */
async function event(c: Context<CloudEnv>) {
    const b = await body<Data>(c), p = await open(c, b.type === 'look' ? 'reader' : 'member'), id = c.req.param('node')!, db = c.env.PRIMARY_DB
    const by = who(p, b.as), says = text(b.says)
    const the = (now: Map<string, Data & {rev: number}>) => now.get(id) ?? (() => { throw new HTTPException(404, {message: `no node ${id} in ${p.slug}`}) })()
    const needs = () => { if (!says) throw bad(`${b.type}: needs says`) }
    const whole = (v: unknown, name: string) => Number.isInteger(v) ? v as number : (() => { throw bad(`${name} is a whole number`) })()
    const past = async(where: string, value: number) => (await db.prepare(`SELECT node, rev, data FROM graph_events WHERE project_id = ? AND node = ? AND ${where} ORDER BY rev DESC LIMIT 1`)
        .bind(p.id, id, value).first<Row>()) ?? (() => { throw new HTTPException(404, {message: `${id} has no such version`}) })()

    switch (b.type) {
    case 'look': {
        const row = await db.prepare(`INSERT INTO graph_looks (id, project_id, node, viewer, count, last)
                    SELECT ?1, ?2, ?3, ?4, 1, ?5 WHERE EXISTS (SELECT 1 FROM graph_nodes WHERE project_id = ?2 AND node = ?3)
                    ON CONFLICT (project_id, node, viewer) DO UPDATE SET count = count + 1, last = excluded.last RETURNING count, last`)
            .bind(crypto.randomUUID(), p.id, id, p.user!.id + (p.person ? '' : '/agent'), Date.now()).first()
        if (!row) throw new HTTPException(404, {message: `no node ${id} in ${p.slug}`})
        return c.json(row)
    }
    case 'version': {
        needs()
        const version: Data = {says, ...Object.fromEntries(['picture', 'model', 'missing', 'where', 'with', 'date'].filter(k => b[k] !== undefined).map(k => [k, b[k]]))}
        const more: Data = {}
        return save(c, p, by, [id], now => {
            const v = (the(now).versions as number ?? 0) + 1
            more.version = {v, ...version, ...b.used === false ? {used: false} : {}}
            return [{id, set: {versions: v, ...b.used === false ? {} : {now: {v, ...version}}}}]
        }, more)
    }
    case 'use': {
        const {version} = JSON.parse((await past('data ->> \'$.version.v\' = ?', whole(b.v, 'v'))).data) as {version: Data}
        delete version.used
        return save(c, p, by, [id], now => { the(now); return [{id, set: {now: version}}] })
    }
    case 'state':
        if (!STATES.includes(b.state as string)) throw bad(`state is ${STATES.join(', ')}`)
        return save(c, p, by, [id], now => { the(now); return [{id, set: {state: b.state}}] })
    case 'note':
        needs()
        return save(c, p, by, [id], now => [{id, set: {notes: [...list(the(now).notes), {says}]}}])
    case 'restore': {
        const old = JSON.parse((await past('rev = ?', whole(b.rev, 'rev'))).data).node
        return save(c, p, by, [id], () => [{id, set: old, whole: true}])
    }
    case 'lesson': {
        needs()
        const node = await db.prepare('SELECT node, rev, data FROM graph_nodes WHERE project_id = ? AND node = ?').bind(p.id, id).first<Row>()
        if (!node) throw new HTTPException(404, {message: `no node ${id} in ${p.slug}`})
        const help = await helpFor(c, p.user, JSON.parse(node.data)), way = b.tool ? help.all.find(x => x.kind === 'tool' && x.id === b.tool) : help.way, home = way && await open(c, 'member', false, WORKFLOWS)
        if (!way || !home) throw new HTTPException(404, {message: b.tool ? `no tool ${b.tool}` : 'there is no workflow for this kind of node yet'})
        return save(c, home, by, [way.id], now => [{id: way.id, set: {learned: [...list(now.get(way.id)?.learned), {says, from: `${p.slug}/${id}`}].slice(-FACTORY_LESSONS)}}])
    }
    default: throw bad('type is version, use, state, note, lesson, restore or look')
    }
}

/** An event without the node it kept */
const EVENT = 'e.node, e.rev, e.at, json_remove(e.data, \'$.node\') AS data'
const eventOf = (r: Row & {at: number}) => ({node: r.node, rev: r.rev, at: r.at, ...JSON.parse(r.data) as Data})
const nodeOf = (r: Row) => ({id: r.node, rev: r.rev, ...JSON.parse(r.data) as Data})
/** ?1: the user's ID or null, ?2: 1 for staff */
const VISIBLE = '(p.graph = \'public\' OR p.graph IS NOT NULL AND (p.owner_id = ?1 OR ?2 OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = ?1)))'
const fresh = {'cache-control': 'private, no-store'}

export function factoryRoutes(app: Hono<CloudEnv>) {
    app.get('/api/v1/factory', async(c) => {
        const user = await asker(c), db = c.env.PRIMARY_DB, me = [user?.id ?? null, user && isStaff(user) ? 1 : 0]
        const {results} = await db.prepare(`SELECT p.id, p.slug, p.name, p.graph, CASE WHEN p.owner_id = ?1 THEN 'owner' WHEN ?2 THEN 'manager' ELSE (SELECT role FROM project_members m WHERE m.project_id = p.id AND m.user_id = ?1) END AS role,
                    (SELECT data FROM graph_nodes n WHERE n.project_id = p.id AND n.node = p.slug) AS top,
                    (SELECT json_array(COUNT(*), SUM(data -> '$.now' IS NOT NULL), SUM(data ->> '$.state' = 'final'), MAX(data ->> '$.changed.at')) FROM graph_nodes n WHERE n.project_id = p.id) AS counts
                FROM projects p WHERE ${VISIBLE} ORDER BY p.created DESC LIMIT ${FACTORY_LIST_MAX}`).bind(...me).all<{id: string, slug: string, name: string, graph: string, role: string | null, top: string | null, counts: string}>()
        // the same kind of thing in more than one project
        const shared = await db.prepare(`WITH l AS (SELECT l.target, l.node, p.slug, n.data ->> '$.name' AS name FROM projects p JOIN graph_links l ON l.project_id = p.id AND l.type = 'family'
                    JOIN graph_nodes n ON n.project_id = p.id AND n.node = l.node WHERE p.id IN (SELECT value FROM json_each(?)))
                SELECT target, slug AS project, node, name FROM l WHERE target IN (SELECT target FROM l GROUP BY target HAVING COUNT(DISTINCT slug) > 1) ORDER BY target LIMIT 2000`)
            .bind(JSON.stringify(results.map(r => r.id))).all()
        return c.json({
            me: user ? {user: user.username, person: isPerson(c, user), ...isPerson(c, user) ? {} : {agent: user.linkName ?? 'agent'}} : null,
            projects: results.map(r => {
                const top = JSON.parse(r.top ?? '{}') as Data, [nodes, made, final, at] = JSON.parse(r.counts)
                const face = (top.goal as Data | undefined)?.picture ?? (top.now as Data | undefined)?.picture ?? null
                return {slug: r.slug, name: r.name, graph: r.graph, role: r.role, kind: top.kind, says: top.says, picture: face, nodes, made: made ?? 0, final: final ?? 0, at: Number(at) || null}
            }),
            shared: shared.results,
        }, 200, fresh)
    })

    app.post('/api/v1/factory', async(c) => {
        const user = await requireUser(c)
        assertProjects(c, user)
        const b = await jsonBody<{slug: string, name: string, says: string, type: string, graph: string, answers: Record<string, string>, as: string}>(c)
        const type = b.type ?? 'game', graph = b.graph ?? 'public'
        if (type !== 'game' && type !== 'app') throw bad('type is game or app')
        if (graph !== 'public' && graph !== 'private') throw bad('graph is public or private')
        if (!text(b.name) || !text(b.says)) throw bad('needs a name, and says: one sentence, what it is')
        // `links` is a route (below)
        if (!ID.test(b.slug ?? '') || b.slug === 'links' || BRANCHES[type].some(x => x.id === b.slug)) throw bad('slug: small letters, digits and dashes; not links, and no name of a branch')
        const answers = isObject(b.answers) ? b.answers as Data : {}, said = (id: string) => Object.hasOwn(answers, id) ? text(answers[id]) : ''
        const open_ = BRANCHES[type].filter(x => x.question).map(x => x.id), other = Object.keys(answers).filter(k => !open_.includes(k))
        if (other.length) throw bad(`answers are for ${open_.join(', ')}, not for ${other.join(', ')}`)
        const made = await createProject(c, user, b, graph)
        try {
            const nodes = [{id: made.slug, set: {kind: type, name: made.name, says: text(b.says)}}, ...BRANCHES[type].map(({id, question, ...set}) => ({id, set: {...set, in: made.slug,
                ...!question ? {} : said(id) ? {decided: [{says: said(id), who: 'person', name: user.username, why: question}]} : {ask: question}}}))]
            await save(c, made, who({user, person: isPerson(c, user)} as Opened, b.as), nodes.map(n => n.id), () => nodes)
            // its pictures (POST …/files) are in a folder of the owner's, which nobody else can write to
            await c.env.PRIMARY_DB.prepare('INSERT INTO scopes (id, scope, owner_id) VALUES (?, ?, ?)').bind(crypto.randomUUID(), folder(made), user.id).run()
        } catch (e) {
            await c.env.PRIMARY_DB.batch(wipe(c, made.id))
            throw e
        }
        return c.json({slug: made.slug, name: made.name, graph, role: 'owner'}, 201)
    })

    app.get('/api/v1/factory/links', async(c) => {
        const user = await asker(c), target = c.req.query('target'), type = c.req.query('type')
        if (!target) throw bad('target: <project>/<node>, or with type family, model or lead what it names')
        const {results} = await c.env.PRIMARY_DB.prepare(`SELECT p.slug AS project, p.name AS project_name, l.node, n.data ->> '$.name' AS name, l.type FROM graph_links l JOIN projects p ON p.id = l.project_id
                    JOIN graph_nodes n ON n.project_id = l.project_id AND n.node = l.node
                WHERE l.target = ?3 AND (?4 IS NULL OR l.type = ?4) AND ${VISIBLE} ORDER BY p.slug, l.node LIMIT ${FACTORY_LIST_MAX}`)
            .bind(user?.id ?? null, user && isStaff(user) ? 1 : 0, target, type ?? null).all()
        return c.json({links: results}, 200, fresh)
    })

    app.get('/api/v1/factory/:project', async(c) => {
        const p = await open(c), db = c.env.PRIMARY_DB
        // ten seconds back: a change that began before this answer and was saved after it is in the next one
        const at = Date.now(), since = Number(c.req.query('since') || 0), from = since ? since - 10_000 : 0
        const [nodes, gone, looks, mine] = await db.batch<Row & {viewer: string, username: string | null, count: number, last: number, first: number | null}>([
            db.prepare('SELECT node, rev, data FROM graph_nodes WHERE project_id = ?1 AND (?2 = 0 OR data ->> \'$.changed.at\' > ?2) ORDER BY created, rowid').bind(p.id, from),
            db.prepare(`SELECT DISTINCT e.node FROM graph_events e WHERE e.project_id = ?1 AND ?2 > 0 AND e.at > ?2 AND e.data ->> '$.type' = 'removed'
                AND NOT EXISTS (SELECT 1 FROM graph_nodes n WHERE n.project_id = ?1 AND n.node = e.node)`).bind(p.id, from),
            // who looked is for the people of the project. All of a node, when anyone looked at it since
            db.prepare(`SELECT l.node, l.viewer, u.username, l.count, l.last FROM graph_looks l LEFT JOIN users u ON u.id = l.viewer
                WHERE l.project_id = ?1 AND ?3 AND l.node IN (SELECT node FROM graph_looks WHERE project_id = ?1 AND last > ?2)`).bind(p.id, from, p.role ? 1 : 0),
            // when this person came first: what changed before is not news to them
            db.prepare('SELECT unixepoch(MIN(created)) * 1000 AS first FROM graph_looks WHERE project_id = ? AND viewer = ?').bind(p.id, p.user?.id ?? ''),
        ])
        // no prototype: a node may be called constructor
        const dict = <T>(): Record<string, T> => Object.create(null), seen = dict<{people: Record<string, {count: number, last: number}>, agents: number}>()
        for (const l of looks.results) {
            const s = seen[l.node] ??= {people: dict(), agents: 0}
            if (l.viewer.endsWith('/agent')) s.agents += l.count
            else if (l.username) s.people[l.username] = {count: l.count, last: l.last}
        }
        return c.json({at, project: {slug: p.slug, name: p.name, graph: p.graph, role: p.role}, me: p.user ? {user: p.user.username, person: p.person, first: mine.results[0]?.first ?? null} : null,
            nodes: nodes.results.map(nodeOf), removed: gone.results.map(r => r.node), looks: seen}, 200, fresh)
    })

    app.patch('/api/v1/factory/:project', async(c) => {
        const p = await open(c, 'manager', true), b = await jsonBody<{name: string, graph: string}>(c)
        if (b.graph !== undefined && b.graph !== 'public' && b.graph !== 'private') throw bad('graph is public or private')
        const name = text(b.name, LABEL_MAX) || p.name, graph = b.graph ?? p.graph
        await c.env.PRIMARY_DB.prepare('UPDATE projects SET name = ?, graph = ? WHERE id = ?').bind(name, graph, p.id).run()
        return c.json({slug: p.slug, name, graph, role: p.role})
    })

    app.delete('/api/v1/factory/:project', async(c) => {
        const p = await open(c, 'owner', true)
        await c.env.PRIMARY_DB.batch(wipe(c, p.id))
        c.executionCtx.waitUntil((async() => {
            for (;;) {
                const files = await c.env.CLOUD_BUCKET.list({prefix: folder(p) + '/', limit: 1000})
                if (files.objects.length) await c.env.CLOUD_BUCKET.delete(files.objects.map(o => o.key))
                if (!files.truncated) return
            }
        })())
        return c.json({deleted: p.slug})
    })

    app.put('/api/v1/factory/:project/nodes', async(c) => {
        const p = await open(c, 'member'), b = await body<{nodes: Change[], as: string}>(c), changes = list(b.nodes) as Change[]
        if (!changes.length || changes.length > FACTORY_NODES_MAX) throw bad('nodes: [{id, rev, set: {…}}, {id, rev, remove: true}]')
        for (const x of changes) {
            if (!isObject(x) || typeof x.id !== 'string' || !ID.test(x.id)) throw bad(`${JSON.stringify((x as Change | null)?.id)}: an ID is up to 80 small letters, digits and dashes`)
            if (!Number.isInteger(x.rev) || !x.remove && !isObject(x.set)) throw bad(`${x.id}: needs the rev you read (0: a new node), and set or remove`)
        }
        if (new Set(changes.map(x => x.id)).size !== changes.length) throw bad('a node twice in one request')
        return save(c, p, who(p, b.as), changes.map(x => x.id), () => changes.map(({id, rev, set, remove}) => ({id, rev, set, remove})))
    })

    app.get('/api/v1/factory/:project/nodes/:node', async(c) => {
        const p = await open(c), id = c.req.param('node'), db = c.env.PRIMARY_DB
        const [nodes, history, versions, used] = await db.batch<Row & {at: number}>([
            db.prepare('SELECT node, rev, data FROM graph_nodes WHERE project_id = ? AND node = ?').bind(p.id, id),
            db.prepare(`SELECT ${EVENT} FROM graph_events e WHERE e.project_id = ? AND e.node = ? ORDER BY e.rev DESC LIMIT ${FACTORY_LIST_MAX}`).bind(p.id, id),
            db.prepare(`SELECT ${EVENT} FROM graph_events e WHERE e.project_id = ? AND e.node = ? AND e.data -> '$.version' IS NOT NULL ORDER BY e.rev DESC LIMIT ${FACTORY_LIST_MAX}`).bind(p.id, id),
            db.prepare('SELECT node FROM graph_links WHERE target = ? AND type = \'uses\' AND project_id = ? ORDER BY node').bind(`${p.slug}/${id}`, p.id),
        ])
        if (!nodes.results.length) throw new HTTPException(404, {message: `no node ${id} in ${p.slug}`})
        const node = nodeOf(nodes.results[0]), {way, tools} = await helpFor(c, p.user, node)
        return c.json({node, versions: versions.results.map(eventOf).map(e => ({...(e as Data).version as Data, by: ((e as Data).version as Data).by ?? (e as Data).by, at: e.at})),
            history: history.results.map(eventOf), used_in: used.results.map(r => r.node), way: way ?? null, tools}, 200, fresh)
    })

    app.post('/api/v1/factory/:project/nodes/:node/events', event)

    app.get('/api/v1/factory/:project/events', async(c) => {
        const p = await open(c), [at, id] = (c.req.query('before') || '').split('.')
        const {results} = await c.env.PRIMARY_DB.prepare(`SELECT e.id, ${EVENT}, n.data ->> '$.name' AS name FROM graph_events e LEFT JOIN graph_nodes n ON n.project_id = e.project_id AND n.node = e.node
                WHERE e.project_id = ?1 AND (?2 IS NULL OR e.node = ?2) AND (?3 = 0 OR e.at < ?3 OR e.at = ?3 AND e.id < ?4) ORDER BY e.at DESC, e.id DESC LIMIT ${FACTORY_LIST_MAX}`)
            .bind(p.id, c.req.query('node') ?? null, Number(at) || 0, id ?? '').all<Row & {at: number, id: string, name: string | null}>()
        const last = results.at(-1)
        return c.json({events: results.map(r => ({...eventOf(r), name: r.name})), next: results.length === FACTORY_LIST_MAX && last ? `${last.at}.${last.id}` : null}, 200, fresh)
    })

    app.post('/api/v1/factory/:project/files', async(c) => {
        const p = await open(c, 'member'), type = (c.req.header('content-type') || '').split(';')[0].trim().toLowerCase()
        if (!Object.hasOwn(PICTURES, type)) throw bad(`a picture: ${Object.values(PICTURES).join(', ')}. Anything else goes to /api/v1/uploads or the drive`)
        if (Number(c.req.header('content-length') || 0) > FACTORY_PICTURE_BYTES) throw new HTTPException(413, {message: `at most ${sizeText(FACTORY_PICTURE_BYTES)}`})
        const bytes = await c.req.arrayBuffer()
        if (!bytes.byteLength || bytes.byteLength > FACTORY_PICTURE_BYTES) throw new HTTPException(413, {message: `a picture up to ${sizeText(FACTORY_PICTURE_BYTES)}`})
        // a name that nobody can guess: the only protection a picture of a private project has
        const key = `${folder(p)}/${randomCode(12)}.${PICTURES[type]}`
        await c.env.CLOUD_BUCKET.put(key, bytes, {httpMetadata: {contentType: type}, customMetadata: {owner: p.user!.id, ...p.person ? {} : {via: p.user!.linkName ?? 'agent'}}})
        return c.json({url: fileUrl(c, key)}, 201)
    })
}

/** Where the pictures of a project are on the files host */
const folder = (p: {id: string}) => `p/factory-${p.id.replaceAll('-', '').slice(0, 16)}`

/** Takes a project out. One that has reports stays for them, without its graph. */
const wipe = (c: Context<CloudEnv>, id: string) => [
    ...['graph_nodes', 'graph_links', 'graph_events', 'graph_looks'].map(t => `DELETE FROM ${t} WHERE project_id = ?`),
    'UPDATE projects SET graph = NULL WHERE id = ?',
    'DELETE FROM project_members WHERE project_id = ?1 AND NOT EXISTS (SELECT 1 FROM reports WHERE project_id = ?1)',
    'DELETE FROM projects WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM reports WHERE project_id = ?1)',
].map(q => c.env.PRIMARY_DB.prepare(q).bind(id))
