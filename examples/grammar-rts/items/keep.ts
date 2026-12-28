import type {Store} from '../board/store.js'
import {type Saved} from '../play/match.js'
import {saveCode, saveCodeText} from '../sim/save.js'
import {store as here} from '../storage.js'
import {cloudDelete, cloudGet, cloudList, cloudPut, ensureKey} from '../ui/cloud.js'
import type {NewGame} from './game.js'

// Games kept (the Saving rule): on this device, and on the server under the player's key. A game is written down as text, packed.

/** all that is needed to go on */
export interface Kept {v: 1, chosen: NewGame, game: Saved, /** the hour of the day and the season, where one looked */ hour: number, season: number, look: {x: number, z: number, dist: number}}
/** one of the places a game can be kept in: what is there (null: nothing) */
export interface Slot {id: string, far: boolean, name: string | null, when: number}
/** by itself, every so often; and three of one's own */
export const NEAR = ['auto', '1', '2', '3'], FAR = ['game-1', 'game-2', 'game-3']
const key = (id: string) => 'gablecrown-kept-' + id

export class Keeper {
    /** `_mine`: Palash's own link has a key already; else the player gets one of their own, kept on the device */
    constructor(private _mine: Pick<Store, 'key' | 'call'>) {}

    /** those on this device */
    near(): Slot[] { return NEAR.map(id => { const s = this._read(id); return {id, far: false, name: s?.name ?? null, when: s?.when ?? 0} }) }
    private _read(id: string): {name: string, when: number, code: string} | null { try { return JSON.parse(here.getItem(key(id)) ?? 'null') } catch { return null } }
    async far(): Promise<Slot[]> {
        const all = this._mine.key ? (await this._mine.call('list', {})).saves as {slot: string, name: string, updated: string}[] : await cloudList(ensureKey())
        return FAR.map(id => { const s = all.find(o => o.slot === id); return {id, far: true, name: s?.name ?? null, when: s ? Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s.updated) ? s.updated : s.updated.replace(' ', 'T') + 'Z') : 0} })
    }

    async put(slot: Pick<Slot, 'id' | 'far'>, name: string, k: Kept) {
        const code = await saveCode(JSON.stringify(k))
        if (!slot.far) {
            try { here.setItem(key(slot.id), JSON.stringify({name, when: Date.now(), code})) } catch { throw new Error('There is no more room on this device: remove a game that is kept.') }
        } else if (this._mine.key) await this._mine.call('put', {slot: slot.id, data: code, name, version: '1'})
        else await cloudPut(ensureKey(), slot.id, name, code, '1')
    }
    async get(slot: Pick<Slot, 'id' | 'far'>): Promise<Kept> {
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
    async drop(slot: Pick<Slot, 'id' | 'far'>) {
        if (!slot.far) here.removeItem(key(slot.id))
        else if (this._mine.key) await this._mine.call('delete', {slot: slot.id})
        else await cloudDelete(ensureKey(), slot.id)
    }
}
