import {DataTexture, FloatType, Material, NearestFilter, RGBAFormat} from 'three'

/**
 * What the table takes from a material (not its version: that changes with every recompile).
 */
export function transmissionMediumKey(mat: Material): string {
    const m = mat as any
    return mat.uuid + '.' + m.ior + '.' + m.dispersion + '.' + m.attenuationDistance + '.' + m.attenuationColor?.getHexString?.() + '.' + m.transmission + '.' + m.color?.getHexString?.() + '.' + m.roughness
}

/**
 * The media of the glass for the refraction models that follow a ray through several glass surfaces ('traced':
 * TransmissionGlassTracer, 'peeled': TransmissionPeelPass): an index per material, and a texture with three RGBA texels
 * per material, read by transmissionRefraction.glsl (tTransmissionTraceMaterials):
 * - (mi * 3, 0): (ior, attenuation distance or -1 for none, dispersion, 1 when partly diffuse: transmission < 1);
 * - (mi * 3 + 1, 0): (attenuation colour, roughness): the roughness widens the blur of what is seen through it;
 * - (mi * 3 + 2, 0): (base colour, 0): the tint of the light through it, three's diffuseColor in getIBLVolumeRefraction.
 * The ray keeps a stack of these indices: the index ratio at a surface and the absorption between two surfaces come
 * from the media it is in, and it takes the tint of each medium it enters. A ray that enters a partly diffuse material ends there (its diffuse light is not in the
 * table): the glass in front samples it in the scene drawn before (sortedTransmission).
 */
export class TransmissionMediaTable {
    /**
     * Three RGBA texels per material, see the class.
     */
    texture = new DataTexture(new Float32Array(12), 3, 1, RGBAFormat, FloatType)
    /**
     * The index of each material in {@link texture}.
     */
    readonly index = new Map<Material, number>()
    /**
     * Whether a material of the table has dispersion: then a ray through it is traced per colour channel, also from
     * glass without dispersion in front of it.
     */
    dispersive = false

    private _key = ''

    /**
     * Sets the materials of the table, in this order (duplicates are skipped). The texture is rebuilt only when a
     * material, its order or its ior, dispersion, absorption, transmission, colour or roughness changed. Returns whether it was rebuilt.
     */
    update(materials: Iterable<Material>): boolean {
        const list: Material[] = []
        const seen = new Set<Material>()
        for (const m of materials) if (!seen.has(m)) { seen.add(m); list.push(m) }
        const key = list.map(transmissionMediumKey).join('|')
        if (key === this._key && this.index.size === list.length) return false
        this._key = key
        this.index.clear()
        list.forEach((m, i) => this.index.set(m, i))
        this.dispersive = list.some(m => (m as any).dispersion > 0)

        const count = Math.max(1, list.length)
        const table = new Float32Array(count * 12)
        list.forEach((mat, i) => {
            const m = mat as any
            const d = m.attenuationDistance
            table[i * 12] = m.ior ?? 1.5
            table[i * 12 + 1] = isFinite(d) && d > 0 ? d : -1
            table[i * 12 + 2] = m.dispersion > 0 ? m.dispersion : 0
            table[i * 12 + 3] = (m.transmission ?? 1) < 1 ? 1 : 0
            table[i * 12 + 4] = m.attenuationColor?.r ?? 1
            table[i * 12 + 5] = m.attenuationColor?.g ?? 1
            table[i * 12 + 6] = m.attenuationColor?.b ?? 1
            table[i * 12 + 7] = m.roughness ?? 0
            table[i * 12 + 8] = m.color?.r ?? 1 // linear (three's working colour space), as the material uses it
            table[i * 12 + 9] = m.color?.g ?? 1
            table[i * 12 + 10] = m.color?.b ?? 1
        })
        this.texture.dispose()
        this.texture = new DataTexture(table, count * 3, 1, RGBAFormat, FloatType)
        this.texture.minFilter = this.texture.magFilter = NearestFilter
        this.texture.needsUpdate = true
        return true
    }

    dispose(): void {
        this.texture.dispose()
        this.index.clear()
        this.dispersive = false
        this._key = ''
    }
}
