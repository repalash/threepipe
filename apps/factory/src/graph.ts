import {api} from './cloud'

/** Who did it: the cloud's own word, from the key. A plain text came with an older list. */
export type By = string | {user: string, agent?: string, as?: string}
export interface Picture {url: string, w?: number, h?: number, name?: string, small?: string, date?: string, at?: number[], title?: string}
export interface Line {says: string, who: 'person' | 'agent', as?: string, why?: string, name?: string, by?: By, date?: string}
export interface Node {
    id: string, rev: number, kind: string, name: string, says: string
    [field: string]: any
}
export type State = 'holds' | 'none' | 'scratch' | 'not-ready' | 'final'
type Looks = Record<string, {people: Record<string, {count: number, last: number}>, agents: number}>
interface Answer {
    at: number, project: {slug: string, name: string, graph: 'public' | 'private', role: string | null}
    me: {user: string, person: boolean, first: number | null} | null, nodes: Node[], removed: string[], looks: Looks
}

/** The project that is open */
export let project: Answer['project'], me: Answer['me'], looks: Looks = Object.create(null)
export let N = new Map<string, Node>()
let kids = new Map<string, Node[]>(), users = new Map<string, Node[]>(), at = 0

export const top = () => N.get(project.slug)!
export const canWork = () => !!me && ['member', 'manager', 'owner'].includes(project?.role ?? '')
export const canManage = () => !!me && ['manager', 'owner'].includes(project?.role ?? '')

function index() {
    kids = new Map(); users = new Map()
    const add = (m: Map<string, Node[]>, k: string, n: Node) => m.get(k)?.push(n) ?? m.set(k, [n])
    for (const n of N.values()) {
        // what it was in is gone: it stands at the top, so that nobody loses it
        if (n.id !== project.slug) add(kids, N.has(n.in) ? n.in : project.slug, n)
        for (const u of n.uses ?? []) add(users, u, n)
    }
}
export async function load(slug: string) {
    const d = await api<Answer>(`/factory/${encodeURIComponent(slug)}`);
    ({project, me, at} = d)
    looks = Object.assign(Object.create(null), d.looks) // no prototype: a node may be called constructor
    N = new Map(d.nodes.map(n => [n.id, n]))
    index()
}
/** What others changed meanwhile. The nodes it touched. */
export async function refresh(): Promise<Set<string>> {
    const d = await api<Answer>(`/factory/${encodeURIComponent(project.slug)}?since=${at}`)
    const news = new Set([...d.nodes.filter(n => N.get(n.id)?.rev !== n.rev).map(n => n.id), ...d.removed.filter(id => N.has(id))])
    ;({project, me, at} = d)
    Object.assign(looks, d.looks)
    for (const n of d.nodes) N.set(n.id, n)
    for (const id of d.removed) N.delete(id)
    if (news.size) index()
    return news
}
/** Takes what a save answered */
function take(r: {nodes: Node[]}) {
    for (const n of r.nodes) N.set(n.id, n)
    index()
}
/** Saves fields of a node over the one that is shown: when somebody else changed it meanwhile, nothing is saved (a 409) */
export const save = async(n: Node, set: Record<string, unknown>) => take(await api(`/factory/${project.slug}/nodes`, 'PUT', {nodes: [{id: n.id, rev: n.rev, set}]}))
/** One thing that happens to a node, whatever its rev is by now */
export const happen = async(n: {id: string}, event: {type: string, [k: string]: unknown}) => take(await api(`/factory/${project.slug}/nodes/${n.id}/events`, 'POST', event))
export async function look(n: Node) {
    const {count, last} = await api<{count: number, last: number}>(`/factory/${project.slug}/nodes/${n.id}/events`, 'POST', {type: 'look'})
    ;(looks[n.id] ??= {people: {}, agents: 0}).people[me!.user] = {count, last}
    me!.first ??= last
}

// ---- what the graph says

export const parts = (n: Node) => kids.get(n.id) ?? []
export const usesOf = (n: Node): Node[] => (n.uses ?? []).map((u: string) => N.get(u)).filter(Boolean)
export const usedIn = (n: Node) => users.get(n.id) ?? []
/** Only holds others together: it has no look of its own to reach */
export const holds = (n: Node) => kids.has(n.id) && !n.now && !n.want
export const state = (n: Node): State => holds(n) ? 'holds' : n.state ?? (n.now ? 'scratch' : 'none')
export function path(n: Node) {
    const out: Node[] = []
    for (let x = N.get(n.in); x && !out.includes(x); x = N.get(x.in)) out.unshift(x)
    return out
}
/** Everything below a node: what is in it and what it uses, at any depth */
export function below(n: Node) {
    const seen = new Set<Node>(), todo = [n]
    for (let x; (x = todo.pop());) for (const k of [...parts(x), ...usesOf(x)]) if (!seen.has(k)) { seen.add(k); todo.push(k) }
    seen.delete(n)
    return seen
}
export function done(n: Node) {
    const all = [...below(n)].filter(k => !holds(k) && path(k).includes(n))
    return `${all.filter(k => state(k) !== 'none').length} of ${all.length}`
}
/** Who is responsible for it: named on it, or on what it is in */
export const leadOf = (n: Node): string | undefined => [n, ...path(n).reverse()].find(x => x.lead)?.lead
/** Changed by somebody else since this person looked at it, and since they first came to the project */
export function isNew(n: Node) {
    if (!me?.first || !project.role || !n.changed) return false
    const by = n.changed.by, mine = typeof by === 'object' && by.user === me.user && !by.agent
    return !mine && n.changed.at > Math.max(me.first, looks[n.id]?.people[me.user]?.last ?? 0)
}
