import type {Store} from '../board/store.js'
import {type Saved} from '../play/match.js'
import {saveCode, saveCodeText} from '../sim/save.js'
import {persistent, store as here} from '../storage.js'
import {cloudDelete, cloudGet, cloudKey, cloudList, cloudPut, ensureKey, keepKeyInAddress} from '../ui/cloud.js'
import type {Changed, NewGame} from './game.js'

// Games kept (the Saving rule): on this device, and on the server under the player's key. A game is written down as text, packed.
// Where a page may keep nothing on the device (the files host's sandbox), the one kept by itself goes to the server too, and the
// player's key into the page's address: a bookmark of it is the way back to one's games.

/** all that is needed to go on */
export interface Kept {v: 1, chosen: NewGame, game: Saved, /** what the player changed of the land (the sandbox) */ land?: Changed, /** the hour of the day and the season, where one looked */ hour: number, season: number, /** how much it rains, how wet the land is */ rain?: [falls: number, wet: number], look: {x: number, z: number, dist: number}}
/** one of the places a game can be kept in: what is there (null: nothing) */
export interface Slot {id: string, far: boolean, name: string | null, when: number}
/** by itself, every so often; and three of one's own */
/** its place on the server */
const AUTO = 'game-auto'
export const NEAR = ['auto', '1', '2', '3'], FAR = ['game-1', 'game-2', 'game-3']
const key = (id: string) => 'gablecrown-kept-' + id

export class Keeper {
    /** `_mine`: Palash's own link has a key already; else the player gets one of their own, kept on the device */
    constructor(private _mine: Pick<Store, 'key' | 'call'>, /** this page may keep things on the device */ private _here = persistent) {}

    /** whether games can be kept on this device */
    get here() { return this._here }
    /** the one kept by itself, where that is on the server */
    private _auto: Slot | null = null
    /** what the server has of it is known (at once where the device keeps it, or there is no key yet) */
    async known(): Promise<void> {
        // (a player who comes with a key, from where a page could keep nothing: their game comes along)
        if (this._here) { const k = cloudKey(); if (k && !this._read('auto')) await cloudGet(k, AUTO).then(o => { here.setItem(key('auto'), JSON.stringify({name: o.name, when: Date.now(), code: o.data})) }).catch(() => { /* there is none */ }); return }
        if (!this._mine.key && !cloudKey()) return
        await this._list().catch(() => [])
    }
    /** those on this device */
    near(): Slot[] { return this._here ? this._near() : [this._auto ?? {id: 'auto', far: false, name: null, when: 0}] }
    private _near(): Slot[] { return NEAR.map(id => { const s = this._read(id); return {id, far: false, name: s?.name ?? null, when: s?.when ?? 0} }) }
    private _read(id: string): {name: string, when: number, code: string} | null { try { return JSON.parse(here.getItem(key(id)) ?? 'null') } catch { return null } }
    async far(): Promise<Slot[]> { return this._list() }
    private async _list(): Promise<Slot[]> {
        const all = this._mine.key ? (await this._mine.call('list', {})).saves as {slot: string, name: string, updated: string}[] : await cloudList(ensureKey())
        const slot = (id: string, far: boolean, name_: string): Slot => { const s = all.find(o => o.slot === name_); return {id, far, name: s?.name ?? null, when: s ? Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s.updated) ? s.updated : s.updated.replace(' ', 'T') + 'Z') : 0} }
        if (!this._here) this._auto = slot('auto', false, AUTO)
        return FAR.map(id => slot(id, true, id))
    }

    /** where a slot really is: with nothing kept on the device, the server has it */
    private _at(slot: Pick<Slot, 'id' | 'far'>): Pick<Slot, 'id' | 'far'> { return this._here || slot.far ? slot : {id: slot.id === 'auto' ? AUTO : 'game-' + slot.id, far: true} }
    /** the player's own key is in the address now (the page round this one is told) */
    private _keyed() { if (this._here || this._mine.key) return; keepKeyInAddress(); if (parent !== window) parent.postMessage({gablecrownKey: cloudKey()}, '*') }

    async put(to: Pick<Slot, 'id' | 'far'>, name: string, k: Kept) {
        const slot = this._at(to)
        const code = await saveCode(JSON.stringify(k))
        if (!slot.far) {
            try { here.setItem(key(slot.id), JSON.stringify({name, when: Date.now(), code})) } catch { throw new Error('There is no more room on this device: remove a game that is kept.') }
        } else if (this._mine.key) await this._mine.call('put', {slot: slot.id, data: code, name, version: '1'})
        else { await cloudPut(ensureKey(), slot.id, name, code, '1'); this._keyed() }
        if (!this._here && to.id === 'auto') this._auto = {id: 'auto', far: false, name, when: Date.now()}
    }
    async get(from: Pick<Slot, 'id' | 'far'>): Promise<Kept> {
        const slot = this._at(from)
        const code = !slot.far ? this._read(slot.id)?.code : this._mine.key ? (await this._mine.call('get', {slot: slot.id})).save.data as string : (await cloudGet(ensureKey(), slot.id)).data
        if (!code) throw new Error('There is no game there.')
        return this.read(await saveCodeText(code))
    }
    /** a game from its text (a file, a place): checked */
    read(text: string): Kept {
        let k: Kept | null = null
        try { k = JSON.parse(text) } catch { /* no game */ }
        if (k?.v !== 1 || !k.game?.world || !k.chosen) throw new Error('This is a game of another version: it cannot be read.')
        return k
    }
    async drop(what: Pick<Slot, 'id' | 'far'>) {
        const slot = this._at(what)
        if (!this._here && what.id === 'auto') this._auto = null
        if (!slot.far) here.removeItem(key(slot.id))
        else if (this._mine.key) await this._mine.call('delete', {slot: slot.id})
        else await cloudDelete(ensureKey(), slot.id)
    }
}
