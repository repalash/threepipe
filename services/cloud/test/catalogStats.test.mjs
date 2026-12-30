import {test} from 'node:test'
import assert from 'node:assert/strict'
import {callerOf, dayRows, EVENTS_MAX, linkSite, optedOut, ownSite, parseEvents} from '../src/catalogStats.ts'

test('callerOf: browsers, bots and scripts', () => {
    assert.equal(callerOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'), 'browser')
    assert.equal(callerOf('Mozilla/5.0 (Linux; Android 11; CUBOT X50) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'), 'browser')
    for (const ua of ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Slackbot-LinkExpanding 1.0', 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Yahoo! Slurp)'])
        assert.equal(callerOf(ua), 'bot', ua)
    for (const ua of ['curl/8.5.0', 'node', 'python-requests/2.32', '', undefined]) assert.equal(callerOf(ua), 'script', String(ua))
})

test('optedOut: Global Privacy Control', () => {
    for (const [value, out] of [['1', true], ['0', false], ['', false]]) assert.equal(optedOut(new Headers({'sec-gpc': value})), out, value)
    assert.equal(optedOut(new Headers()), false)
})

test('linkSite: the host of Origin, else of Referer, never a path', () => {
    const h = o => new Headers(o)
    assert.equal(linkSite(h({origin: 'https://Shop.Example.com'})), 'shop.example.com')
    assert.equal(linkSite(h({referer: 'https://example.com/private/page?token=1'})), 'example.com')
    assert.equal(linkSite(h({origin: 'null', referer: 'https://example.com/x'})), 'example.com')
    assert.equal(linkSite(h({origin: 'http://localhost:5173'})), 'localhost')
    for (const o of [{}, {origin: 'null'}, {origin: 'capacitor://localhost'}, {referer: 'not a url'}]) assert.equal(linkSite(h(o)), '')
})

test('parseEvents: known events of well-formed assets, the rest left out', () => {
    assert.deepEqual(parseEvents({events: [{type: 'seen', asset: 'khronos/DamagedHelmet', place: 'list', list: 'ab12', position: 3}]}),
        [{type: 'seen', asset: 'khronos/DamagedHelmet', place: 'list', list: 'ab12', position: 3, seconds: 0}])
    assert.deepEqual(parseEvents({events: [{type: 'download', asset: 'a/b', place: 'x', list: 'not a list id', position: -4, extra: 1}]}),
        [{type: 'download', asset: 'a/b', place: '', list: '', position: -1, seconds: 0}])
    assert.deepEqual(parseEvents({events: [{type: 'play', asset: 'a/b', seconds: 90.4}, {type: 'play', asset: 'a/b', seconds: 1e9}, {type: 'play', asset: 'a/b', seconds: 'x'}, {type: 'open', asset: 'a/b', seconds: 9}]}).map(e => e.seconds), [90, 3600, 0, 0])
    for (const e of [{type: 'constructor', asset: 'a/b'}, {type: 'later', asset: 'a/b'}, {type: 'open', asset: 'a/b/c'}, {type: 'open', asset: 'a'}, {type: 'open', asset: 'A b/c'}, {type: 'open'}, null, 3])
        assert.deepEqual(parseEvents({events: [e]}), [], JSON.stringify(e))
    for (const b of [null, {}, [], {events: {}}, {events: Array(EVENTS_MAX + 1).fill({})}]) assert.equal(parseEvents(b), undefined)
})

test('ownSite: ours and local ones', () => {
    for (const s of ['threepipe.org', 'files.threepipe.org', 'localhost', 'app.localhost', 'mac.local', '127.0.0.1', '192.168.1.20', '10.0.0.4', '172.20.0.2', '[::1]']) assert.ok(ownSite(s), s)
    for (const s of ['notthreepipe.org', 'threepipe.org.example.com', 'example.com', '172.40.0.1', '1.10.0.4', 'localhost.example.com', '']) assert.ok(!ownSite(s), s)
})

test('dayRows: a row per asset, a domain per site, without our own sites', () => {
    const {daily, domains} = dayRows(
        [{asset: 'a/b', type: 'seen', n: '12'}, {asset: 'a/b', type: 'open', n: 2}, {asset: 'a/b', type: 'gone', n: 9}, {asset: 'a/b', type: 'play', n: '2', seconds: '300'}],
        [{asset: 'a/b', site: 'x.com', caller: 'browser', n: '3'}, {asset: 'a/b', site: '', caller: 'browser', n: 4}, {asset: 'a/b', site: '', caller: 'script', n: 6}, {asset: 'a/b', site: 'threepipe.org', caller: 'browser', n: 50},
            {asset: 'c/d', site: 'localhost', caller: 'browser', n: 5}, {asset: 'e/f', site: 'y.com', caller: 'browser', n: 1}, {asset: 'e/f', site: 'z.com', caller: 'script', n: 2}])
    const zero = {seen: 0, opened: 0, live: 0, downloads: 0, copies: 0, shares: 0, arrivals: 0, likes: 0, plays: 0, quits: 0, again: 0, not_again: 0, play_seconds: 0, link_hits: 0, script_hits: 0}
    assert.deepEqual(daily, [{asset: 'a/b', ...zero, seen: 12, opened: 2, plays: 2, play_seconds: 300, link_hits: 7, script_hits: 6}, {asset: 'e/f', ...zero, link_hits: 1, script_hits: 2}])
    assert.deepEqual(domains, [{asset: 'a/b', domain: 'x.com', hits: 3}, {asset: 'e/f', domain: 'y.com', hits: 1}])
})
