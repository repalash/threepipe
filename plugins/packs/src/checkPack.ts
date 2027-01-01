import {Box3, drawnRanges, GeneratorModule, GeneratorParam, InstancedMesh, Material, Matrix4, Mesh, Object3D, SkinnedMesh, Texture, ThreeViewer, Vector3} from 'threepipe'
import * as threepipe from 'threepipe'
import {PACK_SIZES, PackItem, PackManifest} from './manifest'
import {isMaterialRole} from './roles'

/** What a check found: an `error` keeps a pack out, a `warning` is for a person to look at */
export interface PackFinding {
    level: 'error' | 'warning'
    check: 'builds' | 'same' | 'place' | 'size' | 'loose' | 'roles' | 'triangles' | 'settings'
    item: string
    /** the settings it happened with */
    at: string
    message: string
}

export interface PackMeasure {
    triangles: number
    box: Box3
    /** the materials that are drawn */
    materials: Material[]
    /** groups of parts that touch: 1 when it is all of one piece */
    groups: number
    /** the same for the same geometry, places and materials */
    fingerprint: string
    /** a position that is not a number */
    broken: boolean
}

const sizeClass = (v: number) => PACK_SIZES[v < 0.3 ? 0 : v < 1.2 ? 1 : v < 4 ? 2 : v < 20 ? 3 : 4]
const round = (v: number) => +v.toFixed(3)

/** FNV-1a over the bits of numbers */
class Hash {
    private _h = 0x811c9dc5
    add(data: ArrayLike<number>) {
        const bytes = new Uint8Array(Float32Array.from(data).buffer)
        for (const b of bytes) this._h = Math.imul(this._h ^ b, 0x01000193)
    }
    text(s: string) { this.add(Array.from(s, c => c.charCodeAt(0))) }
    get value() { return (this._h >>> 0).toString(16) }
}

/** What is another one in each build, though nothing looks different: ids, counters, caches and links to other objects */
const NOT_COMPARED = ['id', 'uuid', 'version', 'name', 'userData', 'parent', 'boundingBox', 'boundingSphere', 'updateRanges', 'usage']

/**
 * Hashes all that a value holds: numbers, switches, words, lists, colours and vectors, textures, and the fields of an
 * object (an attribute with its array, its item size and if it is normalized). All fields but {@link NOT_COMPARED}, and
 * not a list of the known ones: one that three.js adds is compared too. Fields that start with `_`, functions and the
 * objects of a scene are left out.
 */
function hashValue(hash: Hash, v: any, depth = 0) {
    if (v === null || v === undefined || typeof v === 'function' || v.isObject3D || v.isMaterial) return
    if (typeof v !== 'object') hash.text(String(v))
    else if (v.isTexture) hashTexture(hash, v)
    else if (ArrayBuffer.isView(v)) hash.add(v as any)
    else if (Array.isArray(v)) for (const x of v) hashValue(hash, x, depth + 1)
    else if (typeof v.toArray === 'function') hash.add(v.toArray())
    else if (depth < 5) {
        for (const k of Object.keys(v).sort()) {
            if (NOT_COMPARED.includes(k) || k.startsWith('_')) continue
            hash.text(k)
            hashValue(hash, v[k], depth + 1)
        }
    }
}

/** What makes two materials look different. Of its objects only the defines: others are of the app (its UI, where it is used) */
function hashMaterial(hash: Hash, material: Material) {
    hash.text(material.type + material.name + (material.userData.role ?? ''))
    for (const [k, v] of Object.entries(material).sort(([x], [y]) => x < y ? -1 : 1)) {
        if (NOT_COMPARED.includes(k) || v && typeof v === 'object' && !v.isTexture && typeof v.toArray !== 'function' && k !== 'defines') continue
        hash.text(k)
        hashValue(hash, v)
    }
}

function hashTexture(hash: Hash, t: Texture) {
    const image = t.image as any
    hash.text([t.name, t.colorSpace, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.format, t.type, t.channel, t.flipY, t.rotation, image?.src ?? '', image?.width, image?.height].join())
    hash.add([...t.offset.toArray(), ...t.repeat.toArray(), ...t.center.toArray()])
    const data = image?.data ?? (typeof image?.getContext === 'function' ? image.getContext('2d')?.getImageData(0, 0, image.width, image.height).data : undefined)
    if (data) hash.add(data)
}

/** Puts a skinned mesh's bones where they are now, as Box3B does: without the bind inverse a moved mesh counts its move twice */
function poseSkin(mesh: SkinnedMesh) {
    mesh.bindMatrixInverse.copy(mesh.bindMode === 'detached' ? mesh.bindMatrix : mesh.matrixWorld).invert()
    for (const bone of mesh.skeleton.bones) bone.updateWorldMatrix(true, false)
    mesh.skeleton.update()
}

/** Counts, measures and hashes what an object draws, as it stands in its parent (or in the world, without one) */
export function measureObject(root: Object3D): PackMeasure {
    root.updateWorldMatrix(true, true)
    const inverse = root.parent ? new Matrix4().copy(root.parent.matrixWorld).invert() : new Matrix4()
    const box = new Box3(), hash = new Hash(), materials = new Map<Material, number>(), parts: Box3[] = [], v = new Vector3()
    let triangles = 0, broken = false
    root.traverseVisible(o => {
        const mesh = o as Mesh, g = mesh.geometry, position = g?.attributes?.position
        if (!mesh.isMesh || !position) return
        const index = g.index, many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : undefined, times = many?.count ?? 1
        // the vertices of the triangles that are drawn: of visible materials, in the draw range
        const drawn: number[] = []
        for (const [start, end, m] of drawnRanges(g, mesh.material)) {
            if (end - start < 3 || !times) continue
            if (m && !materials.has(m)) materials.set(m, materials.size)
            // which material these triangles wear
            hash.add([start, end, m ? materials.get(m)! : -1])
            for (let i = start, n = start + Math.floor((end - start) / 3) * 3; i < n; i++) drawn.push(index ? index.getX(i) : i)
        }
        if (!drawn.length) return
        // where a vertex is drawn: moved by its morph targets and its bones
        if ((mesh as SkinnedMesh).isSkinnedMesh) {
            poseSkin(mesh as SkinnedMesh)
            hash.add((mesh as SkinnedMesh).skeleton.boneMatrices ?? [])
        }
        const vertex = (i: number) => mesh.getVertexPosition(i, v)
        if (mesh.morphTargetInfluences) hash.add(mesh.morphTargetInfluences)
        triangles += drawn.length / 3 * times
        hash.add(drawn)
        hashValue(hash, {attributes: g.attributes, morphs: g.morphAttributes, relative: g.morphTargetsRelative, colors: many?.instanceColor, shadows: [mesh.castShadow, mesh.receiveShadow], order: mesh.renderOrder})
        // its parts: vertices at one place are one, and a triangle joins its three
        const ids = new Map<string, number>(), own = new Map<number, number>(), join: number[] = []
        const find = (i: number) => { while (join[i] !== i) i = join[i] = join[join[i]]; return i }
        for (const i of drawn) {
            if (own.has(i)) continue
            vertex(i)
            if (!Number.isFinite(v.x + v.y + v.z)) broken = true
            const key = Math.round(v.x * 1e4) + ' ' + Math.round(v.y * 1e4) + ' ' + Math.round(v.z * 1e4)
            let id = ids.get(key)
            if (id === undefined) ids.set(key, join[id = join.length] = id)
            own.set(i, id)
        }
        for (let i = 0; i < drawn.length; i += 3) {
            const at = (k: number) => find(own.get(drawn[i + k])!), a = at(0)
            join[at(1)] = a
            join[at(2)] = a
        }
        const local = new Map<number, Box3>()
        for (const [i, k] of own) {
            const id = find(k)
            let b = local.get(id)
            if (!b) local.set(id, b = new Box3())
            b.expandByPoint(vertex(i))
        }
        const base = inverse.clone().multiply(mesh.matrixWorld), m = new Matrix4(), at = new Matrix4()
        for (let i = 0; i < times; i++) {
            m.copy(base)
            if (many) {
                many.getMatrixAt(i, at)
                m.multiply(at)
            }
            hash.add(m.elements)
            // the vertices themselves: the corners of a box that is turned are not of the thing
            for (const k of own.keys()) box.expandByPoint(vertex(k).applyMatrix4(m))
            for (const b of local.values()) parts.push(b.clone().applyMatrix4(m))
        }
    })
    for (const m of materials.keys()) hashMaterial(hash, m)
    return {triangles: Math.round(triangles), box, materials: [...materials.keys()], groups: groupsOf(parts, box), fingerprint: hash.value, broken}
}

/** How many groups of touching boxes there are (swept along x; a gap under 1% of the whole still touches) */
function groupsOf(parts: Box3[], whole: Box3) {
    const gap = whole.getSize(new Vector3()).length() * 0.01, join = parts.map((_, i) => i), order = parts.map((_, i) => i).sort((a, b) => parts[a].min.x - parts[b].min.x)
    const find = (i: number) => { while (join[i] !== i) i = join[i] = join[join[i]]; return i }
    let open: number[] = []
    for (const i of order) {
        const a = parts[i]
        open = open.filter(k => parts[k].max.x + gap >= a.min.x)
        for (const k of open) {
            const b = parts[k]
            if (a.min.y <= b.max.y + gap && b.min.y <= a.max.y + gap && a.min.z <= b.max.z + gap && b.min.z <= a.max.z + gap) join[find(k)] = find(i)
        }
        open.push(i)
    }
    return new Set(join.map((_, i) => find(i))).size
}

/** The settings to try: the defaults, then each setting alone at its limits (every choice of a list, a switch both ways) */
export function settingsToTry(params: Record<string, GeneratorParam>): Record<string, any>[] {
    const defaults = Object.fromEntries(Object.entries(params).map(([k, p]) => [k, p.default])), out = [defaults]
    for (const [k, p] of Object.entries(params)) {
        const values: any[] = p.type === 'number' ? [p.min, p.max] : p.type === 'boolean' ? [true, false] : p.type === 'string' && p.options ? Array.isArray(p.options) ? p.options : Object.values(p.options) : []
        for (const value of values) if (value !== undefined && value !== p.default) out.push({...defaults, [k]: value})
    }
    return out
}

const describe = (params: Record<string, any>, defaults: Record<string, any>, seed: number) => {
    const changed = Object.entries(params).filter(([k, v]) => v !== defaults[k]).map(([k, v]) => `${k} ${v}`)
    return (changed.join(', ') || 'defaults') + ', seed ' + seed
}

/** Checks a measured object against what its item says of itself */
export function checkObject(name: string, item: PackItem, m: PackMeasure, at: string, isDefault: boolean): PackFinding[] {
    const out: PackFinding[] = [], size = m.box.getSize(new Vector3()), largest = Math.max(size.x, size.y, size.z)
    const say = (level: PackFinding['level'], check: PackFinding['check'], message: string) => out.push({level, check, item: name, at, message})
    if (m.broken) say('error', 'builds', 'a position in it is not a number')
    if (!m.triangles) {
        say('error', 'builds', 'nothing is drawn')
        return out
    }
    if (m.triangles > item.triangles) say('error', 'triangles', `it has ${m.triangles} triangles, more than its limit of ${item.triangles}`)
    const low = m.box.min.y, deep = (item.sinks ?? 0) * largest, slack = largest * 0.01 + 1e-4
    if (low > slack) say('error', 'place', `it floats ${round(low)} m over the ground`)
    if (low < -deep - slack) say('error', 'place', `it goes ${round(-low)} m below the ground` + (deep ? `, more than the ${round(deep)} m it says` : ' ("sinks" allows it)'))
    for (const mat of m.materials) {
        const role = mat.userData.role
        if (role === undefined) say('error', 'roles', `the material ${mat.name || '(no name)'} has no role`)
        else if (!isMaterialRole(role)) say('error', 'roles', `the material ${mat.name || '(no name)'} has the role ${role}, which is not on the list`)
        else if (!item.roles.includes(role)) say('error', 'roles', `the role ${role} is missing in the item's "roles"`)
    }
    if (m.groups > 1) say('warning', 'loose', `it is in ${m.groups} groups that do not touch`)
    if (isDefault) {
        if (sizeClass(largest) !== item.size) say('error', 'size', `it is ${round(largest)} m, which is ${sizeClass(largest)}, not ${item.size}`)
        const c = m.box.getCenter(new Vector3())
        if (Math.abs(c.x) > size.x * 0.25 + slack || Math.abs(c.z) > size.z * 0.35 + slack) say('warning', 'place', `its middle is ${round(c.x)}, ${round(c.z)} m from the pivot`)
    }
    return out
}

export interface CheckPackOptions {
    /** the module of a generator of the pack, by its file */
    module: (file: string) => Promise<GeneratorModule>
    /** the object in a model file of the pack */
    model?: (file: string) => Promise<Object3D>
    /** what the generators get; without one they make plain materials */
    viewer?: ThreeViewer
    seeds?: number[]
    /** before an item is tried */
    onItem?: (name: string) => void
}

/**
 * Builds every item of a kit or a thing at its defaults and at the limits of each setting, on two seeds, and checks what
 * comes out: that it builds, is the same each time, stands on the ground at its size, has its roles and keeps its limit.
 * If it looks good is for a person to say.
 */
export async function checkPack(pack: PackManifest, {module, model, viewer, seeds = [1, 2], onItem}: CheckPackOptions): Promise<PackFinding[]> {
    const out: PackFinding[] = []
    for (const [name, item] of Object.entries(pack.items ?? {})) {
        onItem?.(name)
        const error = (check: PackFinding['check'], at: string, message: string) => out.push({level: 'error', check, item: name, at, message})
        if (item.model) {
            try {
                if (!model) throw new Error('models are not checked here')
                out.push(...checkObject(name, item, measureObject(await model(item.model)), 'the model', true))
            } catch (e) {
                error('builds', 'the model', (e as Error).message)
            }
            continue
        }
        let mod: GeneratorModule
        try {
            mod = await module(item.generator!)
        } catch (e) {
            error('builds', 'the module', (e as Error).message)
            continue
        }
        const params = mod.generator.params
        for (const [k, p] of Object.entries(params)) {
            if (p.type === 'number' && !(Number.isFinite(p.min) && Number.isFinite(p.max) && p.min! <= (p.default as number) && (p.default as number) <= p.max!)) {
                error('settings', k, 'a number needs a minimum and a maximum, with its default between them')
            }
        }
        for (const k of Object.keys(item.far ?? {})) if (!params[k]) error('settings', k, 'is in "far", but the generator has no such setting')
        const tries = settingsToTry(params), defaults = tries[0]
        if (item.far) tries.push({...defaults, ...item.far})
        const build = async(p: Record<string, any>, seed: number) => {
            const made: any = await mod.generate({params: {...p}, seed, viewer: viewer as ThreeViewer, provided: {threepipe}})
            try {
                const object: Object3D = made?.isObject3D ? made : made?.object
                if (!object?.isObject3D) throw new Error('it makes no object')
                // in a parent, as RuntimeGeneratorPlugin puts it: with the place and the size it has itself
                new Object3D().add(object)
                return measureObject(object)
            } finally {
                // what it changed outside its object, as the plugin does when it builds again
                if (!made?.isObject3D) made?.dispose?.()
            }
        }
        let full = 0
        for (const p of tries) for (const seed of seeds) {
            const at = describe(p, defaults, seed)
            try {
                const m = await build(p, seed)
                out.push(...checkObject(name, item, m, at, p === defaults))
                // at every setting: chance can be in a part that only a limit or the far version builds
                if ((await build(p, seed)).fingerprint !== m.fingerprint) error('same', at, 'made twice, it is not the same')
                if (p === defaults) full ||= m.triangles
                else if (p === tries.at(-1) && item.far && m.triangles > full / 3) out.push({level: 'warning', check: 'triangles', item: name, at, message: `its far version has ${m.triangles} of ${full} triangles`})
            } catch (e) {
                error('builds', at, (e as Error).message)
            }
        }
    }
    return out
}
