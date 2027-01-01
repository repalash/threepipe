import {CanvasTexture, getUrlQueryParam, CircleGeometry, IObject3D, Matrix4, Mesh, mergeGeometries, Object3D, PhysicalMaterial, SRGBColorSpace, ThreeViewer} from 'threepipe'
import {loadTemplate} from '../kit/models.js'
import {Batch} from '../vehicle/geo.js'
import type {Pose, Sim} from '../physics/sim.js'
import {jeepMaterials, wheelGeometry} from '../vehicle/jeep.js'
import type {CarDesign, JeepVisual} from '../vehicle/jeep.js'
import {JEEP, VehicleConfig} from '../physics/config.js'
import {groveAsset} from './grove.js'
import {acorn} from './models.js'

/** "1950s pickup truck" by Scenario (CC BY 4.0), made with GPT-6 Astra: threepipe's asset catalog, scenario/1950s-pickup-truck. */
const TRUCK = 'https://files.threepipe.org/a/5306503e9ed2b923/1950s-pickup-truck.glb'
/** The model's metres to the game's, its hubs (z front, z rear, y) in model space. */
const S = 0.66, FRONT = 1.4, REAR = -1.89, HUB = 0.4, R = 0.41
const HALF = (FRONT - REAR) / 2 * S, MID = (FRONT + REAR) / 2

export const PICKUP: VehicleConfig = {
    ...JEEP,
    name: 'Pickup',
    hull: [
        [[-1.72, -0.12], [1.62, -0.12], [1.78, 0.08], [1.72, 0.36], [-1.76, 0.36], [-1.8, 0.05]],
        [[0.62, 0.34], [1.72, 0.34], [1.6, 0.52], [0.66, 0.58]],
        [[-0.52, 0.34], [0.66, 0.34], [0.5, 0.86], [-0.42, 0.88]],
    ],
    wheels: [-HALF, HALF].map((x, i) => ({anchor: [x, -0.3] as [number, number], radius: R, mass: 34, friction: 1.25, restitution: 0.1, drive: i ? 0.35 : 0.65})),
    // the driver sits low in the cab: his head just above the roof's hull, so a roof landing still ends the run
    driver: {...JEEP.driver, seat: [-0.12, -0.06]},
}

/** Dried mud on the lower body: thick on the sills and behind the wheels, thinning upward. Car space: x forward, y up. */
function muddy(m: PhysicalMaterial, toCar: {value: Matrix4}, level: {value: number}) {
    m.registerMaterialExtensions([{
        extraUniforms: {toCar, mudLevel: level} as any,
        parsVertexSnippet: 'uniform mat4 toCar;\nvarying vec3 vCar;\n',
        parsFragmentSnippet: /* glsl */`varying vec3 vCar;
uniform float mudLevel;
float mudHash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
float mudNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(mudHash(i), mudHash(i + vec3(1,0,0)), f.x), mix(mudHash(i + vec3(0,1,0)), mudHash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(mudHash(i + vec3(0,0,1)), mudHash(i + vec3(1,0,1)), f.x), mix(mudHash(i + vec3(0,1,1)), mudHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float mudAmount;
`,
        shaderExtender: (s) => {
            s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n    vCar = (toCar * modelMatrix * vec4(transformed, 1.0)).xyz;\n')
            s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
    {
        float big = 0.6 * mudNoise(vCar * 4.0) + 0.3 * mudNoise(vCar * 11.0) + 0.1 * mudNoise(vCar * 31.0);
        float spray = exp(-3.0 * abs(abs(vCar.x + 0.1) - ${HALF.toFixed(3)}));
        mudAmount = smoothstep(0.42, 0.62, big + 0.03 + 0.2 * mudLevel - 1.05 * (vCar.y + 0.2 - 0.24 * spray));
        // fine specks and a film of dust higher up
        float specks = smoothstep(0.86 - 0.12 * mudLevel, 0.92 - 0.12 * mudLevel, mudNoise(vCar * 46.0)) * smoothstep(0.75, 0.1, vCar.y);
        mudAmount = max(mudAmount * 0.92, specks * 0.8);
        vec3 mud = mix(vec3(0.075, 0.045, 0.026), vec3(0.17, 0.115, 0.072), mudNoise(vCar * 17.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, mud, mudAmount);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.12, 0.085), 0.10 * big);
    }
`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor = mix(max(roughnessFactor, 0.22), 0.9, mudAmount);
`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
    metalnessFactor *= 1.0 - mudAmount;
`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
    #ifdef USE_CLEARCOAT
    material.clearcoat *= 1.0 - mudAmount;
    #endif
`)
        },
        computeCacheKey: 'muddy',
        isCompatible: (x: any) => !!x.isPhysicalMaterial,
    }])
}

/** The racing number on the doors: a cream roundel, worn at the edge. */
function roundel() {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = '#ece3cf'
    g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill()
    g.fillStyle = '#1d1a18'
    g.font = 'italic 900 190px "Arial Narrow", Arial, sans-serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('7', 122, 138)
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 260; i++) {
        const a = i * 2.399, r = 128 - 30 * ((i * 0.618) % 1) ** 2
        g.beginPath(); g.arc(128 + r * Math.cos(a), 128 + r * Math.sin(a), 1 + 3.2 * ((i * 0.37) % 1), 0, 7); g.fill()
    }
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
}

/** What lies loose in the bed: it hops and rocks with the truck (each thing's own height and fall, in the truck's frame). */
class Cargo {
    private _items: {o: Object3D, x: number, y: number, r: number, h: number, v: number, tilt: number, w: number}[]
    private _last = {t: NaN, vx: 0, vy: 0}
    /** scale: metres per unit of the things' parent. */
    constructor(things: Object3D[], readonly scale = 1) {
        this._items = things.map(o => ({o, x: o.position.x, y: o.position.y, r: o.rotation.z, h: 0, v: 0, tilt: 0, w: 0}))
    }

    update(sim: Sim, angle: number) {
        const vel = sim.vehicle.chassis.getLinearVelocity(), last = this._last, dt = sim.time - last.t
        if (dt > 0 && dt < 0.2) {
            const c = Math.cos(angle), s = Math.sin(angle), ax = (vel.x - last.vx) / dt, ay = (vel.y - last.vy) / dt + 9.8
            const down = Math.min(40, -ax * s + ay * c), along = ax * c + ay * s
            for (const [i, n] of this._items.entries()) {
                n.v -= down * dt
                n.h += n.v * dt
                if (n.h < 0) { n.h = 0; n.v = n.v < -0.7 ? -0.32 * n.v : 0 }
                n.h = Math.min(n.h, 0.6)
                n.w += (-60 * n.tilt - 5 * n.w - along * (i ? 1.1 : 0.9)) * dt
                n.tilt += n.w * dt
                n.o.position.x = n.x + 0.1 / this.scale * Math.max(-1, Math.min(1, n.tilt * 2))
                n.o.position.y = n.y + n.h / this.scale
                n.o.rotation.z = n.r + Math.max(-0.5, Math.min(0.5, n.tilt))
            }
        } else if (dt) for (const n of this._items) n.h = n.v = n.tilt = n.w = 0
        this._last = {t: sim.time, vx: vel.x, vy: vel.y}
    }
}

/** The two suspension bodies each drive a pair of wheel meshes. Keep the four pivots at the hubs. */
export function buildPickup(viewer: ThreeViewer, design: CarDesign): JeepVisual {
    if (getUrlQueryParam('stock') === '1') return buildStockPickup(viewer, design)
    const root = new Object3D(), chassis = new Object3D(), body = new Object3D()
    root.name = 'Grove 07'
    const scale = HALF / 0.0465
    body.scale.setScalar(scale)
    body.position.set(-0.0005 * scale, -0.34 - 0.017 * scale, 0)
    chassis.add(body)
    const axles = [new Object3D(), new Object3D()]
    root.add(chassis, ...axles)
    viewer.scene.addObject(root as any)
    const wheelPoses: Pose[] = axles.map(() => ({x: 0, y: 0, angle: 0}))
    const pose: Pose = {x: 0, y: 0, angle: 0}
    let disposed = false
    let fallback: JeepVisual | undefined, cargo: Cargo | undefined
    const toCar = {value: new Matrix4()}, mud = {value: 0.15}
    const ready = loadTemplate(viewer, groveAsset(viewer, 'truck', 'Grove07')).then(async template => {
        if (disposed) return
        const expected = ['Body', 'Glass', 'Wheel_Rear_L', 'Wheel_Rear_R', 'Wheel_Front_L', 'Wheel_Front_R']
        if (!template || expected.some(name => !template.getObjectByName(name))) {
            fallback = buildStockPickup(viewer, design)
            root.add(fallback.root)
            await fallback.ready
            return
        }
        const model = template.clone(true) as Object3D
        model.traverse((o: any) => {
            if (!o.isMesh) return
            o.castShadow = o.name !== 'Glass'
            o.receiveShadow = true
            o.material.fog = !!(viewer.scene as any).fog
            if (o.material.transparent) o.material.depthWrite = false
            else if (o.name === 'Body') { o.material = o.material.clone(); muddy(o.material, toCar, mud) }
        })
        cargo = new Cargo(['Cargo_1', 'Cargo_2'].map(n => model.getObjectByName(n)!).filter(Boolean), scale)
        for (const [i, end] of ['Rear', 'Front'].entries()) {
            for (const side of ['L', 'R']) {
                const wheel = model.getObjectByName(`Wheel_${end}_${side}`)!
                axles[i].add(wheel)
                wheel.position.set(0, 0, wheel.position.z * scale)
                wheel.scale.setScalar(R / 0.017)
                wheel.updateMatrix()
            }
        }
        body.add(model)
        viewer.setDirty()
    })
    function update(sim: Sim) {
        if (fallback) {
            fallback.update(sim)
            fallback.wheelPoses.forEach((p, i) => Object.assign(wheelPoses[i], p))
            return
        }
        sim.pose(sim.vehicle.chassis, pose)
        chassis.position.set(pose.x, pose.y, 0)
        chassis.rotation.z = pose.angle
        cargo?.update(sim, pose.angle)
        axles.forEach((axle, i) => {
            const p = sim.pose(sim.vehicle.wheels[i], wheelPoses[i])
            axle.position.set(p.x, p.y, 0)
            axle.rotation.z = p.angle
        })
        root.updateMatrixWorld(true)
        toCar.value.copy(chassis.matrixWorld).invert()
    }
    return {root, update, dirty: (d: number) => { mud.value = Math.max(0, Math.min(1, mud.value + d)); fallback?.dirty?.(d) }, materials: jeepMaterials(undefined, design.paint, design.rim), wheelPoses, ready,
        dispose: () => { disposed = true; fallback?.dispose(); root.removeFromParent() }}
}

/** The pickup of the realistic stages: the catalog's model on the game's physics, with off-road tyres, mud and its cargo. */
function buildStockPickup(viewer: ThreeViewer, design: CarDesign): JeepVisual {
    const root = new Object3D(), body = new Object3D()
    root.name = 'Pickup'
    root.add(body)
    const toCar = {value: new Matrix4()}, mud = {value: 0.3}
    const mats = jeepMaterials(undefined, design.paint, design.rim)
    const wheelPoses: Pose[] = design.config.wheels.map(() => ({x: 0, y: 0, angle: 0}))
    const wheels = design.config.wheels.map(w => {
        const b = new Batch()
        wheelGeometry(b, mats, w.radius, 0.7, 0.3)
        const o = b.build('Wheel') as any as Object3D
        root.add(o)
        return o
    })
    // two acorns loose in the bed: they hop when the truck does (their own height and fall, in its frame)
    const nut = acorn()
    const cargo = new Cargo([{x: -1.24, z: 0.16, k: 0.84, r: [0.35, 0.3, -0.5]}, {x: -0.7, z: -0.1, k: 0.78, r: [-0.3, 1.4, 0.35]}].map(({x, z, k, r}) => {
        const o = nut.clone(true)
        o.scale.setScalar(k)
        o.position.set(x, 0.4, z)
        o.rotation.set(r[0], r[1], r[2])
        body.add(o)
        return o
    }))
    viewer.scene.addObject(root as any)
    let disposed = false
    const ready = loadTemplate(viewer, TRUCK).then((t?: IObject3D) => {
        if (!t || disposed) return
        // the model's 44 parts merged by material (its own wheels left out), in car space: x forward, hubs at the rest height
        const place = new Matrix4().makeTranslation(-MID * S, -0.34 - HUB * S, 0).multiply(new Matrix4().makeRotationY(Math.PI / 2)).multiply(new Matrix4().makeScale(S, S, S))
        const inv = new Matrix4().copy(t.matrixWorld).invert(), by = new Map<any, any[]>()
        t.traverse((o: any) => {
            let skip = false
            for (let p = o; p; p = p.parent) if (/^Wheel_/.test(p.name)) skip = true
            if (!o.isMesh || skip) return
            const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone())
            for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
            g.applyMatrix4(new Matrix4().multiplyMatrices(place, new Matrix4().multiplyMatrices(inv, o.matrixWorld)))
            by.set(o.material, [...by.get(o.material) ?? [], g])
        })
        for (const [m0, list] of by) {
            const g = mergeGeometries(list, false)
            if (!g) continue
            const m = m0.clone() as PhysicalMaterial
            m.name = m0.name
            if (/Red/.test(m.name)) m.color.set(design.paint)
            if (!/Glass/.test(m.name)) muddy(m, toCar, mud)
            const mesh = new Mesh(g, m)
            mesh.name = m.name
            mesh.castShadow = mesh.receiveShadow = true
            body.add(mesh)
        }
        const sign = new PhysicalMaterial({roughness: 0.5, map: roundel(), transparent: false, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2} as any)
        muddy(sign, toCar, mud)
        for (const s of [1, -1]) {
            const d = new Mesh(new CircleGeometry(0.2, 40), sign)
            d.position.set((0.06 - MID) * S, -0.34 + (1.18 - HUB) * S, s * 0.905 * S)
            if (s < 0) d.rotation.y = Math.PI
            body.add(d)
        }
        root.traverse((o: any) => { if (o.isMesh && o.material) o.material.fog = !!(viewer.scene as any).fog })
        viewer.setDirty()
    })
    const pose: Pose = {x: 0, y: 0, angle: 0}
    const update = (sim: Sim) => {
        sim.pose(sim.vehicle.chassis, pose)
        body.position.set(pose.x, pose.y, 0)
        body.rotation.set(0, 0, pose.angle)
        wheels.forEach((w, i) => {
            const p = sim.pose(sim.vehicle.wheels[i], wheelPoses[i])
            w.position.set(p.x, p.y, 0)
            w.rotation.set(0, 0, p.angle)
        })
        root.updateMatrixWorld(true)
        toCar.value.copy(body.matrixWorld).invert()
        cargo.update(sim, pose.angle)
    }
    return {root, update, dirty: (d: number) => { mud.value = Math.max(0, Math.min(1, mud.value + d)) }, materials: mats, wheelPoses, ready, dispose: () => { disposed = true; root.removeFromParent() }}
}

export const PICKUP_DESIGN: CarDesign = {
    id: 'pickup', name: 'Pickup', blurb: 'The old delivery truck', config: PICKUP, paint: '#a8240f', rim: '#cdbf9a', body: () => undefined, build: buildPickup,
    hand: [0.3, 0.4], foot: [0.4, 0], lamps: {head: [[1.68, 0.1, 0.59], [1.68, 0.1, -0.59]], tail: [[-1.8, 0.03, 0.58], [-1.8, 0.03, -0.58]]}, exhaust: [-1.8, -0.2],
}
