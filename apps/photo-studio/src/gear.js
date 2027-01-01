import {finish} from './materials.js'
// Editor-only equipment. Dimensions and positions in meters. The optical surface
// stays at the group origin, so selecting or resizing a modifier never moves it.
import * as T from 'threepipe'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const {min, max, sin, cos, PI} = Math
const {clamp} = T.MathUtils
const up = vec(0, 1),
    X = vec(1),
    Z = vec(0, 0, 1)
const identity = new T.Quaternion()
const pitch = a => new T.Quaternion().setFromAxisAngle(X, a)
const black = 0x121316,
    carbon = 0x27292c,
    alloy = 0x484b50,
    rubber = 0x17181b
const nickel = 0xb4b7bc,
    trim = 0x75777b,
    orange = 0xff751a

function mesh(parent, geometry, material, name) {
    const object = new T.Mesh(geometry, material)
    object.name = name
    parent.add(object)
    return object
}

// Each family of parts has one draw call. Edits reuse instance buffers, even
// when a boom folds away or a spotlight changes diameter.
function parts(parent, geometry, count, name, luminous = false) {
    const material = luminous
        ? new T.MeshBasicMaterial({toneMapped: false})
        : new T.MeshStandardMaterial({metalness: 0.42, roughness: 0.37})
    if (!luminous) {
        const preset =
            name.includes('knurling') || name.includes('grip')
                ? ['rubber', 5.6, 0.58]
                : name.includes('carbon')
                  ? ['carbon', 6, 0.76]
                  : /magnesium|locks|monolight|barn doors|barrel|flash body|honeycomb/.test(name)
                    ? ['enamel', 6.2, 0.78]
                    : ['aluminium', 4.7, 0.84]
        finish(material, preset[0], preset[1], 'local', preset[2])
        if (preset[0] === 'rubber') {
            material.roughness = 0.72
            material.metalness = 0.04
        }
    }
    const m = new T.InstancedMesh(geometry, material, count)
    m.name = name
    m.count = 0
    parent.add(m)
    const matrix = new T.Matrix4(),
        color = new T.Color()
    const center = vec(),
        size = vec(),
        q = new T.Quaternion(),
        delta = vec()
    function put(pos, rotation, w, h, d, tint) {
        m.setMatrixAt(m.count, matrix.compose(pos, rotation, size.set(w, h, d)))
        m.setColorAt(m.count++, color.set(tint))
    }
    return {
        start() {
            m.count = 0
        },
        box(x, y, z, w, h, d, tint, rot = identity) {
            put(center.set(x, y, z), rot, w, h, d, tint)
        },
        tube(a, b, r, tint) {
            delta.subVectors(b, a)
            const length = delta.length()
            if (length < 1e-7) return
            put(center.lerpVectors(a, b, 0.5), q.setFromUnitVectors(up, delta.divideScalar(length)), r, length, r, tint)
        },
        finish() {
            m.visible = m.count > 0
            m.instanceMatrix.needsUpdate = true
            if (m.instanceColor) m.instanceColor.needsUpdate = true
            // Keep raycasting and frustum culling accurate after the equipment moves.
            m.boundingBox = m.boundingSphere = null
        },
    }
}

const cylinders = (parent, count, name, segments = 16, luminous = false) =>
    parts(parent, new T.CylinderGeometry(1, 1, 1, segments), count, name, luminous)
const housings = (parent, count, name, round = 0.08) => parts(parent, new RoundedBoxGeometry(1, 1, 1, 1, round), count, name)

function cameraBody(head) {
    const body = housings(head, 48, 'Camera • magnesium body')
    const pads = housings(head, 2, 'Camera • grip')
    const lathe = cylinders(head, 72, 'Camera • optics and controls', 40)
    const grip = parts(head, new T.BoxGeometry(), 286, 'Camera • focus ring knurling')
    const focus = cylinders(head, 3, 'Camera • tally light', 24, true)
    const lens = (z, d, r, color) => lathe.tube(vec(0, 0, z), vec(0, 0, z + d), r, color)
    body.box(0, 0, 0.151, 0.132, 0.086, 0.053, carbon)
    pads.box(-0.051, -0.004, 0.137, 0.038, 0.081, 0.081, rubber)
    pads.box(0.056, -0.002, 0.153, 0.024, 0.075, 0.055, rubber)
    body.box(0, 0.034, 0.152, 0.137, 0.014, 0.055, black)
    body.box(0, 0.046, 0.155, 0.054, 0.025, 0.048, carbon)
    body.box(0, 0.059, 0.156, 0.022, 0.004, 0.021, trim)
    body.box(0, 0.047, 0.181, 0.038, 0.023, 0.021, rubber)
    body.box(0, 0.047, 0.192, 0.024, 0.014, 0.003, 0x35435b)
    body.box(0.012, -0.006, 0.18, 0.094, 0.062, 0.008, black)
    body.box(0.012, -0.006, 0.184, 0.082, 0.052, 0.003, 0x424e61)
    body.box(0.012, -0.029, 0.186, 0.075, 0.002, 0.001, trim)
    body.box(-0.047, 0.019, 0.182, 0.022, 0.007, 0.006, alloy)
    body.box(0, -0.044, 0.151, 0.064, 0.006, 0.04, alloy)
    body.box(0, -0.049, 0.151, 0.072, 0.006, 0.048, black)
    for (const x of [-0.045, 0.045]) {
        lathe.tube(vec(x, 0.04, 0.158), vec(x, 0.048, 0.158), 0.015, alloy)
        lathe.tube(vec(x, 0.048, 0.158), vec(x, 0.05, 0.158), 0.014, black)
        body.box(x, 0.0503, 0.148, 0.001, 0.001, 0.005, nickel)
        lathe.tube(vec(x * 1.48, 0.028, 0.154), vec(x * 1.6, 0.028, 0.154), 0.004, nickel)
    }
    lathe.tube(vec(-0.052, 0.034, 0.113), vec(-0.052, 0.041, 0.113), 0.009, trim)
    for (const y of [-0.028, -0.014, 0.004]) {
        const r = y > 0 ? 0.009 : 0.004
        lathe.tube(vec(-0.048, y, 0.176), vec(-0.048, y, 0.183), r, alloy)
    }
    focus.tube(vec(-0.059, 0.022, 0.178), vec(-0.059, 0.022, 0.182), 0.0018, orange)
    lens(0.015, 0.113, 0.037, rubber)
    for (const seg of [
        [0.004, 0.019, 0.041, black],
        [0.022, 0.002, 0.041, trim],
        [0.024, 0.006, 0.0415, carbon],
        [0.03, 0.003, 0.0415, orange],
        [0.033, 0.023, 0.041, black],
        [0.056, 0.002, 0.04, trim],
        [0.058, 0.018, 0.039, carbon],
        [0.076, 0.021, 0.0395, rubber],
        [0.097, 0.004, 0.039, alloy],
        [0.101, 0.014, 0.038, rubber],
        [0.115, 0.003, 0.037, trim],
        [0.118, 0.009, 0.036, carbon],
        [0.126, 0.003, 0.038, nickel],
        [0.002, 0.003, 0.04, alloy],
        [0.001, 0.002, 0.038, black],
    ])
        lens(...seg)
    for (const [z, length, radius] of [
        [0.045, 0.02, 0.041],
        [0.087, 0.018, 0.0395],
    ]) {
        for (let i = 0; i < 72; i++) {
            const a = (i * 2 * PI) / 72
            grip.box(radius * sin(a), radius * cos(a), z, 0.0015, 0.0014, length, carbon, new T.Quaternion().setFromAxisAngle(Z, -a))
        }
    }
    // Twin controls, a locking hot shoe and rubber eyecup.
    for (const x of [-0.045, 0.045]) {
        for (let j = 0; j < 54; j++) {
            const a = (j * PI * 2) / 54
            grip.box(
                x + 0.015 * sin(a),
                0.044,
                0.158 + 0.015 * cos(a),
                0.00088,
                0.006,
                0.0009,
                0x252426,
                new T.Quaternion().setFromAxisAngle(up, a)
            )
        }
        lathe.tube(vec(x, 0.05, 0.158), vec(x, 0.0503, 0.158), 0.005, 0x39383a)
        body.box(x < 0 ? -0.01 : 0.01, 0.062, 0.156, 0.003, 0.003, 0.022, alloy)
        body.box(x < 0 ? -0.0085 : 0.0085, 0.0635, 0.156, 0.005, 0.001, 0.022, nickel)
        body.box(x < 0 ? -0.017 : 0.017, 0.047, 0.193, 0.006, 0.024, 0.006, rubber)
        for (const j of [-1, 1]) body.box(0, 0.047 + j * 0.01, 0.193, 0.033, 0.004, 0.006, rubber)
        for (const j of [-1, 1]) {
            lathe.tube(vec(x * 1.3, j * 0.032, 0.176), vec(x * 1.3, j * 0.032, 0.18), 0.0018, trim)
            body.box(x * 1.3, j * 0.032, 0.1802, 0.0024, 0.00034, 0.00032, black)
        }
        // Printed dial positions, modelled at the top surface.
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 256
        const g = canvas.getContext('2d')
        g.translate(128, 128)
        g.textAlign = 'center'
        g.font = 'bold 20px system-ui'
        const positions = x > 0 ? ['M', 'S', 'A', 'P', 'C1', 'C2', 'C3', 'B'] : ['0', '1', '2', '3', '±', '-3', '-2', '-1']
        for (let j = 0; j < 24; j++) {
            g.fillStyle = j === 0 ? '#ff8730' : '#f1efea'
            if (j % 3 === 0) g.fillText(positions[j / 3], 0, -72)
            g.fillRect(-2, -121, 4, j % 3 ? 7 : 15)
            g.rotate(PI / 12)
        }
        const tex = new T.CanvasTexture(canvas)
        tex.colorSpace = T.SRGBColorSpace
        tex.anisotropy = 4
        const decal = mesh(
            head,
            new T.PlaneGeometry(0.027, 0.027),
            new T.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false}),
            'Dial scale'
        )
        decal.position.set(x, 0.05056, 0.158)
        decal.rotation.x = -PI / 2
        decal.castShadow = false
    }
    for (const j of [-1, 1]) body.box(0.011, -0.052, 0.15 + j * 0.023, 0.079, 0.005, 0.0026, trim)
    body.box(0, -0.054, 0.15, 0.083, 0.006, 0.043, carbon)
    for (const y of [-0.028, -0.014, 0.004]) {
        const r = y > 0 ? 0.008 : 0.0036
        lathe.tube(vec(-0.048, y, 0.183), vec(-0.048, y, 0.184), r, rubber)
        lathe.tube(vec(-0.048, y, 0.184), vec(-0.048, y, 0.185), r * 0.53, trim)
    }
    // Thumb rest, gasket and latch on the media door.
    body.box(-0.0707, -0.003, 0.142, 0.0025, 0.059, 0.041, 0x25252a)
    body.box(-0.0723, -0.003, 0.142, 0.0012, 0.055, 0.038, black)
    body.box(-0.073, -0.003, 0.156, 0.001, 0.021, 0.005, trim)
    for (let j = 0; j < 12; j++) body.box(-0.0733, -0.012 + j * 0.0016, 0.156, 0.0012, 0.0008, 0.005, carbon)
    for (let j = 0; j < 5; j++)
        lathe.tube(vec(-0.005 + j * 0.0025, 0.061, 0.155), vec(-0.005 + j * 0.0025, 0.062, 0.155), 0.00078, 0xb48442)
    const glass = mesh(
        head,
        new T.SphereGeometry(0.033, 40, 14),
        new T.MeshPhysicalMaterial({color: 0x0e1b30, metalness: 0.62, roughness: 0.16, clearcoat: 0.8}),
        'Lens • front element'
    )
    glass.scale.z = 0.14
    glass.position.z = 0.0043
    const ring = mesh(
        head,
        new T.TorusGeometry(0.042, 0.0019, 8, 48),
        new T.MeshBasicMaterial({color: orange, toneMapped: false}),
        'Selected camera'
    )
    ring.position.z = 0.013
    for (const b of [body, pads, lathe, grip, focus]) b.finish()
    return (w, h, color, on, selected, scale) => {
        ring.visible = selected
        return vec(0, -0.051, 0.151).multiplyScalar(scale)
    }
}

// The strip has a physically narrow rear throat even at extreme aspect ratios.
// Each side of the cloth is a separate plane with its own hard edge.
function modifier(head, type) {
    const fabric = type === 'softbox'
    const silk = type === 'silk' || type === 'panel'
    const rails = cylinders(head, 64, 'Modifier • battens')
    const outline = cylinders(head, 8, 'Modifier • selection', 12, true)
    const faceMaterial =
        fabric || silk
            ? new T.MeshBasicMaterial({toneMapped: false})
            : new T.MeshStandardMaterial({
                  color: type === 'bounce' ? 0xe9e6dd : 0x111216,
                  roughness: 0.94,
                  side: T.DoubleSide,
              })
    const face = mesh(head, new T.PlaneGeometry(1, 1), faceMaterial, 'Modifier • face')
    face.rotation.y = PI
    if (fabric || silk) {
        faceMaterial.onBeforeCompile = shader => {
            shader.vertexShader =
                'varying vec2 across;\n' +
                shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nacross=position.xy*2.;')
            shader.fragmentShader =
                'varying vec2 across;\n' +
                shader.fragmentShader.replace(
                    '#include <opaque_fragment>',
                    `
                vec2 q=abs(across);
                float edge=max(q.x,q.y);
                float seam=smoothstep(.972,.985,edge)-smoothstep(.987,.994,edge);
                float wash=1.-.20*dot(q,q)-.23*smoothstep(.75,1.,edge)-.18*seam;
                outgoingLight*=wash*vec3(1.,.964,.906);
                #include <opaque_fragment>`
                )
        }
    }
    if (fabric || silk) finish(faceMaterial, 'silk', 1.56, 'uv', 0.72)
    if (silk) faceMaterial.side = T.DoubleSide
    let shell, driver, bezel
    if (fabric) {
        const cloth = new T.BufferGeometry()
        cloth.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(72), 3))
        shell = mesh(
            head,
            cloth,
            new T.MeshStandardMaterial({
                color: 0x292a2e,
                metalness: 0.08,
                roughness: 0.72,
                side: T.DoubleSide,
            }),
            'Softbox • fabric'
        )
        finish(shell.material, 'nylon', 1.65, 'local', 0.92)
        driver = housings(head, 8, 'Softbox • monolight')
        bezel = cylinders(head, 16, 'Softbox • focusing collar', 24)
    }
    return (width, height, color, on, selected, scale) => {
        const w = width / scale,
            h = height / scale
        const r = clamp(min(w, h) * 0.022, 0.0014, 0.012)
        const depth = fabric ? clamp(0.23 * min(w, h) + 0.12 * max(w, h), 0.036, 0.42) : 0.004
        const corners = [],
            rear = []
        rails.start()
        outline.start()
        for (const [a, b] of [
            [1, 1],
            [-1, 1],
            [-1, -1],
            [1, -1],
        ]) {
            corners.push(vec((a * w) / 2, (b * h) / 2, 0))
            rear.push(vec(a * min(0.034, 0.29 * w), b * min(0.034, 0.29 * h), depth))
        }
        face.scale.set(w, h, 1)
        if (fabric || silk) faceMaterial.color.copy(color).multiplyScalar(on ? 1.28 : 0.092)
        else faceMaterial.color.setHex(type === 'bounce' ? (on ? 0xecebe7 : 0x75777a) : on ? 0x0e0d11 : alloy)
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4,
                a = corners[i],
                b = corners[j],
                c = rear[j],
                d = rear[i]
            rails.tube(a, b, r, black)
            if (selected) outline.tube(a, b, r * 1.3 + 0.0005, orange)
            if (fabric) {
                rails.tube(a, d, r * 0.55, black)
                rails.tube(d, c, r, alloy)
                const points = shell.geometry.attributes.position
                let k = i * 6
                for (const p of [a, d, c, a, c, b]) points.setXYZ(k++, p.x, p.y, p.z)
            }
        }
        if (fabric) {
            shell.geometry.attributes.position.needsUpdate = true
            shell.geometry.computeVertexNormals()
            shell.geometry.boundingSphere = shell.geometry.boundingBox = null
            driver.start()
            bezel.start()
            driver.box(0, 0, depth + 0.055, 0.077, 0.082, 0.121, carbon)
            driver.box(0, 0, depth + 0.116, 0.071, 0.074, 0.009, black)
            driver.box(0, 0.011, depth + 0.121, 0.046, 0.019, 0.002, on ? 0x81aec7 : alloy)
            driver.box(0, 0.043, depth + 0.063, 0.024, 0.008, 0.057, black)
            for (let i = -1; i <= 1; i++) {
                const x = i * 0.019
                bezel.tube(vec(x, -0.014, depth + 0.118), vec(x, -0.014, depth + 0.127), 0.006, trim)
            }
            for (let i = 0; i < 6; i++) {
                const z = depth + 0.028 + 0.009 * i
                bezel.tube(vec(-0.038, -0.014, z), vec(-0.038, 0.016, z), 0.0026, black)
                bezel.tube(vec(0.038, -0.014, z), vec(0.038, 0.016, z), 0.0026, black)
            }
            driver.finish()
            bezel.finish()
        } else if (silk) {
            const thick = clamp(min(w, h) * 0.04, 0.006, 0.052)
            for (let i = 0; i < 4; i++) {
                const a = corners[i],
                    b = corners[(i + 1) % 4]
                const p = a.clone()
                p.z = thick
                const q = b.clone()
                q.z = thick
                rails.tube(p, q, thick * 0.35, trim)
                rails.tube(a, p, thick * 0.64, nickel)
                for (let j = 0; j < 8; j++) rails.tube(a.clone().lerp(b, j / 8), p.clone().lerp(q, j / 8), thick * 0.115, carbon)
            }
        } else {
            const p = vec(0, 0, depth)
            rails.tube(vec(-w / 2, 0, depth), vec(w / 2, 0, depth), r * 0.67, alloy)
            rails.tube(p, vec(0, 0, depth + 0.013), 0.011, rubber)
        }
        rails.finish()
        outline.finish()
        return fabric ? vec(0, 0, depth + 0.113).multiplyScalar(scale) : vec(0, 0, depth + 0.014).multiplyScalar(scale)
    }
}

function fresnel(head) {
    const barrel = cylinders(head, 24, 'Fresnel • vented barrel', 32)
    const blades = housings(head, 16, 'Fresnel • barn doors', 0.025)
    const glow = mesh(head, new T.CircleGeometry(1, 40), new T.MeshBasicMaterial({toneMapped: false}), 'Fresnel • lens')
    glow.rotation.y = PI
    glow.material.onBeforeCompile = s => {
        s.vertexShader =
            'varying vec2 rings;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nrings=position.xy;')
        s.fragmentShader =
            'varying vec2 rings;\n' +
            s.fragmentShader.replace(
                '#include <opaque_fragment>',
                `
           float radius=length(rings);
           float fade=1.-smoothstep(.025,.12,fwidth(radius));
           outgoingLight*=vec3(1.,.935,.78)*(1.-.5*radius*radius)*(.96+.21*fade*cos(radius*123.));
           #include <opaque_fragment>`
            )
    }
    const ring = mesh(
        head,
        new T.TorusGeometry(1, 0.04, 8, 48),
        new T.MeshBasicMaterial({color: orange, toneMapped: false}),
        'Selected spot'
    )
    return (w, h, color, on, selected, scale) => {
        const r = clamp((w * 0.5) / scale, 0.012, 0.32),
            d = max(0.08, 2.5 * r)
        barrel.start()
        blades.start()
        const segment = (a, b, radius, c) => barrel.tube(vec(0, 0, a * d), vec(0, 0, b * d), radius * r, c)
        segment(0.01, 1, 1.09, carbon)
        segment(0, 0.06, 1.17, rubber)
        segment(0.92, 1.01, 1.14, black)
        segment(0.151, 0.215, 1.136, 0xc5864c)
        for (let i = 0; i < 2; i++) segment(0.158 + i * 0.04, 0.168 + i * 0.04, 1.145, trim)
        for (const side of [-1, 1]) {
            const x = 1.206 * side * r
            blades.box(x, -r * 0.4, d * 0.68, 0.112 * r, 2.08 * r, 0.196 * r, black)
            barrel.tube(vec(side * r, 0.052 * r, d * 0.68), vec(side * r * 1.42, 0.052 * r, d * 0.68), r * 0.226, alloy)
            barrel.tube(vec(side * r * 1.42, 0.052 * r, d * 0.68), vec(side * r * 1.48, 0.052 * r, d * 0.68), r * 0.16, 0xc5864c)
        }
        blades.box(0, -1.41 * r, d * 0.68, 2.49 * r, 0.154 * r, 0.196 * r, black)
        for (let i = 0; i < 9; i++) segment(0.27 + i * 0.067, 0.295 + i * 0.067, 1.13, alloy)
        for (let i = 0; i < 4; i++) {
            const a = (i * PI) / 2
            const rot = new T.Quaternion().setFromAxisAngle(Z, a).multiply(pitch(0.51))
            blades.box(-sin(a) * r * 1.43, cos(a) * r * 1.43, -r * 0.6, 1.9 * r, 0.05 * r, 1.4 * r, black, rot)
        }
        // The gate assembly has a slide, retaining clips and a pull handle.
        blades.box(0, 0.22 * r, -0.064 * r, 2.19 * r, 2.5 * r, 0.09 * r, carbon)
        blades.box(0, 1.62 * r, -0.064 * r, 0.76 * r, 0.13 * r, 0.11 * r, trim)
        for (const sign of [-1, 1]) {
            blades.box(0.32 * r * sign, 1.52 * r, -0.064 * r, 0.12 * r, 0.26 * r, 0.105 * r, trim)
            blades.box(1.07 * r * sign, 0.13 * r, -0.095 * r, 0.084 * r, 2.34 * r, 0.18 * r, alloy)
            blades.box(1.07 * r * sign, 0.5 * r, -0.2 * r, 0.094 * r, 0.23 * r, 0.086 * r, orange)
        }
        glow.position.z = -0.125 * r
        glow.scale.setScalar(r)
        glow.material.color.copy(color).multiplyScalar(on ? 1.7 : 0.075)
        ring.scale.setScalar(r * 1.18)
        ring.visible = selected
        barrel.finish()
        blades.finish()
        return vec(0, 0, 0.96 * d * scale)
    }
}

/** The openings of a projector's plate, as the bars between them: [x, y, width, height] in a plate from -1 to 1. */
const PLATES = {
    2: [
        [0, 0, 0.16, 2],
        [0, 0, 2, 0.16],
    ], // window
    3: [-0.6, -0.2, 0.2, 0.6].map(y => [0, y, 2, 0.16]), // blinds
    4: [
        [0, 0.6, 2, 0.8],
        [0, -0.6, 2, 0.8],
    ], // slit
    5: [
        [0, 0.75, 2, 0.5],
        [0, -0.35, 2, 1.3],
    ], // split
}
// A spot with a lens tube and a slot for a metal plate with a shape cut out of it (a gobo). Its upper half stands out of the
// slot, so the shape the light throws shows on the lamp.
function projector(head) {
    const tube = cylinders(head, 24, 'Projector • lens tube and lamp house', 40)
    const parts = housings(head, 24, 'Projector • gate and plate', 0.02)
    const glow = mesh(head, new T.CircleGeometry(1, 40), new T.MeshBasicMaterial({toneMapped: false}), 'Projector • lens')
    glow.rotation.y = PI
    const ring = mesh(
        head,
        new T.TorusGeometry(1, 0.045, 8, 48),
        new T.MeshBasicMaterial({color: orange, toneMapped: false}),
        'Selected projector'
    )
    return (w, h, color, on, selected, scale, pattern) => {
        const r = 0.8 * clamp((w * 0.5) / scale, 0.012, 0.32)
        tube.start()
        parts.start()
        // z runs from the front lens, where the light is, to the back of the lamp house
        const segment = (a, b, radius, c) => tube.tube(vec(0, 0, a * r), vec(0, 0, b * r), radius * r, c)
        segment(-0.12, 0.2, 1.16, black)
        segment(0.2, 1.9, 1, carbon)
        segment(0.75, 1.05, 1.07, rubber)
        segment(1.9, 2.5, 1.12, carbon)
        segment(1.96, 2.04, 1.15, 0xc5864c)
        segment(3.25, 5.5, 1.22, carbon)
        for (let i = 0; i < 7; i++) segment(3.55 + i * 0.24, 3.65 + i * 0.24, 1.32, alloy)
        segment(5.5, 5.68, 1.08, black)
        // the gate, and the plate in it
        parts.box(0, 0, 2.87 * r, 2.5 * r, 2.5 * r, 0.76 * r, black)
        parts.box(0, 1.27 * r, 2.87 * r, 2.2 * r, 0.06 * r, 0.3 * r, trim)
        const size = 1.02 * r,
            y = 2.42 * r,
            z = 2.87 * r
        const bar = (cx, cy, width, height, c = nickel) => parts.box(cx * size, y + cy * size, z, width * size, height * size, 0.07 * r, c)
        for (const side of [-1, 1]) {
            bar(side * 1.09, 0, 0.18, 2.36)
            bar(0, side * 1.09, 2, 0.18)
        }
        for (const plate of PLATES[pattern] ?? []) bar(...plate)
        parts.box(0, y + 1.36 * size, z, 0.5 * r, 0.3 * r, 0.09 * r, orange)
        for (const side of [-1, 1]) {
            parts.box(1.46 * side * r, -0.35 * r, 4.3 * r, 0.12 * r, 2.2 * r, 0.24 * r, black)
            tube.tube(vec(side * 1.2 * r, 0, 4.3 * r), vec(side * 1.66 * r, 0, 4.3 * r), 0.24 * r, alloy)
        }
        parts.box(0, -1.46 * r, 4.3 * r, 3.04 * r, 0.16 * r, 0.24 * r, black)
        glow.position.z = -0.13 * r
        glow.scale.setScalar(r)
        glow.material.color.copy(color).multiplyScalar(on ? 1.7 : 0.075)
        ring.position.z = -0.05 * r
        ring.scale.setScalar(r * 1.22)
        ring.visible = selected
        tube.finish()
        parts.finish()
        return vec(0, 0, 4.3 * r * scale)
    }
}

// The stand reaches a pivot behind the light. When a tabletop or overhead
// fixture needs lateral clearance a horizontal arm extends from the riser.
function stand(parent, camera) {
    const rods = cylinders(parent, 172, 'Stand • legs and telescopic sections')
    const shafts = cylinders(parent, 12, 'Stand • carbon legs', 24)
    const locks = housings(parent, 22, 'Stand • locks')
    const joint = mesh(
        parent,
        new T.SphereGeometry(1, 16, 10),
        new T.MeshStandardMaterial({color: 0x3c3d41, roughness: 0.35, metalness: 0.47}),
        'Stand • tilt joint'
    )
    return (pos, aim, pivot, floorY, clearance, factor, selected) => {
        const floor = floorY - pos.y
        const H = max(0.025, pivot.y - floor)
        const unit = clamp(H, 0.35, 1.45) * factor
        const rolling = !camera && H > 0.93
        const spread = min(H * 0.51, (camera ? 0.285 : 0.237) * unit)
        const axial = vec(pos.x - aim.x, 0, pos.z - aim.z)
        const radius = axial.length()
        if (radius < 0.00001) axial.set(-1, 0, 0)
        else axial.divideScalar(radius)
        const behind = pivot.dot(axial) + radius
        const offset = max(0, clearance - behind)
        const top = pivot.clone().addScaledVector(axial, offset)
        const foot = vec(top.x, floor, top.z)
        const layer = t => vec(top.x, floor + H * t, top.z)
        const legAngle = Math.atan2(axial.z, axial.x)
        const shoulder = camera ? 0.83 : 0.32,
            base = camera ? 0.39 : 0.12
        rods.start()
        shafts.start()
        locks.start()
        const column = (y, h, r, c) => rods.tube(layer(y), layer(y + h), r * unit, c)
        const clampRing = (t, r, flip = 1) => {
            const y = floor + H * t
            column(t - 0.013, 0.027, r, black)
            column(t - 0.016, 0.004, r * 0.94, alloy)
            rods.tube(vec(top.x, y, top.z), vec(top.x + 0.034 * unit * flip, y, top.z), 0.005 * unit, nickel)
            locks.box(top.x + 0.035 * unit * flip, y, top.z, 0.009 * unit, 0.023 * unit, 0.021 * unit, carbon)
        }
        const joints = camera ? [0.35, 0.84, 0.94] : [0.07, 0.44, 0.72, 0.93]
        joints.forEach((y, i) => {
            const next = joints[i + 1] ?? 1
            column(y, next - y, (camera ? 0.018 : 0.014) - i * 0.0024, i === joints.length - 1 ? nickel : carbon)
            if (i) clampRing(y, 0.021 - i * 0.0018, i % 2 === 0 ? -1 : 1)
        })
        column(shoulder - 0.025, 0.054, 0.029, carbon)
        column(shoulder + 0.029, 0.006, 0.028, selected ? orange : trim)
        column(base - 0.015, 0.03, 0.02, alloy)
        for (let i = 0; i < 3; i++) {
            const a = legAngle + (i * PI * 2) / 3
            const dir = vec(cos(a), 0, sin(a))
            const bottom = foot.clone().addScaledVector(dir, spread)
            const end = bottom.clone()
            end.y += (rolling ? 0.058 : 0.021) * unit
            const start = layer(shoulder).addScaledVector(dir, 0.023 * unit)
            const shaft = (from, to, r, c) =>
                (c === carbon ? shafts : rods).tube(start.clone().lerp(end, from), start.clone().lerp(end, to), r * unit, c)
            const radius = camera ? 0.013 : 0.009
            shaft(0, 0.38, radius, carbon)
            shaft(0.38, 0.72, radius * 0.85, camera ? alloy : carbon)
            shaft(0.72, 1, radius * 0.71, camera ? carbon : trim)
            for (const t of [0.36, 0.7]) {
                shaft(t, t + 0.04, radius * 1.21, black)
                shaft(t, t + 0.007, radius * 1.22, trim)
            }
            rods.tube(layer(base), start.clone().lerp(end, 0.61), 0.0044 * unit, trim)
            const shoe = bottom.clone()
            shoe.y += (rolling ? 0.062 : 0.031) * unit
            if (rolling) {
                const wheel = bottom.clone().add(vec(0, 0.023 * unit, 0))
                const across = vec(-dir.z, 0, dir.x)
                const at = n => wheel.clone().addScaledVector(across, n * unit)
                rods.tube(at(-0.011), at(0.011), 0.023 * unit, rubber)
                rods.tube(at(-0.012), at(0.012), 0.012 * unit, trim)
                rods.tube(at(-0.016), at(0.016), 0.0045 * unit, nickel)
                for (const sign of [-1, 1]) rods.tube(at(0.014 * sign), shoe, 0.004 * unit, alloy)
                rods.tube(shoe, shoe.clone().add(vec(0, 0.012 * unit, 0)), 0.009 * unit, nickel)
            } else rods.tube(bottom, shoe, 0.014 * unit, black)
            rods.tube(
                start.clone().addScaledVector(dir, -0.008 * unit),
                start.clone().addScaledVector(dir, 0.009 * unit),
                0.012 * unit,
                alloy
            )
        }
        if (offset > 0.001) {
            const tail = top.clone().addScaledVector(axial, min(offset * 0.36, 0.22 * unit))
            rods.tube(pivot, tail, 0.011 * unit, carbon)
            rods.tube(pivot.clone().lerp(top, 0.06), pivot.clone().lerp(top, 0.6), 0.0114 * unit, trim)
            rods.tube(tail, tail.clone().addScaledVector(axial, 0.045 * unit), 0.025 * unit, black)
            column(0.985, 0.029, 0.02, alloy)
        }
        if (!camera) {
            const u = unit
            // Collar, pivot disc and a T-handle at the boom.
            const grip = layer(0.925),
                cross = vec(-axial.z, 0, axial.x)
            const at = (a, b) =>
                grip
                    .clone()
                    .addScaledVector(cross, a * u)
                    .addScaledVector(axial, b * u)
            rods.tube(at(-0.024, 0), at(0.024, 0), 0.034 * u, nickel)
            rods.tube(at(0.021, 0), at(0.051, 0), 0.012 * u, alloy)
            rods.tube(at(0.05, -0.029), at(0.05, 0.029), 0.007 * u, trim)
            // Power lead hangs from the yoke, fastens at the stand and rests on the floor.
            const perp = vec(-axial.z, 0, axial.x)
            const lead = new T.CatmullRomCurve3([
                pivot.clone(),
                pivot
                    .clone()
                    .addScaledVector(axial, 0.084 * u)
                    .add(vec(0, -0.055 * u, 0)),
                layer(0.67).addScaledVector(perp, 0.08 * u),
                layer(0.35).addScaledVector(axial, 0.022 * u),
                layer(0.075).addScaledVector(perp, 0.046 * u),
                foot
                    .clone()
                    .addScaledVector(perp, 0.14 * u)
                    .add(vec(0, 0.003 * u, 0)),
                foot
                    .clone()
                    .addScaledVector(perp, 0.26 * u)
                    .addScaledVector(axial, 0.17 * u)
                    .add(vec(0, 0.003 * u, 0)),
                foot
                    .clone()
                    .addScaledVector(perp, 0.22 * u)
                    .addScaledVector(axial, 0.33 * u)
                    .add(vec(0, 0.003 * u, 0)),
            ])
            const path = lead.getPoints(34)
            for (let j = 1; j < path.length; j++) {
                path[j].y = max(path[j].y, floor + 0.002 * u)
                rods.tube(path[j - 1], path[j], 0.0025 * u, rubber)
            }
            const socket = path.at(-1)
            locks.box(socket.x, socket.y + 0.006 * u, socket.z, 0.026 * u, 0.015 * u, 0.043 * u, black)
            if (offset > 0.02) {
                const weight = top.clone().addScaledVector(axial, min(offset * 0.36, 0.22 * u))
                locks.box(weight.x, weight.y - 0.05 * u, weight.z, 0.1 * u, 0.105 * u, 0.067 * u, rubber)
                locks.box(weight.x, weight.y - 0.05 * u, weight.z, 0.032 * u, 0.107 * u, 0.07 * u, carbon)
            }
        }
        if (camera) {
            const length = min(0.075, H * 0.16)
            const down = n => pivot.clone().add(vec(0, -length * n, 0))
            rods.tube(down(0), down(0.42), 0.038 * factor, carbon)
            rods.tube(down(0.42), down(0.52), 0.04 * factor, trim)
            rods.tube(down(0.52), down(0.96), 0.033 * factor, rubber)
            const pan = down(0.43).add(vec(0.077 * factor, 0, 0.03 * factor))
            rods.tube(down(0.43), pan, 0.007 * factor, trim)
            const tilt = pan.clone().add(vec(0.056 * factor, -0.09 * factor, 0.11 * factor))
            rods.tube(pan, tilt, 0.005 * factor, nickel)
            rods.tube(tilt, tilt.clone().add(vec(0.038 * factor, -0.06 * factor, 0.074 * factor)), 0.012 * factor, black)
            column(0.959, 0.026, 0.021, black)
            column(0.951, 0.008, 0.019, trim)
            if (offset > 0.001) rods.tube(pivot, vec(pivot.x, pivot.y - 0.024 * unit, pivot.z), 0.02 * unit, alloy)
        }
        joint.position.copy(pivot)
        joint.scale.setScalar(0.019 * unit)
        rods.finish()
        shafts.finish()
        locks.finish()
    }
}

export function makeGear(type) {
    const group = new T.Group(),
        head = new T.Group()
    const isCamera = type === 'camera'
    group.name = 'Equipment • ' + type
    head.name = 'Head • ' + type
    group.add(head)
    const adjust = isCamera
        ? cameraBody(head)
        : type === 'spot'
          ? fresnel(head)
          : type === 'projector'
            ? projector(head)
            : type === 'octa'
              ? octabox(head)
              : modifier(head, type)
    const base = new T.Group()
    group.add(base)
    const support = stand(base, isCamera)
    const lift = type === 'silk' ? cylinders(group, 90, 'Hoist • safety wires and clevis pins', 12) : null
    const eggcrate = type === 'softbox' ? housings(head, 74, 'Stripbox • honeycomb', 0.02) : null
    const rotation = new T.Matrix4()
    const previous = []
    function update(pos, aim, width, height, floorY, color, on, selected, roll = 0, ceiling = 0, cameraScale = 1, bench = 0, pattern = 0) {
        const w = max(0.003, width || 0.1),
            h = max(0.003, height || 0.1)
        const key = [
            pos.x,
            pos.y,
            pos.z,
            aim.x,
            aim.y,
            aim.z,
            w,
            h,
            floorY,
            color?.r,
            color?.g,
            color?.b,
            on,
            selected,
            roll,
            ceiling,
            cameraScale,
            bench,
            pattern,
        ]
        if (key.every((value, i) => value === previous[i])) return
        previous.length = 0
        previous.push(...key)
        group.position.copy(pos)
        head.quaternion.setFromRotationMatrix(rotation.lookAt(pos, aim, up))
        const dist = pos.distanceTo(aim)
        head.rotateZ(roll)
        const hardware = isCamera ? cameraScale : clamp(min(w, h) * 7, 0.33, 1.45)
        head.scale.setScalar(hardware)
        const pivot = adjust(w, h, color, on, selected, hardware, pattern).applyQuaternion(head.quaternion)
        if (eggcrate) {
            eggcrate.start()
            if (pattern === 6) {
                const cell = max(w, h) / 24 / hardware,
                    thickness = cell * 0.047
                const x = w / hardware,
                    y = h / hardware
                for (let j = 0; j <= max(1, Math.round(y / cell)); j++)
                    eggcrate.box(0, y * (j / max(1, Math.round(y / cell)) - 0.5), -0.36 * cell, x, thickness, 0.72 * cell, black)
                for (let j = 0; j <= max(1, Math.round(x / cell)); j++)
                    eggcrate.box(x * (j / max(1, Math.round(x / cell)) - 0.5), 0, -0.36 * cell, thickness, y, 0.72 * cell, black)
            }
            eggcrate.finish()
        }
        base.visible = !(lift && ceiling > pos.y)
        if (lift) {
            lift.start()
            if (!base.visible) {
                const r = ceiling * (cameraScale === 1 ? 0.0018 : 0.003)
                for (const i of [-1, 1]) {
                    const ends = []
                    for (const j of [-1, 1]) {
                        const lug = vec(i * w * 0.486, j * h * 0.486, 0.022).applyQuaternion(head.quaternion)
                        const anchor = vec(lug.x, ceiling - pos.y, lug.z)
                        ends.push(anchor)
                        if (cameraScale !== 1) {
                            const mid = anchor.clone().add(vec(0, -r * 11, 0))
                            const axle = vec(r * 4.1, 0, 0)
                            lift.tube(mid.clone().sub(axle), mid.clone().add(axle), r * 5.6, 0xdea044)
                            for (const k of [-1, 1]) {
                                const eye = mid.clone().addScaledVector(axle, k)
                                lift.tube(eye, eye.clone().addScaledVector(axle, 0.53 * k), r * 2.02, black)
                                lift.tube(eye, anchor.clone().add(vec(0, -r * 22, 0)), r * 0.71, nickel)
                            }
                        }
                        lift.tube(lug, anchor, r * 0.49, trim)
                        for (const end of [lug, anchor]) {
                            const sign = end === anchor ? -1 : 1
                            lift.tube(end, end.clone().add(vec(0, sign * r * 9, 0)), r * 2.7, nickel)
                            lift.tube(end.clone().add(vec(0, sign * r * 3, 0)), end.clone().add(vec(0, sign * r * 6, 0)), r * 3, black)
                        }
                    }
                    lift.tube(ends[0], ends[1], r * 1.6, alloy)
                    for (const pt of ends)
                        lift.tube(
                            pt,
                            vec(
                                pt.x,
                                pt.y,
                                -pos.z +
                                    (cameraScale === 1
                                        ? ((pt.z + pos.z > 0 ? 1.84 : -1.84) * ceiling) / 2.36
                                        : ((pt.z + pos.z > 0 ? 1.6 : -2.35) * ceiling) / 1.19)
                            ),
                            r * 1.4,
                            trim
                        )
                }
            }
            lift.finish()
        }
        const overhead = clamp(((pos.y - aim.y) / max(0.001, dist)) * 2 - 0.92, 0, 1)
        let clearance = max(0.68 * max(0, -floorY), overhead * max(0.31, 0.61 * max(w, h), dist * 0.64))
        // Outriggers straddle the table for front and side lighting. A rear
        // kicker on the paper uses a tabletop stand to clear the sweep.
        if (bench && !isCamera) {
            const axis = vec(pos.x - aim.x, 0, pos.z - aim.z).normalize()
            if (axis.z < -0.38 && Math.abs(pos.x + pivot.x) < bench * 1.5 && pos.z + pivot.z > -bench * 2.48) {
                floorY = 0
                clearance = 0
            } else {
                const side = 1.78 / Math.max(0.001, Math.abs(axis.x))
                const end = (axis.z < 0 ? 2.78 : 2.24) / Math.max(0.001, Math.abs(axis.z))
                clearance = max(clearance, min(side, end) * bench)
            }
        }
        if (base.visible) support(pos, aim, pivot, floorY, clearance, isCamera ? cameraScale : clamp(hardware, 0.66, 2.35), selected)
    }
    return {group, update}
}

// Octagonal housing for the loft's broad portrait key. The physical aperture
// follows both dimensions and the roll of the editable rectangular emitter.
function octabox(head) {
    const ribs = cylinders(head, 48, 'Octa • tension rods and ferrules', 10)
    const face = mesh(head, new T.CircleGeometry(1, 8, PI / 8), new T.MeshBasicMaterial({toneMapped: false}), 'Octa • front silk')
    face.rotation.y = PI
    const skin = mesh(
        head,
        new T.CylinderGeometry(0.19, 1, 1, 8, 1, true, PI / 8).rotateX(PI / 2).toNonIndexed(),
        new T.MeshStandardMaterial({color: 0x29282a, roughness: 0.72, flatShading: true, side: T.DoubleSide}),
        'Octa • ripstop'
    )
    finish(skin.material, 'nylon', 0.85)
    finish(face.material, 'silk', 1.5, 'uv')
    const shell = housings(head, 3, 'Octa • flash body')
    return (width, height, color, on, selected, scale) => {
        const w = (width / scale) * 0.5,
            h = (height / scale) * 0.5,
            d = 0.79 * min(w, h)
        face.scale.set(w, h, 1)
        face.material.color.copy(color).multiplyScalar(on ? 1.22 : 0.082)
        skin.scale.set(w, h, d)
        skin.position.z = d * 0.5
        ribs.start()
        shell.start()
        const at = (i, a, z) => vec(w * cos(((i + 0.5) * PI) / 4) * a, h * sin(((i + 0.5) * PI) / 4) * a, z)
        for (let i = 0; i < 8; i++) {
            ribs.tube(at(i, 1.01, 0), at(i, 0.2, d), 0.005, alloy)
            ribs.tube(at(i, 1.01, 0), at(i, 0.93, d * 0.09), 0.008, selected ? orange : nickel)
            ribs.tube(at(i, 1, 0), at(i + 1, 1, 0), 0.009, selected ? orange : carbon)
            ribs.tube(at(i, 0.19, d), at(i + 1, 0.19, d), 0.013, trim)
        }
        ribs.tube(vec(0, 0, d - 0.045), vec(0, 0, d + 0.04), 0.125, black)
        ribs.tube(vec(0, 0, d + 0.03), vec(0, 0, d + 0.062), 0.11, nickel)
        shell.box(0, 0, d + 0.162, 0.172, 0.177, 0.231, carbon)
        shell.box(0, 0, d + 0.282, 0.116, 0.076, 0.01, 0x526b78)
        ribs.finish()
        shell.finish()
        return vec(0, -0.08, d + 0.141).multiplyScalar(scale)
    }
}
