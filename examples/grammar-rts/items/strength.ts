import {DepthOfFieldPlugin} from '@threepipe/webgi-plugins'
import {Color, GBufferPlugin, SSAOPlugin, type WebGLRenderer, type WebGLRenderTarget} from 'threepipe'
import type {Field} from '../field/field.js'
import type {Made} from '../review/look.js'

// How much a picture is made of. 0: all of it, for a computer. 1: for a tablet: no blur and no fine shade in the corners (together they
// have the whole scene drawn a second time), smaller shadows, drawn anew every other time, fewer blades. 2: fewer still, and edges are not
// smoothed. The page begins with what suits the device and takes a step down when the pictures come too late (pace.ts), never up again by
// itself: that would go to and fro. A player can say which (Settings).
// From far off neither the shade in the corners (a metre wide) nor the blur can be seen: they fade with the distance, and where they are
// gone the scene is not drawn for them either.

export type Level = 0 | 1 | 2
const GRASS = [1, 0.55, 0.32], SHADOW = [4096, 2048, 1536], EVERY = [1, 2, 4]
/** fingers, no mouse: a phone or a tablet */
const PHONE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 500
export const TOUCHED = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches

/** how much of the fine shade and the blur is there from so far off */
export const fineAt = (metres: number) => { const k = Math.min(1, Math.max(0, (360 - metres) / 120)); return k * k * (3 - 2 * k) }

interface Drawn {render(r: WebGLRenderer, ...more: unknown[]): void}
/** A pass that only wipes its picture white while `left` gives one (null: it has none yet), and draws as ever while it gives nothing. Each time
 * anew: with another sharpness the picture is another one and empty, and by an empty picture of the depths all there is counts as background,
 * and is not shown. (A wipe costs next to nothing) */
export function whitened(pass: Drawn, left: () => WebGLRenderTarget | null | undefined) {
    const render = pass.render.bind(pass)
    pass.render = (r, ...more) => {
        const target = left()
        if (target === undefined) { render(r, ...more); return }
        if (!target) return
        const was = r.getRenderTarget(), colour = r.getClearColor(new Color()), alpha = r.getClearAlpha()
        r.setRenderTarget(target)
        r.setClearColor(0xffffff, 1)
        r.clear(true, true, false)
        r.setClearColor(colour, alpha)
        r.setRenderTarget(was)
    }
}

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
        const {viewer, sun} = this._made
        this.level = level
        this._fine()
        const size = Math.min(this._made.shadows, SHADOW[level], /* (a phone has fewer dots than that map) */ PHONE ? 1536 : Infinity)
        if (sun.shadow.mapSize.x !== size) { sun.shadowMapSize.setScalar(size); sun.shadow.mapSize.setScalar(size); sun.shadow.map?.dispose(); sun.shadow.map = null }
        this._edges()
        this._field.dense = this._dense * GRASS[level]
        // (as the light and the blur are worked out again)
        this._field.relight()
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    /** edges: each dot drawn four times; on a phone, whose dots are too small for that to be seen, twice (it is 40 MB less); on a slow one once */
    private _edges() {
        for (const t of (this._made.viewer.renderManager as any)._trackedTargets as {samples: number, dispose(): void}[] ?? []) { const all = this._smooth.get(t) ?? t.samples, want = this.level > 1 ? 0 : PHONE ? Math.min(all, 2) : all; this._smooth.set(t, all); if (t.samples !== want) { t.samples = want; t.dispose() } }
    }
    /** the fine shade and the blur are there, or are not: too much for this machine, or too far off */
    private _fine() {
        const {viewer} = this._made, light = this.level > 0, ssao = viewer.getPlugin(SSAOPlugin), depths = viewer.getPlugin(GBufferPlugin), blur = viewer.getPlugin(DepthOfFieldPlugin)
        this._made.light = light || this._off
        if (blur) blur.enabled = !light && !this._off
        if (ssao?.enabled !== !light) {
            if (ssao) ssao.enabled = !light
            if (depths) depths.enabled = !light
            viewer.renderManager.screenPass.material.needsUpdate = true
        }
        // (from far off both stay, and only their pictures are left white: nothing near, no shade. Switched off, each material that asks for them
        // would be another shader, and made anew each time one zooms in or out)
        if (this._hung || light) return
        this._hung = true
        for (const o of [ssao, depths] as const) {
            const pass = o?.pass as Drawn | undefined
            if (pass) whitened(pass, () => this._off ? o!.target as WebGLRenderTarget | undefined ?? null : undefined)
        }
    }
    private _off = false
    private _hung = false
    /** One looks from so far off (metres; told after the light was set): what of the two is still to be seen */
    far(metres: number) {
        // (some of what a picture is drawn on comes with the first of them)
        if (PHONE) this._edges()
        const left = fineAt(metres), off = this._off ? left < 0.06 : left <= 0
        if (off !== this._off) { this._off = off; if (!this.level) this._fine() }
        if (left >= 1 || this.level || off) return
        const {viewer, dof} = this._made, ssao = viewer.getPlugin(SSAOPlugin)?.pass
        if (ssao) ssao.intensity *= left
        dof.pass.nearBlurScale *= left
        dof.pass.farBlurScale *= left
    }
    /** whether what moves has its shadow drawn anew this time */
    get shadow() { return this._n++ % EVERY[this.level] === 0 }
}
