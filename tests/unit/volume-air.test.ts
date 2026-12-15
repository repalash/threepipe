import {describe, expect, test} from 'vitest'
import {Data3DTexture, DirectionalLight, ExtendedShaderMaterial, Group, Matrix3, Matrix4, PerspectiveCamera, Scene, Vector3, WebGLRenderTarget} from 'threepipe'
import {VolumeMaterial} from '../../plugins/volume/src/VolumeMaterial'
import {VolumeShaftsPass, VolumeShaftsPlugin} from '../../plugins/volume/src/VolumeShaftsPlugin'
import {cloudLabFilm, CloudLabFilmToneMapping} from '../../plugins/volume/src/clouds/cloudLab'

describe('VolumeMaterial near fade and haze', () => {
    test('their defines are on only in composite mode with a value above 0', () => {
        const m = new VolumeMaterial()
        expect(m.defines.VOL_NEAR_FADE).toBeUndefined()
        expect(m.defines.VOL_HAZE).toBeUndefined()
        m.nearFade = 1.4
        m.haze = 0.005
        expect(m.defines.VOL_NEAR_FADE).toBe(1)
        expect(m.defines.VOL_HAZE).toBe(1)
        m.mode = 'mip'
        expect(m.defines.VOL_NEAR_FADE).toBeUndefined()
        expect(m.defines.VOL_HAZE).toBeUndefined()
        m.mode = 'composite'
        m.haze = 0
        expect(m.defines.VOL_HAZE).toBeUndefined()
        expect(m.defines.VOL_NEAR_FADE).toBe(1)
    })

    test('copy and serialization keep them', () => {
        const a = new VolumeMaterial()
        a.nearFade = 2
        a.haze = 0.01
        a.hazeColor.setRGB(0.2, 0.3, 0.4)
        const b = new VolumeMaterial().copy(a)
        expect([b.nearFade, b.haze, b.hazeColor.toArray()]).toEqual([2, 0.01, [0.2, 0.3, 0.4]])
        const c = new VolumeMaterial().fromJSON(a.toJSON(undefined, true), undefined, true)!
        expect([c.nearFade, c.haze]).toEqual([2, 0.01])
        expect(c.hazeColor.toArray().map(v => +v.toFixed(4))).toEqual([0.2, 0.3, 0.4])
    })
})

describe('VolumeShaftsPlugin', () => {
    test('constructs with Cloud Lab defaults and serializes its settings', () => {
        const p = new VolumeShaftsPlugin()
        expect([p.rays, p.haze, p.beams, p.kmPerUnit, p.maxDistance]).toEqual([1, 1, 1, 1, 23])
        p.rays = 2
        p.beams = 0.5
        p.haze = 0.8
        const q = new VolumeShaftsPlugin()
        q.fromJSON(p.toJSON())
        expect([q.rays, q.beams, q.haze]).toEqual([2, 0.5, 0.8])
    })

    test('the shafts shader declares its input once (ExtendedShaderMaterial adds tDiffuse)', () => {
        const pass = new VolumeShaftsPass()
        // as the pass's material compiles in the browser (in Node the pass may get a plain ShaderMaterial)
        const m = new ExtendedShaderMaterial({fragmentShader: pass.material.fragmentShader, vertexShader: pass.material.vertexShader, uniforms: {tDiffuse: {value: null}}}, ['tDiffuse'])
        const shader: any = {fragmentShader: m.fragmentShader, vertexShader: m.vertexShader, uniforms: m.uniforms, defines: {}}
        m.onBeforeCompile(shader, {} as any)
        expect(shader.fragmentShader.match(/uniform\s+sampler2D\s+tDiffuse\s*;/g)?.length).toBe(1)
        expect(shader.fragmentShader).toContain('tDiffuseTexelToLinear(texture2D(tDiffuse, vUv))')
    })

    test('the air marches the volume as drawn: its opacity through volWarp, the shafts read the cache through it too', () => {
        const pass = new VolumeShaftsPass()
        const frag = pass.air.material.fragmentShader
        expect(frag).toContain('volOpacity(volWarp(')
        expect(frag).toContain('textureLod(uCache, volWarp(')
    })

    // a stand-in for a VolumeObject with a cloud light: a box of 10 x 6 x 8 moved and scaled, its light cache made
    function setup(sun: Vector3) {
        const scene = new Scene()
        const object: any = new Group()
        object.position.set(1, 2, 3)
        object.scale.setScalar(2)
        object.isVolumeObject = true
        const lc = {
            texture: new Data3DTexture(),
            params: {classify: {}, defines: {}, key: 'k', mode: 'transfer', iso: 0.5, density: 1, unitScale: [0.5, 0.5, 0.5],
                sourceSize: [20, 12, 16], scale: 0.5, lightDirection: new Vector3(0, 1, 0), upDirection: new Vector3(0, 1, 0), sideDirection: new Vector3(1, 0, 0)},
        }
        object.material = {
            _cloudLight: () => true,
            _boxShear: () => new Matrix3(),
            _derived: {_lightCaches: new Map([[object, lc]]), _drawnExtensions: () => [], _boxSize: () => new Vector3(10, 6, 8)},
        }
        scene.add(object)
        const light = new DirectionalLight()
        light.position.copy(sun).multiplyScalar(50)
        light.target.position.set(0, 0, 0)
        scene.add(light, light.target)
        scene.updateMatrixWorld(true)
        const camera = new PerspectiveCamera(50, 2, 0.1, 1000)
        camera.position.set(0, 0, 40)
        camera.lookAt(0, 0, 0)
        camera.updateMatrixWorld()
        const p = new VolumeShaftsPlugin()
        ;(p as any)._pass = new VolumeShaftsPass()
        // no viewer here to find it in: the volume set
        p.volume = object
        const rm: any = {createTarget: () => new WebGLRenderTarget(200, 100), totalFrameCount: 7}
        const ran = (p as any)._beforeRender(scene, camera, rm)
        return {p, pass: (p as any)._pass as VolumeShaftsPass, object, ran}
    }

    test('maps the world to the box texture coordinates, and the sun to a world unit in them', () => {
        const sun = new Vector3(0.3, 0.5, -0.8).normalize()
        const {pass, ran} = setup(sun)
        expect(ran).toBe(true)
        expect(pass.active).toBe(true)
        const u = pass.air.uniforms
        const toTex = u.uToTexture.value as Matrix4
        // the box: centre (1, 2, 3), size 2 * (10, 6, 8)
        const at = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(toTex).toArray().map(v => +v.toFixed(6))
        expect(at(1, 2, 3)).toEqual([0.5, 0.5, 0.5])
        expect(at(1 - 10, 2 - 6, 3 - 8)).toEqual([0, 0, 0])
        expect(at(1 + 10, 2 + 6, 3 + 8)).toEqual([1, 1, 1])
        const st = (u.uSunTex.value as Vector3).toArray().map(v => +v.toFixed(6))
        expect(st).toEqual([sun.x / 20, sun.y / 12, sun.z / 16].map(v => +v.toFixed(6)))
        // a texture vector to opacity units: the source size times its unit scale
        expect((u.uToUnits.value as Matrix3).elements.map(v => +v.toFixed(6))).toEqual([10, 0, 0, 0, 6, 0, 0, 0, 8])
        expect(u.uMaxLength.value).toBe(23)
        expect(u.uFrame.value).toBe(7)
        // Cloud Lab's limit: the distance to the centre and 0.54 of the box's diagonal
        expect(u.uLimit.value).toBeCloseTo(new Vector3(0, 0, 40).distanceTo(new Vector3(1, 2, 3)) + 0.54 * new Vector3(20, 12, 16).length(), 5)
        expect(pass.airTarget).toBeDefined()
        // no near fade on the stand-in material
        expect(u.uNearFade.value).toBe(0)
    })

    test('the air thins the volume next to the camera as the march does (near fade, composite only)', () => {
        const pass = new VolumeShaftsPass()
        expect(pass.air.material.fragmentShader).toContain('a *= smoothstep(0.114 * uNearFade, uNearFade, t)')
        const {p, object} = setup(new Vector3(0, 1, 0))
        object.material.mode = 'composite'
        object.material.nearFade = 1.4
        ;(p as any)._beforeRender(object.parent, Object.assign(new PerspectiveCamera(), {}), {createTarget: () => new WebGLRenderTarget(2, 2)})
        expect((p as any)._pass.air.uniforms.uNearFade.value).toBe(1.4)
        object.material.mode = 'mip'
        ;(p as any)._beforeRender(object.parent, new PerspectiveCamera(), {createTarget: () => new WebGLRenderTarget(2, 2)})
        expect((p as any)._pass.air.uniforms.uNearFade.value).toBe(0)
    })

    test('the beams come from where the sun is on the screen, and not when it is behind the camera', () => {
        const ahead = setup(new Vector3(0.1, 0.2, 1).normalize().negate())
        const b = (ahead.p as any)._beamsUniforms
        expect(b.uBeamsColor.value.r).toBeGreaterThan(0)
        const e = b.uBeamsEmitter.value
        expect(e.x).toBeLessThan(0.5)
        expect(e.y).toBeLessThan(0.5)
        const behind = setup(new Vector3(0.1, 0.2, 1).normalize())
        expect((behind.p as any)._beamsUniforms.uBeamsColor.value.r).toBe(0)
        expect(behind.pass.active).toBe(true)
    })

    test('without a light cache it draws nothing and passes the image on, and stays enabled to try again', () => {
        const {p, object} = setup(new Vector3(0, 1, 0))
        object.material._derived._lightCaches.clear()
        const pass = (p as any)._pass as VolumeShaftsPass
        const ran = (p as any)._beforeRender(object.parent, new PerspectiveCamera(), {createTarget: () => new WebGLRenderTarget(2, 2)})
        expect(ran).toBe(false)
        expect(pass.active).toBe(false)
        expect(pass.enabled).toBe(true)
        pass.render({} as any, null, undefined)
        expect(pass.needsSwap).toBe(false)
    })
})

describe('Cloud Lab film tone curve', () => {
    test('is registered under its id, with a GLSL function of its name', () => {
        expect(CloudLabFilmToneMapping).toBe(1001)
        expect(cloudLabFilm.glsl).toContain('vec3 ' + cloudLabFilm.functionName + '(vec3 x)')
        expect(cloudLabFilm.glsl).toContain('toneMappingExposure')
    })

    test('is Cloud Lab\'s film (engine/trace.glsl), then decoded from sRGB so the screen pass shows Cloud Lab\'s value', () => {
        const g = cloudLabFilm.glsl.replace(/\s+/g, ' ')
        // v = x (1.32 x + .159) / (x (1.32 x + .95) + .224), screen = v^.48
        expect(g).toContain('x * (1.32 * x + 0.159) / (x * (1.32 * x + 0.95) + 0.224)')
        expect(g).toContain('pow(max(v, vec3(0.0)), vec3(0.48))')
        // the sRGB decode, the inverse of the screen pass's encode
        expect(g).toContain('mix(screen / 12.92, pow((screen + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), screen))')
    })
})
