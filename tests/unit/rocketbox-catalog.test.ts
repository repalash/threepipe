import {describe, expect, test} from 'vitest'
import crypto from 'node:crypto'
import {Document} from '@gltf-transform/core'
import {MeshoptSimplifier} from 'meshoptimizer'
// @ts-expect-error a script module without types
import * as rb from '../../scripts/sample-assets/rocketbox/lib.mjs'

// The Microsoft Rocketbox import of the sample asset catalog (scripts/sample-assets/rocketbox): what the sources hold,
// the steps on the glTF files and the a/ folder ids.

describe('rocketbox sources', () => {
    const paths = [
        'Assets/Avatars/Adults/Female_Adult_01/Export/Female_Adult_01.fbx',
        'Assets/Avatars/Adults/Female_Adult_01/Export/Female_Adult_01_facial.fbx',
        'Assets/Avatars/Adults/Female_Adult_01/Female_Adult_01.png',
        'Assets/Avatars/Adults/Female_Party_01/Export/Female_Party_01.fbx',
        // a stray copy: only a facial FBX
        'Assets/Avatars/Professions/Female_Party_01/Export/Female_Party_01_facial.fbx',
        'Assets/Avatars/Professions/Police_Male_02/Export/Police_Male_02.fbx',
        'Assets/Avatars/Professions/Male_Firefighter_01/Export/Male_Firefighter_01.fbx',
        'Assets/Avatars/Children/Female_Child_01/Export/Female_Child_01.fbx',
        'Assets/Animals/Bird_Chicken_Brown_01/Export/Bird_Chicken_Brown_01.fbx',
        'Assets/Animals/Dog_GermanShepard_01/Export/Dog_GermanShepard_01.fbx',
        'Assets/Animations/all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx',
        'Assets/Animations/all_animations_max_motextr_static/m_idle_neutral_01.max.fbx',
        'Assets/Animations/all_animations_max_motextr_xyz/m_sit_down_chair_01.max.fbx',
        'Assets/Animations/all_animations_max_motextr_static/f_social loafing_left.max.fbx',
    ]
    test('avatars: one per folder with its Export FBX, stray copies skipped', () => {
        const avatars = rb.avatarsOf(paths)
        // in folder order: Adults, Children, Professions
        expect(avatars.map((a: any) => a.name)).toEqual(['Female_Adult_01', 'Female_Party_01', 'Female_Child_01', 'Male_Firefighter_01', 'Police_Male_02'])
        const f = avatars.find((a: any) => a.name === 'Female_Adult_01')
        expect(f).toMatchObject({group: 'adults', gender: 'female', age: 'adult', profession: null, facial: true, preview: 'Assets/Avatars/Adults/Female_Adult_01/Female_Adult_01.png'})
        expect(avatars.find((a: any) => a.name === 'Police_Male_02')).toMatchObject({group: 'professions', gender: 'male', profession: 'police', facial: false})
        // a profession folder whose name starts with the gender has no profession
        expect(avatars.find((a: any) => a.name === 'Male_Firefighter_01').profession).toBe(null)
        expect(avatars.find((a: any) => a.name === 'Female_Child_01')).toMatchObject({age: 'child', group: 'children'})
    })
    test('animals and their species', () => {
        expect(rb.animalsOf(paths).map((a: any) => [a.name, a.species])).toEqual([['Bird_Chicken_Brown_01', 'chicken'], ['Dog_GermanShepard_01', 'dog']])
    })
    test('clips: the variant from the folder, the rig from the prefix', () => {
        expect(rb.clipsOf(paths).map((c: any) => [c.name, c.variant, c.rig, c.category])).toEqual([
            // a name with a space is a slug; its category reads the upstream name
            ['f_social-loafing_left', 'static', 'female', 'sit'],
            ['f_walk_neutral_01', 'xy', 'female', 'locomotion'],
            ['m_idle_neutral_01', 'static', 'male', 'idle'],
            ['m_sit_down_chair_01', 'xyz', 'male', 'sit'],
        ])
        expect(rb.clipCategory('f_cell_phone_talk_01')).toBe('interaction')
        expect(rb.clipCategory('m_gestic_listen_neutral_01')).toBe('listen')
        expect(rb.clipCategory('f_something_else')).toBe('other')
    })
    test('labels', () => {
        expect(rb.labelOf({kind: 'avatar', name: 'Dog_GermanShepard_01'})).toBe('Dog German Shepard 01')
        expect(rb.labelOf({kind: 'clip', name: 'f_walk_neutral_01', rig: 'female'})).toBe('Walk neutral 01 (female)')
        expect(rb.labelOf({kind: 'clip', name: 'f_social-loafing_left', id: 'f_social loafing_left', rig: 'female'})).toBe('Social loafing left (female)')
    })
})

/** A skinned-less mesh of primitives (all on one mesh) for the transforms */
function meshDoc(prims: {positions: number[], indices: number[], targets?: number[][], alpha?: boolean, name?: string}[], targetNames?: string[]) {
    const doc = new Document()
    const buffer = doc.createBuffer()
    const mesh = doc.createMesh('m')
    if (targetNames) mesh.setExtras({targetNames}).setWeights(targetNames.map(() => 0))
    for (const [i, p] of prims.entries()) {
        const count = p.positions.length / 3
        const prim = doc.createPrimitive()
            .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(p.positions)).setBuffer(buffer))
            .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(Array.from({length: count}, () => [0, 0, 1]).flat())).setBuffer(buffer))
            .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(Array.from({length: count}, (_, v) => [p.positions[v * 3], p.positions[v * 3 + 1]]).flat())).setBuffer(buffer))
            .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(p.indices)).setBuffer(buffer))
            .setMaterial(doc.createMaterial(p.name ?? `m${i}`).setAlphaMode(p.alpha ? 'BLEND' : 'OPAQUE'))
        for (const t of p.targets ?? []) prim.addTarget(doc.createPrimitiveTarget().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(t)).setBuffer(buffer)))
        mesh.addPrimitive(prim)
    }
    doc.createScene().addChild(doc.createNode('n').setMesh(mesh))
    return {doc, mesh}
}

/** An n×n grid of quads from x0 to x1 (and 0..1 in y), z = a gentle bump so the simplifier has something to keep */
function grid(n: number, x0: number, x1: number, bump = 0.002) {
    const positions: number[] = [], indices: number[] = []
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
        const x = x0 + (x1 - x0) * i / n, y = j / n
        positions.push(x, y, bump * Math.sin(x * 9) * Math.sin(y * 7))
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i
        indices.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1)
    }
    return {positions, indices}
}

describe('rocketbox glTF steps', () => {
    test('keepMorphs keeps the chosen face shape sets, with the names and weights in step', () => {
        const {doc, mesh} = meshDoc([{positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], targets: [[0, 0, 0.1, 0, 0, 0, 0, 0, 0], [0, 0, 0.2, 0, 0, 0, 0, 0, 0], [0, 0, 0.3, 0, 0, 0, 0, 0, 0]]}],
            ['AK_25_JawOpen', 'AU_01_InnerBrowRaiser', 'AA_VI_00_Sil'])
        rb.keepMorphs(['arkit', 'visemes'])(doc)
        expect(mesh.getExtras().targetNames).toEqual(['AK_25_JawOpen', 'AA_VI_00_Sil'])
        expect(mesh.listPrimitives()[0].listTargets().map(t => t.getAttribute('POSITION')!.getArray()![2])).toEqual([Math.fround(0.1), Math.fround(0.3)])
        expect(mesh.getWeights()).toEqual([0, 0])
        expect(() => rb.keepMorphs(['sranipal'])(doc)).toThrow(/none of its/)
    })
    test('splitStaticMorphs moves the primitives no face shape moves to a mesh of their own', () => {
        const {doc} = meshDoc([
            {positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], targets: [[0, 0, 0.01, 0, 0, 0, 0, 0, 0]], name: 'head'},
            {positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2], targets: [[0, 0, 1e-7, 0, 0, 0, 0, 0, 0]], name: 'body'},
        ], ['AK_25_JawOpen'])
        rb.splitStaticMorphs()(doc)
        const meshes = doc.getRoot().listMeshes()
        expect(meshes.map(m => [m.getName(), m.listPrimitives().map(p => [p.getMaterial()!.getName(), p.listTargets().length])])).toEqual([['m', [['head', 1]]], ['m_static', [['body', 0]]]])
        expect(doc.getRoot().listNodes().map(n => n.getName())).toEqual(['n', 'n_static'])
    })
    test('lockExtremes locks the extreme vertices, their twins and their triangles', () => {
        // two triangles side by side; vertex 4 (x = 2) is the right extreme, vertex 5 its twin at the same position
        const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 2, 0.5, 0, 2, 0.5, 0, 1.5, 0.5, 0])
        const indices = new Uint32Array([0, 1, 2, 1, 3, 6, 3, 4, 6])
        const lock = rb.lockExtremes(positions, [], indices)
        // extremes: x 0 (v0) and 2 (v4), y 0 (v0) and 1 (v2), z all equal (v0); v5 is v4's twin; v3 and v6 share v4's triangle
        expect(Array.from(lock)).toEqual([1, 1, 1, 1, 1, 1, 1])
        const lock2 = rb.lockExtremes(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0.5, 0.5, 0]), [], new Uint32Array([0, 1, 4, 1, 3, 4, 3, 2, 4, 2, 0, 4]))
        expect(Array.from(lock2)).toEqual([1, 1, 1, 1, 1]) // every triangle touches an extreme
        // a morph target's extreme counts too
        const targets = [new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.3])]
        expect(rb.lockExtremes(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0.5, 0.5, 0]), targets, new Uint32Array([]))[4]).toBe(1)
    })
    test('simplifyMeshes keeps material borders closed, the extremes and the alpha primitives whole', async() => {
        await MeshoptSimplifier.ready
        // two materials meeting at x = 1 (the same positions on both sides: a seam), and a "hair card" blended primitive
        const left = grid(12, 0, 1), right = grid(12, 1, 2)
        const card = {positions: [0.2, 0.2, 0.1, 0.4, 0.2, 0.1, 0.2, 0.4, 0.1, 0.4, 0.4, 0.1], indices: [0, 1, 2, 1, 3, 2]}
        const {doc, mesh} = meshDoc([{...left, name: 'body'}, {...right, name: 'head'}, {...card, alpha: true, name: 'hair'}])
        const stats = {before: 0, after: 0, error: 0}
        rb.simplifyMeshes({simplifier: MeshoptSimplifier, ratio: 0.25, error: 0.05}, stats)(doc)
        expect(stats.after).toBeLessThan(stats.before * 0.6)
        const [body, head, hair] = mesh.listPrimitives()
        expect(hair.getIndices()!.getCount()).toBe(6)
        // the border: every x = 1 vertex left on one side is on the other side too
        const borderYs = (p: any) => {
            const a = p.getAttribute('POSITION')
            const ys = new Set<number>()
            for (let i = 0; i < a.getCount(); i++) { const v = a.getElement(i, []); if (Math.abs(v[0] - 1) < 1e-6) ys.add(Math.round(v[1] * 1e4)) }
            return [...ys].sort((x, y) => x - y)
        }
        expect(borderYs(body).length).toBeGreaterThan(1)
        expect(borderYs(body)).toEqual(borderYs(head))
        // the bounds stay (they are the quantization volume, so the skin stays the same)
        const bounds = (prims: any[]) => {
            const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
            for (const p of prims) { const a = p.getAttribute('POSITION'); for (let i = 0; i < a.getCount(); i++) { const v = a.getElement(i, []); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], v[k]); max[k] = Math.max(max[k], v[k]) } } }
            return [min, max]
        }
        const before = meshDoc([{...left}, {...right}, {...card, alpha: true}]).mesh.listPrimitives()
        expect(bounds([body, head, hair])).toEqual(bounds(before))
    })
})

describe('rocketbox clips', () => {
    const quat = (axis: number[], deg: number) => {
        const h = deg * Math.PI / 360, s = Math.sin(h)
        return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(h)]
    }
    test('quaternion angles and seams', () => {
        expect(rb.quatAngleDeg(quat([0, 1, 0], 10), quat([0, 1, 0], 25))).toBeCloseTo(15, 6)
        // q and -q are one rotation
        expect(rb.quatAngleDeg(quat([1, 0, 0], 30), quat([1, 0, 0], 30).map(v => -v))).toBeCloseTo(0, 6)
        const track = new Float32Array([...quat([0, 0, 1], 0), ...quat([0, 0, 1], 40), ...quat([0, 0, 1], 2)])
        expect(rb.rotationSeamDeg(track)).toBeCloseTo(2, 4)
        expect(rb.rotationRangeDeg(track)).toBeCloseTo(40, 4)
    })
    test('closing a loop puts the first key at the end and spreads the seam', () => {
        const keys = Array.from({length: 10}, (_, i) => quat([0, 1, 0], i === 9 ? 1.5 : Math.sin(i) * 20))
        const closed = rb.closeRotationLoop(new Float32Array(keys.flat()))
        expect(rb.rotationSeamDeg(closed)).toBeCloseTo(0, 5)
        // the keys before the last four are the clip's own
        expect(Array.from(closed.slice(0, 20))).toEqual(Array.from(new Float32Array(keys.flat()).slice(0, 20)))
        const v = rb.closeVectorLoop(new Float32Array([0, 1, 0, 0.1, 1.1, 0, 0.2, 1, 0, 0.3, 1, 0, 0.4, 1, 0, 0.5, 1, 0, 0.6, 1.04, 0]), [1])
        expect(rb.vectorSeam(v, [1])).toBeCloseTo(0, 6)
        expect(v[18]).toBeCloseTo(0.6) // the travel (x) stays
    })
    test('a loop: its ends meet, it does not turn, it is not a moment', () => {
        expect(rb.isLoop({seamDeg: 1.4, seamM: 0.001, turnDeg: 0.2, duration: 1.2})).toBe(true)
        expect(rb.isLoop({seamDeg: 12, seamM: 0.001, turnDeg: 0, duration: 4})).toBe(false)
        expect(rb.isLoop({seamDeg: 1, seamM: 0.3, turnDeg: 0, duration: 4})).toBe(false)
        expect(rb.isLoop({seamDeg: 1, seamM: 0, turnDeg: 90, duration: 2.3})).toBe(false)
        expect(rb.isLoop({seamDeg: 0, seamM: 0, turnDeg: 0, duration: 0.1})).toBe(false)
    })
})

describe('rocketbox a/ folders', () => {
    test('the id is the sha256 of the manifest, its lines sorted by the UTF-8 bytes of the paths', () => {
        const files = [
            {path: 'b.glb', sha256: 'B'.repeat(64), size: 2},
            {path: '\u{1F600}.glb', sha256: 'c'.repeat(64), size: 3},
            {path: '�.glb', sha256: 'd'.repeat(64), size: 4},
            {path: 'a.glb', sha256: 'a'.repeat(64), size: 1},
        ]
        // UTF-16 order would put U+1F600 (a surrogate pair, 0xD83D) before U+FFFD; UTF-8 puts it after (0xF0 > 0xEF)
        const manifest = `a.glb\t${'a'.repeat(64)}\t1\nb.glb\t${'b'.repeat(64)}\t2\n�.glb\t${'d'.repeat(64)}\t4\n\u{1F600}.glb\t${'c'.repeat(64)}\t3\n`
        // the first 16 hex (services/cloud/src/limits.ts ASSET_FOLDER_ID_HEX)
        const id = crypto.createHash('sha256').update(manifest).digest('hex').slice(0, 16)
        expect(rb.folderId(files)).toBe(id)
        expect(rb.folderId([...files].reverse())).toBe(id)
        expect(rb.resolutionOf(2048)).toBe('2k')
        expect(rb.resolutionOf(512)).toBe('512')
    })
})
