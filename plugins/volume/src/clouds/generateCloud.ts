import {Data3DTexture, LinearFilter, RedFormat, UnsignedByteType, WebGLRenderer} from 'threepipe'
import {generateVolume} from '../procedural'
import type {VolumeData} from '../VolumeData'
import type {VolumeMaterial} from '../VolumeMaterial'
import {buildCloudScaffold, cloudForms, CloudFormName, cloudScaffoldGrid, cloudShapeGLSL} from './cloudLab'
import {CloudLabInfo, cloudNoiseTexture} from './CloudDetailExtension'

export interface CloudVolumeOptions {
    /**
     * The cloud form ({@link cloudForms}). Default `cumulus`.
     */
    form?: CloudFormName
    /**
     * Seed of the form: the same seed gives the same cloud. Default 18 (Cloud Lab's).
     */
    seed?: number
    /**
     * Edge breakup and porosity, about 0.25 to 2.2. Default 1.38 (Cloud Lab's).
     */
    erosion?: number
    /**
     * Voxels along x, y, z. Default 160 x 112 x 160 (Cloud Lab's field).
     */
    size?: [number, number, number]
}

/**
 * A cloud from Cloud Lab's catalog as a volume (lovisdotio/cloud-lab, MIT): its seeded scaffold of ellipsoids, shaped by
 * its noise into the form's billows, clefts and base, baked on the GPU over the form's box (spacing in km).
 *
 * The value is Cloud Lab's distance-like field, not the density: `(f + 0.5) * 255` with `f` from -0.5 km (clear air) to
 * 0.5 km inside, as Cloud Lab stores it. The density is a smooth step of it ({@link applyCloudMaterial} puts it in the
 * transfer function), applied after the field is filtered between voxels, so the edges are smooth at any scale; a
 * baked density would show the voxels. Cloud Lab's z is three.js -z ({@link cloudLabToThree}):
 * place the box centre at `cloudLabToThree([0, form.center, 0])`. `data.cloudLab` holds the form, seed, erosion and noise
 * offset, for {@link CloudDetailExtension}.
 *
 * ```ts
 * const data = generateCloudVolume(viewer.renderManager.webglRenderer, {form: 'cumulus', seed: 18})
 * const cloud = new VolumeObject(data)
 * applyCloudMaterial(cloud.material, 'cumulus')
 * ```
 *
 * @category Procedural
 */
export function generateCloudVolume(renderer: WebGLRenderer, options: CloudVolumeOptions = {}): VolumeData & {cloudLab: CloudLabInfo} {
    const name = options.form ?? 'cumulus'
    const form = cloudForms[name]
    const seed = options.seed ?? 18
    const size = options.size ?? [160, 112, 160]
    const scaffold = buildCloudScaffold(name, seed)
    const formTex = new Data3DTexture(scaffold.data, ...cloudScaffoldGrid)
    formTex.format = RedFormat
    formTex.type = UnsignedByteType
    formTex.minFilter = formTex.magFilter = LinearFilter
    formTex.unpackAlignment = 1
    formTex.needsUpdate = true
    const erosion = options.erosion ?? 1.38
    try {
        const data = generateVolume(renderer, {
            size,
            glsl: `${cloudShapeGLSL}
float density(vec3 p) { return cloudSat(cloudField(vec3(p.xy, 1.0 - p.z)) + 0.5); }`,
            uniforms: {
                uCloudCells: {value: cloudNoiseTexture()},
                uCloudForm: {value: formTex},
                uCloudSpan: {value: form.span},
                uCloudOrigin: {value: [0, form.center, 0]},
                uCloudOffset: {value: scaffold.offset},
                uCloudErosion: {value: erosion},
                uCloudKind: {value: form.kind},
            },
            spacing: form.span.map((s, i) => s / size[i]) as [number, number, number],
            units: 'km',
            name: `${name}-${seed}`,
        }) as VolumeData & {cloudLab: CloudLabInfo}
        // what the cloud was made from, for its render-time detail (CloudDetailExtension)
        data.cloudLab = {form: name, seed, erosion, offset: scaffold.offset}
        return data
    } finally {
        formTex.dispose()
    }
}

/**
 * Sets a material to draw a cloud made by {@link generateCloudVolume} as Cloud Lab does: the density is
 * `smoothstep(-0.018, 0.181, f)` of the field (Cloud Lab's `mask`) and the extinction per km `extinction * density`
 * times it, in the transfer function's opacity; white, with the cloud light model and volume shading. `density` is
 * Cloud Lab's extinction multiplier (0.15 to 2.5).
 *
 * @category Procedural
 */
export function applyCloudMaterial(material: VolumeMaterial, form: CloudFormName = 'cumulus', density = 1) {
    // opacity per km 1 - exp(-c k) of the density k, so with the material density E / c the extinction is
    // -density * ln(1 - alpha) = E k per km
    const c = CLOUD_OPACITY_C
    const smooth = (a: number, b: number, x: number) => {
        const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
        return t * t * (3 - 2 * t)
    }
    const points: [number, number][] = [[0, 0]]
    // the field is f + 0.5: the step is between 0.482 and 0.681
    for (let i = 0; i <= 24; i++) {
        const v = 0.47 + 0.22 * i / 24
        points.push([v, 1 - Math.exp(-c * smooth(-0.018, 0.181, v - 0.5))])
    }
    points.push([1, 1 - Math.exp(-c)])
    material.transferFunction.colorPoints = [[0, 1, 1, 1], [1, 1, 1, 1]]
    material.transferFunction.opacityPoints = points
    material.transferFunction.setDirty()
    material.setRange(0, 255)
    material.opacityUnitDistance = 1 // km
    material.density = cloudForms[form].extinction * density / c
    material.shading = 'volume'
    material.lightModel = 'cloud'
    // Cloud Lab's steps grow 4% per km from the camera
    material.stepGrowth = 0.04
    return material
}

/**
 * The opacity curve of {@link applyCloudMaterial}: `1 - exp(-c k)` of the density k; its material density is
 * `extinction * density / c`.
 */
export const CLOUD_OPACITY_C = 4
