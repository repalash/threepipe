import {describe, expect, it} from 'vitest'
import {DataUtils, SphereGeometry} from 'three'
import {FACE_LINES, FaceModel, HAIR_COLORS, randomFace, smoothNormals} from '../../plugins/character-creator/src'
import {IRIS_COLORS} from '../../plugins/human/src'

/** A ball as a head, with two modes: 0 makes it wider, 1 taller. With `body` its lower half does not move, and all of it is neck */
async function ball(body = false) {
    const g = new SphereGeometry(0.1, 64, 48), p = g.attributes.position, n = p.count, at = new Map<string, number>()
    const unique = Uint32Array.from({length: n}, (_, i) => {
        const key = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1e5)).join()
        if (!at.has(key)) at.set(key, i)
        return at.get(key)!
    })
    const own = [...unique.keys()].filter(i => unique[i] === i), u16 = (a: ArrayLike<number>) => Uint16Array.from(a, v => Math.round((v + 0.1) / 0.2 * 65535))
    // the vertices of the low mesh are those of the ball
    const modes = new Int8Array(2 * 3 * n)
    for (let i = 0; i < n; i++) {
        modes[3 * i] = Math.round(1270 * p.getX(i))
        modes[3 * (n + i) + 1] = Math.round(1270 * p.getY(i))
    }
    const index = (list: number[]) => Uint16Array.from(list.flatMap(i => [i, i])), weight = (list: number[]) => Uint16Array.from(list.flatMap(() => [32768, 32767]))
    const half = (a: number[]) => Uint16Array.from(a, v => DataUtils.toHalfFloat(v)), eyes = [[0.03, 0, 0.093], [-0.03, 0, 0.093]], lids = own.slice(0, 5)
    const files: Record<string, ArrayBufferView | object> = {
        'model.json': {
            modes: {count: 2, vertices: n, scale: [0.01, 0.01]}, decoder: {layers: [[8, 2]], latent: 2}, sliders: ['faceWidth', 'faceLength'], start: [0, 0], neighbours: 2, ages: [24, 58, 90],
            eyes: {24: eyes, 58: eyes, 90: eyes}, eyeRadius: 0.0116, places: {nose: [0, -0.02, 0.098], mouth: [0, -0.05, 0.086], earL: [0.1, 0, 0], earR: [-0.1, 0, 0]}, position: {min: [-0.1, -0.1, -0.1], size: [0.2, 0.2, 0.2]}, age58: {scale: 0.01}, age90: {scale: 0.02}, ['morph_blink24']: {scale: 0.001},
        },
        index: Uint32Array.from(g.index!.array), unique, uv: Uint16Array.from(g.attributes.uv.array, v => 65535 * v), modes, sliders: new Float32Array([1, 0, 0, 1]), position: u16(p.array), fade: Uint8Array.from({length: n}, (_, i) => body && p.getY(i) < 0 ? 0 : 255), throat: new Uint8Array(n).fill(body ? 255 : 0),
        ['move_index']: index(own), ['move_weight']: weight(own), lids: Uint32Array.from(lids), ['blink_index']: index(lids), ['blink_weight']: weight(lids), ['blinkHalf_index']: index(lids), ['blinkHalf_weight']: weight(lids),
        // latent 0 and 1, woman, man, four groups: to the two modes
        decoder: half([1, 0, 0, 1, 0.5, 0, -0.5, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0]),
        age58: new Int16Array(3 * n).fill(32767), age90: new Int16Array(3 * n).fill(32767), ['morph_blink24']: new Int16Array(3 * n),
    }
    const asked: string[] = []
    const model = await FaceModel.Load(async name => {
        asked.push(name)
        const f = files[name.replace('.bin', '')]
        if (!f) throw new Error('no file ' + name)
        return name.endsWith('.json') ? new TextEncoder().encode(JSON.stringify(f)).buffer as ArrayBuffer : (f as Uint8Array).slice().buffer as ArrayBuffer
    })
    return {model, asked, count: n, rest: p.array}
}
const widest = (p: ArrayLike<number>, k: number) => Math.max(...Array.from({length: p.length / 3}, (_, i) => p[3 * i + k]))

describe('FaceModel', () => {
    it('gives the same person for the same seed, and others for others', async() => {
        const {model} = await ball()
        const a = model.identity({seed: 3}), b = model.identity({seed: 3}), c = model.identity({seed: 4})
        expect([...a]).toEqual([...b])
        expect([...a]).not.toEqual([...c])
        // without variety all of a group are its average
        expect([...model.identity({seed: 3, variety: 0})]).toEqual([...model.identity({seed: 4, variety: 0})])
        expect(model.identity({variety: 0, feminine: 1})[0]).toBeGreaterThan(model.identity({variety: 0, feminine: 0})[0])
        expect(model.identity({variety: 0, ancestry: [1, 0, 0, 0]})[1]).toBeGreaterThan(model.identity({variety: 0, ancestry: [0, 0, 0, 1]})[1])
    })

    it('moves the head with its sliders, by name', async() => {
        const {model, rest} = await ball()
        expect(model.sliders).toEqual(['faceWidth', 'faceLength'])
        const none = await model.shape([0, 0]), wide = await model.shape(model.identity({modes: [0, 0], shape: {faceWidth: 1}}))
        expect(widest(none.position, 0)).toBeCloseTo(widest(rest, 0), 4)
        expect(widest(wide.position, 0) - widest(none.position, 0)).toBeGreaterThan(0.004)
        expect(widest(wide.position, 1)).toBeCloseTo(widest(none.position, 1), 3)
        expect(() => model.identity({shape: {nose: 1} as any})).toThrow('faceWidth')
    })

    it('moves each vertex by its place only, also where the mesh is dense', async() => {
        // the triangles of a ball are very uneven near its poles: an average over neighbours would leave scratches there
        const {model, rest} = await ball(), {position} = await model.shape([2, 0])
        for (let i = 0; i < rest.length; i += 3) {
            if (rest[i + 2] > 0.05) continue // not around the eyes
            expect(Math.abs(position[i] - 1.2 * rest[i])).toBeLessThan(1.2e-4)
            expect(Math.abs(position[i + 1] - rest[i + 1])).toBeLessThan(1e-5)
        }
    })

    it('leaves the body where it is when the neck gets slim', async() => {
        const {model, rest} = await ball(true), {position} = await model.shape([1, 1], 24, {neck: 0})
        let slimmer = 0
        for (let i = 0; i < rest.length; i += 3) {
            const moved = Math.hypot(position[i] - rest[i], position[i + 1] - rest[i + 1], position[i + 2] - rest[i + 2])
            if (rest[i + 1] < 0) expect(moved).toBeLessThan(1e-5)
            else if (moved > 0.002) slimmer++
        }
        expect(slimmer).toBeGreaterThan(100)
    })

    it('keeps doubled vertices together and the skin on the eyeballs', async() => {
        const {model, rest} = await ball(), {position, eyes} = await model.shape([2, 1])
        model.unique.forEach((u, i) => {
            for (let k = 0; k < 3; k++) expect(position[3 * i + k]).toBeCloseTo(position[3 * u + k], 5)
        })
        model.info.eyes[24].forEach((c, e) => {
            for (let i = 0; i < position.length; i += 3) {
                const before = Math.hypot(rest[i] - c[0], rest[i + 1] - c[1], rest[i + 2] - c[2])
                if (before < 0.0145) expect(Math.hypot(position[i] - eyes[e][0], position[i + 1] - eyes[e][1], position[i + 2] - eyes[e][2])).toBeCloseTo(before, 4)
            }
        })
    })

    it('adds the surface of a scan to the shape', async() => {
        const {model} = await ball(), surface = new Float32Array(3 * model.count)
        for (let i = 0; i < model.count; i++) surface[3 * i + 1] = 0.004
        const a = await model.shape([1, 0]), b = await model.shape([1, 0], 24, {surface}), c = await model.shape([1, 0])
        for (let i = 0; i < model.count; i++) {
            expect(b.position[3 * i]).toBeCloseTo(a.position[3 * i], 6)
            expect(b.position[3 * i + 1] - a.position[3 * i + 1]).toBeCloseTo(0.004, 5)
        }
        // and it does not stay
        expect([...c.position]).toEqual([...a.position])
    })

    it('mixes ages, and loads only those it needs', async() => {
        const {model, asked} = await ball(), x = async(age: number) => widest((await model.shape([0, 0], age)).position, 0)
        const young = await x(24)
        expect(asked.some(n => n.startsWith('age'))).toBe(false)
        expect(await x(41) - young).toBeCloseTo(0.005, 4)
        expect(asked.filter(n => n.startsWith('age'))).toEqual(['age58.bin'])
        expect(await x(74) - young).toBeCloseTo(0.015, 4)
        expect(await x(150)).toBeCloseTo(await x(90), 6)
        await expect(model.lids('blink', 24)).resolves.toHaveLength(3 * model.count)
    })

    it('works out several faces at the same time without a mix-up', async() => {
        const {model} = await ball(), people = [[2, -1], [-2, 1], [0, 2]], ages = [24, 41, 58]
        const one = async(i: number) => {
            const shape = await model.shape(people[i], ages[i])
            return [shape.position, await model.lids('blink', 24, shape)]
        }
        const alone = []
        for (const i of [0, 1, 2]) alone.push(await one(i))
        const together = await Promise.all([0, 1, 2].map(one))
        together.forEach((t, i) => t.forEach((a, k) => expect([...a]).toEqual([...alone[i][k]])))
    })

    it('blends people, and says how unusual one is', () => {
        expect([...FaceModel.Blend([[0, 2], [4, 0]])]).toEqual([2, 1])
        expect([...FaceModel.Blend([[0, 2], [4, 0]], [3, 1])]).toEqual([1, 1.5])
        expect(FaceModel.Unusual([1, -1, 1, -1])).toBe(1)
        expect(FaceModel.Unusual([0, 0])).toBe(0)
    })

    it('has normals that point out, without a seam', () => {
        const g = new SphereGeometry(1, 16, 12), p = Float32Array.from(g.attributes.position.array), n = smoothNormals(p, Uint32Array.from(g.index!.array), Uint32Array.from({length: p.length / 3}, (_, i) => i))
        for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1]) < 0.9) expect(p[i] * n[i] + p[i + 1] * n[i + 1] + p[i + 2] * n[i + 2]).toBeGreaterThan(0.95)
    })
})

describe('FaceModel.pull', () => {
    it('moves a vertex to where the hand is, and both sides alike', async() => {
        const {model, rest} = await ball(), side = Array.from({length: model.count}, (_, i) => i).reduce((a, b) => rest[3 * b] > rest[3 * a] ? b : a)
        const pull = model.pull([0, 0], side), modes = pull(0.004, 0, 0), {position} = await model.shape(modes)
        expect(position[3 * side] - rest[3 * side]).toBeCloseTo(0.004, 3)
        // only the number that makes it wider
        expect(Math.abs(modes[1])).toBeLessThan(0.05)
        expect(widest(position, 0) - 0.1).toBeCloseTo(0.004, 3)
    })
    it('goes on along the limit, and does not get stuck there', async() => {
        const {model, rest} = await ball(), top = Array.from({length: model.count}, (_, i) => i).reduce((a, b) => rest[3 * b + 1] > rest[3 * a + 1] ? b : a)
        // as wide as a person may be: 1.75 on average over two numbers
        const wide = [2.47, 0], to = model.pull(wide, top)(0, 0.008, 0)
        expect(FaceModel.Unusual(to)).toBeLessThan(1.76)
        expect(to[1]).toBeGreaterThan(0.5)
    })
})

describe('FoldMaker', () => {
    it('keeps what the coarse mesh can follow, and scales it by region', async() => {
        const {model} = await ball(), by = async(folds?: object, seed = 1) => (await model.shape([0, 0], 58, {folds, seed})).position
        const rest = (await model.shape([0, 0], 24)).position, plain = await by(), all = await by({}), none = await by(Object.fromEntries(FACE_LINES.map(k => [k, 0])))
        const far = (a: Float32Array, b: Float32Array) => Math.max(...Array.from(a, (v, i) => Math.abs(v - b[i])))
        expect(far(plain, rest)).toBeGreaterThan(0.005)
        // the ages of the ball are smooth: a person of that age is the same but for thin lines
        expect(far(all, plain)).toBeLessThan(0.002)
        // without lines hardly anything of the age is left, but around the eyes, where the lids have to fit
        const eyes = model.info.eyes[24], open = Array.from({length: model.count}, (_, i) => i).filter(i => eyes.every((e: number[]) => Math.hypot(rest[3 * i] - e[0], rest[3 * i + 1] - e[1], rest[3 * i + 2] - e[2]) > 0.021))
        expect(Math.max(...open.map(i => Math.abs(none[3 * i] - rest[3 * i])))).toBeLessThan(0.0003)
    })
    it('gives each person other lines, and the same ones again', async() => {
        const {model} = await ball(), folds = await model.folds(), a = folds.skin({}, 1), b = folds.skin({}, 2), c = folds.skin({}, 1), d = folds.skin({seed: 2}, 1)
        expect(c).toEqual(a)
        expect(b.shift).not.toEqual(a.shift)
        expect(d).toEqual(b)
        expect(folds.skin({forehead: 0, frown: 0, neck: 0}, 1).strength).not.toEqual(a.strength)
    })
})

describe('randomFace', () => {
    it('gives the same person for the same seed and keeps what is known', () => {
        expect(randomFace(5)).toEqual(randomFace(5))
        expect(randomFace(5)).not.toEqual(randomFace(6))
        expect(randomFace(5, {age: 61, feminine: 1, ancestry: [0, 0, 1, 0]})).toMatchObject({age: 61, feminine: 1, ancestry: [0, 0, 1, 0], beard: {amount: 0}})
    })

    it('chooses what goes together', () => {
        const people = (known: Parameters<typeof randomFace>[1]) => Array.from({length: 200}, (_, i) => randomFace(i, known)), mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
        expect(mean(people({ancestry: [0, 0, 0, 1]}).map(p => p.skin!.melanin!))).toBeGreaterThan(mean(people({ancestry: [0, 0, 1, 0]}).map(p => p.skin!.melanin!)) + 0.8)
        expect(mean(people({age: 80}).map(p => p.hair!.grey!))).toBeGreaterThan(0.5)
        expect(mean(people({age: 25}).map(p => p.hair!.grey!))).toBe(0)
        for (const p of people({})) {
            expect(p.age).toBeGreaterThanOrEqual(24)
            expect(p.age).toBeLessThanOrEqual(80)
            expect(HAIR_COLORS).toHaveProperty(p.hair!.color as string)
            expect(IRIS_COLORS).toHaveProperty(p.eyes!.color as string)
            if (p.feminine! > 0.5) expect(p.beard!.amount).toBe(0)
            expect(JSON.parse(JSON.stringify(p))).toEqual(p)
        }
    })
})

describe('shirtGeometry', () => {
    it('has a UV of its own for each place, and faces outwards', async() => {
        const {shirtGeometry} = await import('../../plugins/character-creator/src/face/Face')
        // a tube that gets wider downwards, its rings in the direction of those of the model
        const rings = 5, points = new Float32Array(3 * 160 * rings)
        for (let i = 0; i < rings; i++) for (let j = 0; j < 160; j++) points.set([(1 + i / 4) * Math.cos(j / 160 * 2 * Math.PI), -i, (1 + i / 4) * Math.sin(j / 160 * 2 * Math.PI)], 3 * (i * 160 + j))
        const g = shirtGeometry(points), {position: p, normal: n, uv} = g.attributes
        for (let i = 0; i < p.count; i++) expect(p.getX(i) * n.getX(i) + p.getZ(i) * n.getZ(i)).toBeGreaterThan(0)
        expect(new Set(Array.from({length: uv.count}, (_, i) => `${uv.getX(i)},${uv.getY(i)}`)).size).toBe(161 * rings)
    })
})
