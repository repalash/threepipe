import {test} from 'node:test'
import assert from 'node:assert/strict'
import {crowdOf, enjoyment, featuresOf, fitLooks, heldOutAccuracy, liking, rankOf, usefulness} from '../src/ranking.ts'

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
