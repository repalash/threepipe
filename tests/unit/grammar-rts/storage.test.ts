/**
 * Gablecrown's storage (examples/grammar-rts/storage.ts): localStorage when the page may use it, else memory. A page
 * served sandboxed (an opaque origin) throws at the read of `window.localStorage` itself.
 */
import {describe, expect, test} from 'vitest'
import {MemoryStore, openStore} from '../../../examples/grammar-rts/storage.ts'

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
