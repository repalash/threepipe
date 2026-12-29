// In the order of the buttons. bought: a model under a store's licence, for this site only: no download, no editor link
// backdrop: the paper behind the photo booth's prints, and the pool of light under a set
export const studios = {
    courtyard: {name: 'Courtyard', control: 'Time of day', value: 0.66, floor: 0x614b34, backdrop: '#231a16'},
    lamp: {name: 'Mushroom lamp', control: 'Brightness', value: 0.82, backdrop: '#511609', hint: 'Tap to switch the lamp · Drag to orbit'},
    copper: {name: 'Copper', control: 'Roughness', value: 0.2, backdrop: '#c35628', hint: 'Move the softbox · Drag to orbit'},
    shapes: {name: 'Chrome shapes', control: 'Roughness', value: 0.08, backdrop: '#a593d3', hint: 'Hover or tap a shape to light it'},
    watch: {name: 'Watch', control: 'Time', value: 0.848, backdrop: '#c3d0e0', hint: 'Move the light · Tap for the time now', bought: true},
    olive: {name: 'Olive tree', control: 'Gust', value: 0.46, backdrop: '#b2b18a', hint: 'Brush the leaves · Tap for a gust'},
    coupe: {name: 'Silver coupe', control: 'Steering', value: 0.27, backdrop: '#aebed0', hint: 'Move to steer · Tap for headlights'},
    pagoda: {name: 'Pagoda', control: 'Dusk', value: 0.8, backdrop: '#142846', hint: 'Play the sunset · Tap for ripples'},
}

// How each subject's 3D set (assets.js, sets) is seen and lit.
//   view: the camera's direction from look, the point it orbits
//   frame: the metres across and up that fill the stage. The subject sets them, not its set, which runs on past the
//   stage over the page
//   floor: the ground around the set, in the page's colour so that it is part of the background. It takes the shadows
//   and reflections, and fades out from [from, to] metres
//   sun: its position, outside the set; frustum: the width of its shadow map, over the whole set
//   spots: lights of the set without shadows, [from, to, color, intensity, distance, angle]
//   bare: a subject without a set; sunDepth: how far the sun's shadow reaches, less for the parts of a small subject
//   gloss: how much of the studio's reflection a material shows, where all of it would wash out its colour
export const stages = {
    lamp: {
        view: [0.16, 0.15, 1], look: [-0.05, 0.165, 0], frame: [0.86, 0.56], floor: {color: 0x5a0f0b, opacity: 0.7, roughness: 0.3, fade: [0.5, 2.2]}, sun: [-2.1, 3.2, 2.7], frustum: 1.3, sunColor: 0xfff6ec, sunIntensity: 0.35, sky: 0.08, environment: 0.2,
        spots: [[[-0.15, 0.21, 0.12], [-0.42, 0.1, -0.12], 0xff9a4a, 0.9, 1.2, 0.75]], // the shade's spill on the walnut
        gloss: {'Oxblood lacquer': 0.6},
    },
    coupe: {
        view: [1, 0.115, 0.66], look: [0, 1.02, 0], frame: [6, 3.7], floor: {color: 0x74869a, opacity: 0.6, roughness: 0.3, fade: [4, 16]}, sun: [8, 12, 4], frustum: 9, sunColor: 0xffedd7, sunIntensity: 3, sky: 0.4, environment: 0.8,
        spots: [1.2, -1.2].map(z => [[-0.4, 2.38, z], [-0.2, 0, z * 0.8], 0xffebce, 16, 5, 1.1]), // the canopy's two panels
        gloss: {'Honed concrete': 0.7},
    },
    // its sun, sky and environment follow the Dusk slider
    pagoda: {
        view: [0.2, 0.17, 1], look: [-0.6, 4, 0.6], frame: [14.5, 13.8], floor: {color: 0x1a2350, opacity: 0.9, roughness: 0.05, gloss: 0.3, fade: [9, 34]}, sun: [-8, 16, -4], frustum: 24, sunColor: 0xa1bdff,
        spots: [[[-1.5, 5, 12], [-7, 3.5, 3.5], 0xffa078, 260, 16, 0.5]], // the last sunlight on the maple
        gloss: {'Acer palmatum': 0.4},
    },
    copper: {
        view: [0.17, 0.26, 1], look: [0, 0.14, 0], frame: [0.62, 0.5], floor: {color: 0x8a3c18, opacity: 0.6, roughness: 0.4, fade: [0.4, 1.7]}, sun: [-4, 1.44, -2.08], frustum: 1.1, sunColor: 0xffc78a, sunIntensity: 17, sky: 0.05, environment: 0.3,
        gloss: {'Honey travertine': 0.3},
    },
    shapes: {
        view: [0.12, 0.2, 1], look: [0.05, 0.86, 0], frame: [3.2, 2.5], floor: {color: 0x8a76c2, opacity: 0.55, roughness: 0.3, fade: [2.6, 9]}, sun: [3.6, 6, 4.4], frustum: 5.4, sunColor: 0xfff0e0, sunIntensity: 2.6, sky: 0.2, environment: 0.7,
        gloss: {},
    },
    watch: {
        // A studio shot without a set: the floor's soft shadow is baked, and the sun's sharp one falls on the dial too
        bare: true,
        view: [-0.42, 0.2, 1], look: [0, 0.205, 0], frame: [0.76, 0.64], floor: {color: 0x8195b2, opacity: 1, roughness: 0.05, metalness: 0.25, gloss: 0.42, baked: true, fade: [0.35, 1.3]}, sun: [-1.35, 1.9, 1], frustum: 0.8, sunDepth: 5, sunColor: 0xfff6ea, sunIntensity: 7, sky: 0, environment: 0.6,
        gloss: {},
    },
    olive: {
        view: [0.24, 0.17, 1], look: [-0.06, 0.52, 0], frame: [1.5, 1.32], floor: {color: 0x9aa382, opacity: 0.5, roughness: 0.5, fade: [1, 4.4]}, sun: [2.5, 4.8, -4], frustum: 2.8, sunColor: 0xffd9a6, sunIntensity: 9, sky: 0.2, environment: 0.32,
        gloss: {'Shell limestone': 0.3},
    },
}

export function studioMotion(name, canvas, model, viewer, sky, sun, water) {
    const {SpotLight2, Vector2, Vector3, Quaternion, Raycaster} = window.threepipe
    const {scene} = viewer
    const stage = stages[name]
    const lamp = name === 'lamp', coupe = name === 'coupe', pagoda = name === 'pagoda'
    const olive = name === 'olive', copper = name === 'copper', shapes = name === 'shapes', watch = name === 'watch'
    const listeners = new AbortController()
    const options = {signal: listeners.signal, passive: true}
    const wheels = [], branches = [], lights = []
    const origin = new Vector3()
    const up = new Vector3(0, 1, 0)
    const steer = new Quaternion()
    const shade = model.getObjectByName('Opal')?.material
    const glass = model.getObjectByName('Fluted_lamp')?.material
    const lanterns = pagoda ? ['Paper', 'Shoji1', 'Shoji2', 'Silk'].map(id => model.getObjectByName(id).material) : []
    let paused = !viewer.enabled, pressed, lit = true, gust = 0, velocity = 0, sweep = 0, aim = 0, ripple = 0
    let last = studios[name].value
    // The colours that the shapes glow in, on their set and in each other
    const glows = shapes ? [['Sphere', 0x4444ff], ['Cylinder', 0xff4444]].map(([id, color]) => {
        const part = model.getObjectByName(id)
        part.material.emissive.set(color)
        part.material.emissiveIntensity = 0
        return {part, level: 0, lit: false}
    }) : []
    let hovered
    // Turns clockwise from 12, and those of each hand in the file: its hands are at 10:07:36
    const hands = watch ? [['Hour', 0.8458], ['Minute', 0.1221], ['Second', 0.5987]].map(([id, rest]) => {
        const part = model.getObjectByName(id)
        return {part, rest, upright: part.quaternion.clone()}
    }) : []
    let clock = last, seconds = last * 720 % 1
    /** The shorter way round from one turn to another, -0.5 to 0.5 */
    const around = (from, to) => ((to - from) % 1 + 1.5) % 1 - 0.5
    function setHands() {
        [clock, clock * 12, seconds].forEach((turns, i) => {
            // Around the pivot's own y axis, which points out of the dial
            const {part, rest, upright} = hands[i]
            part.quaternion.setFromAxisAngle(up, (rest - turns) * 2 * Math.PI).premultiply(upright)
        })
        viewer.renderManager.resetShadows()
    }
    const raycaster = new Raycaster(), pointer = new Vector2()
    function shapeAt(e) {
        const box = canvas.getBoundingClientRect()
        pointer.set(2 * (e.clientX - box.left) / box.width - 1, 1 - 2 * (e.clientY - box.top) / box.height)
        raycaster.setFromCamera(pointer, scene.mainCamera)
        return glows.find(({part}) => raycaster.intersectObject(part, false).length)
    }

    model.traverse(part => {
        if (!part.isMesh) return
        part.castShadow = !part.material.transparent
        part.receiveShadow = true
        if (stage.gloss[part.material.name]) part.material.envMapIntensity = stage.gloss[part.material.name]
        if (part.morphTargetInfluences) branches.push(part)
        if (/^(Port|Starboard)/.test(part.name)) {
            // The axle is in model coordinates. Rotate around the kingpin, not the scene origin.
            // Compose with the node's own transform: the compressed file keeps each mesh's bounds there.
            const side = part.name.startsWith('Port') ? 1 : -1
            wheels.push({part, side, pivot: new Vector3(side * 0.722, 0.332, 1.223),
                position: part.position.clone(), quaternion: part.quaternion.clone()})
        }
    })
    if (lamp || coupe) {
        // Sample the annular diffuser outside the central stem. A point inside
        // the stem cannot illuminate the desk. The headlamps face along +Z.
        for (let i = 0; i < (lamp ? 4 : 2); i++) {
            const angle = i * Math.PI / 2
            const light = new SpotLight2(0xffc17a, 0, lamp ? 0.65 : 6, lamp ? 1.1 : 0.54, 0.92)
            if (lamp) {
                light.position.set(0.126 * Math.sin(angle), 0.225, 0.126 * Math.cos(angle))
                light.target.position.set(light.position.x * 0.45, -0.22, light.position.z * 0.45)
                light.shadow.mapSize.set(256, 256)
                light.shadowNear = 0.005
                light.shadowFar = 0.66
                light.shadow.normalBias = 0.00045
                light.castShadow = true
            } else {
                light.position.set(i ? 0.628 : -0.628, 0.688, 1.964)
                light.target.position.set(0, -0.24, 1)
            }
            model.add(light)
            lights.push(light)
        }
    }
    const spill = (stage.spots || []).map(([from, to, color, intensity, distance, angle]) => {
        const light = new SpotLight2(color, intensity, distance, angle, 0.95)
        light.position.fromArray(from)
        light.target.position.fromArray(to).sub(light.position)
        model.add(light)
        return {light, intensity}
    })
    sun.shadowFrustum = stage.frustum
    sun.shadow.normalBias = stage.frustum * 0.0008
    if (stage.sunDepth) {
        sun.shadowFar = stage.sunDepth
        sun.shadow.bias = -0.00003
        sun.shadow.normalBias = 0.0003
    }
    sun.position.fromArray(stage.sun)
    sun.lookAt(0, watch ? 0.2 : 0, 0)
    sun.color.set(stage.sunColor)
    sky.color.set(pagoda ? 0x91aeff : 0xfff8ec)
    scene.environmentRotation.y = copper ? -0.45 : coupe ? -0.34 : 0
    if (!pagoda) {
        scene.environmentIntensity = stage.environment
        sky.intensity = stage.sky
        sun.intensity = stage.sunIntensity
    }

    function headlights() {
        if (glass) {
            glass.emissive.set(0xff9d26)
            glass.emissiveIntensity = lit ? 5.4 : 0
        }
        for (const light of lights) light.intensity = lit ? 4 : 0
        viewer.setDirty()
    }
    if (coupe) headlights()

    function update(value) {
        if (lamp) {
            shade.emissiveIntensity = value * 6
            for (const light of lights) light.intensity = value * 0.79
            for (const {light, intensity} of spill) light.intensity = value / 0.82 * intensity
        } else if (pagoda) {
            scene.environmentIntensity = 0.6 - value * 0.6
            sky.intensity = 0.8 - value * 0.8
            sun.intensity = 3.5 - value * 3.3
            lanterns.forEach((material, i) => {
                material.emissiveIntensity = Math.min(1, Math.max(0, value * 5 - i * 0.55 - 1.4)) * 1.55
                if (i === 3) material.emissive.set(0xff4409)
            })
        } else if (coupe) {
            const turn = Math.tan((value - 0.5) * Math.PI / 4.5)
            for (const {part, side, pivot, position, quaternion} of wheels) {
                const angle = Math.atan(turn / (1 - side * 0.722 * turn / 2.44))
                steer.setFromAxisAngle(up, angle)
                part.quaternion.copy(quaternion).premultiply(steer)
                part.position.copy(origin.copy(position).sub(pivot).applyQuaternion(steer).add(pivot))
            }
            viewer.renderManager.resetShadows()
        } else if (copper) {
            model.traverse(({material}) => {
                if (material?.name === 'Hammered rose copper') material.roughness = value
            })
        } else if (shapes) {
            for (const {part} of glows) part.material.roughness = value
        } else if (watch && (paused || clock === last && last === value)) {
            clock = value
            seconds = value * 720 % 1
            setHands()
        } else if (olive && last !== value && !paused) velocity = 4 * value
        last = value
    }
    canvas.addEventListener('pointerdown', e => { pressed = e.isPrimary ? e : null }, options)
    canvas.addEventListener('pointercancel', () => { pressed = null }, options)
    canvas.addEventListener('pointerup', e => {
        const start = pressed
        pressed = null
        if (!start || e.pointerId !== start.pointerId || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 6) return
        if (coupe) {
            lit = !lit
            headlights()
        }
        if (shapes) {
            const shape = shapeAt(e)
            if (shape) shape.lit = !shape.lit
            if (e.pointerType === 'touch') hovered = undefined
            viewer.setDirty()
        }
        if (paused) return
        if (olive) velocity = 10 * last
        if (pagoda) ripple = 1.8
    }, options)
    canvas.addEventListener('pointermove', e => {
        if (paused || e.buttons || e.pointerType === 'touch') return
        if (olive) velocity = Math.max(-5, Math.min(5, velocity + e.movementX * 0.09 * last))
        if (shapes && hovered !== (hovered = shapeAt(e))) viewer.setDirty()
    }, options)
    // The softbox and the watch's light go with the pointer over the whole window, and stay when it leaves
    if (copper || watch) window.addEventListener('pointermove', e => {
        if (!paused && !e.buttons && e.pointerType !== 'touch') aim = 2 * e.clientX / window.innerWidth - 1
    }, options)
    canvas.addEventListener('pointerleave', () => {
        if (hovered) viewer.setDirty()
        hovered = undefined
    }, options)
    function step(ms) {
        const dt = Math.min(0.05, ms / 1000)
        for (const glow of glows) {
            // A shape under the pointer glows; one that was tapped keeps its light
            const level = glow === hovered || glow.lit ? 1 : 0
            if (glow.level === level) continue
            glow.level = paused || Math.abs(level - glow.level) < 0.01 ? level : glow.level + (level - glow.level) * (1 - Math.exp(-9 * dt))
            glow.part.material.emissiveIntensity = glow.level
            viewer.setDirty()
        }
        if (watch && !paused && clock !== last) {
            const left = around(clock, last), move = 1 - Math.exp(-0.007 * ms), to = last * 720 % 1
            clock = Math.abs(left) < 0.0002 ? last : clock + left * move
            seconds = clock === last ? to : seconds + around(seconds, to) * move
            setHands()
            viewer.setDirty()
        }
        if (paused || !(gust || velocity || sweep !== aim || ripple)) return
        if (olive) {
            velocity -= (44 * gust + 4.6 * velocity) * dt
            gust += dt * velocity
            if (Math.abs(velocity) + Math.abs(gust) < 0.01) gust = velocity = 0
            for (const part of branches) part.morphTargetInfluences[0] = gust
            viewer.renderManager.resetShadows()
        } else if (copper || watch) {
            sweep += (aim - sweep) * (1 - Math.exp(-9 * dt))
            if (Math.abs(sweep - aim) < 0.002) sweep = aim
            if (copper) scene.environmentRotation.y = -0.45 + sweep
            else {
                // The light goes with the pointer, and its shadows over the dial
                sun.position.fromArray(stage.sun).applyAxisAngle(up, sweep * 0.9)
                sun.lookAt(0, 0.2, 0)
                viewer.renderManager.resetShadows()
            }
        } else if (pagoda) {
            ripple = Math.max(0, ripple - dt)
            water.value = ripple
        }
        viewer.setDirty()
    }
    return {
        update, step,
        pause(value) { paused = value },
        dispose() { listeners.abort() },
    }
}
