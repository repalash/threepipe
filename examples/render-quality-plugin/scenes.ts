import {AnimationMixer, Group, IObject3D, Mesh2, PhysicalMaterial, PlaneGeometry, ThreeViewer} from 'threepipe'

// The scenes that the levels of RenderQualityPlugin are judged on, always the same ones, each with something that moves.
// All from the asset catalog (https://cloud.threepipe.org/catalog), which has their licences and credits.

export interface TestScene {
    name: string
    /** a model, scaled to a radius of 30 */
    url?: string
    load?: (viewer: ThreeViewer) => Promise<void>
    /** where the camera goes round: how far, how high, what it looks at (up) */
    round: number, high: number, at: number
    sun: number, around: number
}

const FILES = 'https://files.threepipe.org/'
export const SCENES: Record<string, TestScene> = {
    street: {name: 'Street (Littlest Tokyo, Glen Fox, CC BY 4.0)', url: FILES + 'a/1e1b2e1c70052b02/LittlestTokyo.glb', round: 40, high: 15, at: 0, sun: 5, around: 0.7},
    town: {name: 'Harbour town', url: FILES + 'p/ssgi-worlds/scenes/tile_harbour/tile_harbour.glb', round: 21, high: 10, at: 0, sun: 5, around: 0.7},
    room: {name: 'Room (Dental treatment room, CC BY 4.0)', url: FILES + 'a/ef3f78f15ca43852/dental-treatment-room.glb', round: 34, high: 24, at: 0, sun: 5, around: 0.5},
    night: {name: 'Neon night', url: FILES + 'p/ssgi-worlds/scenes/tile_neon/tile_neon.glb', round: 24, high: 11, at: 0, sun: 0.6, around: 0.35},
    crowd: {name: 'Crowd (Kenney, CC0)', load: crowd, round: 9, high: 3.2, at: 0.8, sun: 3.5, around: 0.6},
}

/** Animated characters on a floor */
async function crowd(viewer: ThreeViewer) {
    const group = new Group() as unknown as IObject3D, floor = new Mesh2<any>(new PlaneGeometry(60, 60), new PhysicalMaterial({color: 0x8d9a78, roughness: 0.9}))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    group.add(floor as any)
    viewer.scene.addObject(group)
    const clips = ['walk', 'sprint', 'idle', 'emote-yes'], mixers: AnimationMixer[] = []
    for (let i = 0; i < 25; i++) {
        // (its own copy each: a skeleton can't be shared)
        const model = await viewer.assetManager.importer.importSingle<IObject3D>(FILES + 'a/05a3130338c06dcc/character-soldier.glb', {forceImport: true})
        if (!model) continue
        model.position.set((i % 5 - 2) * 1.7, 0, (Math.floor(i / 5) - 2) * 1.7)
        model.rotation.y = i * 2.4
        model.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
        group.add(model)
        const mixer = new AnimationMixer(model), clip = model.animations.find(c => c.name === clips[i % clips.length])
        if (clip) mixer.clipAction(clip).play()
        mixer.update(i * 0.31)
        mixers.push(mixer)
    }
    const step = (e: {deltaTime?: number}) => {
        if (!group.parent) { viewer.removeEventListener('preFrame', step as any); return }
        for (const m of mixers) m.update(Math.min(100, e.deltaTime ?? 16) / 1000)
        viewer.scene.setDirty()
    }
    viewer.addEventListener('preFrame', step as any)
}
