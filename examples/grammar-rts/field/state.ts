import {ClampToEdgeWrapping, DataTexture, LinearFilter, RGBAFormat, UnsignedByteType} from 'threepipe'
import {Land} from './land.js'

// The state of the ground: what the land is now, over how it was made. Kept as what was done to it, stroke by stroke (`Stroke`),
// so that it can be saved, taken back and done again; and as numbers for every quarter of a metre, which is what is drawn:
//   heights and sand   in the land's own samples (land.ts)
//   near               how near water is: 1 at the bank, 0 from REACH metres on
//   along              when the water got there: its share of the stream's length; 0: long ago
//   worn               how trodden: 1 is bare earth
//   rock               how near a stone in the water is
// Nothing here draws. Who changes it (a hand, feet, a stream) makes no difference to it.

/** metres from the water's edge as far as `near` tells */
export const REACH = 9
export const TOOLS = {dig: 'Dig', raise: 'Raise', sand: 'Sand', grass: 'Grass', path: 'Path', stream: 'Stream'} as const
export type Tool = keyof typeof TOOLS
/** `at`: x, z, x, z …, metres; `wide`: across, metres */
export interface Stroke {tool: Tool, at: number[], wide: number}
type Rect = [i0: number, j0: number, i1: number, j1: number]

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** how much one pass of the brush digs or raises (metres), and the most of it */
const DIG = 0.34, MOST = 4

export class GroundState {
    /** near, along, worn, rock */
    readonly map: DataTexture
    readonly data: Uint8Array<ArrayBuffer>
    readonly n: number
    /** what was dug (under 0) or raised by hand, metres */
    private _dug: Float32Array

    constructor(readonly land: Land) {
        const n = this.n = land.side
        this.data = new Uint8Array(n * n * 4)
        this._dug = new Float32Array(n * n)
        const t = this.map = new DataTexture(this.data, n, n, RGBAFormat, UnsignedByteType)
        t.minFilter = t.magFilter = LinearFilter
        t.wrapS = t.wrapT = ClampToEdgeWrapping
        t.generateMipmaps = false
        t.userData.disposeOnIdle = false
        t.needsUpdate = true
    }

    /** the samples about a box in metres */
    rect(x0: number, z0: number, x1: number, z1: number): Rect {
        const half = this.land.like.size / 2, F = Land.FINE, c = (v: number) => Math.min(this.n - 1, Math.max(0, Math.round((v + half) * F)))
        return [c(x0), c(z0), c(x1), c(z1)]
    }

    /** One touch of a brush, `wide` across. What it changed: the samples, and whether the heights are among it */
    dab(tool: Exclude<Tool, 'stream'>, x: number, z: number, wide: number): {rect: Rect, heights: boolean} {
        const {land, n} = this, r = wide / 2, reach = tool === 'sand' || tool === 'grass' ? r + 3 : r * 1.35, rect = this.rect(x - reach, z - reach, x + reach, z + reach), half = land.like.size / 2
        for (let j = rect[1]; j <= rect[3]; j++) for (let i = rect[0]; i <= rect[2]; i++) {
            const k = j * n + i, d = Math.hypot(i / Land.FINE - half - x, j / Land.FINE - half - z)
            if (tool === 'sand') land.sand[k] = Math.max(land.sand[k], r - d)
            else if (tool === 'grass') {
                land.sand[k] = Math.min(land.sand[k], d - r)
                this.data[k * 4 + 2] = Math.min(this.data[k * 4 + 2], 255 * smooth(r * 0.7, r * 1.2, d))
            } else if (tool === 'path') this.data[k * 4 + 2] = Math.max(this.data[k * 4 + 2], 255 * (1 - smooth(r * 0.55, r * 1.25, d)))
            else {
                const by = (tool === 'dig' ? -DIG : DIG) * (1 - smooth(0, reach, d)), was = this._dug[k], now = Math.min(MOST, Math.max(-MOST, was + by))
                this._dug[k] = now
                land.samples[k * 2] += now - was
            }
        }
        if (tool === 'grass' || tool === 'path') this.map.needsUpdate = true
        return {rect, heights: tool === 'dig' || tool === 'raise'}
    }

    /** the places a brush touches along a stroke: every so often, by its width */
    static dabs({at, wide}: Stroke): [number, number][] {
        const out: [number, number][] = [[at[0], at[1]]], every = Math.max(0.25, wide / 5)
        let [x, z] = out[0]
        for (let k = 2; k < at.length; k += 2) {
            for (let d = Math.hypot(at[k] - x, at[k + 1] - z); d >= every; d = Math.hypot(at[k] - x, at[k + 1] - z)) { x += (at[k] - x) / d * every; z += (at[k + 1] - z) / d * every; out.push([x, z]) }
        }
        return out
    }

    /** the water that is there now has been there long */
    settle() { for (let k = 1; k < this.data.length; k += 4) this.data[k] = 0; this.map.needsUpdate = true }
}
