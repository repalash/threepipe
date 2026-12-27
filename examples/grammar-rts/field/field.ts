import {type IMaterial, Mesh, PhysicalMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type Texture, TextureLoader, Vector3} from 'threepipe'
import type {Table} from '../items/table.js'
import {dressMaterial, KIND, SUN} from '../looklab/style.js'
import type {makeViewer} from '../review/look.js'
import {Grass, type GrassLike} from './grass.js'

// The empty field, made from its items (items/items.json): the ground and its soil, the grass, the light, the view.
// A setting changed in the table and `apply` again: the field as it says.

type Made = Awaited<ReturnType<typeof makeViewer>>

const grassLike = (t: Table): GrassLike => ({
    perMetre: t.number('grass', 'perMetre'), lush: t.number('grass', 'lush'), foot: t.number('grass', 'foot'), between: t.number('grass', 'between'),
    low: t.number('blade', 'low'), high: Math.max(t.number('blade', 'low'), t.number('blade', 'high')), width: t.number('blade', 'width'), lean: t.number('blade', 'lean'),
    greens: [t.colour('grass-green', 'deep'), t.colour('grass-green', 'sunny'), t.colour('grass-green', 'shade')],
})

export class Field {
    lawn!: Mesh
    grass!: Grass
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

    /** The field as the table says now */
    apply() {
        const t = this.table, scene = this._v.viewer.scene, like = grassLike(t), size = t.number('ground', 'size'), made = [size, ...like.greens, t.colour('meadow-soil', 'colour')].join()
        this._map.repeat.setScalar(1 / t.number('meadow-soil', 'repeat'))
        if (made !== this._made) {
            this._made = made
            this.lawn?.removeFromParent()
            this.grass?.root.removeFromParent()
            // (on past the map's edge: the land goes on)
            const g = new PlaneGeometry(size * 4, size * 4).rotateX(-Math.PI / 2), uv = g.attributes.uv, pos = g.attributes.position
            for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i))
            const soil = new PhysicalMaterial({color: t.colour('meadow-soil', 'colour'), map: this._map, roughness: 1})
            soil.name = 'Meadow soil'
            dressMaterial(soil as unknown as IMaterial, {kind: KIND.green, ref: 0.15, greens: like.greens})
            this.lawn = new Mesh(g, soil)
            this.lawn.name = 'Ground'
            this.lawn.receiveShadow = true
            scene.addObject(this.lawn, {addToRoot: true})
            this.grass = new Grass(size, like, this._dense)
            this.grass.cover(soil)
            scene.addObject(this.grass.root, {addToRoot: true})
        } else this.grass.set(like)
        this._light()
        this._v.viewer.setDirty()
    }

    /** the light and the lens about a place, from `far` metres off */
    look(at: Vector3, far: number) {
        this._at.copy(at)
        this._far = far
        this._light()
    }

    private _light() {
        const t = this.table, {sun, sky, setLook, dof, viewer} = this._v, a = t.number('sun', 'height') * Math.PI / 180, s = t.number('sun', 'side') * Math.PI / 180
        setLook(true, this._at, this._far * 0.17)
        sun.color.set(t.colour('sun', 'colour'))
        sun.intensity = t.number('sun', 'strength')
        SUN.value = Math.max(1e-3, (sun.color.r * 0.2126 + sun.color.g * 0.7152 + sun.color.b * 0.0722) * sun.intensity)
        sun.position.copy(this._at).addScaledVector(new Vector3(Math.cos(s) * Math.cos(a), Math.sin(a), Math.sin(s) * Math.cos(a)), 80)
        sun.lookAt(this._at)
        sky.color.set(t.colour('sky', 'above'))
        sky.groundColor.set(t.colour('sky', 'below'))
        sky.intensity = t.number('sky', 'strength')
        const blur = t.number('view', 'blur')
        dof.enabled = blur > 0
        Object.assign(dof.pass!, {nearBlurScale: 0.45 * blur, farBlurScale: 0.3 * blur})
        viewer.renderManager.resetShadows()
    }

    /** Each frame: the grass where the camera looks */
    update() {
        const m = this._v.viewer.renderManager
        if (this.grass.update(this._v.viewer.scene.mainCamera, m.renderSize.y * m.renderScale)) this._v.viewer.setDirty()
    }
}
