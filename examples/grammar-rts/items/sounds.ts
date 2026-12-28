import {Audio, type Sound} from '../audio.js'
import type {Match} from '../play/match.js'
import type {GameEvent} from '../sim/world.js'
import {readJson, writeJson} from '../storage.js'
import type {Table} from './table.js'

// What one hears: each sound is an item (made as it is played, audio.ts) and is heard once it is out of scratch. Here is said which
// belongs to what happens in the game, and how loud the player wants it.

export const SOUNDS: Record<string, Sound> = {
    'chopping-sound': 'chop', 'mining-sound': 'mine', 'hammer-sound': 'hammer', 'rustling-sound': 'rustle', 'falling-tree-sound': 'fell', 'blade-sound': 'clash', 'ram-sound': 'ram', 'bow-sound': 'bow', 'throwing-sound': 'throw', 'wall-hit-sound': 'hit-building', 'fallen-sound': 'death',
    'collapse-sound': 'collapse', 'placing-sound': 'place', 'finished-sound': 'build-done', 'newcomer-sound': 'trained', 'learned-sound': 'tech', 'new-age-sound': 'age', 'horn-sound': 'alert', 'picking-sound': 'select', 'sending-sound': 'order', 'attack-sound': 'order-attack', 'refusal-sound': 'error', 'button-sound': 'click',
    'laying-sound': 'stone', 'landing-sound': 'land', 'lifting-sound': 'lift',
}
export const SOUND_IDS = [...Object.keys(SOUNDS), 'voice-sound', 'outdoor-sound']
/** How loud: all of it, what is outdoors (0 to 1) */
export interface Loud {on: boolean, all: number, outdoors: number}
const LOUD = 'gablecrown-loud', MIDDLE: Loud = {on: true, all: 0.7, outdoors: 0.5}

export class Sounds {
    private _audio = new Audio()
    private _was = ''
    private _alone = 0
    loud: Loud = {...MIDDLE, ...readJson<Partial<Loud>>(LOUD, {})}

    /** `listener`: where the camera looks, and from how far */
    constructor(private _table: Table, private _has: (item: string) => boolean, listener: () => {x: number, z: number, d: number}) {
        // (seen from the north the right of the picture is less x: audio.ts has more x on the right)
        this._audio.listener = () => { const l = listener(); return {...l, x: -l.x} }
        // browsers let nothing be heard before one has pressed something
        for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (this.loud.on) this._audio.unlock() }, {capture: true, passive: true})
    }
    set(more: Partial<Loud>) { Object.assign(this.loud, more); writeJson(LOUD, this.loud); this._was = ''; if (this.loud.on) this._audio.unlock() }

    /** the sound of an item, at a place of the land or everywhere */
    play(id: string, x?: number, z?: number, vol = 1) { if (this.loud.on && this._has(id)) this._audio.play(SOUNDS[id], x === undefined ? undefined : -x, z, vol) }
    /** those spoken to answer */
    voice(kind: 'select' | 'order' | 'attack', who?: string) {
        this.play(kind === 'select' ? 'picking-sound' : kind === 'order' ? 'sending-sound' : 'attack-sound')
        if (this.loud.on && this._has('voice-sound') && who && who !== 'battering-ram' && who !== 'stone-thrower') this._audio.voice(kind, who === 'villager' ? 1.12 : who === 'rider' || who === 'scout' ? 1.05 : 0.95)
    }
    /** what goes on all the time: wind and birds, by night crickets; only where the game is seen */
    outdoors(seen: boolean, hour: number) {
        if (performance.now() < this._alone) return
        const night = Math.max(0, Math.min(1, Math.abs(hour - 13) - 6.5)), now = [this.loud.on, seen, this.loud.all, this.loud.outdoors, night.toFixed(1), this._has('outdoor-sound')].join()
        if (now === this._was) return
        this._was = now
        this._audio.setVolumes(this.loud.on ? this.loud.all : 0, 0.8, seen && this._has('outdoor-sound') ? this.loud.outdoors : 0)
        this._audio.setNight(night)
    }
    /** one by itself, on its own page */
    async alone(id: string) {
        const a = this._audio, outdoors = id === 'outdoor-sound'
        a.unlock()
        if (a.ctx?.state === 'suspended') await a.ctx.resume()
        this._alone = performance.now() + (outdoors ? 12000 : 1500)
        this._was = ''
        a.setVolumes(0.8, 0.9, outdoors ? 1 : 0)
        if (outdoors) a.setNight(this._table.choice(id, 'shown') === 'night' ? 1 : 0)
        else if (id === 'voice-sound') a.voice(this._table.choice(id, 'shown') as 'select')
        else a.play(SOUNDS[id])
    }

    /** something has happened in the game (`Match.heard`); of others only what one sees */
    heard(e: GameEvent, at: (v: number) => number, play: Match) {
        const w = play.world, sees = (x: number, z: number) => !!w.players[0].visible[Math.floor(z / 2) * w.map.w + Math.floor(x / 2)], here = (id: string, x: number, z: number, vol = 1) => { if (sees(x, z)) this.play(id, at(x), at(z), vol) }, of = (id: number) => w.entities.get(id)
        switch (e.e) {
        case 'work': here(e.what === 'tree' ? 'chopping-sound' : e.what === 'stone' || e.what === 'ore' ? 'mining-sound' : e.what === 'build' || e.what === 'repair' ? 'hammer-sound' : 'rustling-sound', e.x, e.z, e.what === 'farm' || e.what === 'berry' ? 0.35 : 0.5); break
        case 'fell': { const n = of(e.id); if (n) here('falling-tree-sound', n.x, n.z, 0.6); break }
        case 'swing': { const u = of(e.id); if (u?.kind === 'unit') here(u.type === 'gatebreaker' ? 'ram-sound' : 'blade-sound', u.x, u.z, 0.6); break }
        case 'shoot': { const u = of(e.id); if (u) here(e.kind === 'stone' ? 'throwing-sound' : 'bow-sound', u.x, u.z, 0.55); break }
        case 'hit': if (e.building) here('wall-hit-sound', e.x, e.z, 0.6); break
        case 'death': here('fallen-sound', e.x, e.z); break
        case 'destroyed': if (e.type !== 'wall') here('collapse-sound', e.x, e.z); break
        case 'built': { const b = of(e.id); if (b && !e.owner && b.kind === 'building' && b.type !== 'wall') this.play('finished-sound', at(b.x), at(b.z)); break }
        case 'placed': { const b = of(e.id); if (b && !e.owner && b.kind === 'building') this.play('placing-sound', at(b.x), at(b.z)); break }
        case 'trained': if (!e.owner) this.play('newcomer-sound', undefined, undefined, 0.6); break
        case 'researched': if (!e.owner) this.play('learned-sound'); break
        case 'age': if (!e.owner) this.play('new-age-sound'); break
        case 'attacked': if (!e.owner) this.play('horn-sound'); break
        case 'outlaws': this.play('horn-sound', undefined, undefined, 0.6); break
        case 'victory': this.play(e.owner ? 'collapse-sound' : 'new-age-sound'); break
        }
    }
}
