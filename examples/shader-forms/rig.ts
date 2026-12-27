import * as T from 'threepipe'
import {element as $, input, type Assembly} from './studio.js'
import {rig, position, enabled, proportions, preset} from './effects.js'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
const {sin, cos, PI, round, atan2, hypot} = Math,
    rad = PI / 180
const clamp = T.MathUtils.clamp

const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
function group(parent: T.Object3D) {
    const g = new T.Group()
    parent.add(g)
    return g
}
function make<M extends T.Material>(parent: T.Object3D, geo: T.BufferGeometry, m: M, x = 0, y = 0, z = 0) {
    const o = new T.Mesh(geo, m)
    o.position.set(x, y, z)
    parent.add(o)
    return o
}
function basic(color: T.ColorRepresentation) {
    return new T.MeshBasicMaterial({color, side: T.DoubleSide})
}
function matte(color: T.ColorRepresentation, metalness = 0.14, roughness = 0.45) {
    return new T.MeshStandardMaterial({color, metalness, roughness, side: T.DoubleSide})
}
function rod(parent: T.Object3D, a: T.Vector3, b: T.Vector3, r: number, m: T.Material, r2 = r) {
    const d = b.clone().sub(a)
    const o = make(parent, new T.CylinderGeometry(r2, r, d.length(), 14), m)
    o.position.copy(a).lerp(b, 0.5)
    o.quaternion.setFromUnitVectors(v(0, 1, 0), d.normalize())
    return o
}
function box(parent: T.Object3D, m: T.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    return make(parent, new RoundedBoxGeometry(w, h, d, 2, Math.min(0.007, w * 0.13, h * 0.13, d * 0.13)), m, x, y, z)
}
interface RigEvents {
    stop(): void
    change(): void
    align(): void
    frameSize(): number
    paint(input: HTMLInputElement): void
}
// The overview has its own ThreeViewer. Only the geometry is shared with the
// scissored beauty views, so moving the overview cannot change their camera.
export function createRig(camera: T.OrthographicCamera, orbit: T.OrbitControls, events: RigEvents) {
    const el = $('rigView')
    const viewer = new T.ThreeViewer({
        canvas: $('rigCanvas') as HTMLCanvasElement,
        camera: {type: 'orthographic', controlsMode: ''},
        plugins: [T.GLTFKHRMaterialVariantsPlugin],
        msaa: true,
        tonemap: false,
        rgbm: false,
        renderScale: Math.min(2, Math.max(1.5, devicePixelRatio)),
        backgroundColor: 0x141519,
    })
    const scene = viewer.scene
    const cam = scene.mainCamera as T.OrthographicCamera2
    cam.autoAspect = false
    cam.frustumSize = 0
    cam.autoNearFar = false
    cam.near = 0.01
    cam.far = 5
    const silver = matte(0xa2aab7, 0.48, 0.28),
        jet = matte(0x17191f),
        graphite = matte(0x424652),
        black = matte(0x080a10)
    const accent = basic(0xb6beff),
        floorY = -0.19
    const rigKey = new T.DirectionalLight(0xfff5eb, 2.05)
    rigKey.position.set(-1, 1, 1)
    const rim = new T.DirectionalLight(0xdee4ff, 3.3)
    rim.position.set(1, 1, -2)
    scene.add(rigKey, rim, new T.HemisphereLight(0xf0f2ff, 0x777a97, 1.26))
    const ground = make(
        scene,
        new T.PlaneGeometry(8, 8),
        new T.ShaderMaterial({
            uniforms: {
                spots: {value: [v(), v(), v()]},
                inks: {value: [new T.Color(), new T.Color(), new T.Color()]},
            },
            vertexShader:
                'varying vec3 pos;void main(){pos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}',
            fragmentShader: `varying vec3 pos; uniform vec3 spots[3],inks[3];
   void main(){vec2 p=pos.xz;float d=length(p);
     vec3 col=vec3(.021,.022,.031)*exp(-3.*d*d);
     for(int i=0;i<3;i++){
       vec2 l=spots[i].xz;
       col+=inks[i]*exp(-10.*dot(p+l*.36,p+l*.36))*.055;
       col*=1.-.67*exp(-260.*dot(p-l,p-l));
     }
     float orbit=1.-smoothstep(.0008,.0027,abs(d-.403));
     col+=vec3(.025)*orbit;
     col*=1.-.94*exp(-78.*d*d);
     col+=vec3(.006,.007,.010);
     gl_FragColor=vec4(col,1.);
     #include <colorspace_fragment>
   }`,
        }),
        0,
        floorY,
        0,
    )
    ground.rotation.x = -PI / 2
    function stand(id: number) {
        const g = group(scene),
            tripod = group(g),
            head = group(g),
            foot = group(g),
            isCam = id === 3
        foot.position.y = floorY
        const ring = make(foot, new T.RingGeometry(0.092, 0.096, 80), accent, 0, 0.002, 0)
        ring.rotation.x = -PI / 2
        const legs = isCam ? 0.093 : 0.082
        for (let i = 0; i < 3; i++) {
            const x = legs * cos((i * 2 * PI) / 3),
                z = legs * sin((i * 2 * PI) / 3)
            rod(tripod, v(0, isCam ? 0.78 : 0.28, 0), v(x, 0.01, z), isCam ? 0.008 : 0.005, jet)
            rod(tripod, v(0, 0.11, 0), v(x * 0.65, isCam ? 0.28 : 0.102, z * 0.65), 0.0028, graphite)
            rod(foot, v(x, 0, z), v(x, 0.015, z), 0.008, black)
        }
        tripod.position.y = floorY
        rod(tripod, v(0, 0.06, 0), v(0, 0.52, 0), 0.008, jet)
        rod(tripod, v(0, 0.52, 0), v(0, 1, 0), 0.005, silver)
        for (const y of [0.115, 0.26, 0.51, 0.755, 0.96]) {
            rod(tripod, v(0, y, 0), v(0, y + 0.038, 0), 0.011, graphite)
            box(tripod, black, 0.012, y + 0.015, 0, 0.014, 0.022, 0.009)
        }
        const label = document.createElement('button')
        label.type = 'button'
        label.className = 'fixture'
        label.dataset.which = String(id)
        label.textContent = isCam ? 'Camera' : rig.lamps[id].name
        label.title = 'Drag to move ' + label.textContent.toLowerCase()
        label.onclick = () => select(id)
        el.append(label)
        if (isCam) {
            box(head, jet, 0, 0, 0.016, 0.131, 0.083, 0.064)
            box(head, graphite, 0.05, -0.007, 0.002, 0.043, 0.08, 0.08)
            box(head, jet, 0, 0.048, 0.01, 0.052, 0.024, 0.057)
            box(head, black, 0, 0.044, 0.052, 0.036, 0.023, 0.031)
            box(head, graphite, -0.013, 0, 0.052, 0.085, 0.061, 0.006)
            box(head, basic(0x606d8e), -0.013, 0, 0.056, 0.071, 0.047, 0.002)
            for (let i = 0; i < 3; i++)
                rod(head, v(0.045 - i * 0.087, 0.042, 0.02), v(0.045 - i * 0.087, 0.051, 0.02), 0.012, jet)
            for (const [z, depth, r, m] of [
                [0, 0.088, 0.04, black],
                [0.031, 0.009, 0.041, silver],
                [0.047, 0.016, 0.043, graphite],
                [0.076, 0.029, 0.046, jet],
                [0.079, 0.003, 0.047, basic(0xf26336)],
                [0.104, 0.003, 0.04, black],
                [0.107, 0.001, 0.032, matte(0x425286)],
            ] as const) {
                rod(head, v(0, 0, -z), v(0, 0, -z - depth), r, m)
            }
            return {g, head, tripod, ring, label}
        }
        const shell = group(head)
        const cloth = matte(0x2a2c33, 0.06, 0.61)
        const shade = new T.CylinderGeometry(0.707, 0.155, 1, 4, 1, true, PI / 4)
        shade.rotateX(-PI / 2)
        shade.translate(0, 0, -0.5)
        make(shell, shade, cloth)
        const diffuser = make(shell, new T.PlaneGeometry(0.95, 0.95), basic(0xffffff), 0, 0, -1.003)
        for (const a of [-1, 1])
            for (const b of [-1, 1]) {
                rod(shell, v(a * 0.109, b * 0.109, 0), v(a * 0.5, b * 0.5, -1), 0.009, black)
                rod(shell, v(a * 0.5, b * 0.5, -1), v(-a * 0.5, b * 0.5, -1), 0.014, jet)
                rod(shell, v(a * 0.5, b * 0.5, -1), v(a * 0.5, -b * 0.5, -1), 0.014, jet)
            }
        box(head, jet, 0, 0, 0.016, 0.066, 0.059, 0.081)
        box(head, graphite, 0, 0, 0.057, 0.055, 0.046, 0.006)
        box(head, accent, 0, 0.008, 0.061, 0.034, 0.013, 0.002)
        for (let j = -1; j < 2; j++) rod(head, v(j * 0.015, -0.01, 0.059), v(j * 0.015, -0.01, 0.065), 0.004, silver)
        const key = new T.PointLight(0xffffff, 0, 2)
        scene.add(key)
        return {g, head, tripod, ring, label, diffuser, shell, key}
    }
    const stands = [0, 1, 2, 3].map(stand),
        target = group(scene),
        plinth = group(scene)
    rod(plinth, v(0, floorY, 0), v(0, floorY + 0.021, 0), 0.112, matte(0x111317, 0, 0.9))
    rod(plinth, v(0, floorY + 0.021, 0), v(0, -0.021, 0), 0.085, graphite)
    rod(plinth, v(0, -0.023, 0), v(0, -0.002, 0), 0.108, matte(0x111317, 0, 0.9))
    rod(plinth, v(0, -0.006, 0), v(0, -0.003, 0), 0.108, graphite)
    let selected = 0,
        top = false,
        yaw = -0.115,
        pitch = 0.435,
        stamp = '',
        moving: {
            pointerId: number
            x: number
            y: number
            i: number
            yaw: number
            pitch: number
            az: number
            elev: number
            pos: T.Vector3
        } | null = null,
        subject: Assembly | null = null,
        dirty = true
    const focus = v(0, 0.092, 0),
        pointer = new T.Vector2(),
        ray = new T.Raycaster()
    const modelMaterials = new Map<T.Material, T.MeshStandardMaterial>()
    function subjectSync(active: Assembly, choice: number) {
        if (active !== subject) {
            target.clear()
            subject = active
            for (const m of modelMaterials.values()) m.dispose()
            modelMaterials.clear()
            for (const {mesh} of active.items) make(target, mesh.geometry, jet)
        }
        target.children.forEach((copy, i) => {
            const item = active.items[i],
                m = item.variants[choice]
            copy.position.copy(item.mesh.position)
            copy.visible = item.mesh.visible
            if (!modelMaterials.has(m)) {
                const clone = matte(m.color, 0.14, Math.max(0.21, m.roughness))
                if (m.transmission) {
                    clone.transparent = true
                    clone.opacity = 0.54
                }
                modelMaterials.set(m, clone)
            }
            ;(copy as T.Mesh).material = modelMaterials.get(m)!
        })
    }
    const guides = new T.LineSegments(
        new T.BufferGeometry(),
        new T.LineDashedMaterial({
            color: 0xb5c1ff,
            dashSize: 0.014,
            gapSize: 0.011,
            transparent: true,
            opacity: 0.52,
            depthWrite: false,
        }),
    )
    scene.add(guides)
    let prevActive: Assembly | null = null,
        prevChoice = 0
    function draw(active = prevActive, choice = prevChoice, changed = false) {
        prevActive = active
        prevChoice = choice
        const w = el.clientWidth,
            h = el.clientHeight
        if (!w || !h || !active) return
        const key = [
            events.frameSize(),
            ...orbit.target.toArray(),
            ...camera.position.toArray(),
            camera.zoom,
            w,
            h,
            choice,
            selected,
            yaw,
            pitch,
            top,
            rig.rotation,
        ].join(':')
        if (!dirty && !changed && stamp === key && subject === active) return
        dirty = false
        stamp = key
        subjectSync(active, choice)
        const hspan = top ? Math.max((1.25 * h) / w, 1.19) : Math.max((1.26 * h) / w, 0.94)
        cam.left = ((-hspan * w) / h) * 0.5
        cam.right = -cam.left
        cam.top = hspan * 0.5
        cam.bottom = -cam.top
        cam.position
            .copy(top ? v(0, 2, 0.00001) : v(2 * sin(yaw) * cos(pitch), 2 * sin(pitch), 2 * cos(yaw) * cos(pitch)))
            .add(focus)
        cam.target.copy(focus)
        cam.lookAt(focus)
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
        const labels: {x: number; y: number}[] = []
        for (const [i, s] of stands.entries()) {
            const l = rig.lamps[i]
            const pos = l
                ? position(l)
                : camera.position.clone().sub(orbit.target).normalize().multiplyScalar(0.46).add(orbit.target)
            s.g.position.set(pos.x, 0, pos.z)
            const height = Math.max(floorY + 0.055, pos.y)
            s.tripod.scale.y = height - floorY
            s.head.position.y = height
            s.head.lookAt(orbit.target)
            s.head.rotateY(PI)
            s.ring.visible = selected === i
            s.label.classList.toggle('chosen', i === selected)
            s.label.classList.toggle('muted', !!l && !enabled(i))
            if (l && s.shell && s.key && s.diffuser) {
                const scale = l.size * 0.01
                s.shell.scale.set(scale, scale * proportions[i], 0.05 + scale * 0.29)
                s.diffuser.material.color.set(l.color).multiplyScalar(enabled(i) ? Math.min(1, l.power / 64) : 0.038)
                s.key.position.copy(pos)
                s.key.color.set(l.color)
                s.key.intensity = enabled(i) ? l.power * 0.0028 : 0
                ground.material.uniforms.spots.value[i].copy(pos)
                ground.material.uniforms.inks.value[i].set(l.color).multiplyScalar(enabled(i) ? l.power * 0.012 : 0)
            }
            const ndc = v(pos.x, height, pos.z).project(cam)
            let x = clamp((ndc.x * 0.5 + 0.5) * w, 39, w - 39),
                y = clamp((0.5 - ndc.y * 0.5) * h - (l ? 31 : 25), 14, h - 14)
            if (h < 230 || (!top && Math.abs(x - w / 2) < w * 0.17)) {
                const sign = ndc.x < 0 ? -1 : 1
                x = clamp((ndc.x * 0.5 + 0.5) * w + sign * (i === 3 ? 51 : 40), 37, w - 37)
                y = clamp((0.5 - ndc.y * 0.5) * h - (i === 3 ? -10 : 13), 14, h - 14)
            }
            for (const prev of labels)
                if (Math.abs(prev.x - x) < 65 && Math.abs(prev.y - y) < 23) y = clamp(prev.y + 24, 14, h - 14)
            labels.push({x, y})
            s.label.style.left = x + 'px'
            s.label.style.top = y + 'px'
        }
        const start = stands[selected].head.getWorldPosition(v())
        const axis = orbit.target.clone().sub(start).normalize()
        const rays = []
        if (selected === 3) {
            const radius = (events.frameSize() / camera.zoom) * 0.5
            const right = v(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(radius)
            const up = v(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(radius)
            for (const i of [-1, 1])
                for (const j of [-1, 1]) {
                    const offset = right.clone().multiplyScalar(i).addScaledVector(up, j)
                    rays.push(start.clone().addScaledVector(axis, 0.12).add(offset), orbit.target.clone().add(offset))
                }
        } else {
            rays.push(start.clone().addScaledVector(axis, 0.06 + rig.lamps[selected].size * 0.0029), orbit.target)
        }
        if (!guides.geometry.attributes.position || guides.geometry.attributes.position.count !== rays.length) {
            guides.geometry.dispose()
            guides.geometry = new T.BufferGeometry()
        }
        guides.geometry.setFromPoints(rays)
        guides.geometry.computeBoundingSphere()
        guides.computeLineDistances()
        guides.visible = selected === 3 || !!moving
        viewer.setDirty()
    }
    function refresh() {
        dirty = true
        draw()
    }
    new ResizeObserver(refresh).observe(el)
    function pick(e: PointerEvent) {
        const label = e.target as HTMLElement
        if (label.dataset.which !== undefined) return +label.dataset.which
        const r = el.getBoundingClientRect()
        pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
        ray.setFromCamera(pointer, cam)
        const hit = ray.intersectObjects(
            stands.map((s) => s.g),
            true,
        )[0]
        if (!hit) return -1
        let p = hit.object
        while (p.parent !== scene) p = p.parent!
        return stands.findIndex((s) => s.g === p)
    }
    function azimuth() {
        const d = camera.position.clone().sub(orbit.target)
        return atan2(d.x, d.z) / rad
    }
    function elevation() {
        const d = camera.position.clone().sub(orbit.target).normalize()
        return Math.asin(d.y) / rad
    }
    function cameraTo(angle: number, elev: number) {
        const d = camera.position.distanceTo(orbit.target),
            a = angle * rad,
            b = clamp(elev, -79, 89) * rad
        camera.position.copy(orbit.target).addScaledVector(v(sin(a) * cos(b), sin(b), cos(a) * cos(b)), d)
        events.stop()
        orbit.update()
        events.change()
        refresh()
    }
    function select(i: number) {
        selected = i
        for (const [j, b] of [...$('devices').children].entries()) b.setAttribute('aria-pressed', String(i === j))
        $('cameraTools').hidden = i !== 3
        $('lampTools').hidden = i === 3
        sync()
        refresh()
    }
    function edit() {
        sync()
        events.change()
        dirty = true
    }
    function sync() {
        const l = rig.lamps[selected]
        if (l) {
            for (const k of ['power', 'size', 'height', 'angle', 'distance'] as const) set(k, l[k])
            input('tint').value = l.color
            for (const b of $('tints').querySelectorAll('button')) b.classList.toggle('picked', b.value === l.color)
            $('enabled').setAttribute('aria-checked', String(l.on))
            $('solo').setAttribute('aria-pressed', String(rig.solo === selected))
            $('solo').textContent = rig.solo === selected ? 'Show all' : 'Solo'
        }
        for (const [i, ls] of rig.lamps.entries()) {
            const b = $('devices').children[i] as HTMLButtonElement
            b.style.setProperty('--tint', ls.color)
            b.classList.toggle('muted', !enabled(i))
        }
        set('ambient', rig.ambient)
        set('ao', round(100 * rig.ao))
        $('soft').setAttribute('aria-checked', String(rig.shadows))
        syncCamera()
    }
    function syncCamera() {
        if (selected !== 3) return
        set('azimuth', round(azimuth()))
        set('elevation', round(elevation()))
        set('magnify', round(camera.zoom * 100))
    }
    function set(k: string, n: number) {
        const a = input(k)
        a.value = String(n)
        events.paint(a)
        $(k + 'Out').textContent = a.value + (a.dataset.unit || '')
    }
    el.onpointerdown = (e) => {
        if (moving || e.button !== 0) return
        const i = pick(e)
        if (i !== -1) {
            select(i)
            $('tabRig').click()
        }
        el.setPointerCapture(e.pointerId)
        moving = {
            pointerId: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            i,
            yaw,
            pitch,
            az: azimuth(),
            elev: elevation(),
            pos:
                i >= 0 && i < 3
                    ? position(rig.lamps[i])
                    : camera.position.clone().sub(orbit.target).normalize().multiplyScalar(0.46),
        }
        el.classList.add('dragging')
    }
    el.onpointermove = (e) => {
        if (moving?.pointerId !== e.pointerId) return
        const {i, pos} = moving,
            dx = e.clientX - moving.x,
            dy = e.clientY - moving.y
        if (i === -1) {
            if (top) return
            yaw = moving.yaw - dx * 0.012
            pitch = clamp(moving.pitch + dy * 0.009, 0.07, 1.43)
            refresh()
            return
        }
        const scale = (cam.right - cam.left) / el.clientWidth
        const u = top ? 0 : yaw,
            a = dx * scale,
            b = (dy * scale) / (top ? 1 : Math.max(0.34, sin(pitch)))
        const x = pos.x + cos(u) * a + sin(u) * b,
            z = pos.z - sin(u) * a + cos(u) * b
        if (i === 3) {
            cameraTo(top ? atan2(x, z) / rad : moving.az + dx * 0.75, top ? moving.elev : moving.elev - dy * 0.48)
            return
        }
        const l = rig.lamps[i]
        if (e.shiftKey) {
            l.height = clamp(round((pos.y - dy * scale) * 100), 2, 55)
        } else {
            l.angle = round((((atan2(x, z) - rig.rotation) / rad + 900) % 360) - 180)
            l.distance = clamp(round(hypot(x, z) * 100), 21, 55)
        }
        edit()
    }
    el.onpointercancel = el.onlostpointercapture = (e) => {
        if (moving?.pointerId !== e.pointerId) return
        moving = null
        el.classList.remove('dragging')
        refresh()
    }
    for (const [i, b] of [...$('devices').querySelectorAll('button')].entries()) b.onclick = () => select(i)
    $('topView').onclick = $('orbitView').onclick = (e) => {
        top = (e.currentTarget as HTMLElement).id === 'topView'
        $('topView').setAttribute('aria-pressed', String(top))
        $('orbitView').setAttribute('aria-pressed', String(!top))
        refresh()
    }
    $('homeRig').onclick = () => {
        yaw = -0.115
        pitch = 0.435
        $('orbitView').click()
    }
    $('enabled').onclick = () => {
        const l = rig.lamps[selected]
        l.on = !l.on
        rig.solo = -1
        edit()
    }
    $('solo').onclick = () => {
        rig.solo = rig.solo === selected ? -1 : selected
        edit()
    }
    $('soft').onclick = () => {
        rig.shadows = !rig.shadows
        edit()
    }
    const lampControls = ['power', 'size', 'height', 'distance', 'angle'] as const
    lampControls.forEach((k) => {
        $(k).oninput = (e) => {
            rig.lamps[selected][k] = +(e.target as HTMLInputElement).value
            edit()
        }
    })
    for (const k of ['azimuth', 'elevation'])
        $(k).oninput = () => {
            cameraTo(+input('azimuth').value, +input('elevation').value)
        }
    $('magnify').oninput = (e) => {
        events.stop()
        camera.zoom = +(e.target as HTMLInputElement).value / 100
        camera.updateProjectionMatrix()
        events.change()
        syncCamera()
    }
    input('tint').oninput = (e) => {
        rig.lamps[selected].color = (e.target as HTMLInputElement).value
        edit()
    }
    const tints = [
        '#ffffff',
        '#fff0da',
        '#ffb568',
        '#ff6249',
        '#e774d2',
        '#9687ff',
        '#689bff',
        '#c6d8ff',
        '#dee8ff',
        '#5ce9c1',
    ]
    tints.forEach((color) => {
        const b = document.createElement('button')
        b.style.background = color
        b.value = color
        b.title = color
        b.setAttribute('aria-label', 'Set color ' + color)
        b.onclick = () => {
            rig.lamps[selected].color = color
            edit()
        }
        $('tints').insertBefore(b, input('tint'))
    })
    $('ambient').oninput = (e) => {
        rig.ambient = +(e.target as HTMLInputElement).value
        edit()
    }
    $('ao').oninput = (e) => {
        rig.ao = +(e.target as HTMLInputElement).value / 100
        edit()
    }
    $('look').onchange = () => {
        type Settings = [number, number, number, string]
        const mixes: Record<string, [number, Settings, Settings, Settings]> = {
            pearl: [85, [-38, 78, 30, '#fff3e7'], [53, 54, 28, '#dee8ff'], [160, 80, 18, '#ffffff']],
            split: [14, [-88, 165, 17, '#ffc086'], [60, 0, 16, '#fff0da'], [130, 62, 9, '#c6d8ff']],
            dusk: [20, [-58, 128, 19, '#ff7460'], [77, 75, 16, '#557bff'], [168, 198, 13, '#cb82ff']],
            edge: [12, [-122, 180, 13, '#fff0da'], [123, 144, 16, '#92d9ff'], [26, 28, 15, '#c6d8ff']],
        }
        rig.lamps = preset()
        rig.solo = -1
        rig.ambient = 62
        const mix = mixes[($('look') as HTMLSelectElement).value]
        if (mix) {
            rig.ambient = mix[0]
            rig.lamps.forEach((l, i) => {
                ;[l.angle, l.power, l.size, l.color] = mix[i + 1] as Settings
                l.on = l.power > 0
            })
        }
        events.align()
        select(0)
        edit()
    }
    $('resetLamp').onclick = () => {
        rig.lamps[selected] = preset()[selected]
        rig.solo = -1
        edit()
    }
    select(0)
    return {
        viewer,
        draw,
        syncCamera,
        clear() {
            prevActive = null
            subject = null
            target.clear()
        },
        reset: () => {
            ;($('look') as HTMLSelectElement).value = 'studio'
            rig.lamps = preset()
            rig.solo = -1
            rig.ambient = 62
            rig.ao = 1.15
            rig.shadows = true
            select(0)
        },
    }
}
