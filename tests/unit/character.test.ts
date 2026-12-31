import {beforeAll, describe, expect, it, vi} from 'vitest'
import {Bone, BufferAttribute, Euler, Mesh, Object3D, PlaneGeometry, Quaternion, Vector3} from 'three'

let tp: typeof import('threepipe'), C: typeof import('../../plugins/character/src')
beforeAll(async() => {
    tp = await import('threepipe')
    C = await import('../../plugins/character/src')
})

/** A head on a neck, with two eyes, a jaw and three morph targets */
function person() {
    const root = new tp.Object3D2(), neck = new Bone(), jaw = new Bone(), g = new tp.BufferGeometry2().copy(new PlaneGeometry(0.2, 0.2) as any), n = g.attributes.position.count
    root.name = 'anna'
    neck.name = 'neck'
    jaw.name = 'jaw'
    g.morphTargetsRelative = true
    g.morphAttributes.position = [1, 2, 3].map(v => new BufferAttribute(new Float32Array(3 * n).fill(v / 100), 3))
    const head = new Mesh(g as any, new tp.PhysicalMaterial() as any), eyes = [-1, 1].map(s => {
        const eye = new Object3D()
        eye.name = s < 0 ? 'eyeR' : 'eyeL'
        eye.position.set(0.03 * s, 0.1, 0.08)
        return eye
    })
    head.name = 'head'
    head.morphTargetInfluences = [0, 0.1, 0]
    head.morphTargetDictionary = {smile: 0, half: 1, shut: 2}
    neck.add(...eyes, jaw)
    root.add(head as any, neck as any)
    root.updateMatrixWorld(true)
    const open = new Quaternion().setFromEuler(new Euler(0.4, 0, 0)).toArray()
    const info = {
        eyes: ['eyeR', 'eyeL'], head: 'neck', license: 'CC0', expressions: [
            {name: 'smile', tracks: [{name: 'head.morphTargetInfluences[smile]', times: [0, 1], values: [0, 1]}]},
            // by way of the half closed shape
            {name: 'blink', tracks: [{name: 'head.morphTargetInfluences[half]', times: [0, 0.5, 1], values: [0.1, 1, 0]}, {name: 'head.morphTargetInfluences[shut]', times: [0, 0.5, 1], values: [0, 0, 1]}]},
            {name: 'open', tracks: [{name: 'jaw.quaternion', times: [0, 1], values: [0, 0, 0, 1, ...open]}, {name: 'jaw.position', times: [0, 1], values: [0, 0, 0, 0, -0.01, 0]}]},
        ],
    }
    root.userData.character = info
    return {root, head, neck, jaw, eyes, info, rig: new C.CharacterRig(root as any, info)}
}
const round = (a: ArrayLike<number>) => Array.from(a, v => +v.toFixed(4) + 0)

describe('CharacterRig expressions', () => {
    it('blends along the values of each track, and adds up', () => {
        const {rig, head} = person()
        expect(rig.expressions).toEqual(['smile', 'blink', 'open'])
        expect(rig.setExpression({blink: 0.5})).toBe(true)
        expect(round(head.morphTargetInfluences!)).toEqual([0, 1, 0])
        rig.setExpression({blink: 0.75, smile: 0.3})
        expect(round(head.morphTargetInfluences!)).toEqual([0.3, 0.5, 0.5])
        rig.setExpression({blink: 1})
        expect(round(head.morphTargetInfluences!)).toEqual([0.3, 0, 1])
        expect(rig.expression).toEqual({smile: 0.3, blink: 1, open: 0})
        // back to where it was, not to 0
        rig.setExpression({blink: 0, smile: 0})
        expect(round(head.morphTargetInfluences!)).toEqual([0, 0.1, 0])
        expect(rig.setExpression({blink: 0})).toBe(false)
    })

    it('keeps the strength of each expression by its name when the list gets another order', () => {
        const {rig, info, head} = person()
        rig.setExpression({smile: 0.6})
        info.expressions.reverse()
        rig.refresh()
        expect(rig.expression).toEqual({open: 0, blink: 0, smile: 0.6})
        expect(round(head.morphTargetInfluences!)).toEqual([0.6, 0.1, 0])
    })

    it('shows an expression again after a reset, as when a component is removed and comes back', () => {
        const {rig, head} = person()
        rig.setExpression({smile: 0.6})
        rig.reset()
        expect(round(head.morphTargetInfluences!)).toEqual([0, 0.1, 0])
        expect(rig.expression.smile).toBe(0)
        expect(rig.setExpression({smile: 0.6})).toBe(true)
        expect(round(head.morphTargetInfluences!)).toEqual([0.6, 0.1, 0])
    })

    it('takes the character at rest when another description comes while it smiles', () => {
        const {root, head, info} = person(), old = C.CharacterRig.Of(root as any)
        old.setExpression({smile: 0.5})
        expect(round(head.morphTargetInfluences!)).toEqual([0.5, 0.1, 0])
        root.userData.character = {...info}
        const rig = C.CharacterRig.Of(root as any)
        expect(rig).not.toBe(old)
        rig.setExpression({smile: 0.5})
        expect(round(head.morphTargetInfluences!)).toEqual([0.5, 0.1, 0])
        rig.setExpression({smile: 0})
        expect(round(head.morphTargetInfluences!)).toEqual([0, 0.1, 0])
    })

    it('moves joints', () => {
        const {rig, jaw} = person()
        rig.setExpression({open: 0.5})
        expect(jaw.rotation.x).toBeCloseTo(0.2, 3)
        expect(jaw.position.y).toBeCloseTo(-0.005)
        rig.setExpression({open: 0})
        expect(jaw.quaternion.w).toBeCloseTo(1)
    })

    it('leaves alone what no expression changes', () => {
        const {root, head, info} = person()
        const rig = new C.CharacterRig(root as any, {expressions: [{name: 'smile', tracks: [{name: 'head.morphTargetInfluences', times: [0, 1], values: [0, 0.1, 0, 1, 0.1, 0]}]}]})
        head.morphTargetInfluences![2] = 0.7
        rig.setExpression({smile: 1})
        expect(round(head.morphTargetInfluences!)).toEqual([1, 0.1, 0.7])
        expect(info.expressions).toHaveLength(3)
    })

    it('says what is missing', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const {root} = person()
        new C.CharacterRig(root as any, {expressions: [{name: 'x', tracks: [{name: 'nose.position', times: [0], values: [0, 0, 0]}]}]})
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('nose.position'))
        warn.mockRestore()
    })
})

describe('CharacterRig gaze', () => {
    const facing = (o: Object3D) => new Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new Quaternion()))
    const at = (o: Object3D, target: Vector3) => facing(o).angleTo(target.clone().sub(o.getWorldPosition(new Vector3())))

    it('turns each eye to the target, wherever the character stands', () => {
        const {rig, root, eyes} = person(), target = new Vector3(5.3, 2.2, 3)
        root.position.set(5, 2, 1)
        rig.lookAt(target)
        rig.update()
        for (const e of eyes) expect(at(e, target)).toBeLessThan(1e-3)
        root.rotation.y = 2
        const there = root.localToWorld(new Vector3(-0.3, 0.2, 2))
        rig.lookAt(there)
        rig.update()
        for (const e of eyes) expect(at(e, there)).toBeLessThan(1e-3)
        rig.lookAt(null)
        rig.update()
        expect(round(eyes[0].quaternion.toArray())).toEqual([0, 0, 0, 1])
    })

    it('turns eyes only as far as eyes turn, and the head the rest', () => {
        const {rig, eyes, neck} = person(), side = new Vector3(3, 0.1, 1)
        rig.lookAt(side)
        rig.update()
        expect(at(eyes[0], side)).toBeGreaterThan(0.5)
        expect(neck.rotation.y).toBeCloseTo(0)
        rig.headShare = 0.7
        rig.update()
        expect(neck.rotation.y).toBeGreaterThan(0.7)
        rig.update()
        for (const e of eyes) expect(at(e, side)).toBeLessThan(0.02)
    })

    it('keeps its look when the head is turned by hand', () => {
        const {rig, eyes, neck} = person(), front = new Vector3(0, 0.1, 2)
        rig.lookAt(front)
        rig.turn(20, 5)
        rig.update()
        expect(neck.rotation.y).toBeCloseTo(20 * Math.PI / 180, 1)
        for (const e of eyes) expect(at(e, front)).toBeLessThan(1e-3)
    })

    it('comes on top of an expression that turns the head or an eye, in any order', () => {
        const {rig, neck, eyes, info} = person(), turned = new Quaternion().setFromEuler(new Euler(0, 0, 0.3))
        for (const name of ['neck', 'eyeL']) info.expressions.push({name: 'tilt ' + name, tracks: [{name: name + '.quaternion', times: [0, 1], values: [0, 0, 0, 1, ...turned.toArray()]}]})
        rig.refresh()
        const nod = new Quaternion().setFromEuler(new Euler(0, 0.5, 0)), both = nod.clone().multiply(turned)
        rig.turn(0.5 * 180 / Math.PI)
        rig.setExpression({'tilt neck': 1, 'tilt eyeL': 1})
        expect(neck.quaternion.angleTo(both)).toBeCloseTo(0, 5)
        expect(eyes[1].quaternion.angleTo(turned)).toBeCloseTo(0, 5)
        rig.turn(0)
        expect(neck.quaternion.angleTo(turned)).toBeCloseTo(0, 5)
        rig.turn(0.5 * 180 / Math.PI)
        expect(neck.quaternion.angleTo(both)).toBeCloseTo(0, 5)
        const back = rig.rest()
        expect(neck.quaternion.angleTo(new Quaternion())).toBeCloseTo(0, 5)
        back()
        expect(neck.quaternion.angleTo(both)).toBeCloseTo(0, 5)
        rig.setExpression({'tilt neck': 0, 'tilt eyeL': 0})
        expect(neck.quaternion.angleTo(nod)).toBeCloseTo(0, 5)
    })

    it('finds the nodes again after a part was replaced, with the expression of now', () => {
        const {rig, root, head, neck, info} = person()
        rig.setExpression({smile: 0.5, open: 1})
        const other = head.clone(), jaw = new Bone()
        other.morphTargetInfluences = [0, 0.1, 0]
        jaw.name = 'jaw'
        head.removeFromParent()
        neck.getObjectByName('jaw')!.removeFromParent()
        root.add(other as any)
        neck.add(jaw)
        info.expressions[0].tracks[0].values = [0, 0.8]
        rig.refresh()
        expect(round(other.morphTargetInfluences)).toEqual([0.4, 0.1, 0])
        expect(jaw.rotation.x).toBeCloseTo(0.4, 5)
        rig.setExpression({smile: 0, open: 0})
        expect(round(other.morphTargetInfluences)).toEqual([0, 0.1, 0])
        expect(jaw.rotation.x).toBeCloseTo(0, 5)
        // at rest, another shape is the new one
        other.morphTargetInfluences[1] = 0.3
        rig.refresh()
        expect(round(other.morphTargetInfluences)).toEqual([0, 0.3, 0])
    })

    it('gets there in a moment, then rests', () => {
        const {rig} = person()
        rig.lookAt(new Vector3(0.5, 0.1, 2))
        expect(rig.update(0.016)).toBe(true)
        let frames = 1
        while (rig.update(0.016)) frames++
        expect(frames).toBeGreaterThan(5)
        expect(frames).toBeLessThan(60)
    })
})

describe('a character in a GLB', () => {
    const save = async(root: any) => {
        const exporter = new tp.GLTFExporter2()
        for (const ext of [...tp.GLTFExporter2.ExportExtensions, C.characterGLTFExtension.export]) exporter.register(ext as any)
        const glb = await new Promise<ArrayBuffer>((resolve, reject) => exporter.parse(root, resolve as any, reject as any, {exportExt: 'glb'}))
        return {glb, json: JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, new DataView(glb).getUint32(12, true))))}
    }
    const load = async(data: ArrayBuffer | string) => {
        const loader = new tp.GLTFLoader2(new tp.LoadingManager())
        for (const ext of [...tp.GLTFLoader2.ImportExtensions, C.characterGLTFExtension.import]) loader.register(ext as any)
        return loader.parseAsync(data, '')
    }
    const works = (root: Object3D) => {
        const rig = new C.CharacterRig(root, root.userData.character), head = root.getObjectByName('head') as Mesh
        rig.setExpression({blink: 0.75, smile: 0.3, open: 1})
        expect(round(head.morphTargetInfluences!)).toEqual([0.3, 0.5, 0.5])
        expect(root.getObjectByName('jaw')!.rotation.x).toBeCloseTo(0.4, 3)
    }

    it('has its expressions, eyes and terms again, and nothing plays by itself', async() => {
        const {root, jaw} = person()
        jaw.position.set(0, -0.05, 0.02) // a node that an animation moves must not have a matrix
        const {glb, json} = await save(root)
        expect(json.nodes.filter((n: any) => n.matrix)).toEqual([])
        expect(json.extensionsUsed).toEqual(expect.arrayContaining(['WEBGI_character', 'KHR_character', 'KHR_character_expression', 'KHR_character_expression_morphtarget', 'KHR_character_expression_joint']))
        expect(json.extensions.KHR_character_expression.expressions.map((e: any) => e.name)).toEqual(['smile', 'blink', 'open'])
        expect(json.extensionsRequired ?? []).toEqual([])
        const {scene, animations} = await load(glb), anna = scene.getObjectByName('anna')!
        expect(animations).toHaveLength(0)
        expect(anna.userData.character).toMatchObject({eyes: ['eyeR', 'eyeL'], head: 'neck', license: 'CC0'})
        works(anna)
    })

    it('reads the draft of Khronos alone, as other programs write it', async() => {
        const {root} = person(), {glb, json} = await save(root)
        for (const n of json.nodes) delete n.extensions
        const text = new TextEncoder().encode(JSON.stringify(json)), length = Math.ceil(text.length / 4) * 4, old = new DataView(glb).getUint32(12, true)
        const out = new Uint8Array(20 + length + glb.byteLength - 20 - old).fill(32), view = new DataView(out.buffer)
        out.set(new Uint8Array(glb, 0, 20))
        view.setUint32(8, out.length, true)
        view.setUint32(12, length, true)
        out.set(text, 20)
        out.set(new Uint8Array(glb, 20 + old), 20 + length)
        const {scene, animations} = await load(out.buffer)
        expect(animations).toHaveLength(0)
        works(scene)
    })

    it('keeps two characters apart', async() => {
        const both = new tp.Object3D2(), a = person(), b = person()
        b.root.name = 'ben'
        both.add(a.root, b.root)
        const {glb, json} = await save(both)
        expect(json.extensions?.KHR_character_expression).toBeUndefined()
        const {scene} = await load(glb)
        for (const name of ['anna', 'ben']) {
            const root = scene.getObjectByName(name)!, rig = new C.CharacterRig(root, root.userData.character)
            rig.setExpression({smile: 1})
            const heads: number[] = []
            scene.traverse(o => { if ((o as Mesh).morphTargetInfluences) heads.push((o as Mesh).morphTargetInfluences![0]) })
            expect(heads).toEqual(name === 'anna' ? [1, 0] : [0, 1])
            rig.setExpression({smile: 0})
        }
    })
})
