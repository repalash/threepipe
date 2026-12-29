import {BufferGeometry, type IObject3D, Matrix4, PhysicalMaterial, type ThreeViewer} from 'threepipe'

// The pieces: Kenney's Platformer Kit and Cube Pets (CC0, https://kenney.nl), from threepipe's asset catalog
// (https://cloud.threepipe.org/catalog). One artist made them all, to one scale and one palette, so they belong together.

const FILES = 'https://files.threepipe.org/a/'
const URLS = {
    'arrow': '007c138d9056bf36/arrow.glb',
    'barrel': 'c7757bf54ecc6a7d/barrel.glb',
    'block-grass-large': '2d0830471bc02099/block-grass-large.glb',
    'block-grass-large-tall': '9065f3022022c950/block-grass-large-tall.glb',
    'block-moving': 'ce192311ddaa0615/block-moving.glb',
    'character-oodi': 'ff22b75404e4ce48/character-oodi.glb',
    'chest': '684594b10401e6b8/chest.glb',
    'coin-gold': '7f2cd01217651fa7/coin-gold.glb',
    'crate': '9cdd622d8f1018f7/crate.glb',
    'crate-item': 'd846dc3d38cf83fc/crate-item.glb',
    'fence-straight': 'b5f96938e501a284/fence-straight.glb',
    'fence-broken': '9053a46c8ca0b952/fence-broken.glb',
    'flag': 'a90e9d0045f68e8e/flag.glb',
    'flowers': '827976bbe3e866cc/flowers.glb',
    'flowers-tall': 'cae5f0d277b2d9a0/flowers-tall.glb',
    'grass': 'b79cc6ef01b394cf/grass.glb',
    'heart': '2e0c592837a71395/heart.glb',
    'hedge': '80bbdc817c2c21c7/hedge.glb',
    'mushrooms': '0315e4bee5402239/mushrooms.glb',
    'plant': 'dca76ccbf5d7c4dc/plant.glb',
    'platform': '5d023b28ba5116a8/platform.glb',
    'poles': 'fa9dcbd10d2d03a5/poles.glb',
    'rocks': '811b131fc3e033dc/rocks.glb',
    'saw': 'f96769f52d7bff02/saw.glb',
    'sign': 'e61f33ac24660a5e/sign.glb',
    'spring': '8f68c8599232957c/spring.glb',
    'star': 'f499982096931fef/star.glb',
    'stones': 'b0dc2c36410565c1/stones.glb',
    'trap-spikes': 'e8bdd96274750479/trap-spikes.glb',
    'tree': '6837e6de6e40ea76/tree.glb',
    'tree-pine': '2de5a4b918b11a59/tree-pine.glb',
    'tree-pine-small': 'fea1929367787264/tree-pine-small.glb',
    'animal-hog': '9d8a06c3cd1f908e/animal-hog.glb',
    'animal-parrot': 'f1f4972e20736d02/animal-parrot.glb',
}
export type PieceName = keyof typeof URLS

/** The meshes of a piece that stands still: drawn many times in one go */
export type Shape = {geometry: BufferGeometry, at: Matrix4}[]

export class Assets {
    /** the one material of the kit: a small picture of its colours */
    material!: PhysicalMaterial
    private _shapes = new Map<PieceName, Shape>()
    constructor(readonly viewer: ThreeViewer) {}

    /** A model of its own, with its animations */
    async model(name: PieceName): Promise<IObject3D> {
        const o = await this.viewer.assetManager.importer.importSingle<IObject3D>(FILES + URLS[name], {forceImport: true})
        if (!o) throw new Error('Could not load ' + name)
        o.traverse(m => {
            if (!m.isMesh) return
            m.castShadow = m.receiveShadow = true
            m.frustumCulled = false
            const mat = m.material as PhysicalMaterial
            Object.assign(mat, {roughness: 0.62, metalness: 0})
        })
        return o
    }
    async load(names: PieceName[]) {
        await Promise.all(names.map(async name => {
            const o = await this.model(name), shape: Shape = []
            o.updateMatrixWorld(true)
            o.traverse(m => {
                if (!m.isMesh) return
                shape.push({geometry: m.geometry as unknown as BufferGeometry, at: m.matrixWorld.clone()})
                this.material ??= m.material as PhysicalMaterial
            })
            this._shapes.set(name, shape)
        }))
        // (every mesh of the level shares it)
        this.material.userData.disposeOnIdle = false
    }
    shape(name: PieceName): Shape {
        const s = this._shapes.get(name)
        if (!s) throw new Error('Not loaded: ' + name)
        return s
    }
}
