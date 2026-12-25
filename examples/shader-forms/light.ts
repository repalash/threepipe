import * as T from 'threepipe'
import {getFile} from './studio.js'

const lights = {
    studio: {gain: 0.85, sky: 0x26282f, pool: 0x858897, lightAngle: 0},
    daylight: {gain: 0.85, sky: 0x8e9aab, pool: 0xe7ebef, lightAngle: 2.7},
    sunset: {gain: 0.79, sky: 0x463838, pool: 0xbb8972, lightAngle: -1.15},
}

// The studio uses a real photographic environment plus broad strip reflections.
// Positions are in camera-facing world space. Each card has a soft outer edge.
const cards: [number, number, number, number, number, number, number[]][] = [
    [-3.8, -1.5, -1.4, 1.06, 3.9, 4.1, [0.65, 0.72, 1]],
    [3, -1.45, 0.45, 1.7, 2.2, 1.5, [0.65, 0.78, 1]],
    [-3.6, 3.8, 2.2, 3.9, 4.9, 6.8, [1, 0.975, 0.93]],
    [2.95, 1.6, 2.5, 1.5, 3.75, 5.5, [0.96, 0.98, 1]],
    [2.4, 2.1, -3, 0.52, 5, 12.4, [0.7, 0.81, 1]],
    [-3, 0.8, -3, 0.85, 3.2, 6.9, [0.82, 0.9, 1]],
    [0.4, 5, -0.8, 4.5, 1.3, 3.1, [1, 0.99, 0.97]],
]
function prepare(data: Float32Array, width: number, height: number, id: string) {
    const studio = id === 'studio'
    const panels = cards.map(([x, y, z, w, h, energy, color]) => {
        const axis = new T.Vector3(x, y, z)
        const size = axis.length()
        axis.normalize()
        const right = new T.Vector3(0, 1, 0).cross(axis).normalize()
        const up = axis.clone().cross(right)
        return {axis, right, up, energy, color, hw: w / (size * 2), hh: h / (size * 2)}
    })
    const d = new T.Vector3()
    for (let row = 0; row < height; row++) {
        const lat = Math.PI * ((row + 0.5) / height - 0.5)
        for (let col = 0; col < width; col++) {
            const lon = Math.PI * 2 * ((col + 0.5) / width - 0.5)
            d.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon))
            const p = (row * width + col) * 4
            for (let c = 0; c < 3; c++) {
                const value = Math.max(0, data[p + c])
                if (studio) data[p + c] = Math.min(value, 9) * 0.52 + 0.029 + Math.max(0, -d.y) * 0.134
                else if (id === 'sunset') data[p + c] = Math.min(90, value) * [1.35, 0.88, 0.64][c]
                else data[p + c] = Math.min(value, 35) * [0.9, 0.96, 1.05][c]
            }
            if (!studio) continue
            for (const panel of panels) {
                const dist = panel.axis.dot(d)
                if (dist < 0.6) continue
                const x = Math.abs(panel.right.dot(d)) / (dist * panel.hw)
                const y = Math.abs(panel.up.dot(d)) / (dist * panel.hh)
                if (x > 1.06 || y > 1.06) continue
                const edge = 1 - T.MathUtils.smoothstep(Math.max(x, y), 0.94, 1.05)
                const value = edge * panel.energy * (1 - 0.34 * y - 0.16 * x)
                for (let c = 0; c < 3; c++) data[p + c] += panel.color[c] * value
            }
        }
    }
}
export type Environment = keyof typeof lights
export async function loadEnvironments() {
    const entries = await Promise.all(
        Object.keys(lights).map(async (id) => [id, await (await getFile('assets/' + id + '.exr')).arrayBuffer()] as const),
    )
    return Object.fromEntries(entries)
}
export function createLights(scene: T.Scene, renderer: T.WebGLRenderer, encoded: Record<string, ArrayBuffer>) {
    const maps = new Map<Environment, T.WebGLRenderTarget>()
    const pmrem = new T.PMREMGenerator(renderer)
    function mapFor(id: Environment) {
        if (maps.has(id)) return maps.get(id)!

        const image = new T.EXRLoader().setDataType(T.FloatType).parse(encoded[id])
        prepare(image.data as Float32Array, image.width, image.height, id)
        const texture = new T.DataTexture(
            image.data as Float32Array<ArrayBuffer>,
            image.width,
            image.height,
            T.RGBAFormat,
            T.FloatType,
        )
        texture.mapping = T.EquirectangularReflectionMapping
        texture.minFilter = texture.magFilter = T.LinearFilter
        texture.needsUpdate = true
        const result = pmrem.fromEquirectangular(texture)
        texture.dispose()
        maps.set(id, result)
        return result
    }
    return function update(id: Environment, rotation: number, exposure: number) {
        const settings = lights[id]
        scene.environment = mapFor(id).texture
        scene.environmentIntensity = settings.gain
        scene.environmentRotation.y = settings.lightAngle + rotation
        renderer.toneMappingExposure = 1.04 * Math.pow(2, exposure)
        return settings
    }
}

// The background is an opaque pass so transmission samples the same sweep as the camera.
export function stageSweep(scene: T.Scene) {
    const material = new T.ShaderMaterial({
        uniforms: {
            tint: {value: new T.Color(1, 1, 1)},
            sky: {value: new T.Color()},
            pool: {value: new T.Color()},
            angle: {value: 0},
            aspect: {value: 1},
            center: {value: new T.Vector2(0.5, 0.5)},
        },
        depthWrite: false,
        depthTest: false,
        vertexShader: `varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy, .9999, 1.);}`,
        fragmentShader: `varying vec2 vUv;
      uniform vec3 pool,sky,tint;
      uniform float angle,aspect;uniform vec2 center;
      void main(){
        vec2 p=vec2((vUv.x-center.x)*aspect,vUv.y-center.y+.5);
        vec2 loc=vec2(p.x+.11*cos(angle),p.y-.22);
        float haze=exp(-dot(loc*vec2(.92,1.28),loc*vec2(.92,1.28))*2.9);
        float spill=exp(-dot(loc*vec2(.93,4.),loc*vec2(.93,4.))*1.42);
        float falloff=.48+.52*exp(-dot(p-vec2(0.,.48),p-vec2(0.,.48))*.91);
        vec3 light=mix(sky,pool,.52*haze+.37*spill)*falloff;
        gl_FragColor=vec4(light*tint,1.);
        #include <colorspace_fragment>
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor.rgb+=(grain-.5)/365.;
      }`,
    })
    const screen = new T.Mesh(new T.PlaneGeometry(2, 2), material)
    screen.frustumCulled = false
    screen.renderOrder = -1000
    scene.add(screen)
    return screen
}
