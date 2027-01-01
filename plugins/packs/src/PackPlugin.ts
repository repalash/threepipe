import {
    AViewerPluginEventMap, AViewerPluginSync, IMaterial, IObject3D, Mesh, Object3D2, PhysicalMaterial, RuntimeGeneratorPlugin, ThreeViewer, Vector3,
} from 'threepipe'
import {LookMaterial, PackError, PackItem, PackManifest, parsePack} from './manifest'
import {isMaterialRole, MaterialRole} from './roles'

/** What a game uses, its `game.json`: URLs are relative to the file */
export interface PackGame {
    /** how large the world is: 25 where 4 cm of the real world are one unit; default 1, real size */
    scale?: number
    /** the folder of a look pack */
    look?: string
    /** the folders of kits and things */
    packs: string[]
}

/** A pack that is loaded */
export interface LoadedPack {
    manifest: PackManifest
    /** its folder, ending in `/` */
    url: string
}

export interface PackMakeOptions {
    /** settings of the item's generator; the others take their defaults */
    params?: Record<string, any>
    seed?: number
    /** its simple version, for far away */
    far?: boolean
    /** default true: it is added to the scene */
    addToScene?: boolean
}

export interface PackPluginEventMap extends AViewerPluginEventMap {
    packAdd: {pack: LoadedPack}
    lookChange: {look: LoadedPack | undefined}
    /** a material of the look was made, before anything wears it: a game adds its own shading here (`material.registerMaterialExtensions`) */
    dressMaterial: {material: IMaterial, role: MaterialRole}
}

/**
 * PackPlugin
 *
 * Uses packs in a game: kits and things that were made once, by anyone, following the same rules
 * (https://threepipe.org/guide/asset-rules.html). It loads a pack by the URL of its folder, makes its items at the size of
 * the game's world, and dresses them in the game's look by the roles of their materials.
 *
 * ```ts
 * const packs = viewer.addPluginSync(PackPlugin)
 * await packs.add('https://files.threepipe.org/a/<id>/', {trust: true}) // its generators are code: only from someone you trust
 * const log = await packs.make('forest-wood/fallen-log', {params: {length: 4, moss: 0.3}, seed: 2})
 * await packs.setLook('https://files.threepipe.org/a/<id of a look>/')
 * ```
 *
 * @category Plugins
 */
export class PackPlugin extends AViewerPluginSync<PackPluginEventMap> {
    public static readonly PluginType = 'PackPlugin'
    enabled = true
    dependencies = [RuntimeGeneratorPlugin]
    toJSON: any = undefined

    /** The packs, by name */
    readonly packs = new Map<string, LoadedPack>()
    /**
     * How large the world is. What is made has this size in itself, with its own `scale` at 1: a game can place it, scale it
     * and take it apart for instances as any model. Set before making things.
     */
    scale = 1

    private _look: LoadedPack | undefined
    /** How often a look was asked for: of two at once, the last one stays */
    private _looks = 0
    /** What the plugin made and dresses */
    private _made = new Set<IObject3D>()
    /** What a dressed mesh had on before, and what it was given: two materials that a look makes alike stay two */
    private _dressedMeshes = new WeakMap<object, {own: IMaterial | IMaterial[], worn: IMaterial | IMaterial[]}>()
    /** Outputs of generators that have the size of the world */
    private _sized = new WeakSet<object>()
    /** The dressed materials of the look, by what they are made from: things share them */
    private _dressed = new Map<string, IMaterial>()

    /** The look things are dressed in; none: each as its pack made it */
    get look() { return this._look }

    private get _generators() { return this._viewer!.getPlugin<RuntimeGeneratorPlugin>('RuntimeGeneratorPlugin')! }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._generators.addEventListener('generate', this._generated)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.getPlugin<RuntimeGeneratorPlugin>('RuntimeGeneratorPlugin')?.removeEventListener('generate', this._generated)
        for (const o of this._made) o.removeEventListener('dispose', this._disposed)
        this._made.clear()
        this._dressed.clear()
        super.onRemove(viewer)
    }

    /** Loads the packs, the look and the scale of a game.json. `trust`: as in {@link add}, for all of its packs. */
    async load(url: string, {trust = false} = {}) {
        const at = resolve(url), game = await fetchJson(at) as PackGame
        if (!Array.isArray(game?.packs)) throw new PackError('packs', 'is not a list, in ' + at)
        if (game.scale !== undefined && !(game.scale > 0)) throw new PackError('scale', JSON.stringify(game.scale) + ' is not a number over 0, in ' + at)
        this.scale = game.scale ?? 1
        await Promise.all(game.packs.map(async p => this.add(new URL(p, at).href, {trust})))
        await this.setLook(game.look ? new URL(game.look, at).href : undefined)
    }

    /**
     * Adds a kit or a thing by the URL of its folder. A generator is code that runs in the page: a pack with generators
     * is refused, unless its folder is under `RuntimeGeneratorPlugin.trustedUrls` (the page's own origin is) or you `trust` it.
     */
    async add(url: string, {trust = false} = {}): Promise<LoadedPack> {
        const pack = await fetchPack(url), {manifest} = pack
        if (manifest.type === 'look') throw new PackError('type', `${manifest.name} is a look: use setLook`)
        const before = this.packs.get(manifest.name)
        if (before && before.url !== pack.url) throw new PackError('name', `there is a pack ${manifest.name} already (${before.manifest.version}, ${before.url})`)
        const code = Object.values(manifest.items ?? {}).find(i => i.generator)
        if (code && !this._generators.isTrusted(pack.url + code.generator)) {
            if (!trust) throw new PackError('trust', `the pack ${manifest.name} has code, and ${pack.url} is not trusted: add it with {trust: true} if you trust who made it`)
            this._generators.trustedUrls.push(pack.url)
        }
        this.packs.set(manifest.name, pack)
        this._warnOfLook(pack)
        this.dispatchEvent({type: 'packAdd', pack})
        return pack
    }

    /** Dresses all that was made, and what will be, in the look pack at this URL; without one, as the packs made it */
    async setLook(url?: string) {
        const asked = ++this._looks, look = url ? await fetchPack(url) : undefined
        if (asked !== this._looks) return
        if (look && look.manifest.type !== 'look') throw new PackError('type', `${look.manifest.name} is a ${look.manifest.type}, not a look`)
        this._look = look
        this._dressed.clear()
        for (const p of this.packs.values()) this._warnOfLook(p)
        for (const o of this._made) this.dress(o)
        this._redraw()
        this.dispatchEvent({type: 'lookChange', look})
    }

    /** The items, as `pack/item`, with what the packs say of them */
    get items(): Record<string, PackItem> {
        return Object.fromEntries([...this.packs.values()].flatMap(({manifest}) => Object.entries(manifest.items ?? {}).map(([k, i]) => [manifest.name + '/' + k, i])))
    }

    /** Makes an item, `'forest-wood/fallen-log'`, at the size of the game's world and in its look */
    async make(name: string, {params, seed, far = false, addToScene = true}: PackMakeOptions = {}): Promise<IObject3D> {
        const [packName, itemName] = name.split('/'), pack = this.packs.get(packName), item = pack?.manifest.items?.[itemName]
        if (!pack || !item) throw new PackError(name, `there is no such item (${Object.keys(this.items).join(', ') || 'no pack is loaded'})`)
        const url = pack.url + (item.generator ?? item.model)
        // imported anew each time: the importer gives the same object again for the same path and settings
        const made = await this._viewer!.import<IObject3D>(url, {forceImport: true, ...item.generator ? {fileExtension: 'tpgen', params: {...far ? item.far : {}, ...params}, seed} as any : {}})
        if (!made) throw new PackError(name, 'did not load')
        let object = made
        if (item.generator) this._size(object)
        else {
            object = new Object3D2() as any as IObject3D
            object.add(made)
            grow(made, this.scale)
        }
        object.name = item.label ?? itemName
        object.userData.pack = {item: name, version: pack.manifest.version}
        this._made.add(object)
        object.addEventListener('dispose', this._disposed)
        this.dress(object)
        if (addToScene) this._viewer!.scene.addObject(object, {autoCenter: false, autoScale: false})
        this._redraw()
        return object
    }

    /**
     * Gives the materials of an object, by their roles, the look of the game. It works on any object whose materials have
     * roles. A material without a role, or with one the look does not know, stays as it is. Nothing is lost: another look
     * starts from the object's own materials again.
     */
    dress(object: IObject3D) {
        object.traverse(o => {
            const mesh = o as any as Mesh
            if (!mesh.isMesh || !mesh.material) return
            const now = mesh.material as any as IMaterial | IMaterial[], before = this._dressedMeshes.get(mesh)
            // (one that the app has put on it since is its own)
            const own = before && same(before.worn, now) ? before.own : Array.isArray(now) ? [...now] : now
            const worn = Array.isArray(own) ? own.map(m => this._material(m)) : this._material(own)
            if (!same(worn, now)) mesh.material = worn as any
            if (same(worn, own)) this._dressedMeshes.delete(mesh)
            else this._dressedMeshes.set(mesh, {own, worn})
        })
    }

    /** The look's material for one of a thing, or that one */
    private _material(own: IMaterial): IMaterial {
        const role = own.userData.role, spec = isMaterialRole(role) ? this._look?.manifest.look?.materials[role] : undefined
        if (!spec) return own
        // a plain surface is the same for all of a role, but for the colours baked into the vertices and the sides it shows
        // one that is cut out of its picture (leaves on a card) keeps it: without it the whole card would show
        const keep = spec.keep || (own as any).alphaTest > 0 || !!(own as any).alphaMap
        const key = keep ? own.uuid : [role, own.name, (own as any).vertexColors, own.side].join(' ')
        const before = this._dressed.get(key)
        if (before) return before
        const made: IMaterial = keep ? own.clone() : new PhysicalMaterial({vertexColors: (own as any).vertexColors, side: own.side, roughness: 1, metalness: 0})
        apply(made, spec, keep)
        made.name = own.name
        made.userData.role = role
        this._dressed.set(key, made)
        this.dispatchEvent({type: 'dressMaterial', material: made, role: role as MaterialRole})
        return made
    }

    /** Gives what a generator made the size of the world, once: the part of the object that it builds again with each change */
    private _size(object: IObject3D) {
        for (const c of object.children) {
            if (!c.userData.generatorOutput || this._sized.has(c)) continue
            this._sized.add(c)
            grow(c, this.scale)
        }
        object.updateMatrixWorld(true)
    }

    /** A setting of an item was changed: what it is made of now comes at real size and in its own materials */
    private _generated = ({object}: {object: any}) => {
        if (!this._made.has(object)) return
        this._size(object)
        this.dress(object)
        this._redraw()
    }

    private _disposed = ({target}: {target: any}) => {
        this._made.delete(target)
        target.removeEventListener('dispose', this._disposed)
    }

    private _redraw() {
        this._viewer?.renderManager.resetShadows()
        this._viewer?.setDirty()
    }

    /** A pack made for other surfaces than the look's still works: it may look out of place */
    private _warnOfLook({manifest}: LoadedPack) {
        const a = this._look?.manifest.looks?.surfaces, b = manifest.looks?.surfaces
        if (a?.length && b?.length && !a.some(s => b.includes(s))) {
            this._viewer?.console.warn(`PackPlugin: ${manifest.name} was made for the surfaces ${b.join(', ')}, and the look ${this._look!.manifest.name} is ${a.join(', ')}`)
        }
    }
}

const same = (a: IMaterial | IMaterial[], b: IMaterial | IMaterial[]) => Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((m, i) => m === b[i]) : a === b

/** Scales an object in its parent, with the place and the size it has */
function grow(o: {position: Vector3, scale: Vector3}, by: number) {
    o.position.multiplyScalar(by)
    o.scale.multiplyScalar(by)
}

function apply(m: any, spec: LookMaterial, keep: boolean) {
    if (spec.color) keep ? m.color.multiply(m.color.clone().set(spec.color)) : m.color.set(spec.color)
    if (spec.roughness !== undefined) m.roughness = spec.roughness
    if (spec.metalness !== undefined) m.metalness = spec.metalness
}

const resolve = (url: string) => new URL(url, typeof location !== 'undefined' ? location.href : undefined).href

async function fetchJson(url: string): Promise<unknown> {
    const r = await fetch(url)
    if (!r.ok) throw new Error(`PackPlugin: ${url} answered ${r.status}`)
    return r.json()
}

/** The pack in a folder (its URL, with or without the `/` or the `pack.json`) */
async function fetchPack(url: string): Promise<LoadedPack> {
    const folder = resolve(url).replace(/pack\.json$/, '').replace(/\/?$/, '/')
    return {manifest: parsePack(await fetchJson(folder + 'pack.json')), url: folder}
}
