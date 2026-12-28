import {
    _testFinish, _testStart, DataTexture, Mesh, NeuralNetwork, NeuralShader,
    ObjectShaderMaterial, PlaneGeometry, SphereGeometry, ThreeViewer, Vector3, Vector3Tuple,
} from 'threepipe'

interface Bake {
    size: number
    balls: [number, number, number, number][]
    colors: Vector3Tuple[]
    sun: Vector3Tuple
    angles: number[]
    mae: number[]
    network: NeuralNetwork
}

const info = document.querySelector('output')!
const slider = document.querySelector('input')!
const buttons = Array.from(document.querySelectorAll('nav button'))

async function init() {
    const base = new URLSearchParams(location.search).has('local') ? './bake/' : 'https://files.threepipe.org/a/600fbc850291da20/'
    const [model, maps] = await Promise.all(['model.json', 'maps.bin'].map(async file => {
        const response = await fetch(base + file)
        if (!response.ok) throw new Error(`Cannot load ${file} (${response.status})`)
        return response
    }))
    const {size, balls, colors, sun, angles, mae, network}: Bake = await model.json()
    const data = await maps.arrayBuffer()
    const bytes = size * size * colors.length * 4
    if (data.byteLength !== bytes * (2 + angles.length)) throw new Error('Unexpected lightmap size')
    const [featuresA, featuresB, ...references] = Array.from({length: 2 + angles.length}, (_, i) => {
        const tex = new DataTexture(new Uint8Array(data, i * bytes, bytes), size, size * colors.length)
        tex.needsUpdate = true
        return tex
    })
    const viewer = new ThreeViewer({
        canvas: document.querySelector('canvas')!, tonemap: false, rgbm: false, msaa: true,
        backgroundColor: '#eeeae3', camera: {position: [3.7, 3.7, 8.5], target: [0, 1.21, 0]},
    })
    const camera = viewer.scene.mainCamera
    const fit = () => {
        camera.fov = Math.max(32, Math.min(78, 43 / camera.aspect))
        camera.setDirty()
    }
    fit()
    viewer.renderManager.addEventListener('resize', fit)

    const decoder = new NeuralShader(network)
    // Run the decoder at the same samples used in training. Interpolate lighting
    // across each triangle, since neighboring codes can decode very differently.
    const vertexShader = `
        uniform sampler2D codesA, codesB, referenceMap;
        uniform float t, chart;
        varying vec3 worldNormal;
        varying vec4 decoded, reference;
        ${decoder.compile({name: 'decodeLight'})}

        void main() {
            ivec2 cell = ivec2(round(clamp(uv, 0.0, 1.0) * ${size - 1}.0));
            cell.y += int(chart) * ${size};
            vec4 x[3], y[1];
            x[0] = texelFetch(codesA, cell, 0) * 2.0 - 1.0;
            x[1] = texelFetch(codesB, cell, 0) * 2.0 - 1.0;
            x[2] = vec4(t, t*t, sin(t*3.14159265), cos(t*3.14159265));
            decodeLight(x, y);
            decoded = y[0];
            reference = texelFetch(referenceMap, cell, 0);
            worldNormal = mat3(modelMatrix) * normal;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`
    const fragmentShader = `
        uniform vec3 albedo, sunColor;
        uniform float t;
        uniform int mode;
        varying vec3 worldNormal;
        varying vec4 decoded, reference;

        vec3 shade(vec4 light, vec3 sun) {
            return albedo * (light.yzw + sun * light.x);
        }

        void main() {
            vec3 L = normalize(vec3(t * 1.5, 1.0, .65));
            vec3 sun = sunColor * max(dot(normalize(worldNormal), L), 0.0);
            vec3 color = shade(decoded, sun);
            vec3 ref = shade(reference, sun);
            if (mode == 1) color = ref;
            if (mode == 2) color = abs(color - ref) * 10.0;
            gl_FragColor = vec4(color, 1.0);
        }`

    const segments = size - 1
    const plane = (w: number, h: number) => new PlaneGeometry(w, h, segments, segments)
    const parts = [plane(6, 4), plane(6, 3), plane(4, 3),
        ...balls.map(ball => new SphereGeometry(ball[3], segments, segments))]
    const materials = parts.map((geometry, chart) => {
        const material = new ObjectShaderMaterial({
            uniforms: {
                codesA: {value: featuresA}, codesB: {value: featuresB}, referenceMap: {value: references[0]},
                chart: {value: chart}, albedo: {value: new Vector3(...colors[chart])},
                sunColor: {value: new Vector3(...sun)}, t: {value: 0}, mode: {value: 0},
            },
            vertexShader,
            fragmentShader,
        })
        const mesh = new Mesh(geometry, material)
        if (chart === 0) mesh.rotation.x = -Math.PI / 2
        else if (chart === 1) mesh.position.set(0, 1.5, -2)
        else if (chart === 2) {
            mesh.rotation.y = Math.PI / 2
            mesh.position.set(-3, 1.5, 0)
        } else mesh.position.fromArray(balls[chart - 3])
        viewer.scene.addObject(mesh)
        return material
    })

    let mode = 0
    let t = angles[2]
    const nearest = () => angles.reduce((best, value, i) => Math.abs(value - t) < Math.abs(angles[best] - t) ? i : best, 0)
    function update() {
        const index = nearest()
        if (mode) t = angles[index]
        for (const mat of materials) {
            mat.uniforms.t.value = t
            mat.uniforms.mode.value = mode
            mat.uniforms.referenceMap.value = references[index]
        }
        slider.min = mode ? '0' : '-1'
        slider.max = mode ? String(angles.length - 1) : '1'
        slider.step = mode ? '1' : '0.00025'
        slider.value = String(mode ? index : t)
        const angle = Math.round(Math.atan2(1.5 * t, .65) * 180 / Math.PI)
        document.getElementById('angle')!.textContent = angle + '°'
        info.textContent = mode || t === angles[index] ?
            `Test light ${index + 1} of 3 · Atlas RGB MAE ${mae[index].toFixed(4)}` :
            'Drag to orbit · Reference snaps to the nearest test light'
        viewer.setDirty()
    }
    buttons.forEach((button, i) => button.addEventListener('click', () => {
        mode = i
        buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(mode === j)))
        update()
    }))
    slider.oninput = () => {
        t = mode ? angles[slider.valueAsNumber] : slider.valueAsNumber
        update()
    }
    update()
}

_testStart()
init().catch(error => {
    info.textContent = error.message
    throw error
}).finally(_testFinish)
