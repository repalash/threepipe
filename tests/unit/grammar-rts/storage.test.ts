/**
 * Gablecrown's storage (examples/grammar-rts/storage.ts): localStorage when the page may use it, else memory. A page
 * served sandboxed (an opaque origin) throws at the read of `window.localStorage` itself.
 */
import {describe, expect, test} from 'vitest'
import {HANDED, MemoryStore, openStore} from '../../../examples/grammar-rts/storage.ts'
import {keyOfName} from '../../../examples/grammar-rts/ui/cloud.ts'

describe('the game\'s storage', () => {
    test('a sandboxed page: the localStorage getter throws; memory is used and says it does not last', () => {
        const host = {}
        Object.defineProperty(host, 'localStorage', {get() { throw new DOMException('The document is sandboxed and lacks the \'allow-same-origin\' flag.', 'SecurityError') }})
        const {store, persistent} = openStore(host as never)
        expect(persistent).toBe(false)
        expect(store).toBeInstanceOf(MemoryStore)
        store.setItem('a', '1')
        expect(store.getItem('a')).toBe('1')
        store.removeItem('a')
        expect(store.getItem('a')).toBeNull()
    })

    test('a storage that refuses writes (disabled, full): memory', () => {
        const refusing = {getItem: () => null, setItem: () => { throw new Error('QuotaExceededError') }, removeItem: () => undefined}
        expect(openStore({localStorage: refusing}).persistent).toBe(false)
        expect(openStore(undefined).persistent).toBe(false)
    })

    test('a working localStorage is used as it is, and its probe key is gone after', () => {
        const ls = new MemoryStore()
        const {store, persistent} = openStore({localStorage: ls})
        expect(persistent).toBe(true)
        expect(store).toBe(ls)
        expect(ls.getItem('__gablecrown_probe__')).toBeNull()
    })
})

describe('what the page round the game keeps for it', () => {
    test('all of it goes in with the frame\'s name, each change comes out', () => {
        const told: unknown[] = [], host = {name: HANDED + JSON.stringify({'gablecrown.settings': '{"quality":"low"}'}), parent: {postMessage: (m: unknown) => { told.push(m) }}, get localStorage(): never { throw new Error('SecurityError') }}
        const {store, persistent} = openStore(host as never)
        expect(persistent).toBe(true)
        expect(store.getItem('gablecrown.settings')).toBe('{"quality":"low"}')
        expect(told).toEqual([])
        store.setItem('a', '1')
        store.removeItem('a')
        expect(store.getItem('a')).toBeNull()
        expect(told).toEqual([{gcKeep: ['a', '1']}, {gcKeep: ['a', null]}])
    })
    test('another name, or a broken one, is nothing of ours', () => {
        expect(openStore({name: 'some frame'} as never).persistent).toBe(false)
        expect(openStore({name: HANDED + '{'} as never).persistent).toBe(false)
    })
    test('a name finds its saves whatever its capitals and spaces, and no other name does', async() => {
        const k = await keyOfName('  Anna  of Ambry ')
        expect(k).toMatch(/^[A-Za-z0-9_-]{43}$/)
        expect(await keyOfName('anna of ambry')).toBe(k)
        expect(await keyOfName('Anna')).not.toBe(k)
    })
})
