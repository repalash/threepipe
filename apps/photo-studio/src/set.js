import {stageLibrary, locationID} from './locations.js'
import {openPlace} from './places.js'
import {resolve, fixture} from './sources.js'
import {navigation} from './navigation.js'
import {finish, swatches} from './materials.js'
import {stageDressing, cameraDolly, portraitLoft, tether, atelier, bench, macroRail} from './rooms.js'
import {soundstage, polishedFloor, prepRoom} from './workshop.js'
import {compileBoth, stageHardware} from './stages.js'
import * as T from 'threepipe'
import {makeGear} from './gear.js'
import {isProjector, lightingGLSL, opticsFrame} from './profiles.js'
import {pose, MAX} from './optics.js'
import {$} from './page.js'
const v = (...a) => new T.Vector3(...a),
    rad = Math.PI / 180
export function buildSet(onEdit, select, roomData) {
    let furnished,
        eye,
        detail = false,
        layoutName,
        modeName
    const view = $('orbit'),
        gl = new T.WebGLRenderer({canvas: $('studio'), antialias: true})
    gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    gl.toneMapping = T.ACESFilmicToneMapping
    gl.toneMappingExposure = 0.95
    gl.shadowMap.enabled = true
    gl.shadowMap.type = T.PCFSoftShadowMap
    const world = new T.Scene(),
        plan = new T.OrthographicCamera(),
        walk = new T.PerspectiveCamera(),
        subject = new T.Group(),
        room = new T.Group(),
        focus = v()
    world.background = new T.Color(0x09090a)
    const env = new T.DataTexture(roomData.data, roomData.width, roomData.height, T.RGBAFormat, T.FloatType)
    env.mapping = T.EquirectangularReflectionMapping
    env.needsUpdate = true
    const pm = new T.PMREMGenerator(gl)
    world.environment = pm.fromEquirectangular(env).texture
    world.environmentIntensity = 0.38
    env.dispose()
    pm.dispose()
    const locations = stageLibrary(world)
    // The walk-in studios (places.js), once more for this canvas. Opened when this view first shows one
    const opened = {},
        plainRoom = world.environment
    let place = null,
        turned = 0 // as the product was when its shadows in the room were drawn
    const openRoom = id =>
        (opened[id] ??= openPlace(id, gl).then(
            it => {
                opened[id] = it
                window.dispatchEvent(new Event('outside-ready'))
            },
            e => {
                console.error(e)
                delete opened[id] // asked for again with the next change
            }
        ))
    const pupil = new T.PerspectiveCamera()
    function opticalPose(pos, aim, l) {
        pupil.position.copy(pos)
        pupil.lookAt(aim)
        pupil.rotateZ((l.roll || 0) * rad)
        return pupil.quaternion
    }
    const bank = Array.from({length: MAX}, () => {
        const l = new T.PointLight()
        world.add(l)
        return l
    })

    // Use the very same world-space projection as the photograph, even
    // though the working set uses simpler proxy materials and point lights.
    const loftUnit = {value: 0}
    const skyLight = `
    uniform float loftUnit;
    float windowLight(vec3 world){
       vec3 p=world/max(.001,loftUnit);
       vec2 q=p.zy+(4.36+p.x)*vec2(.56,.61);
       vec2 frame=abs(fract((q+vec2(0.,.47))/vec2(1.12,.744))-.5);
       return (1.-smoothstep(3.16,3.36,q.y))*(1.-smoothstep(4.5,4.95,abs(q.x)))*
          (1.-smoothstep(.415,.499,max(frame.x,frame.y)));
    }
 `
    const optics = {
        loftUnit,
        projectedMix: {value: 0},
        opticalFrame: {value: bank.map(() => new T.Matrix4())},
        projector: {value: bank.map(() => new T.Vector4(0, 1, 0, 0))},
    }
    const hook = 'getPointLightInfo( pointLight, geometryPosition, directLight );'
    const pointLighting = T.ShaderChunk.lights_fragment_begin.replace(
        hook,
        hook + ' directLight.color*=beamAt(UNROLLED_LOOP_INDEX,beamPosition);'
    )
    function receivePattern(material, tag) {
        const base = material.onBeforeCompile
        material.customProgramCacheKey = () => tag + '-profile'
        material.onBeforeCompile = function (shader, renderer) {
            base.call(this, shader, renderer)
            Object.assign(shader.uniforms, optics)
            if (tag === 'floor') {
                // Meter the sweep for the projector, letting ambient room light fall
                // behind the much more concentrated key. The photo meters separately.
                shader.fragmentShader =
                    skyLight +
                    'uniform float projectedMix;\n' +
                    shader.fragmentShader.replace(
                        '#include <opaque_fragment>',
                        `
              outgoingLight*=1.-projectedMix*.67;
              if(loftUnit>0.) outgoingLight=outgoingLight*.48+diffuseColor.rgb*vec3(1.,.81,.58)*windowLight(beamPosition)*.89;
              #include <opaque_fragment>`
                    )
            }
            shader.vertexShader =
                'varying vec3 beamPosition;\n' +
                shader.vertexShader.replace(
                    '#include <project_vertex>',
                    '#include <project_vertex>\nbeamPosition=(modelMatrix*vec4(transformed,1.)).xyz;'
                )
            shader.fragmentShader =
                lightingGLSL +
                '\nvarying vec3 beamPosition;\n' +
                shader.fragmentShader.replace('#include <lights_fragment_begin>', pointLighting)
        }
    }
    const rim = new T.DirectionalLight(0xffdfc4, 1.8),
        key = new T.DirectionalLight(0xfff0d9, 1.2)
    rim.position.set(0, 2, -2)
    key.position.set(-3, 4, 1)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.bias = -0.00045
    world.add(subject, room, rim, key, new T.HemisphereLight(0xffffff, 0x858189, 0.38))
    const lcd = new T.CanvasTexture($('beauty'))
    lcd.colorSpace = T.SRGBColorSpace
    lcd.minFilter = T.LinearFilter
    lcd.generateMipmaps = false
    const floor = new T.Mesh(new T.PlaneGeometry(100, 100), new T.MeshStandardMaterial({color: 0x17151a, roughness: 0.36, metalness: 0.28}))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    floor.material.onBeforeCompile = shader => {
        shader.vertexShader =
            'varying vec3 setP;\n' +
            shader.vertexShader.replace(
                '#include <project_vertex>',
                '#include <project_vertex>\nsetP=(modelMatrix*vec4(transformed,1.)).xyz;'
            )
        shader.uniforms.loftUnit = loftUnit
        shader.fragmentShader =
            skyLight +
            'varying vec3 setP;\n' +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
      float intensity=exp(-.105*dot(setP.xz,setP.xz)/max(.01,abs(setP.y)+.25));
      if(loftUnit>0.)outgoingLight*=.37+windowLight(setP)*1.13;
      else outgoingLight*=.084+.38*intensity;
      #include <opaque_fragment>
   `
            )
    }
    const floorMap = finish(floor.material, 'concrete', 1, 'floor')
    const grid = new T.GridHelper(24, 48, 0x4b5056, 0x353940)
    const line = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({color: 0xff8729, dashSize: 0.045, gapSize: 0.022}))
    world.add(floor, grid, line)
    const profile = [
        [2, 0.0],
        [-0.73, 0],
    ]
    for (let i = 1; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 0.5
        profile.push([-0.73 - 0.37 * Math.sin(a), 0.37 * (1 - Math.cos(a))])
    }
    profile.push([-1.1, 2.5])
    const points = [],
        indices = []
    for (const [z, y] of profile) {
        const a = points.length / 3
        points.push(-1.53, y, z, 1.53, y, z)
        if (a) indices.push(a - 2, a - 1, a, a, a - 1, a + 1)
    }
    const shape = new T.BufferGeometry()
    shape.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    shape.setIndex(indices)
    shape.computeVertexNormals()
    // A deeper sweep leaves clearance behind tall rear lights on the tabletop.
    const tableShape = shape.clone()
    const verts = tableShape.attributes.position
    for (let i = 2; i < verts.count; i++) verts.setZ(i, verts.getZ(i) - 1.48)
    tableShape.computeVertexNormals()
    const paper = new T.Mesh(shape, new T.MeshStandardMaterial({side: T.DoubleSide}))
    room.add(paper)
    paper.receiveShadow = true
    paper.material.roughness = 0.67
    const reflect = polishedFloor(gl, world, paper)
    receivePattern(paper.material, 'floor')
    const sweepMap = finish(paper.material, 'paper', 1, 'sweep')
    const legs = new T.Group()
    room.add(legs)
    function block(x, y, z, a, b, c) {
        const m = new T.Mesh(new T.BoxGeometry(a, b, c), new T.MeshStandardMaterial({color: 0x343941, metalness: 0.48, roughness: 0.46}))
        finish(m.material, 'enamel', 2.8)
        m.position.set(x, y, z)
        legs.add(m)
    }
    block(0, -0.05, -0.29, 3.06, 0.09, 4.58)
    for (const x of [-1.32, 1.32]) for (const z of [-2.33, 1.8]) block(x, -1.21, z, 0.065, 2.42, 0.065)
    const hardware = stageHardware()
    room.add(hardware)
    soundstage(hardware)
    stageDressing(hardware)
    const dolly = cameraDolly()
    room.add(dolly.root)
    const loft = portraitLoft()
    room.add(loft)
    const prep = prepRoom()
    room.add(prep)
    atelier(legs, prep)
    const table = legs.getObjectByName('Object / shooting-table')
    for (const o of [...legs.children]) if (o.isMesh && o.geometry.type === 'BoxGeometry' && !o.isInstancedMesh) table.add(o) // its top and legs
    const box = new T.Group()
    room.add(box)
    const benchBase = bench(box),
        platter = new T.CircleGeometry(1.118, 128).rotateX(-Math.PI / 2)
    const tent = benchBase.getObjectByName('Object / light-box')
    const lead = tether()
    room.add(lead.root)
    const rail = macroRail()
    world.add(rail.group)
    const edge = new T.MeshStandardMaterial({color: 0x292728, metalness: 0.49, roughness: 0.3})
    const fabric = new T.MeshBasicMaterial({side: T.DoubleSide, color: 0xffdeac, toneMapped: false})
    fabric.onBeforeCompile = shader => {
        shader.fragmentShader =
            'varying vec2 scrim;\n' +
            shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
       float lamp=pow(max(0.,1.-abs(scrim.y-.6)*1.53),.55);
       float seam=pow(abs(2.*scrim.x-1.),7.);
       outgoingLight*=.44+.61*lamp+.25*seam;
       #include <opaque_fragment>`
            )
        shader.vertexShader =
            'varying vec2 scrim;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nscrim=uv;')
    }
    finish(fabric, 'silk', 2, 'uv', 0.9)
    fabric.name = 'Silk'
    fabric.userData.live = true
    function piece(parent, x, y, z, w, h, l, mat = edge) {
        const obj = new T.Mesh(new T.BoxGeometry(w, h, l), mat)
        obj.position.set(x, y, z)
        parent.add(obj)
        return obj
    }
    for (const i of [-1, 1]) {
        for (const j of [-1, 1]) {
            piece(tent, i * 2.27, 1.18, j * 1.84, 0.052, 2.36, 0.052)
            for (const h of [0.02, 2.36]) piece(tent, i * 2.27, h, j * 1.84, 0.105, 0.13, 0.105)
        }
        for (const h of [0.01, 2.36]) piece(tent, i * 2.27, h, 0, 0.068, 0.066, 3.73)
        piece(tent, i * 2.26, 1, 0, 0.01, 2.68, 3.65, fabric)
    }
    piece(tent, 0, 2.36, -1.84, 4.55, 0.065, 0.055)

    piece(tent, 0, 1, -1.84, 4.5, 2.68, 0.055, fabric)
    const backdropBar = piece(room, 0, 2.49, -2.59, 3.29, 0.052, 0.055)
    for (const i of [-1, 1]) {
        piece(legs, i * 1.49, 1.24, -2.62, 0.04, 2.48, 0.04)
        piece(legs, i * 1.49, 2.45, -2.6, 0.084, 0.14, 0.12)
    }
    const rigs = Array.from({length: MAX + 1}, (_, i) => {
        const g = makeGear(i === MAX ? 'camera' : 'softbox')
        if (i === MAX) {
            const screen = new T.Mesh(new T.PlaneGeometry(0.077, 0.049), new T.MeshBasicMaterial({map: lcd, toneMapped: false}))
            screen.name = 'Live display'
            screen.position.set(0.012, -0.006, 0.1867)
            g.group.children[0].add(screen)
        }
        g.group.traverse(m => {
            if (m.isMesh) {
                m.castShadow = true
                m.receiveShadow = true
            }
        })
        world.add(g.group)
        g.group.userData.index = i
        const b = document.createElement('button')
        b.dataset.fixture = String(i)
        $('badges').append(b)
        return {...g, b, kit: new Map([['softbox', g]])}
    })
    // Camera-to-subject rays and the true rectangle at focus distance.
    const finder = new T.LineSegments(
        new T.BufferGeometry(),
        new T.LineBasicMaterial({color: 0xffab60, transparent: true, opacity: 0.79, depthTest: false, toneMapped: false})
    )
    finder.frustumCulled = false
    finder.renderOrder = 9
    world.add(finder)
    const cameraGuides = () => {
        finder.visible = selection === MAX && !detail
        if (!finder.visible) return
        const origin = s.camPos,
            forward = s.target.clone().sub(origin)
        const height = forward.length() * Math.tan(0.5 * s.fov * rad)
        const right = forward
            .clone()
            .cross(v(0, 1, 0))
            .normalize()
        const up = right.clone().cross(forward).normalize()
        const corners = [
            [-1, -1],
            [-1, 1],
            [1, 1],
            [1, -1],
        ].map(([x, y]) =>
            s.target
                .clone()
                .addScaledVector(right, height * s.aspect * x)
                .addScaledVector(up, height * y)
        )
        finder.geometry.setFromPoints(corners.flatMap((p, i) => [origin, p, p, corners[(i + 1) % 4]]))
    }
    const shadowTex = document.createElement('canvas')
    shadowTex.width = shadowTex.height = 128
    const ctx = shadowTex.getContext('2d'),
        grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    grad.addColorStop(0, '#000d')
    grad.addColorStop(0.45, '#0008')
    grad.addColorStop(1, '#0000')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 128, 128)
    const shadow = new T.Mesh(
        new T.PlaneGeometry(1.3, 1.1),
        new T.MeshBasicMaterial({map: new T.CanvasTexture(shadowTex), transparent: true, depthWrite: false})
    )
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.002
    room.add(shadow)
    const pads = Array.from({length: MAX + 1}, () => {
        const pad = shadow.clone()
        pad.material = shadow.material.clone()
        pad.material.opacity = 0.55
        room.add(pad)
        return pad
    })
    const under = shadow.clone()
    room.add(under)
    const casePad = shadow.clone()
    room.add(casePad)
    let cameraWire
    const offset = v()
    let unitsPerPixel = 0
    let lastFinish,
        yaw = 0,
        pitch = 0,
        top = false,
        zoom = 1,
        drag,
        model,
        s,
        center,
        distance,
        selection,
        dirty = true
    const ray = new T.Raycaster()
    function update(group, state, ctr, d, index) {
        state = {...state, lamps: state.lamps.map(resolve)}
        // Magnify the working area in the schematic for tiny subjects. Ratios and
        // normalized drag coordinates stay identical to the optical scene.
        furnished = locationID(state)
        place = opened[state.place]?.paint ? opened[state.place] : null
        if (state.place && !place) openRoom(state.place)
        if (place) furnished = 'place'
        const layout = furnished
            ? 'Tabletop'
            : state.stage === 'auto'
              ? d < 0.07
                  ? 'Light box'
                  : d < 0.85
                    ? 'Tabletop'
                    : d < 3
                      ? 'Studio'
                      : 'Soundstage'
              : state.stage
        const macro = layout === 'Light box',
            table = layout === 'Tabletop'
        if (layout !== layoutName || group !== model) {
            offset.setScalar(0)
            yaw = 0
            pitch = 0
            zoom = 1
            detail = false
            layoutName = layout
            around = null
        }
        loft.visible = layout === 'Studio'
        hardware.visible = layout === 'Soundstage'
        hardware.scale.setScalar(1)
        hardware.position.y = -0.005
        box.visible = macro
        backdropBar.visible = table
        const k = place ? 1 : table || macro ? Math.max(1, 0.165 / d) : Math.max(1, 1.3 / d)
        world.environment = plainRoom
        if (place) {
            const {moved} = place.sync(world, group, d, state.lamps, state.solo, pose, ctr, group !== model || turned !== group.rotation.y)
            turned = group.rotation.y
            if (moved || !place.env) lightRoom()
            world.environment = place.env.texture
        }
        d *= k
        ctr = ctr.clone().multiplyScalar(k)
        s = {...state, camPos: state.camPos.clone().multiplyScalar(k), target: state.target.clone().multiplyScalar(k)}
        center = ctr
        distance = d
        selection = index
        if (group !== model || lastFinish !== group.userData.finish) {
            lastFinish = group.userData.finish
            model = group
            subject.traverse(m => {
                if (m.isMesh) m.material.dispose()
            })
            subject.clear()
            group.updateWorldMatrix(true, true)
            const inv = group.matrixWorld.clone().invert()
            group.traverse(m => {
                if (!m.isMesh || !m.visible) return
                const mat = [].concat(m.material)[0],
                    color = mat?.color?.clone() || new T.Color(0x999999)
                if (mat?.bodyField) color.set(0xdba047)
                else if (mat?.transmission > 0.3) color.set(0x334155)
                if (m.name.startsWith('Round brilliant')) color.set(0xf0f3ff)
                const copy = new T.Mesh(
                    m.geometry,
                    new T.MeshStandardMaterial({
                        color,
                        metalness: Math.min(1, mat?.metalness || 0),
                        roughness: Math.max(0.09, mat?.roughness || 0.15),
                        side: T.DoubleSide,
                        map: mat?.map || null,
                    })
                )
                if (mat?.transmission > 0.3 && !mat.bodyField) {
                    copy.material.transparent = true
                    copy.material.opacity = 0.26
                    copy.material.depthWrite = false
                }
                if (m.name.startsWith('Round brilliant')) {
                    copy.material.roughness = 0.035
                    copy.material.metalness = 0.95
                    copy.material.envMapIntensity = 1.85
                    copy.material.flatShading = true
                }
                if (mat?.bodyField) {
                    copy.material.emissive.set(0x5b2800)
                    copy.material.metalness = 0.24
                    copy.material.roughness = 0.13
                    copy.material.color.set(0xce7017)
                }
                receivePattern(copy.material, 'subject')
                copy.matrixAutoUpdate = false
                copy.matrix.multiplyMatrices(inv, m.matrixWorld)
                copy.castShadow = true
                copy.receiveShadow = true
                subject.add(copy)
            })
        }
        subject.rotation.copy(group.rotation)
        const tableScale = d,
            floorY = place
                ? place.floorY
                : furnished
                ? -2.65 * d
                : loft.visible
                  ? -1.26 * d
                  : macro
                    ? -0.45 * d
                    : table
                      ? -Math.min(0.74, tableScale * 2.6)
                      : -0.008
        paper.geometry = macro ? platter : table ? tableShape : shape
        paper.scale.set(
            macro ? 1.48 : table ? 1 : hardware.visible ? 1.42 : 2.25,
            macro ? 0.83 : hardware.visible ? 0.424 : 1,
            macro ? 1 : table ? 1 : hardware.visible ? 1.97 : 1.65
        )
        if (macro) paper.scale.setScalar(1)
        loftUnit.value = loft.visible ? d : 0
        paper.position.y = loft.visible ? -1.256 : 0
        paper.rotation.y = hardware.visible ? 0.79 : 0
        if (loft.visible) paper.scale.set(1.17, 1.3, 2.26)
        key.position.set(-3.4, 6, 2.8).multiplyScalar(d)
        Object.assign(key.shadow.camera, {left: -4 * d, right: 4 * d, bottom: -4 * d, top: 4 * d, near: 0.02 * d, far: 14 * d})
        if (loft.visible) key.position.set(-4.3, 3, 2.77).multiplyScalar(d)
        key.shadow.normalBias = 0.005 * d
        key.shadow.camera.updateProjectionMatrix()
        prep.position.y = floorY / d
        room.scale.setScalar(tableScale)
        legs.visible = table
        legs.scale.y = -floorY / tableScale / 2.6
        paper.material.color.set(loft.visible ? 0xa79686 : macro ? 0x18181b : hardware.visible ? 0x574e49 : s.bg)
        paper.material.roughness = hardware.visible ? 0.53 : macro ? 0.26 : 0.67
        world.environmentIntensity = loft.visible ? 0.77 : hardware.visible ? 0.49 : 0.58
        const projected = s.lamps.some((lamp, i) => lamp.pattern && (s.solo < 0 ? lamp.on : s.solo === i))
        optics.projectedMix.value = projected ? 1 : 0
        if (table && projected) {
            const source = s.lamps.find((l, i) => l.pattern && (s.solo < 0 ? l.on : s.solo === i))
            key.position
                .copy(pose(source, d, ctr).pos)
                .normalize()
                .multiplyScalar(6 * d)
        }
        key.intensity = projected ? 0.32 : hardware.visible ? 0.72 : 1.25
        rim.intensity = hardware.visible ? 1.3 : 1.9
        floor.material.color.set(loft.visible ? 0xbfa07f : macro ? 0x524e4b : table ? 0x655849 : 0x302d2e)
        shadow.position.y = loft.visible ? 0.018 : 0.002
        shadow.scale.set(hardware.visible ? 0.65 : 1, hardware.visible ? 2.33 : 1, 1)
        shadow.rotation.z = -group.rotation.y
        subject.scale.copy(group.scale).multiplyScalar(k)
        floor.position.y = floorY
        floor.scale.setScalar(Math.max(d, 1))
        grid.position.y = floorY + 0.0003
        grid.scale.setScalar(tableScale * 1.8)
        const ground = macro ? 'bench' : loft.visible ? 'oak' : table ? 'deck' : 'concrete'
        const density = macro ? 0.23 : loft.visible ? 0.26 : hardware.visible ? 0.78 : 0.138
        floorMap.use(ground, (density * floor.scale.x) / d, 1)
        const finishId = s.surface || 'auto'
        const stock = finishId === 'auto' ? (hardware.visible ? 'concrete' : 'paper') : finishId
        const swatch = swatches[stock]
        if (!macro && finishId !== 'auto') {
            paper.material.color.set(s.bg)
            if (swatch) paper.material.roughness = swatch[3]
        }
        sweepMap.use(stock, ((swatch?.[4] || 1) * paper.scale.x) / (s.textureScale || 1), macro ? 0 : (s.textureAmount ?? 1))
        focus.copy(ctr)
        focus.y += macro ? 0.14 * d : -0.02 * d
        under.visible = table || macro || loft.visible
        casePad.visible = table
        under.position.set(0, floorY / d + 0.003, 0)
        under.scale.set(table ? 4.33 : 5.42, 5.2, 1)
        casePad.position.set(-3.38, floorY / d + 0.004, -3.2)
        casePad.scale.set(2.1, 2.35, 1)
        if (loft.visible) {
            under.position.y += 0.012
            under.scale.set(1.58, 1.85, 1)
        }
        pads.forEach(p => (p.visible = false))
        let extent = d * 3.18
        function item(i, label, pos, aim, w, h, clr, on) {
            const r = rigs[i]
            r.group.visible = true
            r.b.hidden = false
            r.b.textContent = label
            r.b.title = label
            r.b.setAttribute('aria-label', label)
            r.b.classList.toggle('on', i === selection)
            r.b.style.opacity = on ? 1 : 0.57
            const l = s.lamps[i]
            let kind =
                l?.source ||
                l?.kind ||
                (loft.visible && i === 0 && l?.elevation < 65
                    ? 'octa'
                    : l?.elevation >= 65 || /silk|raft/i.test(l?.name)
                      ? 'silk'
                      : hardware.visible
                        ? 'panel'
                        : 'softbox')
            if (isProjector(l)) kind = 'projector'
            if (i !== MAX) {
                if (!r.kit.has(kind)) {
                    const extra = l.source ? fixture(kind) : makeGear(kind)
                    extra.group.userData.index = i
                    if (!l.source)
                        extra.group.traverse(m => {
                            if (m.isMesh) m.castShadow = m.receiveShadow = true
                        })
                    world.add(extra.group)
                    r.kit.set(kind, extra)
                }
                if (r.group !== r.kit.get(kind).group) {
                    r.group.visible = false
                    Object.assign(r, r.kit.get(kind))
                    r.group.visible = true
                }
            }
            if (l?.source) r.updateSource(l, pos, aim, d, floorY, on, selection === i, true)
            else
                r.update(
                    pos,
                    aim,
                    w,
                    h,
                    floorY,
                    clr,
                    on,
                    selection === i,
                    (l?.roll || 0) * rad,
                    hardware.visible ? 1.19 * d : macro ? 2.36 * d : 0,
                    hardware.visible ? 2.33 : macro ? 1 : furnished ? 1.49 : table ? 0.86 : 1,
                    table ? d : 0,
                    l?.pattern
                )
            if (l) {
                const g = r.group.children[0]
                const f = opticsFrame({quaternion: l.source ? opticalPose(pos, aim, l) : g.quaternion, position: pos}, l)
                optics.opticalFrame.value[i].copy(f.matrix)
                optics.projector.value[i].copy(f.params)
            }
            if (
                furnished &&
                i !== MAX &&
                (i === 0 || ((l.name === 'Edge strip' || l.name === 'Bounce card') && selection !== i) || l.straight)
            ) {
                r.group.visible = false
                r.b.hidden = i !== 0 && selection !== i
            }
            if (!macro && r.group.children[1].visible) {
                const pad = pads[i]
                pad.visible = true
                pad.position.copy(pos).multiplyScalar(1 / d)
                pad.position.y = floorY / d + 0.011
                const size = hardware.visible ? 0.26 : table ? 1.42 : 0.92
                const pivot = r.group.children[1].getObjectByName('Stand • tilt joint')
                if (pivot) {
                    pad.position.x += pivot.position.x / d
                    pad.position.z += pivot.position.z / d
                }
                pad.scale.set(size, size, 1)
            }
            r.b.dataset.kind = i === MAX ? 'camera' : kind
            extent = Math.max(extent, pos.distanceTo(ctr) + Math.max(w, h) * 0.4)
            if (i === selection) {
                line.geometry.setFromPoints([pos, aim])
                line.geometry.computeBoundingSphere()
                line.material.dashSize = d * 0.08
                line.material.gapSize = d * 0.05
                line.computeLineDistances()
            }
        }
        for (let i = 0; i < MAX; i++) {
            const l = s.lamps[i]
            bank[i].intensity = 0
            optics.projector.value[i].x = 0
            if (!l) {
                rigs[i].group.visible = false
                rigs[i].b.hidden = true
                continue
            }
            const {pos, aim} = pose(l, d, ctr)
            const bulb = bank[i]
            bulb.position.copy(pos).lerp(aim, 0.14)
            bulb.color.set(l.color)
            if (s.solo < 0 ? l.on : s.solo === i)
                bulb.intensity = (hardware.visible ? 0.43 : macro ? 0.47 : 0.75) * d * d * Math.min(8, 2 ** l.ev * Math.sqrt(l.w * l.h))
            if (l.pattern) bulb.intensity *= l.pattern === 6 ? 3.5 : 7.8
            bulb.distance = l.source ? 8 * d : 5 * d
            item(i, l.name, pos, aim, l.w * d, l.h * d, new T.Color(l.color), s.solo < 0 ? l.on : s.solo === i)
        }
        item(MAX, 'Camera', s.camPos, s.target, 0.12, 0.08, new T.Color(0xffffff), true)
        const body = rigs[MAX].group
        lead.root.visible = table
        if (table) lead.update(body, d, floorY / d)
        rail.group.visible = macro
        dolly.root.visible = hardware.visible
        body.children[1].visible = !macro && !hardware.visible
        if (hardware.visible && s.camPos.y < 0.146 * d) {
            body.children[1].visible = true
            dolly.root.visible = false
        }
        if (dolly.root.visible) dolly.align(body, d)
        if (macro) {
            const mount = v(0, -0.051, 0.151).applyQuaternion(body.children[0].quaternion).add(s.camPos)
            rail.group.scale.setScalar(d)
            rail.group.position.set(mount.x, floorY, mount.z)
            rail.group.rotation.y = Math.atan2(s.camPos.x - s.target.x, s.camPos.z - s.target.z)
            const h = Math.max(0.02, (mount.y - floorY) / d - 0.36)
            rail.neck.scale.y = h * 0.6
            rail.neck.position.y = 0.36 + h * 0.3
            rail.collar.position.y = 0.36 + h * 0.59
            rail.upper.position.y = 0.36 + h * 0.8
            rail.upper.scale.y = h * 0.4
        }
        const lcdMesh = rigs[MAX].group.getObjectByName('Live display')
        lcdMesh.scale.set(Math.min(1, (s.aspect / 0.077) * 0.049), Math.min(1, 0.077 / 0.049 / s.aspect), 1)
        room.visible = !furnished
        floor.visible = !furnished
        locations.sync(s, d, ctr, pose)
        if (cameraWire) cameraWire.visible = !!furnished && !place
        if (furnished && !place) {
            const cam = s.camPos.clone().divideScalar(d)
            const wireKey = [...cam.toArray(), d].join(',')
            if (cameraWire?.name !== wireKey) {
                if (cameraWire) {
                    world.remove(cameraWire)
                    cameraWire.geometry.dispose()
                    cameraWire.material.dispose()
                }
                const a = cam.clone().add(v(-0.27, 0, 0.04))
                const path = new T.CatmullRomCurve3([
                    a,
                    a.clone().add(v(-0.25, 0, 0.02)),
                    a.clone().add(v(-0.58, -0.22, 0.08)),
                    v(a.x - 0.95, -2.29, cam.z + 0.59),
                    v(a.x - 1.35, -2.63, cam.z + 1.2),
                    v(a.x - 2.9, -2.63, cam.z + 2.4),
                    v(a.x - 5, -2.63, cam.z + 2.12),
                    v(a.x - 7, -2.63, cam.z + 2.66),
                    v(a.x - 12, -2.63, cam.z + 3.3),
                ])
                cameraWire = new T.Mesh(new T.TubeGeometry(path, 54, 0.022, 8), new T.MeshStandardMaterial({color: 0x181819}))
                const vertices = cameraWire.geometry.attributes.position
                for (let j = 0; j < vertices.count; j++) vertices.setY(j, Math.max(-2.646, vertices.getY(j)))
                cameraWire.name = wireKey
                cameraWire.scale.setScalar(d)
                world.add(cameraWire)
            }
        }
        if (furnished) {
            loftUnit.value = 0
            if (furnished === 'skylight') key.position.set(-0.59, 10, 0.32).multiplyScalar(d)
            else key.position.set(-6, 9, 2.1).multiplyScalar(d)
            Object.assign(key.shadow.camera, {left: -11 * d, right: 11 * d, top: 11 * d, bottom: -11 * d, far: 29 * d})
            key.shadow.camera.updateProjectionMatrix()
            world.environmentIntensity = place ? 1 : 0.37
            key.intensity = place ? 0 : 1.18
            rim.intensity = place ? 0 : 0.82
            for (const [i, light] of bank.entries())
                light.intensity *= i === 0 ? (furnished === 'foliage' ? 0.012 : furnished === 'blinds' ? 0.082 : 0.39) : 0.18
        }
        s.extent = place ? place.plan : furnished ? 6.9 * d : Math.max(0.165, extent)
        dirty = true
    }
    /** The light of the walk-in studio, for the equipment and the product in it */
    function lightRoom() {
        const {width, height, data} = place.surroundings(),
            map = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType),
            maker = new T.PMREMGenerator(gl)
        map.mapping = T.EquirectangularReflectionMapping
        map.needsUpdate = true
        place.env?.dispose()
        place.env = maker.fromEquirectangular(map)
        map.dispose()
        maker.dispose()
    }
    /** How far to walk around the set, at first, until no light stands between the eye and the product */
    let around = null
    function clearView(az, el, range, look) {
        for (const turn of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.3, -1.3, 1.7, -1.7]) {
            const a = az + turn,
                from = v(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el))
                    .multiplyScalar(range)
                    .add(look),
                ahead = look.clone().sub(from)
            const free = s.lamps.every((l, i) => {
                const to = rigs[i].group.position.clone().sub(from),
                    along = to.dot(ahead) / ahead.lengthSq()
                if (along <= 0 || along >= 1) return true
                // beside the line of sight by its own half width, and half the product's
                return to.addScaledVector(ahead, -along).length() > (Math.hypot(l.w, l.h) / 2 + 0.3 * (1 - along) + 0.25) * distance
            })
            if (free) return turn
        }
        return 0
    }
    function draw() {
        const w = view.clientWidth,
            h = view.clientHeight
        if (!dirty || !w || !h || !s) return
        dirty = false
        if (view.dataset.res !== w + 'x' + h) {
            view.dataset.res = w + 'x' + h
            gl.setSize(w, h, false)
        }
        grid.visible = top && !place
        hardware.visible = !top && (s.stage === 'Soundstage' || (s.stage === 'auto' && distance >= 3))
        const small = $('rigSlot').contains($('set'))
        // Give wide views enough vertical detail while retaining the camera handle.
        const wide = hardware.visible,
            macro = box.visible,
            table = legs.visible
        const mode = document.body.dataset.mode
        if (mode !== modeName) {
            detail = false
            modeName = mode
            offset.setScalar(0)
            zoom = 1
            yaw = pitch = 0
        }
        const ratio = w / h,
            d = distance
        const look = focus.clone()
        const overview =
            furnished === 'skylight'
                ? [-0.29, -0.04, 15.65, 40, 1.38]
                : place
                  ? place.walk.map((x, i) => (i === 2 || i === 4 ? x / d : x))
                  : furnished
                  ? [-0.332, 0.118, 15.55, 41, 1.39]
                  : s.lamps[0]?.source && !wide && !macro
                    ? [0.54, 0.27, 8, 43, 0.33]
                    : wide
                      ? [1.185, 0.086, 3.08, 33, 0.348]
                      : macro
                        ? [-0.12, 0.41, 9.26, 44, 0.36]
                        : table
                          ? [-0.071, 0.21, 8.2, 40, 0.2]
                          : [0.254, 0.123, 7.48, 47, 0.43]
        const [az, el, range, fov, cy] = overview
        if (wide && !small && around === null) around = clearView(az, el, range * d, v(0, cy * d, 0))
        const sight = s.camPos.clone().sub(s.target)
        const inspecting = detail && selection === MAX
        const a = yaw + (inspecting ? Math.atan2(sight.x, sight.z) - 0.56 : az + (wide && !small ? around : 0)),
            b = T.MathUtils.clamp((inspecting ? 0.43 : el) + pitch, furnished === 'skylight' ? -0.13 : 0.04, 1.5)
        const dir = v(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
        if (top) {
            eye = plan
            const scale = (s.extent * 1.13) / zoom / Math.min(1, ratio)
            unitsPerPixel = (2 * scale) / h
            look.add(offset)
            eye.up.set(0, 0, -1)
            eye.position.copy(look).add(v(0, d * 10, 0))
            eye.lookAt(look)
            eye.left = -scale * ratio
            eye.right = -eye.left
            eye.top = scale
            eye.bottom = -scale
            eye.near = 0.01 * d
            eye.far = d * 40
        } else {
            eye = walk
            eye.up.set(0, 1, 0)
            const target = rigs[selection]
            const close = detail && target?.group.visible
            let dist =
                ((range * d) / zoom) * (furnished ? 1.19 / Math.min(1, ratio) : Math.max(1, (wide ? 1.38 : macro ? 0.94 : 1.19) / ratio))
            look.y = cy * d
            if (macro && !close) look.addScaledVector(v(Math.cos(a), 0, -Math.sin(a)), 0.69 * d)
            if (furnished && !place && !close && !inspecting) look.x -= 0.48 * d
            if (wide && !close && !small && mode === 'set') look.addScaledVector(v(Math.cos(a), 0, -Math.sin(a)), -0.14 * d)
            if (close) {
                look.copy(target.group.position)
                const lamp = s.lamps[selection]
                const head = target.group.children[0],
                    fit = Math.max(1, 1 / ratio) / zoom
                if (lamp?.kind === 'spot') {
                    const span = Math.max(0.0264, Math.min(lamp.w * d, 0.64 * head.scale.x))
                    const arc = yaw - 0.97,
                        tilt = 0.24 + pitch
                    dir.set(Math.sin(arc) * Math.cos(tilt), Math.sin(tilt), -Math.cos(arc) * Math.cos(tilt)).applyQuaternion(
                        head.quaternion
                    )
                    // a projector is longer, and its plate stands out at the top
                    const long = isProjector(lamp)
                    look.add((long ? v(0, span * 0.36, span * 0.7) : v(0, 0, span * 0.26)).applyQuaternion(head.quaternion))
                    dist = span * (long ? 5 : 3.28) * fit
                } else if (lamp) dist = Math.max(0.14, d * Math.max(lamp.w, lamp.h) * 1.98) * fit
                else {
                    dist = 0.409 * head.scale.x * fit
                    look.add(v(0, -0.022, 0.119).multiplyScalar(head.scale.x).applyQuaternion(head.quaternion))
                }
            }
            unitsPerPixel = (2 * dist * Math.tan(fov * rad * 0.5)) / h
            look.add(offset)
            eye.position.copy(dir).multiplyScalar(dist).add(look)
            if (place) place.keepInside(eye.position)
            eye.lookAt(look)
            eye.fov = fov
            eye.aspect = ratio
            eye.near = Math.min(0.065 * d, 0.08 * dist)
            eye.far = 55 * d
        }
        prep.visible = !top && !small && table && eye.position.z > -4 * d
        loft.visible = layoutName === 'Studio' && !top && eye.position.z > -4 * d && eye.position.x > -4.27 * d
        eye.updateProjectionMatrix()
        eye.updateMatrixWorld()
        line.visible = !s.lamps[selection]?.source && selection !== MAX && (!wide || $('badges').classList.contains('show'))
        cameraGuides()
        if (locations.current?.group.userData.location === 'skylight') locations.current.emitter.visible = !top
        if (furnished) locations.reflect(gl, world, eye, look, d, !top && !small)
        else reflect(eye, look, d, wide ? 2 : 1, [floor, legs, benchBase, shadow, line, finder], !top && !small && (wide || macro))
        $('detail').classList.toggle('on', detail && !top)
        $('detail').disabled = top
        const labels = []
        for (const {group, b} of rigs) {
            if (!group.visible && !(furnished && group === rigs[0].group)) continue
            const behind = group.position.clone().applyMatrix4(eye.matrixWorldInverse).z >= 0
            const p = group.position.clone().project(eye)
            b.style.visibility = detail || behind || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.13 ? 'hidden' : ''
            let x = ((1 + p.x) * w) / 2,
                y = ((1 - p.y) * h) / 2
            x += x < w / 2 ? -20 : 20
            y -= 19
            const edge = b.offsetWidth / 2 + 4
            x = T.MathUtils.clamp(x, edge, w - edge)
            y = T.MathUtils.clamp(y, 15, h - 15)
            for (const pt of labels) if (Math.abs(pt.x - x) < 62 && Math.abs(pt.y - y) < 22) y += y + 24 > h - 14 ? -23 : 23
            b.style.left = x + 'px'
            b.style.top = y + 'px'
            labels.push({x, y})
        }
        lcd.needsUpdate = true
        if (place) place.paint(world, eye)
        else gl.render(world, eye)
    }
    function hit(e) {
        if (e.target.dataset.fixture !== undefined) return +e.target.dataset.fixture
        const r = view.getBoundingClientRect()
        ray.setFromCamera({x: (2 * (e.clientX - r.left)) / r.width - 1, y: 1 - (2 * (e.clientY - r.top)) / r.height}, eye)
        if (locations.current) {
            const hit = ray.intersectObjects(
                locations.current.group.children.filter(o => o.visible && o.userData.index !== undefined),
                true
            )[0]
            if (hit) {
                let o = hit.object
                while (o && o.userData.index == null) o = o.parent
                if (o) return o.userData.index
            }
        }
        let o = ray.intersectObjects(
            rigs.filter(r => r.group.visible).map(r => r.group),
            true
        )[0]?.object
        while (o && o.userData.index === undefined) o = o.parent
        return o?.userData.index ?? -1
    }
    function shift(dx, dy, base, rotation, step) {
        offset.copy(base).add(v(-dx * step, dy * step, 0).applyQuaternion(rotation))
        dirty = true
    }
    function begin(e, pan) {
        if (drag || !s) return
        if (!eye) return
        const i = pan || detail ? -1 : hit(e)
        pan = pan || (i < 0 && (top || e.shiftKey))
        drag = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            yaw,
            pitch,
            i,
            pan,
            base: offset.clone(),
            q: eye.quaternion.clone(),
            step: unitsPerPixel,
        }

        if (i >= 0) {
            if (e.target.dataset.fixture === undefined) document.getElementById('orbit').dispatchEvent(new CustomEvent('equipmentdrag'))
            const origin = rigs[i].group.position.clone()
            drag.pos = origin.clone().sub(center)
            drag.view = eye.clone()
            drag.view.updateMatrixWorld()
            drag.axis = e.shiftKey ? v(0, 1, 0) : null
            // A horizontal plane becomes ill-conditioned near the horizon. Use a
            // screen-facing plane there and constrain motion to the horizontal axis.
            drag.level = !top && Math.abs(eye.getWorldDirection(v()).y) < 0.14
            const normal = drag.level ? eye.getWorldDirection(v()) : v(0, 1, 0)
            drag.plane = new T.Plane().setFromNormalAndCoplanarPoint(normal, origin)
            drag.start = pointerWorld(e)
            select(i)
        }
    }
    function pointerWorld(e) {
        const r = view.getBoundingClientRect()
        ray.setFromCamera({x: (2 * (e.clientX - r.left)) / r.width - 1, y: 1 - (2 * (e.clientY - r.top)) / r.height}, drag.view)
        return ray.ray.intersectPlane(drag.plane, v())
    }
    function move(e) {
        if (!drag || drag.id !== e.pointerId) return
        const dx = e.clientX - drag.x,
            dy = e.clientY - drag.y
        if (drag.pan) {
            shift(dx, dy, drag.base, drag.q, drag.step)
            return
        }
        if (drag.i === -1) {
            if (!top) {
                yaw = drag.yaw - dx * 0.006
                pitch = T.MathUtils.clamp(drag.pitch + 0.005 * dy, -0.43, 1.38)
                dirty = true
            }
            return
        }
        const p = drag.pos.clone(),
            point = pointerWorld(e)
        if (drag.axis) p.y -= (dy * distance * 4) / view.clientHeight
        else if (point && drag.start) {
            const delta = point.sub(drag.start)
            delta.y = 0
            p.add(delta)
        } else return
        onEdit(
            drag.i,
            Math.atan2(p.x, p.z) / rad,
            Math.asin(T.MathUtils.clamp(p.y / Math.max(0.00001, p.length()), -1, 1)) / rad,
            p.length() / distance
        )
    }
    function magnify(factor) {
        zoom = T.MathUtils.clamp(zoom * factor, 0.32, 8)
        dirty = true
    }
    const nav = navigation(view, {
        begin,
        move,
        finish: () => (drag = null),
        zoom: magnify,
        reset: () => $('setHome').click(),
        pinch(dx, dy, factor) {
            if (!eye) return
            shift(dx, dy, offset, eye.quaternion, unitsPerPixel)
            magnify(factor)
        },
    })
    $('detail').onclick = () => {
        offset.setScalar(0)
        detail = !detail
        yaw = pitch = 0
        zoom = 1
        dirty = true
        draw()
    }
    view.ondblclick = e => {
        if (!view.classList.contains('panning') && !top && hit(e) >= 0) $('detail').click()
    }
    $('angles').onclick = e => {
        const btn = e.target.closest('[data-angle]')
        if (!btn) return
        offset.setScalar(0)
        top = btn.dataset.angle === 'Top'
        detail = false
        zoom = 1
        for (const b of $('angles').children) b.classList.toggle('on', b === btn)
        dirty = true
    }
    new ResizeObserver(() => (dirty = true)).observe(view)
    $('setHome').onclick = () => {
        around = null
        zoom = 1
        yaw = 0
        pitch = 0
        detail = false
        $('angles').firstElementChild.click()
        dirty = true
        draw()
    }
    $('labels').onclick = () => {
        $('badges').classList.toggle('show')
        $('labels').classList.toggle('on')
    }
    /** Compiles what `update` put in the set, without holding up the page. */
    const warm = () => compileBoth(gl, world, walk, locations.plane)
    return {update, draw, nav, warm, openRoom}
}
