import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ipSender, requestSender} from '../src/env.ts'

test('ipSender: IPv4 as it is', () => {
    assert.equal(ipSender('203.0.113.7'), '203.0.113.7')
    assert.equal(ipSender(' 203.0.113.7 '), '203.0.113.7')
})

test('ipSender: IPv6 by its /64, whatever the spelling', () => {
    const key = '2001:db8:85a3:8d3::/64'
    for (const ip of ['2001:db8:85a3:8d3:1319:8a2e:370:7348', '2001:0db8:85a3:08d3:1319:8a2e:0370:7348', '2001:DB8:85A3:8D3::1',
        '2001:db8:85a3:8d3::', '2001:db8:85a3:8d3:0:0:0:1', '2001:db8:85a3:8d3::1%eth0']) assert.equal(ipSender(ip), key, ip)
    assert.equal(ipSender('2001:db8::1'), '2001:db8:0:0::/64')
    assert.equal(ipSender('2001:db8:1:2::1'), '2001:db8:1:2::/64')
    assert.notEqual(ipSender('2001:db8:1:2::1'), ipSender('2001:db8:1:3::1'))
    assert.equal(ipSender('fe80::1%eth0'), 'fe80:0:0:0::/64')
    // the loopback and unspecified addresses carry no IPv4 client
    assert.equal(ipSender('::1'), '0:0:0:0::/64')
    assert.equal(ipSender('::'), '0:0:0:0::/64')
})

test('ipSender: IPv4-mapped, SIIT and IPv4-compatible addresses are their IPv4 address', () => {
    for (const ip of ['::ffff:198.51.100.23', '::FFFF:198.51.100.23', '::ffff:c633:6417', '::FFFF:C633:6417', '0:0:0:0:0:ffff:c633:6417',
        '0000:0000:0000:0000:0000:ffff:198.51.100.23', '0::ffff:198.51.100.23', '::ffff:0:198.51.100.23', '::ffff:0:c633:6417', '::198.51.100.23', '::c633:6417',
        '0:0:0:0:0:0:198.51.100.23', '::ffff:198.51.100.23%1']) assert.equal(ipSender(ip), '198.51.100.23', ip)
    // two mapped clients: two keys (they all shared 0:0:0:0::/64)
    assert.notEqual(ipSender('::ffff:198.51.100.23'), ipSender('::ffff:198.51.100.24'))
})

test('ipSender: NAT64 addresses', () => {
    // RFC 6052 well-known prefix 64:ff9b::/96
    for (const ip of ['64:ff9b::198.51.100.23', '64:FF9B::C633:6417', '0064:ff9b:0000:0000:0000:0000:c633:6417', '64:ff9b:0:0:0:0:198.51.100.23'])
        assert.equal(ipSender(ip), '198.51.100.23', ip)
    assert.notEqual(ipSender('64:ff9b::198.51.100.23'), ipSender('64:ff9b::198.51.100.24'))
    // RFC 3056 6to4 2002:AABB:CCDD::/48: the site's IPv4 (192.0.2.4 here), whatever its subnet and host
    assert.equal(ipSender('2002:c000:204::1'), '192.0.2.4')
    assert.equal(ipSender('2002:C000:0204:ffff:1:2:3:4'), '192.0.2.4')
    assert.equal(ipSender('2002:c000:204:1::1'), ipSender('2002:c000:204:2::1'))
    assert.notEqual(ipSender('2002:c000:204::1'), ipSender('2002:c000:205::1'))
    // RFC 8215 local-use 64:ff9b:1::/48: the prefix length is not known, the whole address is the key
    assert.equal(ipSender('64:ff9b:1::198.51.100.23'), '64:ff9b:1:0:0:0:c633:6417')
    assert.equal(ipSender('64:FF9B:1:0:0:0:C633:6417'), '64:ff9b:1:0:0:0:c633:6417')
    assert.notEqual(ipSender('64:ff9b:1::198.51.100.23'), ipSender('64:ff9b:1::198.51.100.24'))
    assert.notEqual(ipSender('64:ff9b:1:c633:64:1700::'), ipSender('64:ff9b:1:c633:64:1800::')) // a /56 prefix
    // not the well-known prefix: an IPv6 /64
    assert.equal(ipSender('64:ff9b:2::1'), '64:ff9b:2:0::/64')
})

test('ipSender: Teredo is the client\'s public IPv4', () => {
    // RFC 4380 example: server 65.54.227.120, client 192.0.2.45 (obfuscated 3fff:fdd2)
    assert.equal(ipSender('2001:0:4136:e378:8000:63bf:3fff:fdd2'), '192.0.2.45')
    assert.equal(ipSender('2001::4136:E378:8000:63BF:3FFF:FDD2'), '192.0.2.45')
})

test('ipSender: anything else is its own key', () => {
    assert.equal(ipSender('unknown'), 'unknown')
    for (const ip of ['1::2::3', '1:2:3:4:5:6:7:8:9', '1:2:3', '::g', '::1.2.3', '::1.2.3.256', '1.2.3.4::', '12345::', ':::'])
        assert.equal(ipSender(ip), ip, ip)
})

test('requestSender: cf-connecting-ip, or one shared key without it', () => {
    assert.equal(requestSender(new Request('https://x/', {headers: {'cf-connecting-ip': '::ffff:198.51.100.23'}})), '198.51.100.23')
    assert.equal(requestSender(new Request('https://x/', {headers: {'cf-connecting-ip': '2001:db8::1'}})), '2001:db8:0:0::/64')
    assert.equal(requestSender(new Request('https://x/')), 'unknown')
})
