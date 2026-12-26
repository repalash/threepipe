import {createRig} from './rig.js'
import {createEffects, groundShaders, rig} from './effects.js'
import * as THREE from 'threepipe'
import {GLTFLoader, OrbitControls, _testStart, _testFinish} from 'threepipe'
import {createLights, stageSweep, loadEnvironment, type Environment} from './light.js'
import {element as $, getFile, input, root, type Assembly, type Form} from './studio.js'

// The paired finishes use two thumbnails on one swatch.
const swatches: Record<string, string[]> = {
    'Two-tone': ['Cobalt lacquer', 'Brushed silver'],
    'Brush + oxide': ['Brushed silver', 'Dichroic titanium'],
    'Gold + cobalt': ['Gold brush', 'Cobalt brush'],
    'Satin + velvet': ['Garnet satin', 'Oxblood velvet'],
    'Teal + saffron': ['Teal satin', 'Saffron velvet'],
    'Leather + ivory': ['Saddle leather', 'Ivory rubber'],
    'Ice + amber': ['Ice glass', 'Honey resin'],
    'Amber + ice': ['Amber glass', 'Blue resin'],
    'Emerald + rose': ['Emerald glass', 'Rose resin'],
}

async function init() {
    const [models, studioMap] = await Promise.all([
        getFile('models/catalog.json').then((r) => r.json() as Promise<Form[]>),
        loadEnvironment('studio'),
    ])
    const dialog = $('collection') as HTMLDialogElement
    const main = document.querySelector('main')!
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const narrow = matchMedia('(max-width:1010px)')
    const frame = $('frame')
    const stage = $('stage')
    // Render both sides directly with one WebGLRenderer so each half has its own
    // projection and refraction buffer, with one continuous floor and background.
    const renderer = new THREE.WebGLRenderer({
        canvas: $('mcanvas') as HTMLCanvasElement,
        antialias: true,
        preserveDrawingBuffer: true,
    })
    const gl = renderer.getContext()
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const software = debug && /swiftshader|llvmpipe/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))

    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.06
    renderer.setClearColor(0xefeff1)

    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-0.2, 0.2, 0.2, -0.2, 0.001, 6)
    const orbit = new OrbitControls(camera, renderer.domElement)
    orbit.enablePan = false
    orbit.autoRotateSpeed = 1.04
    orbit.enableDamping = !reduced.matches
    orbit.dampingFactor = 0.14
    orbit.maxPolarAngle = Math.PI * 0.94
    orbit.minZoom = 0.5
    orbit.maxZoom = 6
    const env: Partial<Record<Environment, ArrayBuffer>> = {studio: studioMap}
    const setLighting = createLights(scene, renderer, env)
    const sweep = stageSweep(scene)

    let lightName: Environment = 'studio',
        exposure = 0,
        rotation = 0,
        ground = true

    // Orthographic height capture lets the shadow soften as a part is lifted.
    const floorCamera = new THREE.OrthographicCamera(-0.29, 0.29, 0.29, -0.29, 0.001, 0.65)
    floorCamera.position.set(0, -0.003, 0)
    floorCamera.up.set(0, 0, 1)
    floorCamera.lookAt(0, 0, 0)
    const shadowMap = new THREE.WebGLRenderTarget(768, 768, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
    })
    const depth = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: `
varying float height;
void main(){vec4 p=modelMatrix*vec4(position,1.);height=p.y;gl_Position=projectionMatrix*viewMatrix*p;}`,
        fragmentShader: `varying float height; void main(){
gl_FragColor=vec4(exp(-height*125.),exp(-height*33.),exp(-height*6.),1.);}`,
    })
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(0.58, 0.58),
        new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            uniforms: {
                edge: {value: new THREE.Vector3()},
                shadowField: {value: shadowMap.texture},
                direction: {value: new THREE.Vector2(0.042, -0.022)},
            },
            ...groundShaders,
        }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.00015
    scene.add(floor)
    const effects = createEffects(renderer, scene, sweep, floor)
    let ambientGain = 1

    let selected = 0,
        version = 0,
        active: Assembly | null = null,
        compare = false,
        side = 0,
        choices = [0, 1],
        dirty = true,
        shadowDirty = true
    let width = 0,
        height = 0,
        viewScale = 0.23,
        wire = false,
        gridOn = true
    const labels = ['A', 'B']
    const wireMat = new THREE.MeshBasicMaterial({wireframe: true, color: 0x34425a})
    const loader = new GLTFLoader()
    function shadow() {
        sweep.visible = floor.visible = false
        scene.overrideMaterial = depth
        renderer.setRenderTarget(shadowMap)
        renderer.setClearColor(0x000000)
        renderer.render(scene, floorCamera)
        renderer.setRenderTarget(null)
        renderer.setClearColor(0xefeff1)
        scene.overrideMaterial = null
        sweep.visible = true
        floor.visible = ground
        shadowDirty = false
    }

    let exporting = false,
        moving = false,
        settleTimer: ReturnType<typeof setTimeout>,
        zoomTarget: number | null = null
    const studio = createRig(camera, orbit, {
        stop() {
            zoomTarget = null
            orbit.autoRotate = false
            activate($('rotate'), false)
        },
        change() {
            interact()
            dirty = true
        },
        align() {
            input('rotation').value = '0'
            changeLighting()
        },
        frameSize: () => viewScale,
        paint: paintRange,
    })
    const clock = new THREE.Clock()
    // Reuse the registered ThreePipe variant importer. The two viewports can then
    // choose independently from the same set of materials without cloning the model.
    const variantsExtension = studio.viewer.assetManager.gltfExtensions.find((ext) => ext.name === 'KHR_materials_variants')!
    loader.register(variantsExtension.import)
    const bounds2d = {x: 0, y: 0, w: 0, h: 0}
    function render() {
        if (!active || !width || !height) return
        const changed = shadowDirty
        if (shadowDirty) shadow()
        effects.update(orbit.target, changed, ground, !exporting && (moving || orbit.autoRotate), ambientGain)
        const {x, y, w, h} = bounds2d
        const stacked = compare && h > w * 1.06
        const sceneHeight = stacked ? h / 2 : h
        const sceneWidth = compare && !stacked ? w / 2 : w
        const scale = viewScale / Math.max(1, Math.min(sceneWidth, sceneHeight - (stacked ? 24 : 0)))
        sweep.material.uniforms.aspect.value = width / height
        sweep.material.uniforms.center.value.set((x + w / 2) / width, 1 - (y + h / 2) / height)
        const split = Math.round(stacked ? height - y - h / 2 : x + w / 2)
        const edge = floor.material.uniforms.edge.value
        edge.set(
            compare ? split * renderer.getPixelRatio() : -1,
            stacked ? 1 : 0,
            0.053 * sceneWidth * renderer.getPixelRatio(),
        )
        renderer.setScissorTest(compare)
        for (let i = 0; i < (compare ? 2 : 1); i++) {
            for (const item of active.items) item.mesh.material = wire ? wireMat : item.variants[choices[i]]
            const cx = x + (stacked ? 0.5 : i + 0.5) * sceneWidth,
                cy = y + (stacked ? i + 0.5 : 0.5) * sceneHeight
            // Shift the lens, keeping the backdrop and floor continuous up to the window edges.
            const hw = width * scale * 0.5,
                hh = height * scale * 0.5
            const dx = ((width * 0.5 - cx) * scale) / camera.zoom,
                dy = ((cy - height * 0.5) * scale) / camera.zoom
            Object.assign(camera, {left: -hw + dx, right: hw + dx, top: hh + dy, bottom: -hh + dy})
            camera.updateProjectionMatrix()
            if (stacked) renderer.setScissor(0, i ? 0 : split, width, i ? split : height - split)
            else if (compare) renderer.setScissor(i ? split : 0, 0, i ? width - split : split, height)
            const primary = active.items.find((it) => it.mesh.userData.role === 'main')
            const finish = !wire && primary ? primary.variants[choices[i]] : wireMat
            floor.material.uniforms.spill.value.copy(finish.color)
            effects.view(camera, width, height, ground, wire)
            renderer.render(scene, camera)
        }
        renderer.setScissorTest(false)
        studio.draw(active, choices[side], changed)
        studio.syncCamera()
        $('zoom').textContent = Math.round(camera.zoom * 100) + '%'
        dirty = false
    }
    function layout() {
        const a = stage.getBoundingClientRect(),
            b = frame.getBoundingClientRect()
        main.classList.toggle('stacked', compare && b.height > b.width * 1.06)
        Object.assign(bounds2d, {
            x: b.left - a.left,
            y: b.top - a.top,
            w: Math.max(1, b.width),
            h: Math.max(1, b.height),
        })
        dirty = true
    }
    function resolution() {
        const ratio = Math.min(
            moving || orbit.autoRotate ? Math.min(devicePixelRatio, 1.18) : Math.max(1.38, devicePixelRatio),
            2.25,
            Math.sqrt(3450000 / (width * height)),
        )
        const effective = software ? Math.min(ratio, moving || orbit.autoRotate ? 0.68 : 1.06) : ratio
        if (Math.abs(effective - renderer.getPixelRatio()) > 0.01) renderer.setPixelRatio(effective)
        dirty = true
    }
    function resize() {
        width = stage.clientWidth
        height = stage.clientHeight
        if (!width || !height) return
        renderer.setSize(width, height)
        resolution()
        layout()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(stage)
    observer.observe(frame)
    function interact() {
        if (!moving) {
            moving = true
            resolution()
        }
        clearTimeout(settleTimer)
        settleTimer = setTimeout(() => {
            moving = false
            resolution()
        }, 220)
    }
    orbit.addEventListener('start', () => {
        zoomTarget = null
        interact()
    })
    orbit.addEventListener('change', () => {
        dirty = true
    })
    renderer.domElement.addEventListener('pointermove', (e) => {
        if (e.buttons) interact()
    })
    function tick() {
        const delta = Math.min(0.05, clock.getDelta())
        if (zoomTarget !== null) {
            camera.zoom = THREE.MathUtils.lerp(camera.zoom, zoomTarget, reduced.matches ? 1 : 1 - Math.exp(-delta * 22))
            if (Math.abs(zoomTarget - camera.zoom) < 0.001) {
                camera.zoom = zoomTarget
                zoomTarget = null
            }
            dirty = true
        }
        orbit.update(delta)
        if (dirty) render()
        requestAnimationFrame(tick)
    }

    function reframe(reset: boolean) {
        if (!active) return
        const bounds = new THREE.Box3()
        for (const item of active.items) {
            const g = item.mesh.geometry
            if (!g.boundingBox) g.computeBoundingBox()
            if (item.mesh.visible) bounds.union(g.boundingBox!.clone().translate(item.mesh.position))
        }
        const center = bounds.getCenter(new THREE.Vector3())
        const size = bounds.getSize(new THREE.Vector3())
        const delta = camera.position.clone().sub(orbit.target)
        viewScale = Math.max(size.x, size.y, size.z) * (compare ? 1.22 : 1.205)
        orbit.target.copy(center)
        if (reset) {
            const angle = THREE.MathUtils.degToRad(models[selected].angle)
            const pitch = selected === 10 ? 0.51 : selected === 6 ? 0.39 : 0.255
            delta.set(Math.sin(angle), pitch, Math.cos(angle)).normalize().multiplyScalar(0.46)
            zoomTarget = null
            camera.zoom = 1
        }
        camera.position.copy(center).add(delta)
        orbit.update()
        dirty = true
        shadowDirty = true
    }
    function updateParts(resetCamera = false) {
        if (!active) return
        const amount = Number(input('explode').value) / 100
        $('amount').textContent = Math.round(amount * 100) + '%'
        for (const item of active.items) {
            item.mesh.position.copy(item.home).addScaledVector(item.shift, amount)
            item.mesh.visible = !item.grid || gridOn
        }
        reframe(resetCamera)
    }
    function activate(button: Element, flag: boolean) {
        button.classList.toggle('active', flag)
        button.setAttribute('aria-pressed', String(flag))
    }
    function palette() {
        const spec = models[selected]
        const tray = $('swatches')
        tray.replaceChildren()
        tray.setAttribute('aria-label', compare ? 'Finish ' + labels[side] : 'Finishes')
        spec.finishes.forEach((name, i) => {
            const b = document.createElement('button')
            const chip = document.createElement('i')
            chip.className = 'chip'
            for (const mat of swatches[name] ?? [name]) {
                const face = document.createElement('span')
                face.style.backgroundImage = 'url(' + root + 'assets/' + encodeURIComponent(mat) + '.webp)'
                chip.append(face)
            }
            b.append(chip, document.createTextNode(name))
            activate(b, choices[side] === i)
            b.onclick = () => {
                choices[side] = i
                palette()
                tray.children[i].scrollIntoView({
                    block: 'nearest',
                    inline: 'nearest',
                    behavior: reduced.matches ? 'instant' : 'smooth',
                })
                dirty = true
            }
            tray.append(b)
        })
        tray.children[choices[side]]?.scrollIntoView({block: 'nearest', inline: 'nearest'})
        $('pair').replaceChildren()
        $('pair').hidden = !compare
        if (compare)
            choices.forEach((idx, i) => {
                const b = document.createElement('button')
                b.textContent = labels[i] + '  ·  ' + spec.finishes[idx]
                activate(b, side === i)
                b.onclick = () => {
                    side = i
                    palette()
                    dirty = true
                }
                $('pair').append(b)
            })
        activate($('compare'), compare)
        activate($('single'), !compare)
    }
    function dispose(data: Assembly) {
        scene.remove(data.group)
        const textures = new Set<THREE.Texture>()
        for (const item of data.items) item.mesh.geometry.dispose()
        for (const mat of data.materials) {
            for (const val of Object.values(mat)) if (val instanceof THREE.Texture) textures.add(val)
            mat.dispose()
        }
        for (const t of textures) {
            t.dispose()
            ;(t.source.data as Partial<ImageBitmap> | undefined)?.close?.()
        }
    }
    let firstFrame = true
    async function open(index: number) {
        const token = ++version
        selected = index
        const spec = models[index]
        $('note').hidden = true
        $('information').setAttribute('aria-expanded', 'false')
        $('catalog')
            .querySelectorAll('button')
            .forEach((b, i) => activate(b, i === index))
        $('rail').children[index].scrollIntoView({block: 'nearest', inline: 'nearest'})
        $('swatches').scrollLeft = 0
        ;[...$('rail').querySelectorAll('button')].forEach((b, i) => activate(b, i === index))
        $('title').textContent = spec.title
        $('note').textContent = spec.detail
        $('counts').textContent =
            spec.parts.length +
            ' ' +
            (spec.parts.length === 1 ? 'part' : 'parts') +
            '  ·  ' +
            spec.triangles.toLocaleString('en-US') +
            ' triangles'
        $('message').hidden = false
        $('message').classList.add('loading')
        $('message').firstElementChild!.textContent = 'Loading ' + spec.title.toLowerCase() + '…'
        ;($('photo') as HTMLButtonElement).disabled = true
        ;($('download') as HTMLButtonElement).disabled = true
        input('explode').value = '0'
        $('amount').textContent = '0%'
        $('assembly').hidden = spec.parts.length === 1
        $('grid').hidden = !spec.parts.includes('Refraction grid')
        gridOn = true
        switchState('grid', true)
        paintRange(input('explode'))
        choices = [0, 1]
        side = 0
        palette()
        if (active) {
            studio.clear()
            dispose(active)
            active = null
        }
        try {
            const response = await getFile('models/' + spec.id + '.glb')
            const bytes = new Uint8Array(await response.arrayBuffer())
            if (token !== version) return
            const gltf = await loader.parseAsync(bytes.buffer, '')
            const items: Assembly['items'] = []
            const used = new Set<THREE.MeshPhysicalMaterial>()
            gltf.scene.traverse((mesh) => {
                if (!(mesh instanceof THREE.Mesh)) return
                const table = mesh.userData._variantMaterials
                const variants = spec.finishes.map((name) => table?.[name]?.material ?? mesh.material)
                for (const material of [mesh.material, ...variants]) used.add(material)
                items.push({
                    mesh,
                    variants,
                    home: mesh.position.clone(),
                    shift: new THREE.Vector3().fromArray(mesh.userData.explode),
                    grid: mesh.userData.role === 'grid',
                })
            })
            const materials = Array.from(used)
            for (const mat of materials)
                for (const tex of [mat.map, mat.normalMap])
                    if (tex) tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            const result = {group: gltf.scene, items, materials, bytes}
            if (token !== version) {
                dispose(result)
                return
            }
            effects.attach(materials)
            active = result
            scene.add(active.group)
            // Honour changes to Explode and Grid made while the model was downloading.
            updateParts(true)
            $('message').hidden = true
            ;($('download') as HTMLButtonElement).disabled = false
            ;($('photo') as HTMLButtonElement).disabled = false
            layout()
            render()
            if (firstFrame) {
                firstFrame = false
                await studio.viewer.nextFrame()
                _testFinish()
            }
        } catch (e) {
            if (token !== version) return

            $('message').hidden = false
            $('message').classList.remove('loading')
            $('message').firstElementChild!.textContent = 'Could not load ' + spec.title + '. Select it again to retry.'
            console.error(e)
        }
    }
    // Rewrite only the default material indices. Keep all named variants, animations and buffers.
    function save() {
        if (!active) return
        const view = new DataView(active.bytes.buffer)
        const length = view.getUint32(12, true)
        const doc = JSON.parse(new TextDecoder().decode(active.bytes.subarray(20, 20 + length)))
        const variantIndex = choices[side]
        for (const mesh of doc.meshes)
            for (const p of mesh.primitives) {
                const mapping = p.extensions?.KHR_materials_variants?.mappings.find((m: {variants: number[]}) =>
                    m.variants.includes(variantIndex),
                )
                if (mapping) p.material = mapping.material
            }
        const text = new TextEncoder().encode(JSON.stringify(doc))
        const json = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(32)
        json.set(text)
        const bin = active.bytes.subarray(20 + length)
        const header = new Uint32Array([0x46546c67, 2, 20 + json.length + bin.length, json.length, 0x4e4f534a])
        const url = URL.createObjectURL(new Blob([header, json, bin], {type: 'model/gltf-binary'}))
        const a = document.createElement('a')
        a.href = url
        a.download =
            models[selected].id +
            '-' +
            models[selected].finishes[choices[side]].toLowerCase().replace(/[^a-z0-9]+/g, '-') +
            '.glb'
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 30000)
    }
    function switchState(id: string, flag: boolean) {
        $(id).setAttribute('aria-checked', String(flag))
    }
    function paintRange(el: HTMLInputElement) {
        el.style.setProperty('--fill', (100 * (Number(el.value) - Number(el.min))) / (Number(el.max) - Number(el.min)) + '%')
    }
    function changeLighting() {
        exposure = Number(input('exposure').value) / 100
        rotation = (Number(input('rotation').value) * Math.PI) / 180

        main.classList.toggle('bright', lightName === 'daylight')
        const style = setLighting(lightName, rotation, exposure)
        rig.rotation = rotation
        ambientGain = style.gain
        sweep.material.uniforms.sky.value.setHex(style.sky)
        sweep.material.uniforms.pool.value.setHex(style.pool)
        sweep.material.uniforms.angle.value = rotation

        $('ev').textContent = (exposure > 0 ? '+' : '') + exposure.toFixed(2) + ' EV'
        $('degrees').textContent = input('rotation').value + '°'
        for (const b of $('lights').querySelectorAll('button')) activate(b, b.dataset.id === lightName)
        paintRange(input('rotation'))
        paintRange(input('exposure'))
        dirty = true
    }
    function resetLighting() {
        studio.reset()
        lightName = 'studio'
        input('rotation').value = '0'
        input('exposure').value = '0'
        changeLighting()
    }
    function compareMode(on: boolean) {
        compare = on
        side = on ? 1 : 0
        if (compare && choices[0] === choices[1]) choices[1] = (choices[0] + 1) % models[selected].finishes.length
        main.classList.toggle('comparing', on)
        palette()
        layout()
        reframe(false)
    }
    for (const [i, m] of models.entries()) {
        for (const container of ['rail', 'catalog']) {
            const b = document.createElement('button')
            const img = document.createElement('img')
            img.src = root + 'assets/' + m.id + '.webp'
            img.alt = ''
            b.title = m.title
            b.setAttribute('aria-label', m.title)
            b.append(img)
            if (container === 'catalog') b.append(document.createTextNode(m.title))
            b.onclick = () => {
                dialog.close()
                open(i)
            }
            $(container).append(b)
        }
    }
    $('more').onclick = () => {
        const rail = $('rail')
        const atEnd = rail.scrollHeight - rail.clientHeight - rail.scrollTop < 3
        rail.scrollTo({
            top: atEnd ? 0 : rail.scrollTop + rail.clientHeight * 0.82,
            behavior: reduced.matches ? 'instant' : 'smooth',
        })
    }
    $('rail').onscroll = () => {
        const rail = $('rail')
        $('more').querySelector('svg')!.style.transform =
            rail.scrollHeight - rail.clientHeight - rail.scrollTop < 3 ? 'rotate(180deg)' : 'none'
    }
    $('choose').onclick = $('browse').onclick = () => {
        dialog.showModal()
        $('catalog').querySelectorAll('button')[selected].focus()
    }
    $('dismiss').onclick = () => dialog.close()
    dialog.onclick = (e) => {
        if (e.target === dialog) dialog.close()
    }
    document.addEventListener('click', (e) => {
        if (!(e.target instanceof Element)) return
        if (e.target.closest('#information')) $('note').hidden = !$('note').hidden
        else if (!e.target.closest('#note')) $('note').hidden = true
        $('information').setAttribute('aria-expanded', String(!$('note').hidden))
    })
    function showSettings(on: boolean) {
        main.classList.toggle('show', on)
        main.classList.toggle('collapsed', !on && !narrow.matches)
        $('scrim').hidden = !on || !narrow.matches
        layout()
    }
    narrow.addEventListener('change', () => showSettings(!narrow.matches))
    $('settings').onclick = () => showSettings(!main.classList.contains('show'))
    const tabs = ['tabRig', 'tabLight', 'tabModel']
    tabs.forEach(
        (id, i) =>
            ($(id).onclick = () => {
                tabs.forEach((name, j) => {
                    activate($(name), j === i)
                    $(['rigPanel', 'scenePanel', 'modelPanel'][j]).hidden = j !== i
                })
            }),
    )
    $('recenter').onclick = () => $('reset').click()
    $('close').onclick = $('scrim').onclick = () => showSettings(false)
    $('compare').onclick = () => compareMode(true)
    $('single').onclick = () => compareMode(false)
    $('download').onclick = save
    $('photo').onclick = () => {
        if (!active) return
        const pixels = renderer.getPixelRatio()
        const file = models[selected].id + '-' + lightName + (compare ? '-compare' : '') + '.png'
        try {
            // A centered studio plate, independent of panel widths and device orientation.
            exporting = true
            width = 2048
            height = compare ? 1152 : 2048
            renderer.setPixelRatio(1)
            renderer.setSize(width, height, false)
            Object.assign(bounds2d, {x: 0, y: 0, w: width, h: height})
            render()
            renderer.domElement.toBlob((blob) => {
                if (!blob) return
                const url = URL.createObjectURL(blob),
                    a = document.createElement('a')
                a.href = url
                a.download = file
                a.click()
                setTimeout(() => URL.revokeObjectURL(url), 30000)
            })
        } finally {
            exporting = false
            renderer.setPixelRatio(pixels)
            resize()
            render()
        }
    }
    $('reset').onclick = () => {
        orbit.autoRotate = false
        resolution()
        activate($('rotate'), false)
        reframe(true)
    }
    $('grid').onclick = () => {
        gridOn = !gridOn
        switchState('grid', gridOn)
        updateParts()
    }
    $('wire').onclick = () => {
        wire = !wire
        switchState('wire', wire)
        dirty = true
    }
    $('floorToggle').onclick = () => {
        ground = !ground
        floor.visible = ground
        switchState('floorToggle', ground)
        dirty = true
    }
    $('rotate').onclick = () => {
        orbit.autoRotate = !orbit.autoRotate
        activate($('rotate'), orbit.autoRotate)
        resolution()
    }
    input('explode').oninput = () => {
        paintRange(input('explode'))
        interact()
        updateParts()
    }
    $('restore').onclick = () => {
        input('explode').value = '0'
        paintRange(input('explode'))
        gridOn = ground = true
        floor.visible = true
        wire = false
        switchState('wire', false)
        switchState('grid', true)
        switchState('floorToggle', true)
        updateParts()
    }
    $('lights')
        .querySelectorAll('button')
        .forEach((b) => {
            const id = b.dataset.id as Environment
            // Optional environments can finish loading independently of the studio.
            if (id !== 'studio') {
                b.disabled = true
                loadEnvironment(id).then(data => {
                    env[id] = data
                    b.disabled = false
                }).catch(() => {
                    b.title = 'Environment unavailable'
                })
            }
            b.onclick = () => {
                lightName = id
                changeLighting()
            }
        })
    input('rotation').oninput = input('exposure').oninput = () => {
        interact()
        changeLighting()
    }
    $('relight').onclick = resetLighting
    $('plus').onclick = () => {
        zoomTarget = Math.min(orbit.maxZoom, (zoomTarget ?? camera.zoom) * 1.2)
    }
    $('less').onclick = () => {
        zoomTarget = Math.max(orbit.minZoom, (zoomTarget ?? camera.zoom) / 1.2)
    }
    $('zoom').onclick = () => {
        zoomTarget = 1
    }
    function focusMode() {
        if (narrow.matches) showSettings(false)
        const flag = document.body.classList.toggle('focus')
        $('expand').title = flag ? 'Exit focus mode' : 'Focus mode'
        $('expand').setAttribute('aria-label', $('expand').title)
        activate($('expand'), flag)
        layout()
    }
    $('expand').onclick = focusMode
    document.addEventListener('keydown', (e) => {
        if (
            dialog.open ||
            (e.target instanceof Element && e.target.matches('input,select')) ||
            e.altKey ||
            e.ctrlKey ||
            e.metaKey
        )
            return
        if (e.key === 'Escape') {
            if (document.body.classList.contains('focus')) focusMode()
            else if (narrow.matches) showSettings(false)
            $('note').hidden = true
        }
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            const dir = e.key === 'ArrowRight' ? 1 : -1
            open((selected + dir + models.length) % models.length)
        }
    })
    resize()
    resetLighting()
    tick()
    await open(0)
}
_testStart()
init().catch((error) => {
    $('message').hidden = false
    $('message').classList.remove('loading')
    $('message').firstElementChild!.textContent = 'Studio unavailable. ' + String(error)
    console.error(error)
})
