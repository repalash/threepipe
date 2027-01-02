// The studio's objects as models of their own, for the shared inventory of assets (../objects.mjs runs this page).
import * as T from 'threepipe'
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js'
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js'
import {mergeGeometries, mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {makeFlacon} from '../../src/flacon.js'
import {makeGear} from '../../src/gear.js'
import {isSolid} from '../../src/inventory.js'
import {loadLandscape, stageLibrary} from '../../src/locations.js'
import {equipment, finish as putFinish, readMaterials, surfaceImage, swatches} from '../../src/materials.js'
import {pose} from '../../src/optics.js'
import {recipe, SOURCES_AT} from '../../src/recipes.js'
import {cameraDolly, kit, macroRail, objects} from '../../src/rooms.js'
import {ids} from '../../src/sources.js'
import {label} from '../../src/trace.js'
import {makeRing} from '../../src/solitaire.js'

const V = (...a) => new T.Vector3(...a)
const finished = (material, ...how) => (putFinish(material, ...how), material)

// ---- where each object comes from

/** An object of a room */
const room =
    (name, ...args) =>
    () => {
        const group = new T.Group(),
            k = kit(group)
        objects[name](k, ...args)
        k.flush()
        return group
    }
/** The same with the parts that set.js adds, as [x, y, z, width, height, depth] of this material */
const withBoxes = (name, material, boxes) => () => {
    const group = room(name)()
    for (const [x, y, z, ...size] of boxes) {
        const box = new T.Mesh(new T.BoxGeometry(...size), material)
        box.position.set(x, y, z)
        group.add(box)
    }
    return group
}
const enamel = finished(new T.MeshStandardMaterial({color: 0x343941, metalness: 0.48, roughness: 0.46}), 'enamel', 2.8)
const silk = Object.assign(new T.MeshStandardMaterial({color: 0xfff4e2, roughness: 0.7, side: T.DoubleSide}), {
    name: 'Silk',
    userData: {live: true},
})
const SIDES = [-1, 1]
/** A fixture or the camera: its `head`, or the `stand` under it, as set up in a studio (metres) */
const gear =
    (type, part, w, h, y = 1.75) =>
    () => {
        const {group, update} = makeGear(type)
        update(V(0, y, 0), V(0, y, 4), w, h, 0, new T.Color('#fff1dd'), true, false)
        const head = group.children.find(o => o.name.startsWith('Head'))
        group.updateMatrixWorld(true)
        for (const o of [...group.children]) if ((o === head) !== (part === 'head')) o.removeFromParent()
        return group
    }
/** What gives the light in a set; `name`: only this part of the set */
const source = (id, name) => () => {
    const parent = new T.Group(),
        set = recipe(SOURCES_AT + ids.indexOf(id)),
        it = stageLibrary(parent, null).sync(set, 1, V(0, 0.5, 0), pose)
    parent.updateMatrixWorld(true)
    const from = name ? it.group.getObjectByName(name) : it.emitter
    from.position.set(0, 0, 0)
    from.rotation.set(0, 0, 0)
    return from
}
const without =
    (make, ...parts) =>
    () => {
        const it = make()
        for (const part of parts) it[part].removeFromParent()
        return it.group
    }
function dolly() {
    const {root} = cameraDolly(),
        [tube, head] = root.children.slice(-2)
    tube.scale.y = 0.24
    tube.position.y = 0.213
    head.position.y = 0.335
    return root
}

/** name: [what makes it, metres of its height (or `{width}`; 0: it is in metres), the parts that stay nodes] */
const makers = {
    camera: [gear('camera', 'head'), 0],
    'camera-tripod': [gear('camera', 'stand', 0.1, 0.1, 1.45), 0],
    'camera-dolly': [dolly, {width: 2.4}],
    'macro-rail': [without(macroRail, 'neck', 'collar', 'upper'), {width: 0.14}],
    'light-stand': [gear('softbox', 'stand', 0.9, 0.7), 0],
    softbox: [gear('softbox', 'head', 0.9, 0.7), 0],
    'strip-softbox': [gear('softbox', 'head', 0.3, 1.2), 0],
    octabox: [gear('octa', 'head', 1.2, 1.2), 0],
    'diffusion-silk': [gear('silk', 'head', 1.8, 1.25), 0],
    'fresnel-spotlight': [gear('spot', 'head', 0.17, 0.17), 0],
    'projector-spotlight': [gear('projector', 'head', 0.16, 0.16), 0],
    'strip-light': [room('stripLight', 1), 1.9],
    'arm-flag': [room('armFlag', 1), 0.34],
    'rolling-flag': [room('rollingFlag', 1), 2.05],
    'light-box': [
        withBoxes('lightBoxFrame', silk, [...SIDES.map(s => [s * 2.26, 1, 0, 0.01, 2.68, 3.65]), [0, 1, -1.84, 4.5, 2.68, 0.01]]),
        {width: 0.72},
    ],
    turntable: [room('turntable'), {width: 0.36}],
    'shooting-table': [
        withBoxes('tableFrame', enamel, [
            [0, -0.05, -0.29, 3.06, 0.09, 4.58],
            ...SIDES.flatMap(s => [-2.33, 1.8].map(z => [s * 1.32, -1.21, z, 0.065, 2.42, 0.065])),
        ]),
        0.86,
    ],
    'backdrop-bar': [room('backdropBar'), 2.3],
    'backdrop-rolls': [room('backdropRolls'), 2.9],
    'paper-rolls': [room('uprightRolls', 1), 1.35],
    'road-case': [room('roadCase', 0, 0, 0, 0.97, 0.78, 1.16), 0.62],
    'canvas-chair': [room('canvasChair'), 0.86],
    'wardrobe-rail': [room('wardrobeRail'), 1.62],
    plinth: [room('plinth'), 1],
    window: [source('window'), 2.5, ['Upper rail', 'Lower rail']],
    'rolling-silk': [source('sun'), 2.6],
    curtain: [source('curtain'), 2.7, /^Drape/],
    blinds: [source('blinds'), 2.25, /^Slat/],
    'olive-tree': [source('foliage'), 2.2, ['Olive tree']],
    door: [source('doorway'), 2.14, ['Door leaf']],
    'reading-lamp': [source('lamp'), 0.64, ['Shade']],
    'lounge-chair': [source('lamp', 'Lounge chair'), 0.82],
    'neon-loop': [source('neon'), 1.9, ['Bulb']],
    candles: [source('candles'), 0.24, /^Flame/],
    perfume: [
        () => {
            const bottle = makeFlacon()
            bottle.traverse(o => o.material?.ink && bottle.add(label(o)))
            return bottle
        },
        0,
    ],
    ring: [makeRing, 0],
}

// ---- the same look without the studio's shaders

const ROLES = {
    walnut: 'wood',
    oak: 'wood',
    lime: 'stone',
    concrete: 'stone',
    aluminium: 'metal',
    carbon: 'metal',
    silk: 'cloth',
    nylon: 'cloth',
    curtain: 'cloth',
    enamel: 'paint',
}
const SIDE = 512,
    LEVEL = 0.5 // of the picture, where its tint is the material's own: what is brighter fits above it
const pictures = new Map()
/** The texture a finish puts on a tint (surfaceGrain in materials.js), as a picture to multiply it by */
function grain({id, strength}) {
    const key = id + strength
    if (pictures.has(key)) return pictures.get(key)
    const c = Object.assign(document.createElement('canvas'), {width: SIDE, height: SIDE}),
        g = c.getContext('2d')
    g.drawImage(surfaceImage(id), 0, 0, SIDE, SIDE)
    const image = g.getImageData(0, 0, SIDE, SIDE),
        [, average, contrast] = swatches[id] || equipment[id],
        color = new T.Color()
    for (let i = 0; i < image.data.length; i += 4) {
        const ink = average.map((mean, k) => {
            const ratio = T.MathUtils.clamp(image.data[i + k] / 255 / mean, 0.08, 3.5)
            return LEVEL * (1 + strength * (T.MathUtils.clamp(1 + (ratio * ratio - 1) * contrast, 0.09, 3.4) - 1))
        })
        color.setRGB(...ink.map(x => Math.min(1, x)), T.LinearSRGBColorSpace).convertLinearToSRGB()
        image.data.set([color.r * 255, color.g * 255, color.b * 255], i)
    }
    g.putImageData(image, 0, 0)
    const tex = new T.CanvasTexture(c)
    tex.name = id
    tex.colorSpace = T.SRGBColorSpace
    tex.wrapS = tex.wrapT = T.MirroredRepeatWrapping
    pictures.set(key, tex)
    return tex
}
/** The studio puts its own material on what shines with the light: that keeps its UVs, and needs no picture */
const finishOf = m => (m.userData.live ? undefined : m.userData.finish)
const plain = new Map()
/** A glTF material with the look of this one; its tint is in `tint` when the pieces have colours of their own */
function translate(m, tinted, shine) {
    const key = m.uuid + tinted + (shine ?? '')
    if (plain.has(key)) return plain.get(key)
    const finish = finishOf(m),
        lit = m.isMeshBasicMaterial
    const out = new T.MeshStandardMaterial({
        roughness: lit ? 1 : m.roughness,
        metalness: lit ? 0 : m.metalness,
        side: m.side,
        transparent: m.transparent,
        opacity: m.opacity,
    })
    const tint = m.color.clone()
    if (shine) tint.setRGB(...shine) // glTF does not put the colours of the vertices on what shines
    if (lit) {
        const top = Math.max(tint.r, tint.g, tint.b, 1)
        out.emissive = tint.clone().multiplyScalar(1 / top)
        out.emissiveIntensity = top
        out.color.set(0)
    } else {
        if (finish && surfaceImage(finish.id)) {
            out.map = grain(finish)
            tint.multiplyScalar(1 / LEVEL)
        }
        if (m.map) Object.assign(out, {map: m.map, transparent: false, alphaTest: 0.5, name: 'Print'}) // the label
        out.color.setRGB(...(tinted ? [1, 1, 1] : tint.toArray().map(x => Math.min(1, x))))
        if (m.emissiveIntensity && m.emissive?.getHex())
            Object.assign(out, {emissive: m.emissive.clone(), emissiveIntensity: m.emissiveIntensity})
    }
    for (const name of ['transmission', 'ior', 'thickness', 'attenuationDistance', 'clearcoat', 'clearcoatRoughness', 'dispersion'])
        if (m[name]) return plainGlass(m)
    out.name ||=
        m.name || (lit ? 'Light' : finish ? finish.id[0].toUpperCase() + finish.id.slice(1) : m.metalness > 0.5 ? 'Metal' : 'Plain')
    const role = ROLES[finish?.id] ?? (!lit && m.metalness > 0.5 ? 'metal' : undefined)
    if (role) out.userData.role = role
    plain.set(key, out)
    return out
}
/** The glass and metal of the perfume and the ring are physical materials already: as they are, without the studio's additions */
function plainGlass(m) {
    const out = new T.MeshPhysicalMaterial()
    for (const key of ['color', 'attenuationColor', 'emissive', 'specularColor']) if (m[key]) out[key].copy(m[key])
    for (const key of [
        'name',
        'roughness',
        'metalness',
        'transmission',
        'ior',
        'thickness',
        'attenuationDistance',
        'clearcoat',
        'clearcoatRoughness',
        'dispersion',
        'side',
    ])
        if (m[key] !== undefined) out[key] = m[key]
    // the perfume in the bottle, and the stone: as the path tracer has them
    if (m.ink) Object.assign(out, {attenuationDistance: 0.05}).attenuationColor.set(0xffad39)
    if (m.ior > 2.4) Object.assign(out, {transmission: 1, thickness: 0.003, roughness: 0}).color.set(0xffffff)
    out.userData.role = out.transmission ? 'glass' : 'metal'
    plain.set(m.uuid + false, out)
    plain.set(m.uuid + true, out)
    return out
}
/** The highest colour of a geometry: over 1 where something shines, and a file has colours up to 1 */
const peakOf = colors => colors.array.reduce((top, x) => Math.max(top, x), 1)
/** The pieces of a mesh: its geometry with the UVs of its finish, and a tint for each */
function* pieces(mesh) {
    const finish = finishOf(mesh.material),
        count = mesh.isInstancedMesh ? mesh.count : 1,
        at = new T.Matrix4(),
        color = new T.Color(),
        p = V(),
        n = V()
    for (let i = 0; i < count; i++) {
        let g = mesh.geometry.clone()
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name)
        if (!g.index) g = mergeVertices(g)
        if (mesh.isInstancedMesh) {
            mesh.getMatrixAt(i, at)
            g.applyMatrix4(at)
        }
        const {position, normal} = g.attributes
        if (finish) {
            const uv = new Float32Array(position.count * 2)
            for (let j = 0; j < position.count; j++) {
                p.fromBufferAttribute(position, j)
                n.fromBufferAttribute(normal, j)
                const [x, y, z] = n.toArray().map(Math.abs)
                const [s, t] =
                    finish.projection === 'uv'
                        ? [g.attributes.uv.getX(j), g.attributes.uv.getY(j)]
                        : y > Math.max(x, z)
                          ? [p.x, p.z]
                          : x > z
                            ? [p.z, p.y]
                            : [p.x, p.y]
                // glTF counts v from the top of the picture
                uv.set([s * finish.repeat + 0.517, t * finish.repeat + 0.448], j * 2)
            }
            g.setAttribute('uv', new T.BufferAttribute(uv, 2))
        } else if (!mesh.material.map && !mesh.material.userData.live) g.deleteAttribute('uv')
        const tint = new T.Color(1, 1, 1)
        if (mesh.instanceColor) {
            mesh.getColorAt(i, color)
            tint.copy(color)
        }
        const own = g.attributes.color
        if (own || mesh.instanceColor) {
            const level = finish && surfaceImage(finish.id) ? 1 / LEVEL : 1
            if (!mesh.material.userData.live) tint.multiply(mesh.material.color).multiplyScalar(level)
            const peak = mesh.material.userData.live && own ? peakOf(own) : 1
            const list = new Float32Array(position.count * 3)
            for (let j = 0; j < position.count; j++)
                list.set(
                    [0, 1, 2].map(k => Math.min(1, (tint.toArray()[k] * (own ? own.getComponent(j, k) : 1)) / peak)),
                    j * 3
                )
            g.setAttribute('color', new T.BufferAttribute(list, 3))
        }
        yield g
    }
}

/** One model of it: in metres, its base at the origin, the moving parts as nodes and the rest in one mesh for each material */
function bake(object, size, moving = []) {
    const moves = name => (moving.test ? moving.test(name) : moving.includes(name))
    object.traverse(o => moves(o.name) && o.scale.setScalar(1)) // as they are before the studio moves them
    object.updateWorldMatrix(true, true)
    const home = object.matrixWorld.clone().invert(),
        groups = new Map() // node → material → geometries
    object.traverse(o => {
        if (!o.visible || !isSolid(o)) return
        const m = o.material
        let node = o
        while (node && node !== object && !moves(node.name)) node = node.parent
        node ??= object
        if (!groups.has(node)) groups.set(node, new Map())
        for (const g of pieces(o)) {
            const tinted = !!g.attributes.color,
                shine = m.isMeshBasicMaterial && o.instanceColor ? [0, 1, 2].map(k => g.attributes.color.getComponent(0, k)) : undefined,
                material = translate(m, tinted, shine)
            if (tinted) material.vertexColors = true
            if (o.material.userData.live && o.geometry.attributes.color) material.userData.peak = peakOf(o.geometry.attributes.color)
            const list = groups.get(node)
            if (!list.has(material)) list.set(material, [])
            g.applyMatrix4(new T.Matrix4().multiplyMatrices(home, o.matrixWorld))
            list.get(material).push(g)
        }
    })
    const all = new T.Box3()
    for (const list of groups.values())
        for (const gs of list.values()) for (const g of gs) all.union(new T.Box3().setFromBufferAttribute(g.attributes.position))
    const extent = all.getSize(V()),
        middle = all.getCenter(V()),
        scale = !size ? 1 : size.width ? size.width / Math.max(extent.x, extent.z) : size / extent.y
    const out = new T.Group()
    for (const [node, list] of groups) {
        const pivot = new T.Matrix4().multiplyMatrices(home, node.matrixWorld),
            at = V(),
            turn = new T.Quaternion()
        pivot.decompose(at, turn, V())
        const parent = node === object ? out : new T.Group()
        if (parent !== out) {
            parent.name = node.name
            parent.position
                .copy(at)
                .sub(V(middle.x, all.min.y, middle.z))
                .multiplyScalar(scale)
            parent.quaternion.copy(turn)
            out.add(parent)
        }
        const back = new T.Matrix4().compose(parent.position, parent.quaternion, V(1, 1, 1)).invert()
        for (const [material, geometries] of list) {
            const g = mergeGeometries(geometries)
            if (!g) throw Error('cannot merge ' + material.name)
            g.translate(-middle.x, -all.min.y, -middle.z)
            g.scale(scale, scale, scale)
            g.applyMatrix4(back)
            const mesh = new T.Mesh(g, material)
            mesh.name = material.name
            parent.add(mesh)
        }
    }
    out.userData = {unit: scale, origin: [middle.x, all.min.y, middle.z]}
    return out
}

const renderer = new T.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true})
renderer.toneMapping = T.ACESFilmicToneMapping
let light
function picture(model) {
    light ??= new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
    renderer.setSize(1024, 1024, false)
    const scene = new T.Scene(),
        sun = new T.DirectionalLight(0xffffff, 2.2)
    scene.environment = light
    scene.environmentIntensity = 0.9
    sun.position.set(-2, 3, 3)
    scene.add(model, sun)
    const ball = new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere()),
        camera = new T.PerspectiveCamera(26, 1, ball.radius * 0.01, ball.radius * 20)
    camera.position.copy(ball.center).add(
        V(0.62, 0.34, 1)
            .normalize()
            .multiplyScalar(ball.radius / Math.sin((13 * Math.PI) / 180))
    )
    camera.lookAt(ball.center)
    renderer.render(scene, camera)
    const c = Object.assign(document.createElement('canvas'), {width: 512, height: 512})
    c.getContext('2d').drawImage(renderer.domElement, 0, 0, 512, 512)
    return c.toDataURL('image/webp', 0.9).split(',')[1]
}
const base64 = buffer =>
    new Promise(resolve => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result.split(',')[1])
        reader.readAsDataURL(new Blob([buffer]))
    })

const ready = Promise.all([readMaterials(), loadLandscape()])
window.names = Object.keys(makers)
window.exportObject = async name => {
    await ready
    const [make, size, moving] = makers[name],
        model = bake(make(), size, moving)
    const {unit, origin} = model.userData
    model.userData = {}
    model.name = name
    let triangles = 0
    model.traverse(o => o.isMesh && (triangles += o.geometry.index.count / 3))
    const box = new T.Box3().setFromObject(model)
    const glb = await new GLTFExporter().parseAsync(model, {binary: true})
    return {
        unit: +unit.toPrecision(6),
        origin: origin.map(x => +x.toFixed(5)),
        glb: await base64(glb),
        picture: picture(model),
        triangles,
        size: box
            .getSize(V())
            .toArray()
            .map(x => +x.toFixed(4)),
        nodes: model.children.filter(o => !o.isMesh).map(o => o.name),
    }
}
