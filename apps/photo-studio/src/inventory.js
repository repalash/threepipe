// Newer versions of the studio's objects, from the shared inventory of assets (files.threepipe.org/p/asset-inventory/board.html).
//
// The objects are built here, in code, and each is in the catalog as `light-studio-<name>` (scripts/objects.mjs). Someone makes one
// better there, under the same name: the catalog then has another file than the one objects.json knows, and the studio shows that.
// An object nobody changed costs no download. What the studio does with an object goes on:
// - a part that moves is a node of the same name (`Slat 3`, `Door leaf`): the new one moves with the old one's place;
// - a material that shines with the light (`userData.live`) is the studio's own, on what has a material of that name.
import * as T from 'threepipe'
import {CLOUD} from './endpoint.ts'
import {gltfLoader} from './loaders.js'
import known from './objects.json'

const NAME = 'light-studio-'
let listed, loader
/** name → the file the catalog has for it now; empty when it does not answer, and the studio's own objects stay */
const ask = () => (listed ??= list().catch(() => new Map()))
async function list() {
    const all = new Map()
    let cursor = ''
    do {
        const res = await fetch(CLOUD + '/api/v1/catalog/assets?kind=model&source=threepipe&tag=light-studio&limit=100' + cursor)
        if (!res.ok) break
        const {items, next} = await res.json()
        for (const {name, url} of items) if (name.startsWith(NAME)) all.set(name.slice(NAME.length), url)
        cursor = next ? '&cursor=' + encodeURIComponent(next) : ''
    } while (cursor)
    return all
}
/** With the renderer, once it is there: from then on objects are looked up */
let start
const started = new Promise(resolve => (start = resolve))
export function useInventory(renderer) {
    loader ??= gltfLoader(renderer)
    start()
}
const files = new Map()
const load = url => {
    if (!files.has(url))
        files.set(
            url,
            loader.loadAsync(url).then(({scene}) => scene)
        )
    return files.get(url)
}

/** What of an object is the object: not a view, a shadow or a glow painted on a card, nor the wall it is in */
export const isSolid = o =>
    o.isMesh &&
    !Array.isArray(o.material) &&
    o.material.name !== 'Wall' &&
    !(o.material.isMeshBasicMaterial && (o.material.map || o.material.transparent))

/** A copy with plain numbers: a compressed file has them as small integers between -1 and 1, which can't be scaled */
function unpacked(geometry) {
    const out = new T.BufferGeometry()
    for (const [name, from] of Object.entries(geometry.attributes)) {
        const list = new Float32Array(from.count * from.itemSize)
        for (let i = 0; i < from.count; i++) for (let k = 0; k < from.itemSize; k++) list[i * from.itemSize + k] = from.getComponent(i, k)
        out.setAttribute(name, new T.BufferAttribute(list, from.itemSize))
    }
    if (geometry.index) out.setIndex(geometry.index.clone())
    return out
}
/** The same geometry at each of these places, in one: the leaves of a tree, which a file may have as instances. `tint`: colour of each */
function spread(geometry, places, tint) {
    const each = places.map((matrix, i) => {
        const one = unpacked(geometry).applyMatrix4(matrix),
            {count} = one.attributes.position
        one.index ??= new T.BufferAttribute(
            Uint32Array.from({length: count}, (_, n) => n),
            1
        )
        if (matrix.determinant() < 0) one.index.array.reverse() // mirrored, here or in the file: the faces turn around
        if (tint) {
            one.attributes.color ??= new T.BufferAttribute(new Float32Array(count * 3).fill(1), 3)
            const {array, itemSize} = one.attributes.color
            for (let n = 0; n < count; n++) for (let k = 0; k < 3; k++) array[n * itemSize + k] *= tint.array[i * 3 + k]
        }
        return one
    })
    return each.length > 1 ? T.mergeGeometries(each) : each[0]
}
/**
 * `holder` has the object `name` as it is built here. The inventory's version takes its place if there is a newer one. `fit`: how much
 * wider, higher and deeper than the one in the inventory this one is.
 */
export async function fromInventory(holder, name, fit = [1, 1, 1]) {
    const mine = known[name]
    if (!mine) return
    try {
        await started
        const url = (await ask()).get(name)
        if (!url || url === mine.url) return
        const model = (await load(url)).clone()
        // from metres, with the base at the origin, to the units and the place here
        const size = new T.Matrix4().makeScale(...fit.map(x => x / mine.unit)),
            old = [],
            live = new Map(),
            parts = new Map(),
            bounds = new T.Box3()
        holder.updateWorldMatrix(true, true)
        const home = holder.matrixWorld.clone().invert()
        holder.traverse(o => {
            if (isSolid(o)) {
                old.push(o)
                const it = o.isInstancedMesh ? o : o.geometry
                if (!it.boundingBox) it.computeBoundingBox()
                bounds.union(it.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(home, o.matrixWorld)))
            }
            if (o.material?.userData?.live && !live.has(o.material.name)) live.set(o.material.name, o.material)
            if (o.name && o !== holder) parts.set(o.name, o)
        })
        // one whose parts move has no bounds of its own to go by
        const middle = bounds.getCenter(new T.Vector3()).setY(bounds.min.y),
            place = new T.Matrix4().makeTranslation(...(mine.parts ? mine.origin : middle.toArray())).multiply(size)
        const put = (meshes, to, matrix) => {
            for (const o of meshes) {
                const places = o.places.map(at => new T.Matrix4().multiplyMatrices(matrix, at)), // the file's own, and the place here
                    geometry = spread(o.geometry, places, o.tint)
                let material = live.get(o.material.name) ?? o.material
                if (o.tint && material === o.material && !material.vertexColors)
                    Object.assign((material = material.clone()), {vertexColors: true})
                const {peak} = o.material.userData
                if (peak && geometry.attributes.color) geometry.attributes.color.array.forEach((x, i, list) => (list[i] = x * peak))
                if (material.vertexColors && !geometry.attributes.color)
                    geometry.setAttribute(
                        'color',
                        new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3)
                    )
                const mesh = new T.Mesh(geometry, material)
                mesh.castShadow = !material.isMeshBasicMaterial
                mesh.receiveShadow = true
                // a part that is a mesh itself, like a slat, takes the first one: the studio moves that very object
                if (to.isMesh && old.includes(to)) {
                    old.splice(old.indexOf(to), 1)
                    to.geometry.dispose()
                    Object.assign(to, {geometry, material})
                } else to.add(mesh)
            }
        }
        model.updateMatrixWorld(true)
        const root = model.children.length === 1 && !model.children[0].isMesh ? model.children[0] : model
        const meshesOf = node => {
            const list = []
            // in metres, as the whole file says: a group around it all may scale or turn it. A part is seen from its own hinge
            const back = new T.Matrix4()
            if (node !== root) {
                const at = new T.Vector3(),
                    turn = new T.Quaternion()
                node.matrixWorld.decompose(at, turn, new T.Vector3())
                back.compose(at, turn, new T.Vector3(1, 1, 1)).invert()
            }
            node.traverse(o => {
                if (!o.isMesh || (node === root && moving(o))) return
                const at = new T.Matrix4().multiplyMatrices(back, o.matrixWorld),
                    one = new T.Matrix4(),
                    places = o.isInstancedMesh
                        ? Array.from({length: o.count}, (_, i) => (o.getMatrixAt(i, one), at.clone().multiply(one)))
                        : [at]
                if (places.length) list.push({geometry: o.geometry, material: o.material, places, tint: o.instanceColor})
            })
            return list
        }
        const moving = o => {
            for (let n = o; n && n !== root; n = n.parent) if (isPart(n)) return true
            return false
        }
        const isPart = n => mine.parts?.includes(nameOf(n)) && parts.has(nameOf(n))
        const fresh = new T.Group()
        put(meshesOf(root), fresh, place)
        const nodes = []
        root.traverse(n => n !== root && isPart(n) && nodes.push(n))
        for (const n of nodes) {
            const part = parts.get(nameOf(n)),
                around = new T.Vector3()
            new T.Matrix4().multiplyMatrices(home, part.parent.matrixWorld).decompose(new T.Vector3(), new T.Quaternion(), around)
            // the file has the part at its size in the object: what it hangs in here scales it once more
            put(meshesOf(n), part, size.clone().premultiply(new T.Matrix4().makeScale(1 / around.x, 1 / around.y, 1 / around.z)))
        }
        for (const o of old) {
            o.removeFromParent()
            o.geometry.dispose()
        }
        holder.add(fresh)
        window.dispatchEvent(new Event('outside-ready')) // what is on screen is drawn again
    } catch (e) {
        console.warn('studio: the inventory has a newer ' + name + ', which does not open. The built-in one stays.', e)
    }
}
/** three.js writes `Slat_3` for `Slat 3`; the name in the file is kept with it */
const nameOf = node => node.userData.name ?? node.name
