/**
 * The weathering's shader (generators/src/lib/grammar/weather.ts) compiles: the extension is applied in Node to three's
 * physical material's sources as threepipe's MaterialExtender applies one (the pars snippets before `void main()`,
 * then the shaderExtender), and Chromium (headless, its software GL: a compile, nothing rendered) builds a mesh and an
 * InstancedMesh with it through three's WebGLRenderer, with colour, normal, roughness and AO maps (their chunks'
 * paths): no shader error.
 */
import {afterAll, beforeAll, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium, type Browser} from 'playwright'
import {ShaderLib} from 'three'
import {weatherExtension} from '../../../generators/src/lib/grammar/index.js'

let browser: Browser
const root = join(import.meta.dirname, '../../..')

beforeAll(async() => {
    browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']})
}, 60_000)
afterAll(async() => browser?.close())

/** The shaders of three's physical material with the extension, as threepipe applies one (MaterialExtender) */
function extended() {
    const tp = {Color: class {
        r = 0; g = 0; b = 0
        setStyle() {
            return this
        }
    }, SRGBColorSpace: 'srgb'} as any
    const ext = weatherExtension(tp, {grime: 0.6, damp: 0.5, soot: 0.8, edges: 0.6, vary: 0.3})
    const shader = {vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {}} as any
    shader.fragmentShader = shader.fragmentShader.replace('void main()', '\n' + ext.parsFragmentSnippet + '\nvoid main()')
    shader.vertexShader = shader.vertexShader.replace('void main()', '\n' + ext.parsVertexSnippet + '\nvoid main()')
    ext.shaderExtender!(shader, undefined as any, undefined as any)
    const uniforms = Object.fromEntries(Object.entries(ext.extraUniforms!).map(([k, v]) => [k, (v as any).value]))
    return {vertexShader: shader.vertexShader as string, fragmentShader: shader.fragmentShader as string, uniforms}
}

test('the weathered physical material compiles (three.js chunks, WebGL2): a mesh and an InstancedMesh', async() => {
    const page = await browser.newPage()
    const three = readFileSync(join(root, 'node_modules/three/build/three.module.js'), 'utf8')
    await page.route('http://grammar.test/**', route => {
        const url = route.request().url()
        if (url.endsWith('/three.module.js')) return route.fulfill({contentType: 'text/javascript', body: three})
        return route.fulfill({contentType: 'text/html', body: '<!doctype html><canvas id="c" width="64" height="64"></canvas>'})
    })
    await page.goto('http://grammar.test/index.html')
    // the page's code as text (vitest would rewrite a function's dynamic import)
    const result = await page.evaluate(`(async src => {
        const THREE = await import('http://grammar.test/three.module.js')
        const renderer = new THREE.WebGLRenderer({canvas: document.getElementById('c')})
        const errors = []
        renderer.debug.checkShaderErrors = true
        renderer.debug.onShaderError = (gl, program, vs, fs) => {
            errors.push('vertex: ' + gl.getShaderInfoLog(vs), 'fragment: ' + gl.getShaderInfoLog(fs))
        }
        const tex = () => new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)
        const material = new THREE.MeshPhysicalMaterial({map: tex(), normalMap: tex(), roughnessMap: tex(), aoMap: tex()})
        material.onBeforeCompile = shader => {
            shader.vertexShader = src.vertexShader
            shader.fragmentShader = src.fragmentShader
            for (const [k, v] of Object.entries(src.uniforms)) shader.uniforms[k] = {value: v}
        }
        material.customProgramCacheKey = () => 'grammar-weather-test'
        const geometry = new THREE.BoxGeometry(1, 1, 1)
        geometry.setAttribute('weather', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2))
        const scene = new THREE.Scene()
        scene.add(new THREE.Mesh(geometry, material))
        scene.add(new THREE.InstancedMesh(geometry, material, 3))
        scene.add(new THREE.DirectionalLight())
        const camera = new THREE.PerspectiveCamera()
        camera.position.z = 5
        renderer.render(scene, camera)
        return {errors, programs: renderer.info.programs.length}
    })(${JSON.stringify(extended())})`) as {errors: string[], programs: number}
    await page.close()
    expect(result.errors).toEqual([])
    // the mesh's program and the instanced one's
    expect(result.programs).toBe(2)
}, 60_000)
