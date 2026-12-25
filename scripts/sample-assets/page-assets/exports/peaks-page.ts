// Not an example: export-peaks.mjs bundles this page with the Peaks game's modules (`@peaks/` = examples/peaks,
// `@ssgi/` = examples/ssgi-demo of a threepipe-webgi checkout) and calls window.__export(name) for each asset. Every
// asset is built by the game's own code with the parameters the game uses (read from its designs and biome
// definitions, not repeated here) and exported by threepipe (viewer.export, GLB). This file holds only the glue: the
// scene each builder expects (a settled physics sim, a flat chunk of ground), the layout of the sets, and instanced
// meshes turned into plain meshes (instance colours baked into COLOR_0).
import {Box3, BufferAttribute, Color, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, ThreeViewer, Vector3} from 'threepipe'
import {buildCar, CarDesign, JEEP_DESIGN} from '@peaks/vehicle/jeep'
import {BUGGY_DESIGN, MONSTER_DESIGN, TRACTOR_DESIGN} from '@peaks/vehicle/designs'
import {CHUNK, Sim} from '@peaks/physics/sim'
import {JEEP} from '@peaks/physics/config'
import {FixedProfile} from '@peaks/track/profile'
import {rng} from '@peaks/track/procedural'
import {BridgeView} from '@peaks/render/bridge'
import {BRIDGE} from '@peaks/physics/bridge'
import {ItemsView} from '@peaks/render/items3d'
import {BIOMES} from '@peaks/biomes'
import type {Biome, PropContext} from '@peaks/biomes/types'
import {exportSceneGLB} from '@ssgi/worlds/kit/exportScene'
import {installShot} from './shot'

const w = window as any
let viewer: ThreeViewer
try {
    viewer = new ThreeViewer({canvas: document.getElementById('mcanvas') as HTMLCanvasElement, renderScale: 1, dropzone: false})
    const gl = (viewer.renderManager.renderer as any).getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    w.__renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
} catch (e: any) {
    w.__failed = String(e?.stack ?? e)
    throw e
}

function base64(bytes: Uint8Array) {
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
}

const clearScene = () => {
    for (const c of [...viewer.scene.modelRoot.children]) c.removeFromParent()
}

/** threepipe's GLB export of an object (as the catalog page's Download GLB and examples/_bake-generator do). */
async function exportObject(o: Object3D) {
    clearScene()
    const added = viewer.scene.addObject(o as any, {addToRoot: true} as any)
    try {
        const blob = await viewer.export(added as any, {exportExt: 'glb', embedUrlImages: true, viewerConfig: false} as any)
        if (!blob) throw new Error('nothing to export')
        return new Uint8Array(await (blob as Blob).arrayBuffer())
    } finally {
        ;(added as any).removeFromParent()
    }
}

/**
 * An instanced mesh as plain meshes, one per drawn instance, placed by the instance matrix: glTF core has no instance
 * colours, so a copy's vertex colours are multiplied by its instance colour (the shader's product, the same look), on a
 * vertex-coloured copy of the material when the material did not take vertex colours.
 */
const vcMaterials = new Map<any, any>()
function deinstance(im: InstancedMesh, name: string, place?: (i: number, m: Matrix4) => Matrix4) {
    const group = new Object3D()
    group.name = name
    const m = new Matrix4(), c = new Color()
    for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m)
        if (place) place(i, m)
        const geo = im.geometry.clone()
        let mat: any = im.material
        if (im.instanceColor) {
            im.getColorAt(i, c)
            const n = geo.attributes.position.count, src = geo.attributes.color
            const col = new Float32Array(n * 3)
            for (let k = 0; k < n; k++) {
                col[k * 3] = (src ? src.getX(k) : 1) * c.r
                col[k * 3 + 1] = (src ? src.getY(k) : 1) * c.g
                col[k * 3 + 2] = (src ? src.getZ(k) : 1) * c.b
            }
            geo.setAttribute('color', new BufferAttribute(col, 3))
            if (!mat.vertexColors) {
                if (!vcMaterials.has(mat)) {
                    const x = mat.clone()
                    x.vertexColors = true
                    x.name = mat.name
                    vcMaterials.set(mat, x)
                }
                mat = vcMaterials.get(mat)
            }
        }
        const mesh = new Mesh(geo, mat)
        mesh.name = `${name} ${i + 1}`
        m.decompose(mesh.position, mesh.quaternion, mesh.scale)
        group.add(mesh)
    }
    return group
}

const box = (o: Object3D) => { o.updateMatrixWorld(true); return new Box3().setFromObject(o, true) }

/** Lays pieces out side by side along x (each centred on z, standing where it was built in y), `gap` metres apart. */
function rowX(name: string, pieces: Object3D[], gap: number) {
    const root = new Object3D()
    root.name = name
    let x = 0
    for (const p of pieces) {
        const holder = new Object3D()
        holder.name = p.name
        holder.add(p)
        const b = box(holder), cz = (b.min.z + b.max.z) / 2
        holder.position.set(x - b.min.x, 0, -cz)
        x += b.max.x - b.min.x + gap
        root.add(holder)
    }
    // the whole row centred on x
    const b = box(root)
    for (const c of root.children) c.position.x -= (b.min.x + b.max.x) / 2
    return root
}

/** Rows along z (each piece centred on x and z, standing where it was built in y), `gap` metres apart. */
function rowsZ(name: string, pieces: Object3D[], gap: number) {
    const root = new Object3D()
    root.name = name
    let z = 0
    for (const p of pieces) {
        const holder = new Object3D()
        holder.name = p.name
        holder.add(p)
        const b = box(holder), cx = (b.min.x + b.max.x) / 2
        holder.position.set(-cx, 0, z - b.min.z)
        z += b.max.z - b.min.z + gap
        root.add(holder)
    }
    const b = box(root)
    for (const c of root.children) c.position.z -= (b.min.z + b.max.z) / 2
    return root
}

const flat = (x0: number, x1: number) => [{x: x0, y: 0}, {x: (x0 + x1) / 2, y: 0}, {x: x1, y: 0}]
const NONE = {gas: false, brake: false}
const SETTLE = 3 // seconds of physics before a pose is read

// ---- the cars: the garage's designs, posed by the game's own update() from a sim settled on flat ground ----

async function car(design: CarDesign) {
    const profile = new FixedProfile({knots: flat(-200, 200), startX: 0, finishX: 190})
    const sim = new Sim(profile, design.config)
    for (let i = 0, n = Math.round(SETTLE / sim.cfg.dt); i < n; i++) sim.step(NONE, false)
    const vis = buildCar(viewer, design)
    vis.update(sim)
    const body = vis.root.children[0] as Object3D // the skinned model's root (the chassis frame)
    const chassis = {x: body.position.x, y: body.position.y, angle: body.rotation.z}
    // the car where it stands: chassis over x = 0, at its settled height and pitch above the ground (y = 0)
    body.position.x = 0
    body.updateMatrix()
    // the bones' matrices are set by hand (matrixAutoUpdate off): as position, rotation and scale, which the exporter writes
    const boneList = body.children.filter((o: any) => o.isBone) as Object3D[]
    for (const o of boneList) {
        o.matrix.decompose(o.position, o.quaternion, o.scale)
        o.matrixAutoUpdate = true
    }
    // The game's bones are siblings under the model's root; GLTFExporter writes the skin's `skeleton` as bones[0],
    // which glTF requires to be the joints' common root (Khronos validator: SKIN_SKELETON_INVALID). Bone 0 (the body)
    // is never moved (identity), so the other bones are parented to it: the same world matrices, a valid skin.
    const [b0, ...rest] = boneList
    if (!b0.matrix.equals(new Matrix4())) throw new Error('bone 0 is not at identity: cannot be the skeleton root')
    for (const o of rest) b0.add(o)
    const bones = boneList.length
    vis.root.name = design.name
    vis.root.removeFromParent()
    const glb = await exportObject(vis.root)
    vis.dispose()
    return {glb, info: {chassis, bones, settleSeconds: SETTLE, design: designInfo(design)}}
}

function designInfo(d: CarDesign) {
    return {id: d.id, name: d.name, blurb: d.blurb, paint: d.paint, rim: d.rim ?? null, width: d.width ?? 1.38, track: d.track ?? 0.8,
        tyreWidth: d.tyreWidth ?? 0.3, body: (d.body as any).name, config: d.config.name,
        wheels: d.config.wheels.map(wh => ({anchor: wh.anchor, radius: wh.radius}))}
}

// ---- the stylised trees: the biomes' scatter models (each a stylTree with the biome's colours), at the scatter's scale ----

const TREES: [string, string][] = [['countryside', 'oak'], ['countryside', 'pine'], ['autumn', 'birch'], ['desert', 'saguaro'],
    ['savanna', 'acacia'], ['bayou', 'cypress'], ['volcano', 'snag']]

async function trees() {
    const pieces: Object3D[] = [], used: any[] = []
    for (const [biome, asset] of TREES) {
        const spec = BIOMES[biome].scatter.find(s => s.asset === asset && s.make)
        if (!spec) throw new Error(`no scatter model ${biome}/${asset}`)
        const tree = await spec.make!(viewer)
        const kind = (tree.children[0]?.name ?? '').replace(/^Tree /, '')
        const scale = (spec.scale[0] + spec.scale[1]) / 2
        tree.scale.setScalar(scale)
        tree.name = `${kind} (${biome} ${asset})`
        pieces.push(tree)
        used.push({biome, asset, kind, scale, scaleRange: spec.scale})
    }
    return {glb: await exportObject(rowX('Stylised trees', pieces, 2)), info: {trees: used}}
}

// ---- the plank bridge: a bridge of the endless track's mid span on flat ground, settled, as BridgeView draws it ----

async function bridge() {
    const span = 12 // track/procedural.ts: a bridged ravine is r(9, 15) m wide
    const profile = new FixedProfile({knots: flat(-200, 200), startX: -40, finishX: 190, features: [{kind: 'bridge', x0: 0, x1: span}]})
    const sim = new Sim(profile, JEEP, undefined, {x: -40}) // the car well off the bridge
    for (let i = 0, n = Math.round(SETTLE / sim.cfg.dt); i < n; i++) sim.step(NONE, false)
    if (!sim.bridges.length) throw new Error('the sim made no bridge')
    const view = new BridgeView(viewer)
    view.update(sim, span / 2)
    const planks = deinstance((view as any).planks, 'Bridge plank')
    const posts = deinstance((view as any).posts, 'Bridge post')
    ;(view as any).planks.removeFromParent()
    ;(view as any).posts.removeFromParent()
    const root = new Object3D()
    root.name = 'Plank bridge'
    root.add(planks, posts)
    root.position.x = -span / 2
    const holder = new Object3D()
    holder.name = 'Plank bridge'
    holder.add(root)
    return {glb: await exportObject(holder), info: {span, planks: planks.children.length, posts: posts.children.length, options: BRIDGE, settleSeconds: SETTLE}}
}

// ---- fences, hay bales, rock stacks, mine rails: a biome's chunk props, run as the ground streamer runs them ----

/** A chunk's prop context as render/ground.ts makes it (x0 = i * CHUNK, rand = rng(i * 911 + 3)), on flat ground. */
function chunkProps(biome: Biome, i: number) {
    const added: any[] = []
    const lip = biome.ground.lip ?? 3.4
    const ctx: PropContext = {
        x0: i * CHUNK, x1: i * CHUNK + CHUNK, features: [], rand: rng(i * 911 + 3),
        groundAt: () => 0, normalAt: (_x, _z, o) => (o ?? new Vector3()).set(0, 1, 0),
        faceAt: (_x, d) => ({y: -d, z: lip, lip, top: 0}), lipZ: () => lip,
        road: biome.ground.road, density: 1, add: o => added.push(o),
    }
    for (const f of Array.isArray(biome.props) ? biome.props : biome.props ? [biome.props] : []) f(ctx)
    return added
}

async function groundProps() {
    const picked: any = {}
    let fence: Object3D | undefined, hay: Object3D[] = [], rails: Object3D | undefined, rocks: Object3D[] = []
    // farm: a split-rail fence and round bales (the farm biome's props: fence + two hay groups per chunk)
    for (let i = 1; i < 200 && !(fence && hay.length); i++) {
        const added = chunkProps(BIOMES.farm, i)
        const f = added.find(o => o.name === 'Fence'), h = added.filter(o => o.name === 'Hay')
        if (f && h.length) { fence = f; hay = h; picked.farmChunk = i }
    }
    // mine: the railway with an ore cart, and the rock outcrops (rockStacks: unnamed meshes with their own material)
    for (let i = 1; i < 200 && !(rails && rocks.length); i++) {
        const added = chunkProps(BIOMES.mine, i)
        const r = added.find(o => o.name === 'Mine rails')
        const st = added.filter(o => o.isMesh && !o.name && !o.material?.vertexColors)
        const cart = r && box(r).max.y > 0.8 // the cart stands about a metre above the rails
        if (cart && st.length) { rails = r; rocks = st; picked.mineChunk = i }
    }
    if (!fence || !rails) throw new Error('no chunk with the props was found')
    const hayNode = new Object3D()
    hayNode.name = 'Hay bales'
    hayNode.add(...hay)
    const rockNode = new Object3D()
    rockNode.name = 'Rock stacks'
    rocks.forEach((r, k) => { r.name = `Rock stack ${k + 1}`; r.material.name ||= `Rock stack ${k + 1}`; rockNode.add(r) })
    fence.name = 'Fence'
    rails.name = 'Mine rails'
    const root = rowsZ('Fences, hay bales, rock stacks, mine rails', [fence, hayNode, rockNode, rails], 3)
    picked.chunk = CHUNK
    return {glb: await exportObject(root), info: picked}
}

// ---- the coins (one per value) and the fuel can, as ItemsView draws them ----

async function coinsAndCan() {
    const coins = [5, 25, 100, 500].map((value, id) => ({id, x: id * 2, y: 0, value: value as any, taken: false}))
    const items = {coins, fuel: [{id: 0, x: 9, y: 0, taken: false}], checkpoints: [] as number[], ensure() {}}
    const profile: any = {startX: 0, finishX: undefined, endX: 100, height: () => 0, slope: () => 0, corners: () => [], features: () => []}
    const view = new ItemsView(viewer, items as any, profile)
    view.update(4, 0)
    const v = view as any
    // each coin facing +z, standing on its rim, its size and colour as ItemsView set them; the can as placed (scale 1.15)
    const sizes: number[] = []
    let x = 0
    const s = new Vector3(), p = new Vector3(), q = new Quaternion()
    const coinNodes = deinstance(v.coins, 'Coin', (i, m) => {
        m.decompose(p, q, s)
        sizes.push(+s.x.toFixed(3))
        x += i ? sizes[i - 1] + s.x + 0.25 : 0
        return m.compose(p.set(x, s.x, 0), q.identity(), s)
    })
    coinNodes.children.forEach((c, i) => { c.name = `Coin ${coins[i].value}` })
    coinNodes.name = 'Coins'
    const canNodes = deinstance(v.cans, 'Fuel can', (_i, m) => {
        m.decompose(p, q, s)
        return m.compose(p.set(x + sizes[sizes.length - 1] + 0.8, 0, 0), q.identity(), s)
    })
    canNodes.name = 'Fuel can'
    view.dispose()
    const root = new Object3D()
    root.name = 'Coin and fuel can'
    root.add(coinNodes, canNodes)
    const b = box(root)
    root.position.x = -(b.min.x + b.max.x) / 2
    const holder = new Object3D()
    holder.name = 'Coin and fuel can'
    holder.add(root)
    return {glb: await exportObject(holder), info: {coinValues: coins.map(c => c.value), coinSizes: sizes, canScale: +s.x.toFixed(3)}}
}

// ---- the landmarks: the biomes' landmark builders, exported as the worlds' GLBs are (shader albedo baked) ----

async function landmark(biome: string, id: string) {
    const spec = BIOMES[biome].landmarks?.find(l => l.id === id)
    if (!spec) throw new Error(`no landmark ${biome}/${id}`)
    clearScene()
    const obj = await spec.make(viewer)
    obj.name = id
    clearScene() // the builders add their parts to the scene before parenting them
    viewer.scene.addObject(obj as any)
    const {glb, report} = await exportSceneGLB(viewer, {viewerConfig: false})
    obj.removeFromParent()
    return {glb: new Uint8Array(await glb.arrayBuffer()), info: {biome, landmark: id, placementScale: spec.scale ?? 1, report}}
}

const ASSETS: Record<string, () => Promise<{glb: Uint8Array, info: any}>> = {
    'peaks-jeep': () => car(JEEP_DESIGN),
    'peaks-monster-truck': () => car(MONSTER_DESIGN),
    'peaks-dune-buggy': () => car(BUGGY_DESIGN),
    'peaks-tractor': () => car(TRACTOR_DESIGN),
    'peaks-barn-and-silo': () => landmark('farm', 'Barn and silo'),
    'peaks-mine-headframe': () => landmark('mine', 'Headframe'),
    'peaks-oil-storage-tank': () => landmark('oilfield', 'Tank'),
    'peaks-stylised-trees': trees,
    'peaks-plank-bridge': bridge,
    'peaks-fences-hay-rocks-rails': groundProps,
    'peaks-coin-and-fuel-can': coinsAndCan,
}

w.__names = Object.keys(ASSETS)
w.__export = async(name: string) => {
    const make = ASSETS[name]
    if (!make) return {error: 'unknown asset ' + name}
    try {
        const {glb, info} = await make()
        return {glb: base64(glb), info}
    } catch (e: any) {
        return {error: String(e?.stack ?? e)}
    }
}
installShot(viewer)
w.__ready = true
