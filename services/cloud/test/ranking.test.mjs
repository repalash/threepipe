import {test} from 'node:test'
import assert from 'node:assert/strict'
import {crowdOf, enjoyment, featuresOf, fitLooks, heldOutAccuracy, inOrderOfSight, liking, picksOf, rankOf, setsOf, spread, usefulness} from '../src/ranking.ts'

// the same numbers on every run
const random = seed => () => { seed = seed * 1664525 + 1013904223 >>> 0; return seed / 2 ** 32 }
/** Assets whose true quality is part their source's, part their own, and votes that follow it */
function world(n, votes, seed = 1) {
    const r = random(seed), normal = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r())
    const sources = Array.from({length: 8}, () => normal() * 1.2)
    const assets = Array.from({length: n}, (_, i) => ({key: `s${i % 8}/${i}`, source: `s${i % 8}`, tags: [], triangles: null, size: null, video: false}))
    const quality = new Map(assets.map((a, i) => [a.key, sources[i % 8] + normal()]))
    const list = Array.from({length: votes}, () => {
        const a = assets[Math.floor(r() * n)].key, b = assets[Math.floor(r() * n)].key
        return {a, b, winner: r() < 1 / (1 + Math.exp(quality.get(b) - quality.get(a))) ? 'a' : 'b', who: 'user'}
    }).filter(v => v.a !== v.b)
    return {features: featuresOf(assets), votes: list, quality, sources}
}
const rankCorrelation = (x, y) => {
    const ranks = m => new Map([...m].sort((p, q) => p[1] - q[1]).map(([k], i) => [k, i])), a = ranks(x), b = ranks(y), mean = (a.size - 1) / 2
    let ab = 0, aa = 0
    for (const [k, v] of a) { ab += (v - mean) * (b.get(k) - mean); aa += (v - mean) ** 2 }
    return ab / aa
}
const scores = looks => new Map([...looks].map(([k, l]) => [k, l.score]))

test('fitLooks: finds the order from noisy votes, and more votes find it better', () => {
    const few = world(800, 800), many = world(800, 12000)
    const f = rankCorrelation(scores(fitLooks(few.features, few.votes)), few.quality), m = rankCorrelation(scores(fitLooks(many.features, many.votes)), many.quality)
    assert.ok(f > 0.6, `two votes an asset: ${f}`)
    assert.ok(m > 0.9 && m > f, `thirty votes an asset: ${m}`)
})

test('fitLooks: the order of the votes does not matter; no votes, all average', () => {
    const {features, votes} = world(200, 600)
    const x = fitLooks(features, votes), y = fitLooks(features, [...votes].reverse())
    for (const [k, l] of x) assert.ok(Math.abs(l.score - y.get(k).score) < 1e-6)
    for (const l of fitLooks(features, []).values()) assert.deepEqual(l, {score: 0, unsure: 1, votes: 0})
})

test('fitLooks: an asset without votes is placed by the ones like it, and is the less sure', () => {
    const assets = Array.from({length: 80}, (_, i) => ({key: `${i % 2 ? 'good' : 'poor'}/${i}`, source: i % 2 ? 'good' : 'poor', tags: [], triangles: null, size: null, video: false}))
    const votes = Array.from({length: 30}, (_, i) => ({a: `good/${2 * i + 1}`, b: `poor/${2 * i}`, winner: 'a', who: 'user'}))
    const looks = fitLooks(featuresOf(assets), votes)
    assert.ok(looks.get('good/79').score > 0.5 && looks.get('poor/78').score < -0.5)
    assert.equal(looks.get('good/79').votes, 0)
    assert.ok(looks.get('good/1').unsure < looks.get('good/79').unsure)
})

test('fitLooks: both bad lowers both; skip and unknown assets are left out; staff count more', () => {
    const features = new Map([['a/1', []], ['a/2', []], ['a/3', []]])
    const bad = fitLooks(features, [{a: 'a/1', b: 'a/2', winner: 'bad', who: 'user'}])
    assert.ok(bad.get('a/1').score < 0 && bad.get('a/2').score < 0 && bad.get('a/3').score === 0)
    const none = fitLooks(features, [{a: 'a/1', b: 'a/2', winner: 'skip', who: 'user'}, {a: 'a/1', b: 'gone/1', winner: 'b', who: 'user'}])
    assert.deepEqual(none.get('a/1'), {score: 0, unsure: 1, votes: 0})
    const both = fitLooks(features, [{a: 'a/1', b: 'a/2', winner: 'a', who: 'staff'}, ...Array(3).fill({a: 'a/1', b: 'a/2', winner: 'b', who: 'anon'})])
    assert.ok(both.get('a/1').score > both.get('a/2').score)
})

test('featuresOf: only what enough assets share, and not all of them', () => {
    const assets = Array.from({length: 60}, (_, i) => ({key: `s/${i}`, source: 's', tags: i < 30 ? ['wood'] : i < 33 ? ['rare'] : [], triangles: null, size: null, video: false}))
    const f = featuresOf(assets)
    assert.equal(f.get('s/0').length, 1)
    assert.deepEqual(f.get('s/31'), [])
})

test('heldOutAccuracy: better than a coin on votes that follow something, unknown with few', () => {
    const {features, votes} = world(300, 4000)
    const x = heldOutAccuracy(features, votes)
    assert.ok(x > 0.65 && x < 0.95, String(x))
    assert.equal(heldOutAccuracy(features, votes.slice(0, 100)), undefined)
})

test('usefulness: rates, not totals; sites, not hits', () => {
    const none = {seen: 0, live: 0, downloads: 0, copies: 0, shares: 0, likes: 0, link_hits: 0, script_hits: 0, sites: 0, plays: 0, quits: 0, play_seconds: 0, again: 0, not_again: 0}
    const u = usefulness(new Map([['old', {...none, seen: 10000, downloads: 300}], ['good', {...none, seen: 400, downloads: 60}], ['lucky', {...none, seen: 3, downloads: 2}],
        ['busy', {...none, link_hits: 100000, sites: 1}], ['many', {...none, link_hits: 200, sites: 30}]]))
    assert.ok(u.get('good') > u.get('old'), 'a better rate beats more downloads')
    assert.ok(u.get('good') > u.get('lucky'), 'two of three visitors is luck')
    assert.ok(u.get('many') > u.get('busy'), 'thirty sites beat one busy one')
    assert.deepEqual([...usefulness(new Map([['x', none]])).values()], [0])
    const g = enjoyment(new Map([['short', {...none, plays: 200, quits: 20, play_seconds: 200 * 120, again: 90, not_again: 10}], ['long', {...none, plays: 200, quits: 150, play_seconds: 200 * 900, again: 10, not_again: 90}],
        ['once', {...none, plays: 1, play_seconds: 3600, again: 1}], ['chair', none]]))
    assert.ok(g.get('short') > g.get('long'), 'a short game people stay in and would play again beats a long one they leave')
    assert.ok(g.get('short') > g.get('once'), 'one long play says little')
    assert.equal(g.has('chair'), false)
    assert.equal(crowdOf(1, 1), 0.5)
    const l = liking(new Map([['many', {...none, seen: 5000, likes: 100}], ['loved', {...none, seen: 300, likes: 60}], ['new', {...none, seen: 1, likes: 1}]]))
    assert.ok(l.get('loved') > l.get('many') && l.get('loved') > l.get('new'), 'a better rate beats more likes, and one of one')
    assert.equal(rankOf(1.23456, 0.2, 0.5), 1.585)
})

test('setsOf: a kit of six or more, else what the source has outside its kits; fewer is no set', () => {
    const of = (source, n, ...tags) => Array.from({length: n}, (_, i) => ({key: `${source}/${tags[0] ?? 'x'}-${i}`, source, tags, triangles: null, size: null, video: false}))
    const sets = setsOf([...of('kenney', 9, 'kit:city', 'low-poly'), ...of('kenney', 5, 'kit:tiny'), ...of('kenney', 2), ...of('poly-haven', 8), ...of('one', 1)])
    assert.deepEqual([...sets].map(([k, v]) => [k, v.length]), [['kit:city', 9], ['source:kenney', 7], ['source:poly-haven', 8]])
})

test('fitLooks: a few votes between sets order the sets, and their assets with them', () => {
    const r = random(7), normal = () => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r())
    // 60 kits of 3 sources: what a kit is worth is its own more than its source's
    const kits = Array.from({length: 60}, (_, i) => ({name: `kit:k${i}`, source: `s${i % 3}`, worth: normal() * 1.5}))
    const assets = kits.flatMap(k => Array.from({length: 20}, (_, i) => ({key: `${k.source}/${k.name}-${i}`, source: k.source, tags: [k.name], triangles: null, size: null, video: false})))
    const features = featuresOf(assets), sets = setsOf(assets), truth = new Map(kits.map(k => [k.name, k.worth]))
    const setVotes = Array.from({length: 300}, () => {
        const a = kits[Math.floor(r() * 60)], b = kits[Math.floor(r() * 60)]
        return {a: a.name, b: b.name, winner: r() < 1 / (1 + Math.exp(b.worth - a.worth)) ? 'a' : 'b', who: 'staff'}
    })
    const looks = fitLooks(features, [], sets, setVotes)
    const found = new Map([...sets].map(([k, keys]) => [k, keys.reduce((s, x) => s + looks.get(x).score, 0) / keys.length]))
    const c = rankCorrelation(found, truth)
    assert.ok(c > 0.75, `ten votes a set: ${c}`)
    // both bad: below a set nobody voted on
    const bad = fitLooks(features, [], sets, [{a: 'kit:k0', b: 'kit:k1', winner: 'bad', who: 'staff'}])
    assert.ok(bad.get('s0/kit:k0-3').score < -0.1 && bad.get('s0/kit:k0-3').score < bad.get('s2/kit:k5-3').score)
    // a vote on a set that is not there any more, and a skip, change nothing
    assert.equal(fitLooks(features, [], sets, [{a: 'kit:gone', b: 'kit:k1', winner: 'a', who: 'staff'}, {a: 'kit:k0', b: 'kit:k1', winner: 'skip', who: 'staff'}]).get('s0/kit:k0-3').score, 0)
})

test('spread: a list by rank mixes the sets, a better set still shows more, and the order in a set stays', () => {
    const of = (set, source, n, worth) => Array.from({length: n}, (_, i) => ({key: `${source}/${set}-${i}`, source, set, created: `2026-01-${10 + i % 20}`, worth: worth - i / 1000}))
    const best = [...spread([...of('kit:good', 'a', 300, 1), ...of('kit:fine', 'b', 300, 0.3), ...of('kit:weak', 'c', 300, -1)])].sort((x, y) => y[1] - x[1]).map(([k]) => k)
    const top = best.slice(0, 48), n = set => top.filter(k => k.includes(set)).length
    assert.ok(best[0] === 'a/kit:good-0' && n('good') > n('fine') && n('fine') > 3 && n('good') < 45, `${n('good')} ${n('fine')} ${n('weak')}`)
    for (const set of ['good', 'fine', 'weak']) assert.deepEqual(best.filter(k => k.includes(set)).map(k => +k.split('-').pop()), Array.from({length: 300}, (_, i) => i))
    // nothing voted on: each set's newest first, no kit twice before every source came up
    const none = [...spread([...of('kit:x', 'a', 20, 0), ...of('kit:y', 'a', 20, 0), ...of('kit:z', 'b', 20, 0)].map(a => ({...a, worth: 0})))].sort((x, y) => y[1] - x[1]).map(([k]) => k)
    assert.deepEqual(none.slice(0, 2).map(k => k[0]).sort(), ['a', 'b'])
    assert.ok(none[0].endsWith('-19'))
})

const DAYS = Array.from({length: 365}, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))
const some = (source, n, more = {}) => Array.from({length: n}, (_, i) => ({key: `${source}/${i}`, source, ...more}))

test('picksOf: five a day of different sources, the same all day, others the next, and every one gets its turn', () => {
    const start = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].flatMap(s => some(s, 5)), seen = new Set()
    const days = DAYS.map(d => picksOf([], start, d))
    days.forEach((picks, i) => {
        assert.equal(new Set(picks.map(k => k.split('/')[0])).size, 5)
        assert.deepEqual(picks, picksOf([], [...start].reverse(), DAYS[i]), 'whatever order the rows come in')
        if (i) assert.ok(!picks.some(k => days[i - 1].includes(k)), 'none of the day before')
        picks.forEach(k => seen.add(k))
    })
    assert.equal(seen.size, start.length)
})

test('picksOf: votes on the asset itself decide, and a start asset voted down is gone', () => {
    const sources = ['a', 'b', 'c', 'd', 'e', 'f'], start = sources.flatMap(s => some('start-' + s, 1))
    const all = (voted, from) => new Set(DAYS.flatMap(d => picksOf(voted, from, d)))
    // enough good ones with votes: the start is not needed
    const voted = sources.flatMap(s => some(s, 8, {looks: 1, unsure: 0.5}))
    assert.ok([...all(voted, start)].every(k => !k.startsWith('start-')))
    // too few votes, or below average: not picked
    assert.deepEqual([...all([...some('a', 1, {looks: 3, unsure: 0.97}), ...some('b', 1, {looks: -1, unsure: 0.5})], start)].filter(k => !k.startsWith('start-')), [])
    assert.ok(!all([], [...start, {key: 'x/bad', source: 'x', looks: -1, unsure: 0.5}]).has('x/bad'))
    assert.ok(all([], [...start, {key: 'x/one', source: 'x', looks: -1, unsure: 0.97}]).has('x/one'), 'one anonymous vote does not take it out')
    // a source with hundreds of good ones leaves room for the others
    assert.equal(picksOf(some('a', 300, {looks: 2, unsure: 0.5}), start, DAYS[0]).length, 5)
    assert.deepEqual(picksOf([], [], DAYS[0]), [])
})

test('inOrderOfSight: a run that writes a part of the ranks puts the top of the list right first', () => {
    // a set of hundreds that all had a high rank, before `spread`, and a few others below it
    const trees = Array.from({length: 500}, (_, i) => ({key: `trees/${i}`, source: 'trees', created: '2026-01-01', worth: 1.9 - i / 1000}))
    const others = Array.from({length: 40}, (_, i) => ({key: `s${i}/a`, source: `s${i}`, created: '2026-01-01', worth: 1 - i / 100}))
    const all = [...trees, ...others], next = spread(all), live = new Map(all.map(a => [a.key, a.worth]))
    const top = () => [...live].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k]) => k)
    // each run writes 100 of them
    const run = () => inOrderOfSight(all.map(a => ({key: a.key, rank: next.get(a.key), old: live.get(a.key)})).filter(r => Math.abs(r.rank - r.old) >= 0.1)).slice(0, 100).forEach(r => live.set(r.key, r.rank))
    assert.equal(top().filter(k => k.startsWith('trees/')).length, 40)
    for (let i = 0; i < 5; i++) run()
    const want = [...next].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k]) => k)
    assert.ok(top().filter(k => k.startsWith('trees/')).length < 12, `trees left on top: ${top().filter(k => k.startsWith('trees/')).length}`)
    assert.ok(top().filter(k => want.includes(k)).length >= 38)
})
