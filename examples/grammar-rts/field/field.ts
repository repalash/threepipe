import {BoxGeometry, type IMaterial, Mesh, type PerspectiveCamera, PhysicalMaterial, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader, Vector3} from 'threepipe'
import type {Table} from '../items/table.js'
import {dressMaterial, KIND, SUN} from '../looklab/style.js'
import type {makeViewer} from '../review/look.js'
import {Grass, type GrassLike} from './grass.js'
import {GroundMesh} from './ground.js'
import {Dry, DRY} from './dry.js'
import {type Change, Land, landLike, SAND_AT} from './land.js'
import {grainLike, SandGrains} from './sand.js'
import {pondLike, waterMaterial, waterUniforms} from './water.js'

// The field, made from its items (items/items.json): the land by its cells, its soil, the grass, the light, the view.
// A setting changed in the table and `apply` again: the field as it says.

type Made = Awaited<ReturnType<typeof makeViewer>>

const grassLike = (t: Table): GrassLike => ({
    perMetre: t.number('grass-blades', 'perMetre'), lush: t.number('grass-blades', 'lush'), foot: t.number('grass-blades', 'foot'), between: t.number('grass-blades', 'between'),
    low: t.number('grass-blade-shape', 'low'), high: Math.max(t.number('grass-blade-shape', 'low'), t.number('grass-blade-shape', 'high')), width: t.number('grass-blade-shape', 'width'), lean: t.number('grass-blade-shape', 'lean'),
    greens: [t.colour('grass-colour', 'deep'), t.colour('grass-colour', 'sunny'), t.colour('grass-colour', 'shade')],
})

/** how many metres of its edge the grass thins out over, into sand */
const THIN = 1.3

export class Field {
    land!: Land
    ground!: GroundMesh
    grass!: Grass
    grains!: SandGrains
    private _soil!: PhysicalMaterial
    private _in: {sand: boolean, pond: [x: number, z: number] | null} = {sand: true, pond: null}
    private _stood: Parameters<GroundMesh['clear']>[0] = []
    /** stones and dry grass on its sand */
    readonly dry = new Dry()
    /** a sheet of water, where the land has any */
    water: Mesh | null = null
    private _wet = waterUniforms()
    private _waterMat?: PhysicalMaterial
    private _lies = ''
    private _map!: Texture
    /** where it looks, how far off (the light and the sharpness follow) */
    private _at = new Vector3()
    private _far = 37
    /** what needs making again when it changes */
    private _made = ''

    constructor(private _v: Made, readonly table: Table, private _dense = 1) {}

    async load() {
        this._map = await new TextureLoader().loadAsync(new URL('../textures/meadow.jpg', import.meta.url).href)
        this._map.colorSpace = SRGBColorSpace
        this._map.wrapS = this._map.wrapT = RepeatWrapping
        this._map.anisotropy = 8
        this.apply()
        return this
    }

    /** the lawn's photo */
    get soilMap() { return this._map }

    private _like() { const t = this.table, l = landLike(t); return {...l, sand: this._in.sand ? l.sand : 0, pond: this._in.pond ? {...pondLike(t), at: this._in.pond} : null} }
    /** what of the land is in: its round of sand, a pond and where */
    compose(what: {sand: boolean, pond: [x: number, z: number] | null}) {
        if (what.sand === this._in.sand && String(what.pond) === String(this._in.pond)) return
        this._in = {...what}
        this.apply()
    }
    /** where things stand on it, that no grass grows through */
    clear(places: Parameters<GroundMesh['clear']>[0]) { if (!places.length && !this._stood.length) return; this._stood = places; this.ground.clear(places); this._v.viewer.setDirty() }

    /** The field as the table says now */
    apply() {
        const t = this.table, scene = this._v.viewer.scene, like = grassLike(t), lie = this._like(), made = [lie.size, ...like.greens, t.colour('grass-soil', 'colour')].join(), lies = JSON.stringify(lie)
        this._map.repeat.setScalar(1 / t.number('grass-soil', 'repeat'))
        const soilNew = made !== this._made, landNew = soilNew || lies !== this._lies
        if (soilNew) {
            this._made = made
            this._soil = new PhysicalMaterial({color: t.colour('grass-soil', 'colour'), map: this._map, roughness: 1})
            this._soil.name = 'Meadow soil'
            dressMaterial(this._soil as unknown as IMaterial, {kind: KIND.green, ref: 0.15, greens: like.greens})
            const seen = this.grass?.root.visible ?? true
            this.grass?.root.removeFromParent()
            this.grass = new Grass(lie.size, like, this._dense)
            this.grass.root.visible = seen
            this.grass.cover(this._soil)
            scene.addObject(this.grass.root, {addToRoot: true})
            this.grains?.root.removeFromParent()
            this.grains = new SandGrains(lie.size, this.grass.uniforms, this._dense, (x, z, side) => this.land.anySand(x, z, side))
            this.grains.root.visible = seen
            scene.addObject(this.grains.root, {addToRoot: true})
        } else this.grass.set(like)
        if (landNew) {
            // (what was changed by hand stays, as long as the cells are the same ones)
            const hand = this.land?.changes ?? []
            this._lies = lies
            this.land = new Land(lie)
            if (hand.length) this.land.restore(hand)
            this._ground()
        }
        this.grains.set(grainLike(t))
        const u = this.grass.uniforms
        u.landEarth.value.set(t.colour('bare-soil', 'colour'))
        u.borderSand.value.set(t.colour('sand-soil', 'colour'))
        u.sandRipple.value = t.number('sand-soil', 'ripple')
        u.sandApart.value = t.number('sand-soil', 'apart')
        const w = this._wet
        w.waterDeep.value.set(t.colour('water', 'deep'))
        w.waterPale.value.set(t.colour('water', 'pale'))
        w.waterSand.value.set(t.colour('sand-soil', 'colour'))
        w.waterClear.value = t.number('water', 'clear')
        w.waterFoam.value = t.number('water', 'foam')
        u.borderFade.value = t.number('soil-border', 'fade')
        u.borderRough.value = t.number('soil-border', 'rough')
        u.borderWave.value = t.number('soil-border', 'wave')
        u.borderThin.value = THIN
        this._light()
        this._v.viewer.setDirty()
    }

    private _ground() {
        this.ground?.dispose()
        this.ground = new GroundMesh(this.land, this._soil)
        this._v.viewer.scene.addObject(this.ground.root, {addToRoot: true})
        const u = this.grass.uniforms
        u.landMap.value = this.ground.map
        // (its samples are at the texels' middles)
        u.borderMap.value = this.ground.sand
        u.borderFrom.value.setScalar(-this.land.like.size / 2 - 0.5 / Land.FINE)
        u.borderSize.value = this.land.side / Land.FINE
        u.landSize.value.set(this.land.like.size, this.land.side, u.landSize.value.z)
        u.landCell.value = this.land.like.cell
        this.ground.clear(this._stood)
        this.water?.removeFromParent()
        this.water?.geometry.dispose()
        this.water = null
        if (this.land.water) {
            const {at: [x, z], side, level} = this.land.water, w = this._wet
            w.waterBed.value = this.ground.map
            w.waterFrom.value.copy(u.borderFrom.value)
            w.waterSize.value = u.borderSize.value
            w.waterLevel.value = level
            this.water = new Mesh(new BoxGeometry(side, 0.001, side), this._waterMat ??= waterMaterial(w))
            this.water.position.set(x, level, z)
            this.water.receiveShadow = true
            this.ground.root.add(this.water)
        }
        this.dry.root.removeFromParent()
        if (this.land.like.sand > 0) {
            this.dry.set(DRY, this.land, SAND_AT, this.land.like.sand, (x, z) => this.land.like.sand - Math.hypot(x - SAND_AT[0], z - SAND_AT[1]))
            this.ground.root.add(this.dry.root)
        }
        this.grass.ground = this.ground.range
        this.grass.lowest = this.ground.lowest
        this.grass.refresh()
        this.grains.refresh()
    }

    /** Cells changed by hand */
    change(cells: Parameters<Land['change']>[0]) {
        this.ground.update(this.land.change(cells))
        this.grass.lowest = this.ground.lowest
        this.grass.refresh()
        this.grains.refresh()
        this._v.viewer.renderManager.resetShadows()
        this._v.viewer.setDirty()
    }
    /** what was changed by hand before, put back */
    restore(changes: Change[]) {
        this.land.restore(changes)
        this._ground()
        this._v.viewer.setDirty()
    }
    /** without what was changed by hand */
    reset() {
        this.land = new Land(this._like())
        this._ground()
        this._v.viewer.renderManager.resetShadows()
        this._v.viewer.setDirty()
    }

    /** The cells' lines drawn, and a square of picked ones lit: its middle and half its side */
    cells(shown: boolean, pick?: [x: number, z: number, half: number]) {
        const u = this.grass.uniforms
        u.landSize.value.z = shown ? 1 : 0
        u.landPick.value.set(pick?.[0] ?? 0, pick?.[1] ?? 0, pick?.[2] ?? 0, shown && pick ? 1 : 0)
        this._v.viewer.setDirty()
    }

    /** The ground under a point of the picture (-1..1, up) */
    under(nx: number, ny: number): Vector3 | null {
        const c = this._v.viewer.scene.mainCamera as unknown as PerspectiveCamera, o = c.getWorldPosition(new Vector3()), d = new Vector3(nx, ny, 0.5).unproject(c).sub(o).normalize(), p = new Vector3()
        let t0 = 0
        for (let t = 0.5; t < 900; t += Math.max(0.1, Math.min(2, (p.y - this.land.height(p.x, p.z)) * 0.4))) {
            p.copy(o).addScaledVector(d, t)
            if (p.y <= this.land.height(p.x, p.z)) {
                for (let k = 0; k < 16; k++) { const m = (t0 + t) / 2; p.copy(o).addScaledVector(d, m); if (p.y <= this.land.height(p.x, p.z)) t = m; else t0 = m }
                return p
            }
            t0 = t
        }
        return null
    }

    /** the light and the lens about a place, from `far` metres off */
    look(at: Vector3, far: number) {
        this._at.copy(at)
        this._far = far
        this._light()
    }

    private _light() {
        const t = this.table, {sun, sky, setLook, dof, band, viewer} = this._v, a = t.number('sun-light', 'height') * Math.PI / 180, s = t.number('sun-light', 'side') * Math.PI / 180
        setLook(true, this._at, this._far * 0.17)
        sun.color.set(t.colour('sun-light', 'colour'))
        sun.intensity = t.number('sun-light', 'strength')
        SUN.value = Math.max(1e-3, (sun.color.r * 0.2126 + sun.color.g * 0.7152 + sun.color.b * 0.0722) * sun.intensity)
        sun.position.copy(this._at).addScaledVector(new Vector3(Math.cos(s) * Math.cos(a), Math.sin(a), Math.sin(s) * Math.cos(a)), 80)
        sun.lookAt(this._at)
        sky.color.set(t.colour('sky-light', 'above'))
        sky.groundColor.set(t.colour('sky-light', 'below'))
        sky.intensity = t.number('sky-light', 'strength')
        const blur = t.number('camera-view', 'blur')
        dof.enabled = blur > 0
        Object.assign(dof.pass!, {nearBlurScale: 0.45 * blur, farBlurScale: 0.3 * blur})
        // (more blur is also less that is sharp)
        if (blur > 0) band.value /= blur * blur
        viewer.renderManager.resetShadows()
    }

    /** Each frame: the grass where the camera looks */
    update() {
        const m = this._v.viewer.renderManager
        const cam = this._v.viewer.scene.mainCamera, /* (as many blades as a plain screen shows: on a sharp one they would be thinner than one sees) */ plain = m.renderSize.y * Math.min(m.renderScale, 1), blades = this.grass.update(cam, plain)
        if (this.grains.update(cam, plain, this.ground.lowest, this.ground.range) || blades) this._v.viewer.setDirty()
    }
}
