import {
    _testFinish,
    _testStart,
    AdaptiveResolutionPlugin,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PlaneGeometry,
    ProgressivePlugin,
    ShaderMaterial,
    SSAAPlugin,
    ThreeViewer,
    TorusKnotGeometry,
} from 'threepipe'

// A slow GPU draws fewer pixels while something moves, and all of them when it stands still. The plugin goes by the time
// between the frames that are drawn, so the same page runs on a phone, an old laptop and a fast desktop.

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

async function init() {
    const viewer = new ThreeViewer({
        canvas: byId<HTMLCanvasElement>('mcanvas'),
        renderScale: 'auto',
        msaa: true,
        maxQueuedFrames: 2, // else the browser takes in frames faster than the GPU draws them
        plugins: [LoadingScreenPlugin, new ProgressivePlugin(32), SSAAPlugin, AdaptiveResolutionPlugin],
    })
    const {renderManager, scene} = viewer, adaptive = viewer.getPlugin(AdaptiveResolutionPlugin)!
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    const camera = scene.mainCamera
    camera.position.set(0, 0.6, 6)
    camera.target.set(0, 0, 0)
    camera.setDirty()

    const knot = scene.addObject(new Mesh(new TorusKnotGeometry(0.8, 0.26, 200, 32), new PhysicalMaterial({color: 0xff6a3d, roughness: 0.25})))
    // a wall whose picture is simple, but each pixel takes as long as we want
    const wall = new Mesh(new PlaneGeometry(40, 24), new ShaderMaterial({
        uniforms: {work: {value: 1}},
        vertexShader: 'varying vec2 p; void main() { p = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `
            uniform int work; varying vec2 p;
            void main() {
                float s = 0.; vec2 z = p;
                for (int i = 0; i < work; i++) { z = vec2(sin(z.y * 3. + s), cos(z.x * 3. - s)); s += z.x * z.y * 0.01; }
                gl_FragColor = vec4(mix(vec3(0.02, 0.025, 0.04), vec3(0.09, 0.11, 0.17), p.y) + 1e-6 * s, 1.);
            }`,
    }))
    wall.position.z = -4
    scene.addObject(wall as any)

    const work = byId<HTMLInputElement>('ar-work'), turn = byId<HTMLInputElement>('ar-turn'), adapt = byId<HTMLInputElement>('ar-adapt')
    work.oninput = () => {
        (wall.material as ShaderMaterial).uniforms.work.value = Math.round(1.12 ** +work.value)
        viewer.setDirty()
    }
    adapt.onchange = () => { adaptive.enabled = adapt.checked }
    viewer.addEventListener('preFrame', () => {
        if (!turn.checked) return
        knot.rotation.y += 0.02
        knot.setDirty?.()
    })

    // what the panel shows, twice a second
    let frames = 0, moved = 0, since = performance.now()
    viewer.addEventListener('postRender', () => {
        frames++
        if (renderManager.frameCount <= 1) moved++
    })
    const share = (scale: number) => Math.round(100 * scale) + ' %'
    const show = () => {
        const now = performance.now()
        byId('ar-fps').textContent = moved > 1 ? (1000 * frames / (now - since)).toFixed(0) : 'still'
        byId('ar-now').textContent = `${viewer.canvas.width} x ${viewer.canvas.height}`
        byId('ar-scale').textContent = share(adaptive.scale)
        frames = moved = 0
        since = now
    }
    show()
    setInterval(show, 500)
}

_testStart()
init().finally(_testFinish)
