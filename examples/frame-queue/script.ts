import {
    _testFinish,
    _testStart,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PlaneGeometry,
    ShaderMaterial,
    SphereGeometry,
    ThreeViewer,
    Vector3,
} from 'threepipe'

// WebGL calls only write commands to a queue. When a frame takes the GPU longer than the page needs to send it, frames
// pile up, and what changes in the scene shows only after all of them. renderManager.maxQueuedFrames (also an option of
// the viewer) lets the next frame wait while the GPU has that many to do. The same frames are drawn, only not in advance.

const LIMITS: [string, number][] = [['Browser decides', Infinity], ['3', 3], ['2', 2], ['1', 1]]
const LOADS: [string, number][] = [['As it is', 0], ['30 ms', 30], ['90 ms', 90]]
const wait = async(ms: number) => new Promise(r => setTimeout(r, ms))
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

async function init() {

    const viewer = new ThreeViewer({
        canvas: byId<HTMLCanvasElement>('mcanvas'),
        msaa: true,
        maxQueuedFrames: Infinity,
        plugins: [new LoadingScreenPlugin({preset: 'Blue'})],
    })
    const {renderManager, scene} = viewer
    const gl = renderManager.webglRenderer.getContext() as WebGL2RenderingContext
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    const camera = scene.mainCamera
    camera.controlsMode = ''
    camera.position.set(0, 0, 5)
    camera.target.set(0, 0, 0)
    camera.setDirty()

    // a wall whose picture is simple, but takes as long as we want
    const wall = new Mesh(new PlaneGeometry(16, 9), new ShaderMaterial({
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
    wall.position.z = -2
    scene.addObject(wall as any)
    const ball = scene.addObject(new Mesh(new SphereGeometry(0.3, 48, 32), new PhysicalMaterial({color: 0xff6a3d, roughness: 0.25})))

    // the ball goes where the pointer is, in each frame
    const pointer = new Vector3(0.35, 0.1, 0)
    window.addEventListener('pointermove', e => pointer.set(e.clientX / window.innerWidth * 2 - 1, 1 - e.clientY / window.innerHeight * 2, 0))
    let busy = false
    viewer.addEventListener('preFrame', () => {
        const height = Math.tan((camera.fov ?? 25) * Math.PI / 360) * camera.position.z
        const x = pointer.x * height * camera.aspect, y = pointer.y * height
        if (busy || Math.hypot(x - ball.position.x, y - ball.position.y) > 1e-4) {
            ball.position.set(x, y, 0)
            ball.setDirty?.()
        }
    })

    // from a change to the moment when the GPU has finished the first frame with it
    let changed = 0, frames = 0
    const delays: number[] = [], open: [WebGLSync, number][] = []
    viewer.addEventListener('postRender', () => {
        frames++
        if (!changed) return
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        if (fence) open.push([fence, changed])
        changed = 0
    })
    const watch = () => {
        while (open.length && gl.getSyncParameter(open[0][0], gl.SYNC_STATUS) === gl.SIGNALED) {
            const [fence, since] = open.shift()!
            delays.push(performance.now() - since)
            gl.deleteSync(fence)
        }
        if (busy) setTimeout(watch, 2)
    }
    const pixel = new Uint8Array(4)
    /** Waits until the GPU has done all */
    const empty = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)

    /** Draws all the time for some seconds, with a change now and then */
    async function measure(ms: number) {
        empty()
        busy = true
        watch()
        await wait(ms / 2) // until the queue is as long as it gets
        delays.length = frames = 0
        const start = performance.now()
        while (performance.now() - start < ms) {
            if (!changed && !open.length) changed = performance.now()
            await wait(60)
        }
        const seconds = (performance.now() - start) / 1000, all = delays.sort((a, b) => a - b)
        busy = false
        return {fps: frames / seconds, delay: all.length ? all[all.length >> 1] : NaN}
    }

    /** Makes a frame take about so many ms on this GPU */
    async function setLoad(target: number) {
        const work = (wall.material as ShaderMaterial).uniforms.work
        const cost = () => {
            empty()
            const start = performance.now()
            for (let i = 0; i < 3; i++) {
                renderManager.reset()
                renderManager.render(scene, true)
            }
            empty()
            return (performance.now() - start) / 3
        }
        work.value = 1
        if (target) {
            work.value = 50
            for (let i = 0; i < 8; i++) {
                const ms = cost()
                if (Math.abs(ms / target - 1) < 0.15 || ms < 0.02) break
                work.value = Math.round(Math.min(2e5, work.value * Math.min(4, target / ms)))
                await wait(20)
            }
        }
        viewer.setDirty()
    }

    const buttons = (row: string, options: [string, number][], value: number, pick: (v: number) => unknown) => {
        const all = options.map(([label, v]) => {
            const button = document.createElement('button')
            button.textContent = label
            button.onclick = async() => {
                show(v)
                await pick(v)
            }
            byId(row).append(button)
            return button
        })
        const show = (v: number) => all.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][1] === v)))
        show(value)
        return {show, all}
    }
    const load = buttons('queue-load', LOADS, 0, setLoad)
    const limit = buttons('queue-limit', LIMITS, Infinity, v => { renderManager.maxQueuedFrames = v })

    const now = byId('queue-now'), compare = byId<HTMLButtonElement>('queue-compare'), results = byId<HTMLTableElement>('queue-results')
    compare.onclick = async() => {
        const before = renderManager.maxQueuedFrames, all = [compare, ...load.all, ...limit.all]
        all.forEach(b => { b.disabled = true })
        results.innerHTML = '<tr><th>Limit</th><th>frames a second</th><th>a change shows after</th></tr>'
        // twice, and the better one of both: other work on the device only makes it slower
        const rows = LIMITS.map(([label, v]) => ({label, v, fps: 0, delay: Infinity, row: results.insertRow()}))
        for (const round of [1, 2]) {
            for (const r of rows) {
                now.textContent = `Measuring ${round} of 2: ${r.label}`
                limit.show(renderManager.maxQueuedFrames = r.v)
                const {fps, delay} = await measure(2000)
                r.fps = Math.max(r.fps, fps)
                r.delay = Math.min(r.delay, delay || Infinity)
                r.row.innerHTML = `<td>${r.label}</td><td>${r.fps.toFixed(0)}</td><td>${r.delay.toFixed(0)} ms</td>`
            }
        }
        empty()
        limit.show(renderManager.maxQueuedFrames = before)
        now.textContent = 'Measured on this device.'
        all.forEach(b => { b.disabled = false })
    }
}

_testStart()
init().finally(_testFinish)
