import {getUrlQueryParam, SSAOPlugin, ThreeViewer} from 'threepipe'
import {BloomPlugin, SSGIPlugin, SSReflectionPlugin, VelocityBufferPlugin} from '@threepipe/webgi-plugins'
import type {GpuTimer} from './perf.js'

export type Tier = 'low' | 'mid' | 'high' | 'ultra'

export interface TierSettings {
    /** Pixels rendered at full scale (before dynamic resolution), and the device pixel ratio cap. */
    pixels: number
    maxDpr: number
    /** SSGI (half-resolution trace): rays and steps; 0 rays = off, cheap SSAO instead. */
    giRays: number
    giSteps: number
    ssao: boolean
    /** The motion of each object, for TAA (off: the camera's only). */
    velocity: boolean
    /** Share of the tufts in each patch of moss. */
    moss: number
    shadowMap: number
    /** Scatter density multiplier (grass, shrubs, trees). */
    scatter: number
    bloom: boolean
    /** Samples of the lens blur (0: off). */
    lens: number
    /** The sky's light where there is no SSGI to darken what is enclosed. */
    fill: number
    /** Screen-space reflections (puddles, paint). */
    ssr: boolean
    /** Dynamic resolution floor (fraction of the tier's pixel budget scale); 1 = no dynamic resolution. */
    minScale: number
    /** SSGI trace resolution (1 full, 0.5 half); fixed when the viewer is made (see giScale()). */
    giScale: number
}

export const TIERS: Record<Tier, TierSettings> = {
    // phones and tablets: where the milliseconds go was measured on an iPad. No SSAO and no velocity pass (TAA follows the
    // camera alone, which follows the truck): both cost more there than the pixels they are traded for
    low: {pixels: 1.9e6, maxDpr: 2, giRays: 0, giSteps: 0, ssao: false, velocity: false, shadowMap: 2048, scatter: 0.75, moss: 0.55, bloom: false, lens: 40, fill: 0.78, ssr: false, minScale: 0.6, giScale: 0.5},
    mid: {pixels: 1.8e6, maxDpr: 2, giRays: 1, giSteps: 8, ssao: false, velocity: true, moss: 1, shadowMap: 2048, scatter: 0.9, bloom: true, lens: 56, fill: 1, ssr: false, minScale: 0.75, giScale: 0.5},
    // a desktop: ~4 MP (a 1440p window at DPR 2 renders near native), half-resolution GI with the bilateral upsample
    // (full resolution costs ~50 % more frame time at 4 MP on an M4 Pro), the floor close to 1
    high: {pixels: 4e6, maxDpr: 2, giRays: 2, giSteps: 10, ssao: false, velocity: true, moss: 1, shadowMap: 2048, scatter: 1, bloom: true, lens: 80, fill: 1, ssr: true, minScale: 0.8, giScale: 0.5},
    // up to 4K UHD (8.3 MP; a 1080p window at DPR 2 renders native), full-resolution GI, no dynamic resolution
    // (captures, fast GPUs)
    ultra: {pixels: 8.3e6, maxDpr: 2, giRays: 2, giSteps: 12, ssao: false, velocity: true, moss: 1, shadowMap: 4096, scatter: 1, bloom: true, lens: 80, fill: 1, ssr: true, minScale: 1, giScale: 1},
}

/** The tier for this device: ?q=low|mid|high, else phones and tablets low, integrated GPUs mid, the rest high. */
export function pickTier(viewer?: ThreeViewer): Tier {
    const q = getUrlQueryParam('q')
    if (q === 'low' || q === 'mid' || q === 'high' || q === 'ultra') return q
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
    if (coarse || Math.min(screen.width, screen.height) < 600) return 'low'
    try {
        const gl = viewer?.renderManager.webglRenderer.getContext()
        const ext = gl?.getExtension('WEBGL_debug_renderer_info')
        const r = String(ext ? gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '')
        if (/Intel|Mali|Adreno|PowerVR|Apple GPU|SwiftShader|llvmpipe/i.test(r)) return 'mid'
    } catch { /* no renderer info */ }
    return 'high'
}

/** The SSGI trace scale before the viewer exists: ?gi=full|half, else full on ?q=ultra and half elsewhere. */
export function giScale() {
    const g = getUrlQueryParam('gi')
    if (g === 'full') return 1
    if (g === 'half') return 0.5
    return getUrlQueryParam('q') === 'ultra' ? 1 : 0.5
}

/**
 * Applies a tier and keeps the frame rate with dynamic resolution, from the GPU frame time only (timer queries:
 * the frame interval also counts the CPU, the compositor and other tabs, and at 60 Hz vsync it never shows room to
 * go back up). Without timer queries the resolution stays at the tier's. It steps the scale down 8 % when the
 * median of the last 30 GPU frames is over budget and up 6 % when there is room, at most every half second, and
 * never below the tier's floor.
 */
export class Quality {
    readonly s: TierSettings
    /** Dynamic resolution factor in [minScale, 1] of the tier's pixel budget scale. */
    k = 1
    private _lastChange = 0
    private _gpuAtChange = 0
    private _el?: HTMLDivElement
    private _fps: number[] = []
    private _lastT = 0
    private _frames = 0
    /** GPU frame budget, ms (60 fps with headroom for the compositor). */
    budget = 14
    enabled = getUrlQueryParam('dynres') !== '0'

    constructor(readonly viewer: ThreeViewer, readonly tier: Tier, readonly perf: GpuTimer) {
        this.s = TIERS[tier]
        if (this.s.minScale >= 1) this.enabled = false
        this.fit()
        addEventListener('resize', () => this.fit())
        // the frame-time readout is a debug view: only with ?debug (or ?fps / ?perf)
        if (getUrlQueryParam('debug') || getUrlQueryParam('fps') || getUrlQueryParam('perf')) this._overlay()
        viewer.addEventListener('preFrame', () => this._tick())
    }

    /** Sets the post effects of the tier (call after the biome's look, which sets its own). */
    /** The stage has reflective surfaces (puddles, standing water): screen-space reflections are worth their cost. */
    reflective = true

    apply() {
        const viewer = this.viewer
        const ssgi = viewer.getPlugin(SSGIPlugin)
        if (ssgi) {
            ssgi.enabled = this.s.giRays > 0
            if (ssgi.pass && this.s.giRays > 0) {
                ssgi.pass.rayCount = this.s.giRays
                ;(ssgi.pass as any).stepCount = this.s.giSteps
                // in motion the GI follows quickly (short history, strong anti-lag): no noise trails behind the car
                const dn = (ssgi.pass as any).denoiser
                if (dn) {
                    dn.maxHistory = 8; dn.antiLag = 1.6; dn.gradientAntiLag = 1.4
                    // stricter reprojection: history from another surface (behind the car a frame ago) is dropped
                    const tu = dn.temporalPass?.uniforms
                    if (tu?.planeTolerance) { tu.planeTolerance.value = 0.015; tu.normalTolerance.value = 0.9 }
                }
                ssgi.pass.setDirty()
            }
        }
        const velocity = viewer.getPlugin(VelocityBufferPlugin)
        if (velocity) velocity.enabled = this.s.velocity
        const ssao = viewer.getPlugin(SSAOPlugin)
        if (ssao) {
            ssao.enabled = this.s.ssao
            const p = ssao.pass as any
            if (p) { p.intensity = 0.5; p.occlusionWorldRadius = 1.2; p.numSamples = 6; p.setDirty?.() }
        }
        // reflections only on the high tiers and only on stages with something to reflect in (puddles, water): one ray,
        // a short march (~2 ms a frame at 2.5 MP on an M4 Pro: off where nothing shows it)
        const ssr = viewer.getPlugin(SSReflectionPlugin)
        if (ssr) {
            ssr.enabled = this.s.ssr && this.reflective
            if (ssr.enabled && ssr.pass) {
                Object.assign(ssr.pass as any, {intensity: 1, rayCount: 1, stepCount: this.s.pixels > 5e6 ? 12 : 8})
                ssr.pass.setDirty()
            }
        }
        const bloom = viewer.getPlugin(BloomPlugin)
        if (bloom && !this.s.bloom) bloom.enabled = false
        viewer.setDirty()
    }

    /** The render scale for the window: the tier's pixel budget, the device pixel ratio cap, times k. */
    fit() {
        const forced = Number(getUrlQueryParam('scale') ?? 0)
        const base = Math.min(devicePixelRatio, this.s.maxDpr, Math.sqrt(this.s.pixels / Math.max(1, this.viewer.canvas.clientWidth * this.viewer.canvas.clientHeight)))
        this.viewer.renderManager.renderScale = forced > 0 ? forced : base * this.k
    }

    private _tick() {
        const now = performance.now()
        if (this._lastT) {
            this._fps.push(now - this._lastT)
            if (this._fps.length > 60) this._fps.shift()
        }
        this._lastT = now
        // the readout twice a second (a DOM write and a few sorts: not every frame)
        if (this._el && ++this._frames % 30 === 0) {
            const st = this.perf.stats()
            const med = [...this._fps].sort((a, b) => a - b)[this._fps.length >> 1]
            this._el.textContent = `${(1000 / med).toFixed(0)} fps | GPU ${st.gpu.median} ms | CPU ${st.cpu.median} ms | ${this.tier} x${this.k.toFixed(2)} ${this.viewer.canvas.width}x${this.viewer.canvas.height}`
        }
        if (!this.enabled || now - this._lastChange < 500) return
        if (!this.perf.gpu.length && this._frames2++ > 200) { this._byInterval(now); return }
        // GPU time only; the 30 frames since the last change (a change resets the history)
        const g = this.perf.gpu.slice(-30)
        if (g.length < 30 || this.perf.gpu.length - this._gpuAtChange < 30) return
        const t = [...g].sort((a, b) => a - b)[g.length >> 1]
        let k = this.k
        if (t > this.budget * 1.1) k = Math.max(this.s.minScale, k * 0.92)
        else if (t < this.budget * 0.8) k = Math.min(1, k * 1.06)
        if (k !== this.k) {
            this.k = k
            this._lastChange = now
            this._gpuAtChange = this.perf.gpu.length
            this.fit()
        }
    }

    private _frames2 = 0
    private _wait = 3000
    private _tried = 0

    /**
     * Without GPU timer queries (Safari): the scale from the frame interval. It goes down when frames come late, and now
     * and then tries one step up; a step that makes frames late goes back, and the next try waits twice as long.
     */
    private _byInterval(now: number) {
        if (this._fps.length < 60 || now - this._lastChange < 1200) return
        const late = this._fps.filter(t => t > 21).length / this._fps.length
        let k = this.k
        if (late > 0.25) {
            k = Math.max(this.s.minScale, k * 0.9)
            if (now - this._tried < 6000) this._wait = Math.min(120000, this._wait * 2)
        } else if (late < 0.06 && k < 1 && now - this._lastChange > this._wait) {
            k = Math.min(1, k * 1.1)
            this._tried = now
        }
        if (k === this.k) return
        this.k = k
        this._lastChange = now
        this._fps.length = 0
        this.fit()
    }

    private _overlay() {
        this._el = document.createElement('div')
        this._el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:4px;z-index:30;color:#fff;font:12px monospace;text-shadow:0 1px 2px #000;pointer-events:none;white-space:nowrap'
        document.body.appendChild(this._el)
    }
}
