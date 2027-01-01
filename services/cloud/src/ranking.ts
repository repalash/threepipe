/**
 * The catalog's ranking (src/votes.ts reads and writes it): how good an asset looks, from votes between two of them, and how
 * useful it is, from its use (threepipe_asset_daily). Pure functions, no Worker API (test/ranking.test.mjs).
 *
 * Looks is a Bradley-Terry model: the chance that `a` is picked over `b` is σ(score a − score b). A score has two parts:
 *   what is known of the asset (its source, tags, triangles…): a weight per feature, learned from every vote
 *   its own: from the votes on it, pulled to 0 (OWN_PRIOR), so it moves as votes come in
 * so an asset nobody voted on is placed by what the votes say of the ones like it. A vote between two sets (setsOf) is one
 * between the average asset of each, so it moves every asset of both. Unlike Elo, the order of the votes
 * doesn't matter. Each kind has its own model, as votes are always between two of a kind. 0 is an average asset.
 */

/** A vote: `a` or `b` is better, both are `bad` (each loses to an average asset), or they can't be compared (`skip`, not used) */
export type Winner = 'a' | 'b' | 'bad' | 'skip'
export const WINNERS: readonly string[] = ['a', 'b', 'bad', 'skip']
export interface Vote {a: string, b: string, winner: Winner, who: string, origin?: string}
export interface Looks {score: number, /** how unsure the asset's own part is: 1 with no votes, towards 0 */ unsure: number, votes: number}

/** What a vote counts by who gave it: staff know the catalog, and anyone can send an anonymous one again */
export const VOTE_WEIGHT: Record<string, number> = {staff: 2, user: 1, anon: 0.25}

/** A pick in a game counts half: what is fun to play with is not all of how it looks */
const weightOf = (v: Vote) => (VOTE_WEIGHT[v.who] ?? VOTE_WEIGHT.anon) * (v.origin?.startsWith('game:') ? 0.5 : 1)
/** A vote between two sets of a kind, by name. It counts as one between two assets: more only makes one vote jump, not the order better */
export interface SetVote {a: string, b: string, winner: Winner, who: string}
/** The share of people the model says pick `a` over `b`, of two looks */
export const crowdOf = (a: number, b: number) => sigmoid(a - b)

/** An asset's features: what it shares with others. A source or a tag few assets have says nothing of the others */
export interface AssetFacts {key: string, source: string, tags: string[], triangles: number | null, size: number | null, video: boolean}
const TAG_MIN = 20
/** Assets a set has at least: a vote on it shows this many */
export const SET_MIN = 6

/** An asset's kit: its `kit:` tag, the first by name when it has a few */
const kitOf = (a: AssetFacts) => a.tags.filter(t => t.startsWith('kit:')).sort()[0] as string | undefined
/**
 * The sets of the assets of a kind, name → keys: what was made together, so looks alike. A kit (`kit:<name>`), or what a
 * source has outside its kits (`source:<name>`), each of SET_MIN assets or more; the rest is in no set.
 */
export function setsOf(assets: AssetFacts[]): Map<string, string[]> {
    const size = new Map<string, number>()
    for (const a of assets) { const kit = kitOf(a); if (kit) size.set(kit, (size.get(kit) ?? 0) + 1) }
    const sets = new Map<string, string[]>()
    for (const a of assets) {
        const kit = kitOf(a), name = kit && size.get(kit)! >= SET_MIN ? kit : 'source:' + a.source
        const keys = sets.get(name)
        if (keys) keys.push(a.key); else sets.set(name, [a.key])
    }
    for (const [name, keys] of sets) if (keys.length < SET_MIN) sets.delete(name)
    return sets
}
export function featuresOf(assets: AssetFacts[]): Map<string, number[]> {
    const names = (a: AssetFacts) => ['source:' + a.source, ...new Set(a.tags.map(t => 'tag:' + t)), ...a.video ? ['video'] : [],
        ...a.triangles ? ['triangles:' + Math.round(Math.log10(a.triangles) * 2)] : [], ...a.size ? ['size:' + Math.round(Math.log10(a.size))] : []]
    const uses = new Map<string, number>()
    for (const a of assets) for (const n of names(a)) uses.set(n, (uses.get(n) ?? 0) + 1)
    const ids = new Map<string, number>()
    for (const [n, count] of uses) if (count >= (/^(source|tag:kit):/.test(n) ? SET_MIN : TAG_MIN) && count < assets.length) ids.set(n, ids.size)
    return new Map(assets.map(a => [a.key, names(a).flatMap(n => ids.get(n) ?? [])]))
}

// how hard an asset's own part and a feature's weight are pulled to 0. A feature's more: an asset has many, and one vote moves them all
const OWN_PRIOR = 1.2, FEATURE_PRIOR = 3, STEPS = 200, RATE = 0.05
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))

/** Adam, the usual gradient ascent with a rate per value */
class Values {
    readonly v: Float64Array
    readonly g: Float64Array
    private readonly _m: Float64Array
    private readonly _s: Float64Array
    private readonly _prior: number
    constructor(n: number, prior: number) { this._prior = prior; this.v = new Float64Array(n); this.g = new Float64Array(n); this._m = new Float64Array(n); this._s = new Float64Array(n) }
    step(t: number) {
        for (let i = 0; i < this.v.length; i++) {
            const g = this.g[i] - this._prior * this.v[i]
            this._m[i] = 0.9 * this._m[i] + 0.1 * g
            this._s[i] = 0.99 * this._s[i] + 0.01 * g * g
            this.v[i] += RATE * (this._m[i] / (1 - 0.9 ** t)) / (Math.sqrt(this._s[i] / (1 - 0.99 ** t)) + 1e-8)
            this.g[i] = 0
        }
    }
}

/** The looks of every asset of `features` (one kind), from the votes between them and between their sets; votes on others are left out */
export function fitLooks(features: Map<string, number[]>, votes: Vote[], sets = new Map<string, string[]>(), setVotes: SetVote[] = []): Map<string, Looks> {
    const own = new Map<string, number>()
    const id = (k: string) => { let i = own.get(k); if (i === undefined) own.set(k, i = own.size); return i }
    // [asset, the other or -1 (an average one), 1 when the first won, weight]
    const games: [number, number, number, number][] = []
    for (const v of votes) {
        if (v.winner === 'skip' || v.a === v.b || !features.has(v.a) || !features.has(v.b)) continue
        const a = id(v.a), b = id(v.b), w = weightOf(v)
        if (v.winner === 'bad') games.push([a, -1, 0, w], [b, -1, 0, w]); else games.push([a, b, v.winner === 'a' ? 1 : 0, w])
    }
    // a set's features: how many of its assets have each, 0 to 1
    const shares = new Map<string, [number, number][]>()
    const shareOf = (name: string) => {
        let s = shares.get(name)
        if (!s) {
            const n = new Map<number, number>(), of = sets.get(name)!
            for (const k of of) for (const i of features.get(k) ?? []) n.set(i, (n.get(i) ?? 0) + 1 / of.length)
            shares.set(name, s = [...n])
        }
        return s
    }
    const setGames: [[number, number][], [number, number][], number, number][] = []
    for (const v of setVotes) {
        if (v.winner === 'skip' || v.a === v.b || !sets.has(v.a) || !sets.has(v.b)) continue
        const a = shareOf(v.a), b = shareOf(v.b), w = VOTE_WEIGHT[v.who] ?? VOTE_WEIGHT.anon
        if (v.winner === 'bad') setGames.push([a, [], 0, w], [b, [], 0, w]); else setGames.push([a, b, v.winner === 'a' ? 1 : 0, w])
    }
    const keys = [...own.keys()], feats = keys.map(k => features.get(k)!)
    let count = 0
    for (const f of features.values()) for (const i of f) if (i >= count) count = i + 1
    const u = new Values(keys.length, OWN_PRIOR), w = new Values(count, FEATURE_PRIOR), score = new Float64Array(keys.length)
    const known = (f: number[]) => { let s = 0; for (const i of f) s += w.v[i]; return s }
    const knownSet = (f: [number, number][]) => { let s = 0; for (const [i, share] of f) s += share * w.v[i]; return s }
    if (games.length || setGames.length) for (let t = 1; t <= STEPS; t++) {
        for (let i = 0; i < keys.length; i++) score[i] = u.v[i] + known(feats[i])
        // the gradient per asset, then its features' (each asset once, however many votes it has)
        for (const [a, b, won, weight] of games) {
            const e = weight * (won - sigmoid(score[a] - (b < 0 ? 0 : score[b])))
            u.g[a] += e
            if (b >= 0) u.g[b] -= e
        }
        for (let i = 0; i < keys.length; i++) for (const f of feats[i]) w.g[f] += u.g[i]
        for (const [a, b, won, weight] of setGames) {
            const e = weight * (won - sigmoid(knownSet(a) - knownSet(b)))
            for (const [i, share] of a) w.g[i] += e * share
            for (const [i, share] of b) w.g[i] -= e * share
        }
        u.step(t); w.step(t)
    }
    const info = new Float64Array(keys.length).fill(OWN_PRIOR), n = new Uint32Array(keys.length)
    for (let i = 0; i < keys.length; i++) score[i] = u.v[i] + known(feats[i])
    for (const [a, b, , weight] of games) {
        const p = sigmoid(score[a] - (b < 0 ? 0 : score[b])), h = weight * p * (1 - p)
        info[a] += h; n[a]++
        if (b >= 0) { info[b] += h; n[b]++ }
    }
    return new Map([...features].map(([k, f]) => {
        const i = own.get(k)
        return [k, i === undefined ? {score: known(f), unsure: 1, votes: 0} : {score: score[i], unsure: Math.sqrt(OWN_PRIOR / info[i]), votes: n[i]}]
    }))
}

/**
 * How often the model says the winner of votes it hasn't seen (one in ten, kept out): 0.5 is a coin's, 1 always.
 * undefined with too few votes to say.
 */
export function heldOutAccuracy(features: Map<string, number[]>, votes: Vote[], min = 50, sets?: Map<string, string[]>, setVotes?: SetVote[]): number | undefined {
    const played = votes.filter(v => (v.winner === 'a' || v.winner === 'b') && features.has(v.a) && features.has(v.b))
    const out = played.filter((_, i) => i % 10 === 0)
    if (out.length < min) return undefined
    const hidden = new Set(out)
    const looks = fitLooks(features, votes.filter(v => !hidden.has(v)), sets, setVotes)
    return out.filter(v => (looks.get(v.a)!.score > looks.get(v.b)!.score) === (v.winner === 'a')).length / out.length
}

/** An asset's use over the last months: visitors per event, link hits, and the sites that use it */
export interface Use {seen: number, live: number, downloads: number, copies: number, shares: number, likes: number, link_hits: number, script_hits: number, sites: number,
    plays: number, quits: number, play_seconds: number, again: number, not_again: number}
/** Players of a game before its own numbers count as much as the average game's */
const PLAYS_PRIOR = 10
/** Visitors who saw a card before its own rate counts as much as the average one */
const SEEN_PRIOR = 50

const SITES_MAX = 15
/**
 * How useful each asset is, 0 for an average one: how often who saw it then took it (opened it live, copied, shared or
 * downloaded it) against the average, so an old or well-placed asset has no head start, and on how many sites it is used
 * (each doubling counts the same; the hits of one busy site count little). A request says which site it is from, so it can be made up:
 * SITES_MAX of them is the most that counts.
 */
export function usefulness(use: Map<string, Use>): Map<string, number> {
    const taken = rates(use, x => x.downloads + x.copies + 0.5 * x.shares + 0.25 * x.live)
    const fun = enjoyment(use)
    return new Map([...use].map(([k, x]) => [k, taken.get(k)! + (fun.get(k) ?? 0) + 0.5 * Math.log2(1 + Math.min(x.sites, SITES_MAX)) + 0.1 * Math.log2(1 + x.link_hits + x.script_hits)]))
}
/**
 * How much the games are enjoyed, 0 for an average one: how long a player plays in a day (all of their plays: who
 * comes back for more enjoys it more), how few leave in the first minute, and how many would play again. The time as a log and one part of three: a short game is not a bad one. Assets nobody played: none.
 */
export function enjoyment(use: Map<string, Use>): Map<string, number> {
    const games = [...use].filter(([, x]) => x.plays + x.quits > 0)
    const sum = (f: (x: Use) => number) => games.reduce((s, [, x]) => s + f(x), 0)
    // a share or a mean, pulled to that of all games by PLAYS_PRIOR plays
    const near = (part: number, of: number, all: number) => (part + PLAYS_PRIOR * all) / (of + PLAYS_PRIOR)
    const plays = sum(x => x.plays) || 1, starts = sum(x => x.plays + x.quits) || 1, said = sum(x => x.again + x.not_again)
    const time = sum(x => x.play_seconds) / plays, left = sum(x => x.quits) / starts, again = said ? sum(x => x.again) / said : 0.5
    const limit = (x: number) => Math.max(-1, Math.min(1, x))
    return new Map(games.map(([k, x]) => [k, (time ? limit(Math.log(near(x.play_seconds, x.plays, time) / time)) : 0) * 0.5
        + limit(2 * (left - near(x.quits, x.plays + x.quits, left))) + limit(2 * (near(x.again, x.again + x.not_again, again) - again))]))
}

/** How much each asset is liked by who saw it, 0 for an average one */
export const liking = (use: Map<string, Use>) => rates(use, x => x.likes)

/** How often who saw an asset did something, against the average: a log, from -1.5 to 1.5 */
function rates(use: Map<string, Use>, did: (x: Use) => number): Map<string, number> {
    let seen = 0, total = 0
    for (const x of use.values()) { seen += x.seen; total += Math.min(did(x), x.seen) }
    const average = seen ? total / seen : 0
    return new Map([...use].map(([k, x]) => [k, !average ? 0
        : Math.max(-1.5, Math.min(1.5, Math.log((Math.min(did(x), x.seen) + SEEN_PRIOR * average) / (x.seen + SEEN_PRIOR) / average)))]))
}

/** What the list sorts by (order=best): looks (the votes, and half as much the likes) first, then use; to three places, so a night that changes nothing writes nothing */
export const rankOf = (looks: number, liked: number, useful: number) => round(looks + 0.5 * liked + 0.5 * useful)
export const round = (x: number) => Math.round(x * 1000) / 1000

/** What each doubling of the better ones of its set takes off an asset's rank, and of its source again */
const SPREAD = 0.2
/**
 * The ranks a list sorts by, from what each asset is worth (rankOf). The assets of a set are worth about the same, so a list by worth alone
 * would show hundreds of one kit in a row: the second best of a set gives way a little, the hundredth a lot, and the same in its
 * source. The order within a set stays. Of two worth the same, the newer comes first.
 */
export function spread(assets: {key: string, source: string, set?: string, created: string, worth: number}[]): Map<string, number> {
    const rank = new Map(assets.map(a => [a.key, a.worth]))
    for (const group of [(a: typeof assets[0]) => a.set ?? 'source:' + a.source, (a: typeof assets[0]) => a.source]) {
        const lists = Map.groupBy(assets, group)
        for (const list of lists.values()) {
            list.sort((a, b) => rank.get(b.key)! - rank.get(a.key)! || (a.created < b.created ? 1 : a.created > b.created ? -1 : a.key < b.key ? -1 : 1))
                .forEach((a, i) => rank.set(a.key, rank.get(a.key)! - SPREAD * Math.log2(1 + i)))
        }
    }
    return new Map([...rank].map(([k, r]) => [k, round(r)]))
}

/**
 * New ranks in the order a run that can't write them all writes them (in place): what is, or will be, highest in a list first. By the size of
 * the change instead, the end of each large set went first (`spread` takes the most off there) and its best kept their old ranks for
 * nights, above everything else.
 */
export const inOrderOfSight = <T extends {rank: number, old: number}>(ranks: T[]): T[] => ranks.sort((a, b) => Math.max(b.rank, b.old) - Math.max(a.rank, a.old))

/** An asset the front page may show large; looks and unsure (Looks) when it has votes of its own */
export interface Pick {key: string, source: string, looks?: number | null, unsure?: number | null}
/** Unsure at most this: about two staff votes, three of signed-in users or eleven anonymous ones, so nobody puts an asset there alone */
export const PICK_UNSURE = 0.8
/** The assets the picks rotate through */
const PICK_POOL = 40
/** And those of one source among them */
export const PICK_SOURCE = 8
/** FNV-1a with a last mix, 0 to 1: keys that differ in one letter are far apart */
function hash(s: string) {
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
    h = Math.imul(h ^ h >>> 15, 0x85ebca6b)
    h = Math.imul(h ^ h >>> 13, 0xc2b2ae35)
    return ((h ^ h >>> 16) >>> 0) / 2 ** 32
}
/**
 * The front page's large picks of a day (`2026-12-29`): `n` assets, no two of a source, the same all day. From the best looking by votes on the assets
 * themselves (what is known from an asset's source and tags alone puts a blank one first as easily), above an average one; while there are
 * fewer than PICK_POOL of these, `start` fills up, without those voted below average. All have their turn before one is back.
 */
export function picksOf(voted: Pick[], start: Pick[], day: string, n = 5): string[] {
    const sure = (p: Pick) => (p.unsure ?? 1) <= PICK_UNSURE, looks = (p: Pick) => p.looks ?? 0
    const pool = new Map<string, Pick>(), of = new Map<string, number>()
    for (const p of [...voted.filter(x => sure(x) && looks(x) > 0).sort((a, b) => looks(b) - looks(a) || (a.key < b.key ? -1 : 1)), ...start.filter(x => !sure(x) || looks(x) > 0)]) {
        const count = of.get(p.source) ?? 0
        if (pool.size >= PICK_POOL || pool.has(p.key) || count >= PICK_SOURCE) continue
        pool.set(p.key, p); of.set(p.source, count + 1)
    }
    // dealt into days once: each takes one of the `n` sources with the most left, which comes out even
    const days: Pick[][] = [], byHash = (a: string, b: string) => hash(a) - hash(b)
    const left = [...Map.groupBy(pool.values(), p => p.source).values()].map(list => list.sort((a, b) => byHash(a.key, b.key))).sort((a, b) => byHash(a[0].source, b[0].source))
    while (left.some(l => l.length)) days.push(left.filter(l => l.length).sort((a, b) => b.length - a.length).slice(0, n).map(l => l.pop()!))
    // the last days may be short: filled up from the others, those half the way round first
    days.forEach((next, at) => {
        for (let i = 0; i < days.length; i++) for (const p of days[(at + (days.length >> 1) + i) % days.length]) if (next.length < n && !next.some(x => x.source === p.source)) next.push(p)
    })
    return days.length ? days[Date.parse(day) / 86_400_000 % days.length].map(p => p.key).sort((a, b) => byHash(day + a, day + b)) : []
}
