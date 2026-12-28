import {DepthOfFieldPlugin} from '@threepipe/webgi-plugins'
import {GBufferPlugin, SSAOPlugin} from 'threepipe'
import type {Field} from '../field/field.js'
import type {Made} from '../review/look.js'

// How much a picture is made of. 0: all of it, for a computer. 1: for a tablet: no blur and no fine shade in the corners (together they
// have the whole scene drawn a second time), smaller shadows, drawn anew every other time, fewer blades. 2: fewer still, and edges are not
// smoothed. The page begins with what suits the device and takes a step down when the pictures come too late (pace.ts), never up again by
// itself: that would go to and fro. A player can say which (Settings).

export type Level = 0 | 1 | 2
const GRASS = [1, 0.55, 0.32], SHADOW = [4096, 2048, 1536], EVERY = [1, 2, 4]
/** fingers, no mouse: a phone or a tablet */
export const TOUCHED = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

export class Strength {
    level: Level = 0
    /** the player's own choice; null: by itself */
    chosen: Level | null = null
    private _n = 0
    private _smooth = new WeakMap<object, number>()
    private _dense: number
    constructor(private _made: Made, private _field: Field, readonly first: Level = TOUCHED ? 1 : 0) {
        this._dense = _field.dense
        // (with the depths switched off nobody may read them: threepipe's last step and its colour curve went on with the old, emptied ones)
        const depths = _made.viewer.getPlugin(GBufferPlugin), has = depths?.unpackExtension.extraDefines as Record<string, () => unknown> | undefined
        if (has) for (const k of ['HAS_NORMAL_DEPTH_BUFFER', 'GBUFFER_HAS_DEPTH_TEXTURE', 'GBUFFER_HAS_FLAGS', 'HAS_GBUFFER']) { const is = has[k]; has[k] = () => depths!.enabled ? is() : undefined }
        this.set(first)
    }

    choose(level: Level | null) { this.chosen = level; this.set(level ?? this.first) }
    /** one step down, if the player leaves it to us; whether there was one */
    less(): boolean { if (this.chosen !== null || this.level === 2) return false; this.set(this.level + 1 as Level); return true }
    set(level: Level) {
        const {viewer, sun} = this._made, light = level > 0
        this.level = level
        this._made.light = light
        const ssao = viewer.getPlugin(SSAOPlugin), depths = viewer.getPlugin(GBufferPlugin), blur = viewer.getPlugin(DepthOfFieldPlugin)
        if (light) { if (blur) blur.enabled = false; if (ssao) ssao.enabled = false; if (depths) depths.enabled = false } else { if (depths) depths.enabled = true; if (ssao) ssao.enabled = true }
        viewer.renderManager.screenPass.material.needsUpdate = true
        const size = Math.min(this._made.shadows, SHADOW[level])
        if (sun.shadow.mapSize.x !== size) { sun.shadowMapSize.setScalar(size); sun.shadow.mapSize.setScalar(size); sun.shadow.map?.dispose(); sun.shadow.map = null }
        // (edges: each dot drawn once in place of four times)
        for (const t of (viewer.renderManager as any)._trackedTargets as {samples: number, dispose(): void}[] ?? []) { const all = this._smooth.get(t) ?? t.samples, want = level > 1 ? 0 : all; this._smooth.set(t, all); if (t.samples !== want) { t.samples = want; t.dispose() } }
        this._field.dense = this._dense * GRASS[level]
        // (as the light and the blur are worked out again)
        this._field.relight()
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    /** whether what moves has its shadow drawn anew this time */
    get shadow() { return this._n++ % EVERY[this.level] === 0 }
}
