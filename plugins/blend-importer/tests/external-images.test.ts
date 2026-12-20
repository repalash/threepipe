/**
 * External (not packed) images through BlendLoader's setTextureLoader, in Node: no DOM.
 *
 * `external-images-5.3.blend` (Blender 5.3, `bpy`): a cube with one material, a Principled BSDF of base colour
 * (0.2, 0.4, 0.6) and metallic 0.25, fed by two Image Texture nodes of files that aren't there: `//tex/base.png`
 * into Base Color and `//tex/metal.exr` (Extension: Extend) into Metallic.
 */
import {describe, expect, it} from 'vitest'
import {readFileSync} from 'node:fs'
import * as THREE from 'three'
import {fixturePath} from './fixtures'
import {BlendLoader} from '../src/threejs'

const FILE = fixturePath('external-images-5.3.blend')

async function load(textures: (url: string, info: {path: string, srgb: boolean}) => any) {
    const bytes = readFileSync(FILE!)
    const loader = new BlendLoader().setTextureLoader(textures)
    const {scene} = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, 'https://example.com/files/')
    let material: any
    scene.traverse((o: any) => { if (o.isMesh) material = o.material })
    return material
}

describe.skipIf(!FILE)('external images', () => {
    it('keep the class of an asynchronously loaded texture', async() => {
        const urls: string[] = []
        const material = await load(async(url) => {
            urls.push(url)
            return url.endsWith('.exr') ? new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType) : null
        })
        expect(urls.sort()).toEqual(['https://example.com/files/tex/base.png', 'https://example.com/files/tex/metal.exr'])
        expect(material.metalnessMap.isDataTexture).toBe(true)
        expect(material.metalnessMap.type).toBe(THREE.FloatType)
        expect(material.metalness).toBe(1)
        expect(material.metalnessMap.wrapS).toBe(THREE.ClampToEdgeWrapping) // Extension: Extend
    })

    it('build the material without an image that failed, as its factors', async() => {
        const material = await load(async() => null)
        expect(material.map).toBeNull()
        expect(material.metalnessMap).toBeNull()
        expect([material.color.r, material.color.g, material.color.b].map(x => +x.toFixed(4))).toEqual([0.2, 0.4, 0.6])
        expect(material.metalness).toBeCloseTo(0.25)
    })

    it('treat a rejected load as failed', async() => {
        const material = await load(() => Promise.reject(new Error('nope')))
        expect(material.map).toBeNull()
        expect(material.color.r).toBeCloseTo(0.2)
    })

    it('give colour maps the sRGB colour space, on a clone', async() => {
        const tex = new THREE.Texture({width: 1, height: 1} as any)
        const material = await load(async(url) => url.endsWith('.png') ? tex : null)
        expect(material.map).not.toBe(tex)
        expect(material.map.colorSpace).toBe(THREE.SRGBColorSpace)
        expect(tex.colorSpace).toBe(THREE.NoColorSpace)
        expect(material.color.r).toBe(1)
    })

    it('keep a texture given synchronously when another of the material loads asynchronously', async() => {
        const base = new THREE.Texture({width: 1, height: 1} as any)
        let calls = 0
        const material = await load((url) => {
            if (url.endsWith('.png')) { calls++; return base } // three-style, filling in later
            return Promise.resolve(new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType))
        })
        expect(material.map).toBe(base) // as given, not a clone that wouldn't get the image
        expect(material.map.colorSpace).toBe(THREE.SRGBColorSpace)
        expect(material.metalnessMap.isDataTexture).toBe(true)
        expect(calls).toBe(2) // asked again for the rebuilt material, as for each use
    })
})
