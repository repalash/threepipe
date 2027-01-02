// The renderer of the walk-in studios with a film of one curve: light c becomes (c / (knee + c)) ^ gamma. The room is drawn as light, the product
// goes into that picture, and the film comes last. Mirrors and screens in the room show a picture on film, as in the set kit they are from.
import * as T from 'threepipe'
import {gltfLoader} from '../loaders.js'
import {lampUniforms, shared} from './shared.js'

const mipmapped = {generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter}
export async function create(gl, config, samples = 4) {
    const scene = new T.Scene(),
        u = {},
        U = (k, value) => (u[k] = {value}),
        lit = lampUniforms(gl, U, config.tint),
        [knee, gamma] = config.film,
        subject = new T.Group()
    U('L', new T.Vector3(0, 1, 0))
    const room = await config.build({scene, U, u, files: config.files, loader: gltfLoader(gl)})
    subject.name = 'Subject'
    scene.add(subject)
    const main = new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType, samples, ...mipmapped}),
        draft = new T.WebGLRenderTarget(1, 1, {type: T.HalfFloatType})
    const film = new T.ShaderMaterial({
        uniforms: {light: {value: null}, exposure: {value: 1}, knee: {value: new T.Vector3().setScalar(knee)}, gamma: {value: new T.Vector3().setScalar(gamma)}},
        depthTest: false,
        depthWrite: false,
        vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `varying vec2 v;uniform sampler2D light;uniform float exposure;uniform vec3 knee,gamma;
            void main(){vec3 c=max(textureLod(light,v,0.).rgb*exposure,0.);gl_FragColor=vec4(pow(c/(knee+c),gamma),1.);}`,
    })
    const sheet = new T.FullScreenQuad(film)
    function put(light, exposure, rt) {
        film.uniforms.light.value = light
        film.uniforms.exposure.value = exposure
        gl.setRenderTarget(rt)
        sheet.render(gl)
    }
    /** What a mirror or a screen of the room shows: the room and the product, on film */
    function shoot(camera, rt) {
        if (draft.width !== rt.width || draft.height !== rt.height) draft.setSize(rt.width, rt.height)
        gl.setRenderTarget(draft)
        gl.clear()
        gl.render(scene, camera)
        aim.draw?.(camera, draft)
        put(draft.texture, config.exposure ?? 1, rt)
    }
    const {aim, aimProduct, lampShadows, surroundings, ownShadow} = shared(gl, scene, u, lit, {
        subject,
        open: o => room.open?.(o),
        own: o => !!room.lamp?.includes(o),
        reflect: (camera, around) => room.reflect?.(camera, shoot, around),
    })
    function refresh() {
        const shown = subject.visible
        subject.visible = false // the product draws itself into the pictures
        room.refresh?.(gl, shoot, aim)
        if (room.sun) ownShadow(u.L.value)
        subject.visible = shown
    }
    return {
        ...{aim, aimProduct, lampShadows, surroundings, scene, u, subject},
        plinth: room.plinth || [],
        gear: room.gear,
        camera: room.camera,
        refresh,
        productShadow: refresh,
        sunSeen: length => room.sunSeen?.(gl, aim.center, length) ?? 1,
        expose(camera, w, h, turn = 0, aside = []) {
            const n = turn ? 0 : samples
            if (main.samples !== n) {
                main.samples = n
                main.dispose()
            }
            if (w !== main.width || h !== main.height) main.setSize(w, h)
            u.seed.value.set((turn * 37.3) % 101, (turn * 61.7) % 97)
            room.reflect?.(camera, shoot, false)
            for (const o of aside) o.visible = false
            gl.setRenderTarget(main)
            gl.clear()
            gl.render(scene, camera)
            for (const o of aside) o.visible = true
            aim.draw?.(camera, main)
            return main
        },
        develop(camera, exposure, light = main.texture) {
            put(light, (config.exposure ?? 1) * exposure, null)
        },
    }
}
