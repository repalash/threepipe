/**
 * Which objects are imported: those Blender shows in the active scene, with collection instances expanded.
 *
 * `collection-instances-5.3.blend` (made with Blender 5.3): a Ground cube in the scene, and a collection
 * "Asset" linked to no scene (instance offset (1, 2, 0.5), a parented object and a child collection) placed by
 * two empties, one rotated and scaled. Blender draws 7 meshes: Ground and two copies of the 3 asset meshes.
 * It used to import 4: Ground, and the asset's own 3 at their source position, as a stray copy.
 */
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {fixturePath, loadBlend} from './fixtures'
import {createObjects} from '../src/loader'
import {createCtx} from '../src/loader/ctx'

const FILE = fixturePath('collection-instances-5.3.blend')

async function meshes(allObjects = false) {
    const blend = await loadBlend(FILE!)
    const roots = await createObjects(blend, createCtx(THREE, {allObjects} as any))
    const root = new THREE.Object3D()
    root.add(...roots)
    root.updateMatrixWorld(true)
    const out: {name: string, at: number[]}[] = []
    root.traverse((o: any) => {
        if (!o.isMesh) return
        const v = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)
        out.push({name: o.name, at: [v.x, -v.z, v.y].map(x => Math.round(x * 1000) / 1000 + 0)}) // back to Blender's Z-up
    })
    return out.sort((a, b) => a.name.localeCompare(b.name) || a.at[0] - b.at[0])
}

describe.skipIf(!FILE)('scene objects and collection instances', () => {
    it('imports what Blender draws, at Blender\'s positions', async() => {
        // positions from Blender's depsgraph (`object_instances[].matrix_world.translation`)
        expect(await meshes()).toEqual([
            {name: 'AssetBase', at: [-4, 3, 1]},
            {name: 'AssetBase', at: [5, 0, 0]},
            {name: 'AssetSide', at: [-2.913, 5.796, 1]},
            {name: 'AssetSide', at: [7, 0, 0]},
            {name: 'AssetTop', at: [-3.587, 2.839, 2.433]},
            {name: 'AssetTop', at: [5, 0, 1]},
            {name: 'Ground', at: [0, 0, -1]},
        ])
    })

    it('imports the collection\'s own objects too with allObjects', async() => {
        const names = (await meshes(true)).map(m => m.name)
        expect(names.filter(n => n === 'AssetBase')).toHaveLength(3) // the source and the two copies
    })
})

// `hidden-5.3.blend` (Blender 5.3): one object per way of hiding it. Blender's viewport shows Shown,
// ObjHideRender and InCollHideRender; its renderer also shows ObjHideViewport and InCollHideViewport, and the
// eye icons (InCollEye, ObjEye) hide only in the viewport. CollExcluded is excluded in the view layer: never.
const HIDDEN = fixturePath('hidden-5.3.blend')

describe.skipIf(!HIDDEN)('what Blender hides', () => {
    const names = async(evaluationMode: 'viewport' | 'render') => {
        const roots = await createObjects(await loadBlend(HIDDEN!), createCtx(THREE, {evaluationMode} as any))
        const out: string[] = []
        for (const r of roots) r.traverse((o: any) => o.isMesh && out.push(o.name))
        return out.sort()
    }
    it('in the viewport', async() => {
        expect(await names('viewport')).toEqual(['InCollHideRender', 'ObjHideRender', 'Shown'])
    })
    it('in renders', async() => {
        expect(await names('render')).toEqual(['InCollEye', 'InCollHideViewport', 'ObjEye', 'ObjHideViewport', 'Shown'])
    })
})

// `shared-collections-5.3.blend` (Blender 5.3, `bpy`): collections linked in two places. "Shared" (SharedCube)
// is in HiddenParent (disabled in viewports) and in VisibleParent; "PerPath" (PerPathCube) is in A, excluded
// there in the view layer, and in B; "OnlyExcluded" (ExcludedCube) is only in A, excluded. Blender's view layer
// has flags per place a collection is linked: `visible_get()` is True for SharedCube and PerPathCube.
const SHARED = fixturePath('shared-collections-5.3.blend')

describe.skipIf(!SHARED)('collections linked in two places', () => {
    it('show their objects when one place shows them', async() => {
        const roots = await createObjects(await loadBlend(SHARED!), createCtx(THREE))
        const out: string[] = []
        for (const r of roots) r.traverse((o: any) => o.isMesh && out.push(o.name))
        expect(out.sort()).toEqual(['PerPathCube', 'SharedCube'])
    })
})

// `light-children-5.3.blend` (Blender 5.3, `bpy`): a point light, a spot light and a camera, moved and turned, and a
// point light scaled (1, 2, 3), each with a child triangle at local (0.2, 1, -0.5) turned (0.1, 0.4, 0). The world transforms are Blender's
// `matrix_world` of the children. Lights and cameras get a quarter turn (Blender's -Z forward); their children don't.
const CHILDREN = fixturePath('light-children-5.3.blend')

describe.skipIf(!CHILDREN)('children of lights and cameras', () => {
    const blender: Record<string, {loc: number[], quat: number[]}> = {
        CamChild: {loc: [-0.138373, -4.15913, 1.75086], quat: [0.744033, 0.547651, 0.28383, 0.256777]},
        PointChild: {loc: [1.048902, 3.113542, 2.781749], quat: [0.934813, 0.180849, 0.301998, 0.047076]},
        SpotChild: {loc: [-1.662157, 0.921898, 2.040634], quat: [0.847013, 0.190943, 0.292126, 0.400964]},
        ScaledChild: {loc: [0.2, 2, -1.5], quat: []}, // sheared by the parent's scale: its position only
    }
    it('stay where Blender puts them', async() => {
        const roots = await createObjects(await loadBlend(CHILDREN!), createCtx(THREE))
        const scene = new THREE.Object3D()
        scene.add(...roots)
        scene.updateMatrixWorld(true)
        const C = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2) // Z-up -> Y-up
        for (const [name, {loc, quat}] of Object.entries(blender)) {
            const o = scene.getObjectByName(name)!
            const p = o.getWorldPosition(new THREE.Vector3())
            expect([p.x, p.y, p.z].map(x => +x.toFixed(4))).toEqual([loc[0], loc[2], -loc[1]].map(x => +x.toFixed(4)))
            if (!quat.length) continue
            const q = o.getWorldQuaternion(new THREE.Quaternion())
            const want = C.clone().multiply(new THREE.Quaternion(quat[1], quat[2], quat[3], quat[0])).multiply(C.clone().invert())
            expect(Math.abs(q.dot(want))).toBeCloseTo(1, 5)
        }
    })
})

// `instanced-lights-5.3.blend` (bpy 5.3): a collection with a 0.5 m square area light of 100 W, Normalize unticked,
// placed by two empties, at scale 1 and 2. Blender multiplies an unnormalized light's power by its area
// (BKE_light_area): the size times the scale of the instance's matrix (instancer · object), so 0.25 m² and 1 m².
// An area light is P / π straight ahead (see light.ts). The copies used to share the source's intensity.
const INSTANCED_LIGHTS = fixturePath('instanced-lights-5.3.blend')
describe.skipIf(!INSTANCED_LIGHTS)('lights in collection instances', () => {
    it('scales an unnormalized area light by the instance', async() => {
        const roots = await createObjects(await loadBlend(INSTANCED_LIGHTS!), createCtx(THREE))
        const lights: Record<string, number> = {}
        for (const r of roots) r.traverse((o: any) => { if (o.isLight) lights[r.name] = o.intensity })
        expect(lights.Kit1).toBeCloseTo(100 * 0.25 / Math.PI, 5)
        expect(lights.Kit2).toBeCloseTo(100 * 1 / Math.PI, 5)
    })
})
