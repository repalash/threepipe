// Marigold v1.1 (PRS-ETH) in the browser with onnxruntime-web on WebGPU: photo -> normals, depth, albedo, roughness, metallic.
// Mirrors diffusers' MarigoldNormalsPipeline / MarigoldDepthPipeline / MarigoldIntrinsicsPipeline (ensemble_size 1):
//   resize the long edge to `resolution` (bilinear, antialias) -> replicate pad to a multiple of 8 -> VAE encode (mode * scale)
//   -> DDIM (v-prediction, zero-SNR, trailing timesteps), the empty-prompt embedding is folded into each UNet
//   -> VAE decode per target (raw) -> clip / normalise / channel mean like diffusers -> unpad -> bilinear resize to the input.
// The models (fp16 ONNX, fused attention and GroupNorm for the WebGPU EP) are listed in a set index (models.json) on threepipe
// cloud; how they were made and measured: https://files.threepipe.org/p/marigold-webgpu/models/README.md

// Kept free of threepipe imports: it only needs onnxruntime-web, passed in as `ort`.
/* eslint-disable @typescript-eslint/no-explicit-any */

export type MarigoldTask = 'normals' | 'depth' | 'appearance'
type TargetSpace = 'normals' | 'depth' | 'srgb' | 'stack'
interface Target {name: string, space: TargetSpace, sub?: (string | null)[]}

export const MARIGOLD_TASKS: Record<MarigoldTask, {unet: string, targets: Target[]}> = {
    normals: {unet: 'unet_normals', targets: [{name: 'normals', space: 'normals'}]},
    depth: {unet: 'unet_depth', targets: [{name: 'depth', space: 'depth'}]},
    appearance: {unet: 'unet_appearance', targets: [
        {name: 'albedo', space: 'srgb'},
        {name: 'material', space: 'stack', sub: ['roughness', 'metallic', null]},
    ]},
}

export const MARIGOLD_MODELS = 'https://files.threepipe.org/p/marigold-webgpu/models/v1.1-fp16-r2.json'

export interface MarigoldResult {
    width: number
    height: number
    /** normals and albedo: H*W*3 interleaved, rows top to bottom. depth (0 near .. 1 far, affine-invariant), roughness and metallic: H*W. */
    maps: Record<string, Float32Array>
    timings: Record<string, number>
}

// ---------- DDIM (port of diffusers DDIMScheduler for this config) ----------
export function alphasCumprod(T = 1000, b0 = 0.00085, b1 = 0.012): Float64Array {
    const s0 = Math.sqrt(b0), s1 = Math.sqrt(b1), abs = new Float64Array(T)
    let cp = 1
    for (let i = 0; i < T; i++) {
        const beta = Math.fround((s0 + (s1 - s0) * i / (T - 1)) ** 2) // diffusers builds the betas in float32
        cp *= 1 - beta; abs[i] = Math.sqrt(cp)
    }
    // rescale_betas_zero_snr
    const a0 = abs[0], aT = abs[T - 1], ab = new Float64Array(T)
    for (let i = 0; i < T; i++) { const v = (abs[i] - aT) * a0 / (a0 - aT); ab[i] = v * v }
    const ac = new Float64Array(T); ac[0] = ab[0]
    for (let i = 1; i < T; i++) ac[i] = ac[i - 1] * (ab[i] / ab[i - 1])
    return ac
}
export const ddimTimesteps = (n: number, T = 1000) => Array.from({length: n}, (_, i) => Math.round(T - i * T / n) - 1)
export function ddimStep(ac: Float64Array, v: ArrayLike<number>, t: number, x: Float32Array, n: number, T = 1000) {
    const prev = t - Math.floor(T / n)
    const at = ac[t], ap = prev >= 0 ? ac[prev] : ac[0]
    const sa = Math.sqrt(at), sb = Math.sqrt(1 - at), pa = Math.sqrt(ap), pb = Math.sqrt(1 - ap)
    const out = new Float32Array(x.length)
    for (let i = 0; i < x.length; i++) {
        const x0 = sa * x[i] - sb * v[i], eps = sa * v[i] + sb * x[i]
        out[i] = pa * x0 + pb * eps
    }
    return out
}

// ---------- seeded gaussian noise (mulberry32 + Box-Muller) ----------
export function gaussian(n: number, seed = 2024) {
    let s = seed >>> 0
    const rnd = () => {
        s = s + 0x6D2B79F5 >>> 0; let t = s
        t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61)
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
    const out = new Float32Array(n)
    for (let i = 0; i < n; i += 2) {
        const u = Math.max(rnd(), 1e-12), r = Math.sqrt(-2 * Math.log(u)), a = 2 * Math.PI * rnd()
        out[i] = r * Math.cos(a); if (i + 1 < n) out[i + 1] = r * Math.sin(a)
    }
    return out
}

// ---------- resampling, planar CHW float32 ----------
// PyTorch F.interpolate(mode='bilinear', align_corners=False, antialias=True) weights (the same as PIL's).
function aaWeights(inSize: number, outSize: number) {
    const scale = inSize / outSize, support = scale >= 1 ? scale : 1, inv = scale >= 1 ? 1 / scale : 1
    const idx: number[] = [], w: number[][] = []
    for (let i = 0; i < outSize; i++) {
        const c = scale * (i + 0.5)
        const xmin = Math.max(Math.trunc(c - support + 0.5), 0), xmax = Math.min(Math.trunc(c + support + 0.5), inSize)
        const ws: number[] = []; let sum = 0
        for (let j = xmin; j < xmax; j++) { const v = Math.max(0, 1 - Math.abs((j - c + 0.5) * inv)); ws.push(v); sum += v }
        idx.push(xmin); w.push(ws.map(v => sum ? v / sum : 0))
    }
    return {idx, w}
}
// PyTorch bilinear, align_corners=False, no antialias.
function bilWeights(inSize: number, outSize: number) {
    const scale = inSize / outSize, idx: number[] = [], w: number[][] = []
    for (let i = 0; i < outSize; i++) {
        const src = Math.max(scale * (i + 0.5) - 0.5, 0), i0 = Math.min(Math.floor(src), inSize - 1), i1 = Math.min(i0 + 1, inSize - 1), l = src - i0
        idx.push(i0); w.push(i1 === i0 ? [1] : [1 - l, l])
    }
    return {idx, w}
}
function resample(src: Float32Array, C: number, H: number, W: number, OH: number, OW: number, aa: boolean) {
    const fx = (aa ? aaWeights : bilWeights)(W, OW), fy = (aa ? aaWeights : bilWeights)(H, OH)
    const tmp = new Float32Array(C * H * OW), out = new Float32Array(C * OH * OW)
    for (let c = 0; c < C; c++) for (let y = 0; y < H; y++) {
        const row = c * H * W + y * W, orow = c * H * OW + y * OW
        for (let x = 0; x < OW; x++) {
            const ws = fx.w[x], i0 = fx.idx[x]; let s = 0
            for (let k = 0; k < ws.length; k++) s += ws[k] * src[row + i0 + k]
            tmp[orow + x] = s
        }
    }
    for (let c = 0; c < C; c++) for (let y = 0; y < OH; y++) {
        const ws = fy.w[y], i0 = fy.idx[y], orow = c * OH * OW + y * OW
        for (let x = 0; x < OW; x++) {
            let s = 0
            for (let k = 0; k < ws.length; k++) s += ws[k] * tmp[c * H * OW + (i0 + k) * OW + x]
            out[orow + x] = s
        }
    }
    return out
}

function preprocess(rgba: ArrayLike<number>, W: number, H: number, res: number) {
    const n = W * H, chw = new Float32Array(3 * n)
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) chw[c * n + i] = rgba[4 * i + c] / 255
    const m = Math.max(W, H), nh = Math.floor(H * res / m), nw = Math.floor(W * res / m)
    const r = resample(chw, 3, H, W, nh, nw, true)
    const PH = nh + (8 - nh % 8) % 8, PW = nw + (8 - nw % 8) % 8
    const out = new Float32Array(3 * PH * PW)
    for (let c = 0; c < 3; c++) for (let y = 0; y < PH; y++) {
        const sy = Math.min(y, nh - 1)
        for (let x = 0; x < PW; x++) out[c * PH * PW + y * PW + x] = r[c * nh * nw + sy * nw + Math.min(x, nw - 1)] * 2 - 1
    }
    return {data: out, nh, nw, PH, PW}
}

const clip1 = (v: number) => v < -1 ? -1 : v > 1 ? 1 : v
function normalizeNormals(chw: Float32Array, n: number) {
    for (let i = 0; i < n; i++) {
        const a = chw[i], b = chw[n + i], c = chw[2 * n + i], l = Math.max(Math.hypot(a, b, c), 1e-6)
        chw[i] = a / l; chw[n + i] = b / l; chw[2 * n + i] = c / l
    }
}

// ---------- model loading ----------
// The Cache API is missing on http, and reading `caches` throws in sandboxed (opaque-origin) documents.
async function openCache(name: string | null) {
    if (!name) return null
    try { return await globalThis.caches.open(name) } catch (e) { return null }
}
async function fetchBytes(url: string, onBytes: ((n: number, cached: boolean) => void) | null, cache: Cache | null) {
    let res = cache ? await cache.match(url).catch(() => undefined) : undefined
    const cached = !!res
    if (!res) {
        res = await fetch(url)
        if (!res.ok) throw new Error(`${res.status} ${url}`)
        if (cache) await cache.put(url, res.clone()).catch(() => undefined) // quota or opaque origin
    }
    const reader = res.body!.getReader(), parts: Uint8Array[] = []
    let got = 0
    for (;;) {
        const {done, value} = await reader.read(); if (done) break
        parts.push(value); got += value.length; onBytes?.(value.length, cached)
    }
    const out = new Uint8Array(got); let o = 0
    for (const p of parts) { out.set(p, o); o += p.length }
    return out
}

export interface MarigoldProgress {key: string, loaded: number, total: number, cached: boolean}

export class MarigoldWeb {
    sessions: Record<string, any> = {}
    private _ac = alphasCumprod()
    private _index: any = null

    /**
     * @param ort - the onnxruntime-web module (`onnxruntime-web/webgpu`)
     * @param models - URL of the model set index
     * @param cacheName - Cache API store for the model files (about 1.9 GB per task), null to not cache
     */
    constructor(public ort: any, public models = MARIGOLD_MODELS, public cacheName: string | null = 'marigold-v1.1-fp16') {}

    /** WebGPU with fp16 shaders is required (the UNets are fp16). */
    static async isSupported() {
        const gpu = (navigator as any).gpu
        const adapter = gpu ? await gpu.requestAdapter().catch(() => null) : null
        return !!adapter?.features.has('shader-f16')
    }

    private async _session(key: string, onProgress?: (p: MarigoldProgress) => void) {
        if (this.sessions[key]) return this.sessions[key]
        if (!this._index) {
            const r = await fetch(this.models); if (!r.ok) throw new Error(`${r.status} ${this.models}`)
            this._index = await r.json()
            if (this._index.decoderOutput !== 'raw') throw new Error('unsupported model set ' + this.models)
        }
        const m = this._index.models[key]; if (!m) throw new Error('model set has no ' + key)
        const cache = await openCache(this.cacheName), rel = (u: string) => new URL(u, this.models).href
        const total = m.externalData.reduce((a: number, d: any) => a + d.size, 0)
        let got = 0
        const prog = (n: number, cached: boolean) => { got += n; onProgress?.({key, loaded: got, total, cached}) }
        const graph = await fetchBytes(rel(m.graph), null, cache)
        const externalData = []
        for (const d of m.externalData) externalData.push({path: d.path, data: await fetchBytes(rel(d.url), prog, cache)})
        this.sessions[key] = await this.ort.InferenceSession.create(graph, {executionProviders: ['webgpu'], graphOptimizationLevel: 'all', externalData})
        return this.sessions[key]
    }

    /**
     * Loads the shared VAE and the task's UNet (each UNet holds about 1.7 GB of GPU memory; other tasks' UNets are released).
     * @param decoder - 'full' (the SD VAE) or 'tiny' (TAESD: about 14x faster decode, approximate)
     */
    async load(task: MarigoldTask, onProgress?: (p: MarigoldProgress) => void, decoder: 'full' | 'tiny' = 'full') {
        for (const k of Object.keys(MARIGOLD_TASKS) as MarigoldTask[]) if (k !== task) await this.unload(k)
        await this._session('vae_encoder', onProgress)
        await this._session(decoder === 'tiny' ? 'taesd_decoder' : 'vae_decoder', onProgress)
        await this._session(MARIGOLD_TASKS[task].unet, onProgress)
    }
    async unload(task: MarigoldTask) {
        const key = MARIGOLD_TASKS[task].unet
        if (this.sessions[key]) { await this.sessions[key].release(); delete this.sessions[key] }
    }
    async dispose() {
        for (const s of Object.values(this.sessions)) await s.release()
        this.sessions = {}
    }

    /**
     * Runs one task on an RGBA image (rows top to bottom). Call {@link load} for the task first.
     * @param steps - DDIM steps; 4 is the model default (1 to 2 run, but lose detail)
     * @param resolution - processing resolution of the long edge; 768 is the model default
     */
    async predict(rgba: ArrayLike<number>, W: number, H: number, {task = 'normals' as MarigoldTask, steps = 4, resolution = 768, seed = 2024,
        decoder = 'full' as 'full' | 'tiny', onStep = undefined as ((i: number, n: number) => void) | undefined} = {}): Promise<MarigoldResult> {
        const {ort} = this, t = MARIGOLD_TASKS[task], T = t.targets.length, tm: Record<string, number> = {}
        const enc = this.sessions.vae_encoder, dec = this.sessions[decoder === 'tiny' ? 'taesd_decoder' : 'vae_decoder'], unet = this.sessions[t.unet]
        if (!enc || !dec || !unet) throw new Error(`call load('${task}') first`)
        let t0 = performance.now()
        const pre = preprocess(rgba, W, H, resolution)
        const h = pre.PH / 8, w = pre.PW / 8, L = 4 * h * w
        tm.pre = performance.now() - t0; t0 = performance.now()
        const lat = (await enc.run({image: new ort.Tensor('float32', pre.data, [1, 3, pre.PH, pre.PW])})).latent.data as Float32Array
        tm.encode = performance.now() - t0; t0 = performance.now()
        let x = gaussian(T * L, seed)
        const sample = new Float32Array((1 + T) * L), ts = ddimTimesteps(steps)
        for (let i = 0; i < ts.length; i++) {
            sample.set(lat, 0); sample.set(x, L)
            const out = await unet.run({sample: new ort.Tensor('float32', sample, [1, 4 * (1 + T), h, w]), timestep: new ort.Tensor('int64', BigInt64Array.from([BigInt(ts[i])]), [1])})
            x = ddimStep(this._ac, out.out.data, ts[i], x, steps)
            onStep?.(i + 1, ts.length)
        }
        tm.unet = performance.now() - t0; t0 = performance.now()
        const maps: Record<string, Float32Array> = {}, n = pre.nh * pre.nw, P = pre.PH * pre.PW
        for (let k = 0; k < T; k++) {
            const img = (await dec.run({latent: new ort.Tensor('float32', x.slice(k * L, (k + 1) * L), [1, 4, h, w])})).image.data as Float32Array // 3 x PH x PW, raw
            const tg = t.targets[k], C = tg.space === 'depth' ? 1 : 3
            let crop = new Float32Array(C * n)
            for (let y = 0; y < pre.nh; y++) for (let xx = 0; xx < pre.nw; xx++) {
                const s = y * pre.PW + xx, o = y * pre.nw + xx
                if (C === 1) crop[o] = (clip1((img[s] + img[P + s] + img[2 * P + s]) / 3) + 1) / 2
                else for (let c = 0; c < 3; c++) crop[c * n + o] = tg.space === 'normals' ? clip1(img[c * P + s]) : (clip1(img[c * P + s]) + 1) / 2
            }
            if (tg.space === 'normals') normalizeNormals(crop, n)
            if (H !== pre.nh || W !== pre.nw) {
                crop = resample(crop, C, pre.nh, pre.nw, H, W, false)
                if (tg.space === 'normals') normalizeNormals(crop, H * W)
            }
            if (C === 1) { maps[tg.name] = crop; continue }
            const N = H * W, hwc = new Float32Array(3 * N)
            for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) hwc[3 * i + c] = crop[c * N + i]
            if (tg.sub) tg.sub.forEach((s, ci) => { if (s) maps[s] = crop.slice(ci * N, (ci + 1) * N) })
            else maps[tg.name] = hwc
        }
        tm.decode = performance.now() - t0
        return {width: W, height: H, maps, timings: tm}
    }
}
