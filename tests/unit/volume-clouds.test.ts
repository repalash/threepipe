import {describe, expect, test} from 'vitest'
import {createHash} from 'node:crypto'
import {Matrix3, Vector3, Vector4} from 'three'
import {VolumeData} from '../../plugins/volume/src/VolumeData'
import {VolumeObject} from '../../plugins/volume/src/VolumeObject'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {LIGHT_CACHE_MAX_VOXELS, LightCache, lightCacheSize} from '../../plugins/volume/src/derived/LightCache'
import {worldDirectionInTexture} from '../../plugins/volume/src/lighting'
import {
    buildCloudScaffold,
    cloudForms,
    CloudFormName,
    cloudLabDirection,
    cloudLabToThree,
    cloudLightingRigs,
    cloudNoiseTile,
    cloudSkyTexture,
} from '../../plugins/volume/src/clouds/cloudLab'
import {applyCloudMaterial, CLOUD_OPACITY_C} from '../../plugins/volume/src/clouds/generateCloud'

const hash = (b: ArrayBufferView) => createHash('sha256').update(Buffer.from(b.buffer, b.byteOffset, b.byteLength)).digest('hex').slice(0, 16)

// Cloud Lab's own output (lovisdotio/cloud-lab ca81df1): sha256 (16 hex) of engine/cells.dat, and of buildForm(form, 18)
// from engine/forms.mjs, its data and its lobes, run in Node
const cloudLab = {
    cells: '1f62e8a3113dd96e',
    offset: [0.398161988, 0.603398673, 0.526276016],
    forms: {
        cumulus: ['fcca218d91ffe13d', '54c6c88237f9294f'], cumulonimbus: ['3e9f1d95e66dab42', 'c175c591147ece94'],
        cirrus: ['e7b64dfbb8b7cc3a', '821af07e67c1b2f0'], lenticular: ['671206b0d0fd0e67', '212a7eabf80cdb36'],
        mammatus: ['4bfc393dc7896c12', 'd4c2dd691fa0a977'], stratocumulus: ['831eecac1f331bcd', '8fa899112711a602'],
        supercell: ['ea69001140f96b2c', 'f8fd3bfc59553835'], sea: ['b1f50bdf8e4cfc2b', '87b09bae90f145d3'],
    } as Record<CloudFormName, [string, string]>,
}

describe('Cloud Lab port (C2)', () => {
    test('the noise tile is byte for byte Cloud Lab\'s cells.dat', () => {
        expect(hash(cloudNoiseTile())).toBe(cloudLab.cells)
    })

    test('the scaffold of each form for a seed is byte for byte Cloud Lab\'s', () => {
        for (const form of Object.keys(cloudLab.forms) as CloudFormName[]) {
            const s = buildCloudScaffold(form, 18)
            expect([hash(s.data), hash(s.lobes)], form).toEqual(cloudLab.forms[form])
            s.offset.forEach((v, i) => expect(v).toBeCloseTo(cloudLab.offset[i], 8))
        }
    })

    test('Cloud Lab is left handed: its z is three.js -z', () => {
        expect(cloudLabToThree([1, 2, 3])).toEqual([1, 2, -3])
        // bearing 0, level: Cloud Lab's +z, away from the viewer, is three.js -z; bearing 90: +x in both
        const d0 = cloudLabDirection(0, 0), d90 = cloudLabDirection(Math.PI / 2, 0)
        expect(d0[2]).toBeCloseTo(-1, 9)
        expect(d90[0]).toBeCloseTo(1, 9)
        expect(cloudLabDirection(0, Math.PI / 2)[1]).toBeCloseTo(1, 9)
    })

    test('the cloud material gives Cloud Lab\'s extinction per km', () => {
        for (const form of ['cumulus', 'cirrus'] as CloudFormName[]) {
            const m = applyCloudMaterial(new VolumeMaterial(), form, 1.5)
            expect(m.lightModel).toBe('cloud')
            expect(m.shading).toBe('volume')
            expect(m.opacityUnitDistance).toBe(1)
            // inside (field 0.5 km: value 1), the density is 1: extinction * 1.5 per km
            const alpha = m.transferFunction.opacityPoints[m.transferFunction.opacityPoints.length - 1][1]
            expect(-m.density * Math.log(1 - alpha)).toBeCloseTo(cloudForms[form].extinction * 1.5, 6)
            // clear air (field below -0.018 km) has no opacity
            const clear = m.transferFunction.opacityPoints.filter(([v]) => v < 0.5 - 0.018)
            expect(clear.every(([, a]) => a === 0)).toBe(true)
            expect(CLOUD_OPACITY_C).toBeGreaterThan(0)
            m.dispose()
        }
    })

    test('the sky of a rig is brightest toward its sun', () => {
        const rig = cloudLightingRigs.gold
        const t = cloudSkyTexture(rig, 64)
        expect([t.image.width, t.image.height]).toEqual([64, 32])
        const data = t.image.data as Uint16Array
        const sun = cloudLabDirection(rig.bearing * Math.PI / 180, rig.elevation * Math.PI / 180)
        // the texel of the sun, as three.js reads an equirectangular map
        const u = Math.atan2(sun[2], sun[0]) / (2 * Math.PI) + 0.5, v = Math.asin(sun[1]) / Math.PI + 0.5
        const at = (x: number, y: number) => data[(y * 64 + x) * 4] // red, half float bits: larger is brighter
        const sx = Math.min(63, Math.floor(u * 64)), sy = Math.min(31, Math.floor(v * 32))
        const opposite = (sx + 32) % 64
        expect(at(sx, sy)).toBeGreaterThan(at(opposite, sy))
        t.dispose()
    })
})

describe('the cloud light (C2)', () => {
    test('a large field gets a capped cache, a small one its scale', () => {
        expect(lightCacheSize([64, 64, 64], 0.5)).toEqual([32, 32, 32])
        const big = lightCacheSize([384, 96, 384], 1)
        expect(big[0] * big[1] * big[2]).toBeLessThanOrEqual(LIGHT_CACHE_MAX_VOXELS * 1.02)
        expect(big[0] / big[1]).toBeCloseTo(4, 1)
    })

    test('the cache steps one voxel along the sun, with its length in opacity units', () => {
        const lc = new LightCache()
        lc.setParams({
            classify: {}, defines: {}, key: 'k', mode: 'transfer', iso: 0.5, density: 1, unitScale: [2, 2, 2],
            lightDirection: new Vector3(0, 1, 0), upDirection: new Vector3(0, 1, 0), sideDirection: new Vector3(1, 0, 0),
            sourceSize: [32, 16, 32], scale: 0.5,
        })
        const passes = (lc as any)._createPasses({extensions: {has: () => true}} as any)
        expect(lc.size).toEqual([16, 8, 16])
        expect(passes.length).toBe(2)
        // straight up: one cache voxel is 1/8 of the texture, 2 source texels of 2 opacity units each
        const sun = (lc as any)._backSun
        expect(sun.step.toArray()).toEqual([0, 1 / 8, 0])
        expect(sun.units).toBeCloseTo(4, 9)
        lc.dispose()
    })

    test('lightModel cloud swaps the light volume and occlusion for the cache', () => {
        const m = new VolumeMaterial()
        m.shading = 'volume'
        m.shadows = true
        m.ambientOcclusion = true
        m.multipleScattering = 0.5
        const on = (k: string) => !!m.defines[k]
        expect([on('VOL_SHADOWS'), on('VOL_AO'), on('VOL_MULTIPLE_SCATTERING'), on('VOL_CLOUD_LIGHT')]).toEqual([true, true, true, false])
        m.lightModel = 'cloud'
        expect([on('VOL_SHADOWS'), on('VOL_AO'), on('VOL_MULTIPLE_SCATTERING'), on('VOL_CLOUD_LIGHT')]).toEqual([false, false, false, true])
        expect(m._derived._usesShadows()).toBe(false)
        expect(m._derived._usesAO()).toBe(false)
        m.cloudDebug = 'sky'
        expect(m.defines.VOL_CLOUD_DEBUG).toBe(2)
        // surface shading has no inside to light: the standard model
        m.shading = 'surface'
        expect(on('VOL_CLOUD_LIGHT')).toBe(false)
        expect(m.defines.VOL_CLOUD_DEBUG).toBeUndefined()
        m.dispose()
    })

    test('the march gets the height in the box along world up, also for a turned volume', () => {
        const o = new VolumeObject(new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], spacing: [3, 1, 2], units: 'm'}), {unitScale: 1})
        const h = new Vector4()
        o.material._derived._heightInBox(o, h)
        // not turned: the height is the y texture coordinate
        expect(h.toArray().map(x => +x.toFixed(9) + 0)).toEqual([0, 1, 0, 0])
        // turned a quarter about x: the object's +z points down, so the height is 1 - z
        o.rotation.set(Math.PI / 2, 0, 0)
        o.updateMatrixWorld(true)
        o.material._derived._heightInBox(o, h)
        expect(h.toArray().map(x => +x.toFixed(9) + 0)).toEqual([0, 0, -1, 1])
        o.dispose()
    })

    test('world up in the texture of a turned, scaled, slanted volume', () => {
        const o = new VolumeObject(new VolumeData({data: new Uint8Array(8), size: [2, 2, 2], spacing: [1, 1, 1], units: 'm'}), {unitScale: 1})
        o.rotation.set(0, 0, Math.PI / 2) // its +x points up
        o.scale.set(2, 1, 1)
        o.updateMatrixWorld(true)
        const box = new Vector3(4, 2, 2)
        const up = worldDirectionInTexture(new Vector3(0, 1, 0), o as any, box)
        // up is +x of the object, half as long per unit for its scale 2, over a box 4 wide
        expect(up.toArray().map(x => +x.toFixed(9))).toEqual([0.125, 0, 0])
        // a shear of the box is undone
        const shear = new Matrix3().set(1, 0.5, 0, 0, 1, 0, 0, 0, 1)
        const slanted = worldDirectionInTexture(new Vector3(0, 1, 0), o as any, box, shear)
        expect(new Vector3(...slanted.toArray()).multiply(box).applyMatrix3(shear).toArray().map(x => +x.toFixed(9))).toEqual([0.5, 0, 0])
        o.dispose()
    })
})
