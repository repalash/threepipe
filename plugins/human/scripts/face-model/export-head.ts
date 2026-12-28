// Exports the CPU side of the MIT licensed "Nobody" head (https://github.com/EddizEge/nobody) as plain arrays.
import fs from 'node:fs'
const R = process.env.NOBODY + '/src/'
const {kafaKur} = await import(R + 'kafes/kafa.ts'), {ADAM} = await import(R + 'sozlesme/kisi.ts'), {kilIs} = await import(R + 'sayfa/kil_is.ts')
const {acikKayma, halBul, kaymaUygula} = await import(R + 'goz/kapak_oynat.ts'), {irisKur, IRIS} = await import(R + 'goz/iris.ts'), {damarKur, DAMAR} = await import(R + 'goz/damar.ts')
const {BOLGELER} = await import(R + 'sozlesme/kafa.ts'), {dik} = await import(R + 'giysi/dik.ts'), {TISORT} = await import(R + 'giysi/kalip.ts')
const out = process.argv[2]; fs.mkdirSync(out, {recursive: true})
const meta: any = {files: {}}, put = (n: string, a: any) => { fs.writeFileSync(`${out}/${n}.bin`, Buffer.from(a.buffer, a.byteOffset, a.byteLength)); meta.files[n] = [a.constructor.name, a.length] }
const YAS = +(process.argv[3] ?? 58), KISI = {...ADAM, yas: YAS}, K: any = kafaKur(YAS === 58 ? ADAM : KISI); meta.age = YAS
const acik = K.konum.slice(); kaymaUygula(acik, acikKayma(K, {L: halBul(1, [0, 0]), R: halBul(1, [0, 0])}))
{ const {kapakOynat} = await import(R + 'goz/kapak_oynat.ts'), a0 = K.konum.slice(); kaymaUygula(a0, kapakOynat(K, 1, 1)); for (const [n, a] of [['blinkHalf', 0.5], ['blink', 0]] as const) { const q = K.konum.slice(); kaymaUygula(q, kapakOynat(K, a, a)); put(n, q.map((v: number, i: number) => v - a0[i])) } } put('position', acik); put('uv', K.uv); put('index', K.ucgen); put('unique', K.asil); put('region', K.bolge); put('thickness', K.kalinlik)
for (const m of Object.keys(K.maske)) put('mask_' + m, K.maske[m])
meta.regions = BOLGELER; meta.eyes = K.goz
const Kopen = {...K, konum: acik}
// hair
const f16 = new Float16Array(2), u32 = new Uint32Array(f16.buffer), i16 = new Int16Array(u32.buffer), u16 = new Uint16Array(u32.buffer)
const h2 = (v: number) => (u32[0] = v, [f16[0], f16[1]]), sn = (v: number) => (u32[0] = v, [Math.max(-1, i16[0] / 32767), Math.max(-1, i16[1] / 32767)]), un = (v: number) => (u32[0] = v, [u16[0] / 65535, u16[1] / 65535])
const rast = (x: number) => { let h = (Math.imul(x, 747796405) + 2891336453) >>> 0; h = Math.imul(((h >>> ((h >>> 28) + 4)) ^ h) >>> 0, 277803737) >>> 0; return (((h >>> 22) ^ h) >>> 0) / 4294967296 }
type V = [number, number, number]
const add = (a: V, b: V, s = 1): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a: V) => Math.hypot(...a), norm = (a: V): V => mul(a, 1 / (len(a) || 1))
const P = acik, v3 = (i: number): V => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]
const N = new Float64Array(P.length); for (let t = 0; t < K.ucgen.length; t += 3) { const [a, b, c] = [K.ucgen[t], K.ucgen[t + 1], K.ucgen[t + 2]], n = cross(add(v3(b), v3(a), -1), add(v3(c), v3(a), -1)); for (const i of [a, b, c]) for (let k = 0; k < 3; k++) N[3 * K.asil[i] + k] += n[k] }
const n3 = (i: number): V => norm([N[3 * K.asil[i]], N[3 * K.asil[i] + 1], N[3 * K.asil[i] + 2]])
const nor = new Float32Array(P.length); for (let i = 0; i < P.length / 3; i++) nor.set(n3(i), 3 * i); put('normal', nor)
const taper = (tur: number, t: number) => tur === 0 ? 1 : tur === 1 ? 1 - 0.72 * t * t : tur === 2 || tur === 5 ? Math.max(1 - t ** 2.5, 0.08) : 1 - 0.92 * t ** 1.25
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const pts: number[] = [], rad: number[] = [], cnt: number[] = [], radius: number[] = [], pig: number[] = [], kind: number[] = [], rnd: number[] = [], tri: number[] = [], bary: number[] = []
for (const yari of ['sac', 'oteki']) {
    const {teller} = kilIs({kafa: K, kisi: ADAM, bakis: {L: [0, 0], R: [0, 0]}, yari} as any) as any, T = teller.tel, n = T.length / 12
    for (let i = 0; i < n; i++) {
        const q = T.subarray(12 * i, 12 * i + 12), tur = q[7] & 255, m = Math.min((q[7] >> 8) & 255, 8), toh = q[7] >>> 16
        const [ia, ib, ic] = [K.ucgen[3 * q[0]], K.ucgen[3 * q[0] + 1], K.ucgen[3 * q[0] + 2]], p0 = v3(ia), e1 = add(v3(ib), p0, -1), e2 = add(v3(ic), p0, -1), b = un(q[1])
        const Nn = norm(add(add(mul(n3(ia), 1 - b[0] - b[1]), n3(ib), b[0]), n3(ic), b[1])), y = sn(q[2]); let h = add(mul(e1, y[0]), e2, y[1]); h = norm(add(h, Nn, -dot(h, Nn)))
        const root = add(add(p0, e1, b[0]), e2, b[1]), A = h2(q[3]), BR = h2(q[4]), E = h2(q[5]), ku = h2(q[11]), ust = tur === 0 ? q[10] >>> 16 : 0
        if (ust > 0x0fff && ust < 0x8000) { const ow = (ust >> 12) / 7 * (1 - Math.min(1, Math.max(0, -8 * ku[0]))), bk = (ust >> 6) & 15; if (!bk) BR[1] *= 1 - ow; else BR[0] = mix(BR[0], 1.2 + 0.3 * bk, ow); E[0] = mix(E[0], 0.5 * E[0], ow); const s6 = (ust & 63) - 64 * ((ust & 63) >> 5), da = ow * (s6 * 0.0981748 - 0.0005 * E[1] * BR[0]); h = add(mul(h, Math.cos(da)), cross(Nn, h), Math.sin(da)) }
        if (!(BR[1] > 0) || !(BR[0] > 0)) continue
        const L = BR[0] * 1e-3, r0 = BR[1] * 1e-6, te = A[0], T0 = add(mul(h, Math.cos(te)), Nn, Math.sin(te)), Bn = add(mul(h, -Math.sin(te)), Nn, Math.cos(te)), esk = tur === 2 && E[0] > 0, KK = add(mul(Bn, esk ? -E[0] : E[0]), cross(Nn, h), E[1]), k = Math.max(len(KK), 1e-3), U = mul(KK, 1 / k), base = add(root, Nn, A[1] * 1e-3)
        const c = Math.max(m, 2)
        for (let j = 0; j < c; j++) {
            const t = j / (c - 1), s = j ? L * t : -0.0003; let Q = add(add(base, T0, Math.sin(k * s) / k), U, (1 - Math.cos(k * s)) / k)
            if (esk && t > 0.45) { const a1 = k * 0.45 * L, k2 = 1.25 * k, a2 = k2 * (t - 0.45) * L, T1 = add(mul(T0, Math.cos(a1)), U, Math.sin(a1)), U1 = add(mul(T0, Math.sin(a1)), U, -Math.cos(a1)); Q = add(add(add(add(base, T0, Math.sin(a1) / k), U, (1 - Math.cos(a1)) / k), T1, Math.sin(a2) / k2), U1, (1 - Math.cos(a2)) / k2) }
            pts.push(...Q); rad.push(taper(tur, t))
        }
        bary.push(b[0], b[1]); cnt.push(c); radius.push(r0); pig.push(...h2(q[6])); kind.push(tur); rnd.push(rast(toh)); tri.push(q[0])
    }
}
put('hair_points', new Float32Array(pts)); put('hair_taper', new Float32Array(rad)); put('hair_count', new Uint8Array(cnt)); put('hair_radius', new Float32Array(radius)); put('hair_pigment', new Float32Array(pig)); put('hair_kind', new Uint8Array(kind)); put('hair_triangle', new Uint32Array(tri)); put('hair_bary', new Float32Array(bary)); put('hair_random', new Float32Array(rnd))
meta.hair = {strands: cnt.length, points: pts.length / 3, kinds: ['scalp', 'beard', 'brow', 'lashUpper', 'lashLower', 'ear']}
for (const [s, k] of [['L', 11], ['R', 23]] as const) { const ir = irisKur((ADAM as any).tohum + k), dm = damarKur((ADAM as any).tohum + k, s === 'L' ? 1 : -1); put('iris_' + s, ir.renk[0].v); put('irisHeight_' + s, new Float32Array(ir.yukseklik[0].v)); put('veins_' + s, dm.keskin[0].v); put('veinsSoft_' + s, dm.yumusak[0].v); meta['iris_' + s] = [ir.renk[0].w, ir.renk[0].h, ir.yukseklik[0].w, ir.yukseklik[0].h]; meta['veins_' + s] = [dm.keskin[0].w, dm.keskin[0].h, dm.yumusak[0].w, dm.yumusak[0].h] }
meta.IRIS = IRIS; meta.DAMAR = DAMAR
const D: any = YAS === 58 ? dik(TISORT, Kopen) : dik(TISORT, {...kafaKur(ADAM), konum: (() => { const k58: any = kafaKur(ADAM), a = k58.konum.slice(); return a })()} as any); put('shirt_P', new Float32Array(D.P)); meta.shirt = Object.fromEntries(Object.entries(TISORT).filter(([, v]) => typeof v !== 'function'))
fs.writeFileSync(out + '/meta.json', JSON.stringify(meta, null, 1)); console.log(JSON.stringify(meta).slice(0, 2600))
