import {Color, ColorRepresentation, DataTexture, EventDispatcher, NearestFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType} from 'threepipe'

/**
 * The look of one label of a label map: its name, colour, opacity and whether it shows.
 */
export interface VolumeLabel {
    name: string
    color: Color
    /**
     * 0..1, the opacity per opacity unit distance, as a transfer function.
     */
    opacity: number
    visible: boolean
}

export interface VolumeLabelInput {
    name?: string
    color?: ColorRepresentation
    opacity?: number
    visible?: boolean
}

export interface LabelTableEventMap {
    update: object
}

/**
 * The look of each label of a label map (segmentation): label id (an integer value of the map) to name, colour,
 * opacity and visibility. Ids that were not set get a colour of their own (golden angle hues) and show, except 0, the
 * background. Baked into a lookup texture of 256 ids per row for {@link VolumeMaterial.labelField}.
 *
 * ```ts
 * material.labels.set(17, {name: 'Left hippocampus', color: '#dcd814'})
 * material.labels.hide(2)
 * material.labels.showOnly([17, 53])
 * ```
 *
 * @category Volume
 */
export class LabelTable extends EventDispatcher<LabelTableEventMap> {
    readonly isLabelTable = true

    /**
     * Ids per row of the lookup texture.
     */
    static readonly TextureWidth = 256
    /**
     * Largest id the lookup texture holds; larger ids are not drawn.
     */
    static readonly MaxId = 256 * 4096 - 1

    /**
     * Name of the table, for example the file it came from.
     */
    name = ''

    private _labels = new Map<number, VolumeLabel>()
    private _hiddenDefault = new Set<number>([0])
    private _version = 0
    private _texture?: DataTexture
    private _textureMaxId = -1
    private _textureVersion = -1

    /**
     * The colour of an id that was not set: hues by the golden angle, so neighbouring ids differ.
     */
    static defaultColor(id: number, target = new Color()): Color {
        const h = (id * 0.6180339887498949) % 1
        return target.setHSL(h, 0.65, 0.55)
    }

    /**
     * Increments on each change.
     */
    get version() {
        return this._version
    }

    /**
     * The ids that were set with {@link set} (or from a file), in order.
     */
    get ids(): number[] {
        return [...this._labels.keys()].sort((a, b) => a - b)
    }

    /**
     * The look of an id: the one set, else the default (its own colour, visible except 0).
     */
    get(id: number): VolumeLabel {
        const l = this._labels.get(id)
        if (l) return l
        return {name: id === 0 ? 'Background' : 'Label ' + id, color: LabelTable.defaultColor(id), opacity: 1, visible: this._defaultVisible(id)}
    }

    /**
     * Set the look of an id; what is left out keeps its current value.
     */
    set(id: number, look: VolumeLabelInput) {
        if (!Number.isInteger(id) || id < 0) throw new Error('LabelTable: ids are integers from 0')
        const cur = this.get(id)
        this._labels.set(id, {
            name: look.name ?? cur.name,
            color: look.color !== undefined ? new Color(look.color) : cur.color.clone(),
            opacity: look.opacity !== undefined ? Math.min(1, Math.max(0, look.opacity)) : cur.opacity,
            visible: look.visible ?? cur.visible,
        })
        this.setDirty()
        return this
    }

    setVisible(id: number, visible: boolean) {
        return this.set(id, {visible})
    }

    hide(id: number) {
        return this.set(id, {visible: false})
    }

    show(id: number) {
        return this.set(id, {visible: true})
    }

    /**
     * Show these ids and hide all others (including ids that were not set). {@link showAll} undoes it.
     */
    showOnly(ids: number[], allIds: number[] = []) {
        const keep = new Set(ids)
        for (const id of new Set([...this._labels.keys(), ...allIds, ...ids])) {
            const l = this.get(id)
            this._labels.set(id, {...l, color: l.color.clone(), visible: keep.has(id)})
        }
        this._onlyShown = keep
        this.setDirty()
        return this
    }

    /**
     * Show every id except the background (0).
     */
    showAll() {
        this._onlyShown = undefined
        for (const [id, l] of this._labels) l.visible = id !== 0
        this.setDirty()
        return this
    }

    // ids that were not set are hidden too while showOnly is on
    private _onlyShown?: Set<number>

    private _defaultVisible(id: number) {
        return !this._hiddenDefault.has(id) && (!this._onlyShown || this._onlyShown.has(id))
    }

    /**
     * Forget the look set for an id (it goes back to the default).
     */
    reset(id: number) {
        if (this._labels.delete(id)) this.setDirty()
        return this
    }

    /**
     * Forget all the looks.
     */
    clear() {
        this._labels.clear()
        this._onlyShown = undefined
        this.name = ''
        this.setDirty()
        return this
    }

    /**
     * Replace all the looks, for example with those of a file ({@link parseLabelTable}).
     */
    setAll(labels: Iterable<[number, VolumeLabelInput]>, name = '') {
        this._labels.clear()
        this._onlyShown = undefined
        for (const [id, look] of labels) {
            if (!Number.isInteger(id) || id < 0) continue
            const def = this.get(id)
            this._labels.set(id, {
                name: look.name ?? def.name,
                color: look.color !== undefined ? new Color(look.color) : def.color,
                opacity: look.opacity !== undefined ? Math.min(1, Math.max(0, look.opacity)) : 1,
                visible: look.visible ?? id !== 0,
            })
        }
        this.name = name
        this.setDirty()
        return this
    }

    setDirty() {
        this._version++
        this.dispatchEvent({type: 'update'})
    }

    /**
     * The RGBA lookup texture of ids 0 to `maxId` (at least): id `i` at texel (`i % 256`, `floor(i / 256)`), the
     * colour in RGB and the opacity in A (0 when hidden). Rebuilt when the table changes or a larger id is needed.
     */
    texture(maxId: number): DataTexture {
        const need = Math.min(LabelTable.MaxId, Math.max(0, Math.ceil(maxId), ...this._labels.keys()))
        if (this._texture && this._textureVersion === this._version && this._textureMaxId >= need) return this._texture
        const w = LabelTable.TextureWidth
        const h = Math.ceil((need + 1) / w)
        const data = new Uint8Array(w * h * 4)
        const c = new Color()
        const srgb = {r: 0, g: 0, b: 0}
        for (let id = 0; id < w * h; id++) {
            const set = this._labels.get(id)
            const visible = set ? set.visible : this._defaultVisible(id)
            if (!visible) continue
            if (set) c.copy(set.color)
            else LabelTable.defaultColor(id, c)
            const o = id * 4
            // sRGB values, as the colours of a transfer function
            c.getRGB(srgb, SRGBColorSpace)
            data[o] = Math.round(srgb.r * 255)
            data[o + 1] = Math.round(srgb.g * 255)
            data[o + 2] = Math.round(srgb.b * 255)
            data[o + 3] = Math.round((set ? set.opacity : 1) * 255)
        }
        if (this._texture && (this._texture.image.width !== w || this._texture.image.height !== h)) {
            this._texture.dispose()
            this._texture = undefined
        }
        if (!this._texture) {
            this._texture = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType)
            this._texture.magFilter = NearestFilter
            this._texture.minFilter = NearestFilter
            this._texture.generateMipmaps = false
            this._texture.name = 'label-table'
        } else this._texture.image.data = data
        this._texture.needsUpdate = true
        this._textureVersion = this._version
        this._textureMaxId = h * w - 1
        return this._texture
    }

    toJSON() {
        return {
            name: this.name || undefined,
            labels: this.ids.map(id => {
                const l = this._labels.get(id)!
                return [id, {name: l.name, color: '#' + l.color.getHexString(), opacity: l.opacity, visible: l.visible}]
            }),
            onlyShown: this._onlyShown ? [...this._onlyShown] : undefined,
        }
    }

    fromJSON(json: ReturnType<LabelTable['toJSON']> | undefined) {
        if (!json) return this
        this.setAll((json.labels ?? []) as [number, VolumeLabelInput][], json.name ?? '')
        if (json.onlyShown) this._onlyShown = new Set(json.onlyShown)
        this.setDirty()
        return this
    }

    copy(source: LabelTable) {
        return this.fromJSON(source.toJSON())
    }

    dispose() {
        this._texture?.dispose()
        this._texture = undefined
    }
}
