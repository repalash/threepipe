// Flat views of an HDRI, computed from its pixels (no GPU): a panorama band, a tiny planet (stereographic, ground in the
// middle), and a fisheye of the sky with the sun marked and the measurements. Tone mapped with three.js's ACES filmic
// (as the renders), exposure from the catalog (Poly Haven: 1), then sRGB.
// node scripts/sample-assets/hdri-views.mjs <in.hdr> <outPrefix> [exposure]   (TM=aces|neutral|clip|agx|tpagx, LOOK=punchy)
// The Poly Haven-matched top: TM=agx LOOK=punchy, exposure 1.6 (<prefix>-phtop.png); the 3D strip is the HDRI studio's
// polyhaven layout (examples/_hdri-studio ?layout=polyhaven&ground=checker&res=4k&exposure=1.6&tonemap=agx&look=punchy).
import fs from 'node:fs'
import {createRequire} from 'node:module'
const req = createRequire(import.meta.url)
const sharp = req('sharp')
const {RGBELoader} = await import('three/examples/jsm/loaders/RGBELoader.js')
const {EXRLoader} = await import('three/examples/jsm/loaders/EXRLoader.js')
const {FloatType} = await import('three')

const [input, prefix, exposureArg] = process.argv.slice(2)
const exposure = parseFloat(exposureArg || '1')
const buf = fs.readFileSync(input)
// .hdr (Radiance) or .exr (OpenEXR, ambientCG's previews)
const exr = /\.exr$/i.test(input)
const loader = exr ? new EXRLoader() : new RGBELoader(); loader.setDataType(FloatType)
const hdr = loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
const {width: W, height: H} = hdr
let data = hdr.data // RGBA floats, row 0 at the top for .hdr (three.js flips it on upload)
if (exr && hdr.flipY !== true) {
    // EXRLoader returns the rows bottom-up (it sets no flipY): turn them top-down like the .hdr
    const rows = new Float32Array(data.length), stride = W * 4
    for (let y = 0; y < H; y++) rows.set(data.subarray((H - 1 - y) * stride, (H - y) * stride), y * stride)
    data = rows
}
const ONLY_TOP = !!process.env.ONLY_TOP
// MEASURE: the light an open, upward floor gets (cosine-weighted mean luminance of the upper half), printed as JSON
if (process.env.MEASURE) {
    let sum = 0, wsum = 0
    for (let y = 0; y < H / 2; y++) {
        const lat = (0.5 - (y + 0.5) / H) * Math.PI, w = Math.cos(lat) * Math.sin(lat)
        for (let x = 0; x < W; x += 2) { const k = (y * W + x) * 4; sum += (0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]) * w; wsum += w }
    }
    console.log(JSON.stringify({floorLight: sum / wsum}))
    process.exit(0)
}

// bilinear sample at equirect (u, v), v = 0 at the top row, u wraps
function sample(u, v, out) {
    u = ((u % 1) + 1) % 1
    const x = u * W - 0.5, y = Math.min(H - 1, Math.max(0, v * H - 0.5))
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0
    const x1 = (x0 + 1) % W, xa = (x0 + W) % W, y1 = Math.min(H - 1, y0 + 1)
    for (let c = 0; c < 3; c++) {
        const a = data[(y0 * W + xa) * 4 + c], b = data[(y0 * W + x1) * 4 + c], d = data[(y1 * W + xa) * 4 + c], e = data[(y1 * W + x1) * 4 + c]
        out[c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy
    }
    return out
}
// direction -> equirect (three.js: u = atan(z, x) / 2pi + 0.5, v from the top)
function sampleDir(x, y, z, out) { return sample(Math.atan2(z, x) / (2 * Math.PI) + 0.5, 0.5 - Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI, out) }

// three.js ACESFilmicToneMapping (tonemapping_pars_fragment), then the sRGB transfer
const TM = process.env.TM || 'aces'
const srgb = v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)) }
// Khronos PBR Neutral (https://github.com/KhronosGroup/ToneMapping/blob/main/PBR_Neutral/README.md)
function neutral(r, g, b) {
    r *= exposure; g *= exposure; b *= exposure
    const start = 0.8 - 0.04, desat = 0.15
    const x = Math.min(r, g, b), offset = x < 0.08 ? x - 6.25 * x * x : 0.04
    r -= offset; g -= offset; b -= offset
    const peak = Math.max(r, g, b)
    if (peak < start) return [r, g, b].map(srgb)
    const d = 1 - start, np = 1 - d * d / (peak + d - start), k = np / peak
    r *= k; g *= k; b *= k
    const t = 1 - 1 / (desat * (peak - np) + 1)
    return [r, g, b].map(v => srgb(v * (1 - t) + np * t))
}
// three.js's AgXToneMapping (tonemapping_pars_fragment), GLSL mat3 columns written out
const col = (m, v) => [m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]]
const SRGB_TO_2020 = [[0.6274, 0.0691, 0.0164], [0.3293, 0.9195, 0.0880], [0.0433, 0.0113, 0.8956]]
const R2020_TO_SRGB = [[1.6605, -0.1246, -0.0182], [-0.5876, 1.1329, -0.1006], [-0.0728, -0.0083, 1.1187]]
const AGX_IN = [[0.856627153315983, 0.137318972929847, 0.11189821299995], [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859]]
const AGX_OUT = [[1.1271005818144368, -0.1413297634984383, -0.14132976349843826], [-0.11060664309660323, 1.157823702216272, -0.11060664309660294], [-0.016493938717834573, -0.016493938717834257, 1.2519364065950405]]
function agx(r, g, b) {
    let c = col(AGX_IN, col(SRGB_TO_2020, [r * exposure, g * exposure, b * exposure]))
    const minEv = -12.47393, maxEv = 4.026069
    c = c.map(v => Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) - minEv) / (maxEv - minEv))))
    c = c.map(x => { const x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232 })
    if (process.env.LOOK === 'punchy') {
        // AgX 'Punchy' look (iolite / Filament agxLook: slope 1, power 1.35, saturation 1.4), after the sigmoid
        c = c.map(v => Math.pow(Math.max(0, v), 1.35))
        const luma = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
        c = c.map(v => luma + 1.4 * (v - luma))
    }
    c = col(AGX_OUT, c).map(v => Math.pow(Math.max(0, v), 2.2))
    return col(R2020_TO_SRGB, c).map(srgb)
}
// threepipe's TonemapPlugin chain (TonemapPlugin.pars.glsl): three.js's curve, then contrast around 0.5, then
// saturation (Rec. 709 luma), on the display-linear result, before the sRGB encoding. TP_CONTRAST, TP_SATURATION.
function threepipeAgx(r, g, b) {
    const cst = parseFloat(process.env.TP_CONTRAST || '1'), sat = parseFloat(process.env.TP_SATURATION || '1')
    const save = process.env.LOOK; process.env.LOOK = ''
    let c = agxLinear(r, g, b)
    process.env.LOOK = save
    c = c.map(v => (v - 0.5) * cst + 0.5)
    const i = 0.2125 * c[0] + 0.7154 * c[1] + 0.0721 * c[2]
    return c.map(v => srgb(i + (v - i) * sat))
}
function agxLinear(r, g, b) {
    let c = col(AGX_IN, col(SRGB_TO_2020, [r * exposure, g * exposure, b * exposure]))
    const minEv = -12.47393, maxEv = 4.026069
    c = c.map(v => Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) - minEv) / (maxEv - minEv))))
    c = c.map(x => { const x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232 })
    c = col(AGX_OUT, c).map(v => Math.pow(Math.max(0, v), 2.2))
    return col(R2020_TO_SRGB, c).map(v => Math.min(1, Math.max(0, v)))
}
function tonemap(r, g, b) {
    if (TM === 'tpagx') return threepipeAgx(r, g, b)
    if (TM === 'agx') return agx(r, g, b)
    if (TM === 'neutral') return neutral(r, g, b)
    if (TM === 'clip') return [r, g, b].map(v => srgb(v * exposure))
    return aces(r, g, b)
}
function aces(r, g, b) {
    const k = exposure / 0.6
    r *= k; g *= k; b *= k
    // ACESInputMat (GLSL column-major)
    let a0 = 0.59719 * r + 0.35458 * g + 0.04823 * b, a1 = 0.07600 * r + 0.90834 * g + 0.01566 * b, a2 = 0.02840 * r + 0.13383 * g + 0.83777 * b
    const fit = v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)
    a0 = fit(a0); a1 = fit(a1); a2 = fit(a2)
    const o = [1.60475 * a0 - 0.53108 * a1 - 0.07367 * a2, -0.10208 * a0 + 1.10813 * a1 - 0.00605 * a2, -0.00327 * a0 - 0.07276 * a1 + 1.07602 * a2]
    return o.map(v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)) })
}
async function write(name, w, h, pixel) {
    const out = Buffer.alloc(w * h * 3), c = [0, 0, 0], ss = 2 // 2x2 supersampling
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, n = 0
        for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
            if (!pixel((x + (sx + 0.5) / ss) / w, (y + (sy + 0.5) / ss) / h, c)) continue
            r += c[0]; g += c[1]; b += c[2]; n++
        }
        const k = (y * w + x) * 3
        if (!n) { out[k] = out[k + 1] = out[k + 2] = 24; continue }
        const t = tonemap(r / n, g / n, b / n)
        out[k] = t[0]; out[k + 1] = t[1]; out[k + 2] = t[2]
    }
    await sharp(out, {raw: {width: w, height: h, channels: 3}}).png().toFile(name)
}

// the sun: the brightest pixel above the horizon; the band and the planet turn so it is off to the side
let peak = -1, sunU = 0.5, sunV = 0.25
for (let y = 0; y < H / 2; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, l = 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]
    if (l > peak) { peak = l; sunU = (x + 0.5) / W; sunV = (y + 0.5) / H }
}
const sunEl = (0.5 - sunV) * 180
// auto exposure: 0.18 over the solid-angle weighted log-average luminance, times AUTO_K (calibrated on Poly Haven's
// thumbnails: Venice sunset at 1.4)
{
    let ls = 0, ws = 0
    for (let y = 0; y < H; y++) { const w = Math.cos((0.5 - (y + 0.5) / H) * Math.PI); for (let x = 0; x < W; x += 2) { const k = (y * W + x) * 4; ls += Math.log(1e-4 + 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2]) * w; ws += w } }
    const logAverage = Math.exp(ls / ws)
    fs.writeFileSync(prefix + '-exposure.json', JSON.stringify({logAverage}))
}

if (ONLY_TOP) {
    await write(prefix + '-phtop.png', 1024, 512, (x, y, c) => sample(x, y, c))
    console.log(prefix, 'top')
    process.exit(0)
}
// 1. panorama band: the whole 360 degrees from 35 below to 55 above the horizon, the sun a third in from the left
await write(prefix + '-band.png', 2048, 512, (x, y, c) => sample(sunU - 1 / 3 + x, (0.5 - 55 / 180) + y * (90 / 180), c))

// 2. tiny planet: stereographic projection looking straight down, the ground in the middle, the sky round it
await write(prefix + '-planet.png', 1024, 1024, (x, y, c) => {
    const px = (x - 0.5) * 2, py = (y - 0.5) * 2, r = Math.hypot(px, py)
    const theta = 2 * Math.atan(r / 0.62), lon = Math.atan2(py, px) + (sunU - 0.5) * 2 * Math.PI // angle from straight down
    return sampleDir(Math.sin(theta) * Math.cos(lon), -Math.cos(theta), Math.sin(theta) * Math.sin(lon), c)
})

// 3. fisheye of the sky (equidistant, zenith in the middle, horizon at the rim), north up (u = 0.5 up)
await write(prefix + '-sky.png', 1024, 1024, (x, y, c) => {
    const px = (x - 0.5) * 2, py = (y - 0.5) * 2, r = Math.hypot(px, py)
    if (r > 1) return false
    const theta = r * Math.PI / 2, lon = Math.atan2(py, px) - Math.PI / 2
    return sampleDir(Math.sin(theta) * Math.cos(lon), Math.cos(theta), Math.sin(theta) * Math.sin(lon), c)
})
// where the sun sits on the fisheye: invert the mapping above
const sunLon = (sunU - 0.5) * 2 * Math.PI, sunTheta = Math.PI / 2 - sunEl * Math.PI / 180
const ang = sunLon + Math.PI / 2, rr = sunTheta / (Math.PI / 2)
fs.writeFileSync(prefix + '-sun.json', JSON.stringify({sunU, sunV, elevation: sunEl, fisheye: {x: 0.5 + Math.cos(ang) * rr / 2, y: 0.5 + Math.sin(ang) * rr / 2}, peak}))
console.log(prefix, 'sun', sunEl.toFixed(1), 'deg up, peak', peak.toFixed(1))

// 4. the skybox view, as a 360 player shows it: a perspective (rectilinear) camera at the horizon, 100 degrees across,
// tilted up a little, turned so the sun is a third of the way in from one side. Wide band for the top of a preview.
{
    const w = 2048, h = 800, hfov = 100 * Math.PI / 180, pitch = 6 * Math.PI / 180
    const sunPhi = (sunU - 0.5) * 2 * Math.PI, yaw = sunPhi + 30 * Math.PI / 180
    const f = [Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)]
    const r = [-Math.sin(yaw), 0, Math.cos(yaw)] // right, horizontal
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]] // up = right x forward
    const tx = Math.tan(hfov / 2), ty = tx * h / w
    await write(prefix + '-view.png', w, h, (x, y, c) => {
        const px = (2 * x - 1) * tx, py = (1 - 2 * y) * ty
        const d = [f[0] + px * r[0] + py * u[0], f[1] + px * r[1] + py * u[1], f[2] + px * r[2] + py * u[2]]
        const l = Math.hypot(d[0], d[1], d[2])
        return sampleDir(d[0] / l, d[1] / l, d[2] / l, c)
    })
}

// 5. Poly Haven's thumbnail top: the equirect panorama itself, 180 degrees wide and 90 tall (45 above to 45 below the
// horizon), centred on the sun
await write(prefix + '-phtop.png', 1024, 512, (x, y, c) => sample(x, y, c)) // the panorama as stored, as Poly Haven shows it
