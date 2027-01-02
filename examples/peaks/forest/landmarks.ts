import {Box3, BufferGeometry, getUrlQueryParam, Object3D, PointLight2, ThreeViewer, Vector3} from 'threepipe'
import {loadTemplate} from '../kit/models.js'
import type {GroundBand} from '../render/ground.js'
import type {Log} from '../track/profile.js'
import {groveAsset} from './grove.js'
import {leafLight} from './leafLight.js'
import {logRadius} from '../render/logs.js'
import {homeTree, moss, mossy, oldTree} from './props.js'
import {bonnets} from './models.js'
import {M} from './stage.js'
import {fitLog, fitStep} from './fit.js'

const SCALE = 25 // 4 cm per track metre
type Site = [string, number, number, number?, number?] // model, x, z, lift, yaw
const clearing: Site[] = [
    ['ExposedRoots', 3.8, -1.7], ['arrow-sign', 7, -1.8], ['Blackberry', 8, -5.2],
    ['StreamStones', 20, 2.3], ['red-flag', 23, -1.7],
]
const home: Site[] = [
    ['ExposedRoots', 78, -2], ['Blackberry', 98, -4],
    ['StreamStones', 211, 1], ['StreamStones', 219, -1.6], ['StreamStones', 345, 1],
    ['ExposedRoots', 475, -2.2],
]
/** Old trees close to the track: x, z, radius. */
const trees = [[17, -8.4, 2.1], [93, -10, 2.7], [486, -9.6, 2.3]]
const trials: Site[] = [['LadyFern', -3, -4.9], ['WoodSorrel', 3.3, 1.8], ['BonnetCluster', 5.2, -1.8]]
const signs: Partial<Record<string, string>> = {sign: 'arrow-sign', flag: 'red-flag', checkers: 'checkered-flag'}

/** Fit one set to Trail's own profile. The sets returned here tell Trail which originals to keep as fallbacks. */
export async function plantForest(viewer: ThreeViewer, ground: GroundBand, mode: string | undefined,
    add: (x: number, reach: number, mesh: Object3D) => void) {
    const replaced = new Set<string>(), logs = new Set<Log>()
    if (!mode || getUrlQueryParam('stock') === '1') return {replaced, logs}
    const trial = getUrlQueryParam('grovePlants')
    const profile = ground.profile
    const mossMap = profile.logs?.length ? await moss(viewer) : undefined
    const steps = (profile.roots ?? []).filter(r => r.kind === 'step')

    async function make([id, x, z, lift = 0, yaw = 0]: Site, log?: Log) {
        const baseline = trial === '0' && trials.some(([name]) => name === id)
        const url = baseline ? (id === 'LadyFern' ? M.brackenNear : M.sorrel) : groveAsset(viewer, /^[A-Z]/.test(id) ? 'flora' : 'hero', id)
        const template = baseline && id === 'BonnetCluster' ? bonnets() : await loadTemplate(viewer, url)
        if (!template) return
        const model = template.clone(true) as Object3D
        const root = new Object3D()
        root.name = 'Grove/' + id
        let scale = SCALE
        if (baseline) {
            const h = new Box3().setFromObject(model).getSize(new Vector3()).y
            scale = (id === 'LadyFern' ? 4.18 : id === 'WoodSorrel' ? 1.98 : 1.55) / h
        }
        const y = ground.groundAt(x, z)
        if (!log && id !== 'log-steps') {
            root.position.set(x, y + lift, z)
            root.rotation.y = yaw
            root.scale.setScalar(scale)
        }
        root.add(model)
        model.traverse((o: any) => {
            if (!o.isMesh) return
            // Trail owns its geometries and disposes them on restart. Keep the import cache pristine.
            const g: BufferGeometry = o.geometry = o.geometry.clone()
            if (id.endsWith('-flag')) {
                const p = g.attributes.position
                const rest = new Float32Array(p.array)
                o.userData.wind = (time: number) => {
                    if (!root.parent?.visible) return
                    for (let i = 0; i < p.count; i++) {
                        // The first 5 mm are the stake and the two knots. Leave them pinned.
                        const u = (rest[3 * i] - 0.005) / 0.06
                        if (u <= 0) continue
                        const phase = 6 * u - 5 * time
                        p.setZ(i, rest[3 * i + 2] + u * (0.005 * Math.sin(phase) + 0.002 * Math.sin(2.4 * phase)))
                    }
                    p.needsUpdate = true
                    g.computeVertexNormals()
                }
            }
            if (log && mossMap) {
                o.material = mossy(o.material.clone(), mossMap, 0.44)
                o.userData.groveMaterial = true
            }
            if (o.material.name === 'GroveLeaf' || baseline && id !== 'BonnetCluster') {
                o.material = o.material.clone()
                o.userData.groveMaterial = true
                o.material.side = 2
                o.material.registerMaterialExtensions([leafLight(baseline ? 1 : 0.58)])
                if (!baseline) o.material.color.multiplyScalar(0.63)
            }
            if (!log && !['MossyBase', 'ExposedRoots', 'StreamStones', 'log-steps'].includes(id)) return
            const p = g.attributes.position
            for (let i = 0; i < p.count; i++) {
                const a = p.getX(i), b = p.getY(i), c = p.getZ(i)
                if (log || id === 'log-steps') {
                    const [px, py, pz] = log ? fitLog(log, a, b, c) : fitStep(steps, u => profile.height(u), a, b, c)
                    if (log) {
                        // Match the swelling and taper sampled by the moss scatter on both flanks.
                        const radius = logRadius(log, px) / log.spec.r
                        const top = log.y(px)
                        p.setXYZ(i, px, top + (py - top) * radius, pz * radius)
                    } else p.setXYZ(i, px, py, pz)
                } else {
                    const weight = id === 'MossyBase' ? Math.min(1, Math.max(0, (0.24 - b) / 0.19)) : 1
                    p.setY(i, b + weight * ((ground.groundAt(x + a * scale, z + c * scale) - y) / scale - 0.002))
                }
            }
            g.computeVertexNormals()
            if (g.attributes.tangent && g.index) g.computeTangents()
            g.computeBoundingSphere()
            g.computeBoundingBox()
        })
        return root
    }

    const sites = mode === 'home' ? [...clearing, ...home] : [...clearing]
    if (trial === '1' || trial === '0') sites.push(...trials)
    const jobs = sites.map(async site => {
        const o = await make(site)
        if (o) add(site[1], 10, o)
    })
    for (const [x, z, r] of mode === 'home' ? trees : trees.slice(0, 1)) jobs.push((async() => {
        const y = ground.groundAt(x, z), o = await oldTree(viewer, r, Math.round(x), (a, b) => ground.groundAt(x + a, z + b) - y)
        o.position.set(x, y, z)
        add(x, 24, o)
    })())
    for (const log of profile.logs ?? []) jobs.push((async() => {
        const o = await make([log.spec.ramp ? 'log-ramp' : 'log-bridge', 0, 0], log)
        if (!o) return
        logs.add(log)
        add((log.x0 + log.x1) / 2, log.x1 - log.x0, o)
    })())
    if (steps.length === 3) jobs.push(make(['log-steps', 0, 0]).then(o => {
        if (!o) return
        ground.stepCentres = steps.map(r => r.x)
        replaced.add('step')
        add(steps[1].x, 10, o)
    }))
    for (const {what, x, z, yaw, up} of profile.places ?? []) {
        const sign = signs[what]
        if (sign) jobs.push(make([sign, x, z, up, yaw]).then(o => {
            if (!o) return
            add(x, 6, o)
            replaced.add(what)
        }))
        if (what === 'home') jobs.push((async() => {
            const y = ground.groundAt(x, z), k = 1.25
            const parts = await Promise.all([make(['red-door', x - 0.5, z + 0.12]), make(['lit-window', x + 1.65, z + 0.02, 1.56]),
                homeTree(viewer, (a, b) => (ground.groundAt(x + a * k, z + b * k) - y) / k)])
            if (parts.some(o => !o)) return
            const house = new Object3D(), tree = new Object3D()
            tree.add(parts[2]!)
            tree.position.set(x, y, z)
            tree.scale.setScalar(k)
            house.add(parts[0]!, parts[1]!, tree)
            const glow = new PointLight2('#ff973c', 15, 7, 1.6)
            glow.userData.always = true
            glow.castShadow = false
            glow.position.set(x + 1.65, ground.groundAt(x + 1.65, z) + 2.3, z + 0.85)
            house.add(glow)
            add(x, 30, house)
            replaced.add(what)
        })())
    }
    await Promise.all(jobs)
    return {replaced, logs}
}
