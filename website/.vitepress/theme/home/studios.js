// Keep the lighting and the photographer's backdrop together for each set.
export const studios = {
    courtyard: {name: 'Courtyard', control: 'Time of day', value: 0.66, floor: 0x614b34, backdrop: '#231a16'},
    lamp: {name: 'Mushroom lamp', control: 'Brightness', value: 0.82, floor: 0x812314, backdrop: '#511609', hint: 'Tap to switch the lamp · Drag to orbit'},
    coupe: {name: 'Silver coupe', control: 'Steering', value: 0.27, floor: 0x383739, backdrop: '#aebed0', hint: 'Move to steer · Tap for headlights'},
    pagoda: {name: 'Pagoda', control: 'Dusk', value: 0.8, floor: 0x142642, backdrop: '#142846', hint: 'Play the sunset · Tap for ripples'},
    copper: {name: 'Copper', control: 'Roughness', value: 0.2, floor: 0x5f2816, backdrop: '#c35628', hint: 'Move the softbox · Drag to orbit'},
    olive: {name: 'Olive tree', control: 'Gust', value: 0.46, floor: 0x605744, backdrop: '#b2b18a', hint: 'Brush the leaves · Tap for a gust'},
}

export function studioMotion(name, canvas, model, viewer, sky, sun, water) {
    const {SpotLight2, Vector3, Quaternion} = window.threepipe
    const {scene} = viewer
    const lamp = name === 'lamp', coupe = name === 'coupe', pagoda = name === 'pagoda'
    const olive = name === 'olive', copper = name === 'copper'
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

    model.traverse(part => {
        if (!part.isMesh) return
        part.castShadow = !part.material.transparent
        part.receiveShadow = true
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
    sun.shadowFrustum = pagoda ? 14 : coupe ? 5 : olive ? 1.7 : 0.85
    sun.shadow.normalBias = sun.shadowFrustum * 0.0008
    sun.position.set(-4, 6, 3)
    if (olive) sun.position.set(-4, 5, -2)
    if (coupe) sun.position.set(2, 6, 2)
    sun.lookAt(0, pagoda ? 4 : 0, 0)
    sun.color.set(pagoda ? 0xbacbff : olive || copper ? 0xffedca : 0xfff6ec)
    sky.color.set(pagoda ? 0x91aeff : 0xfff8ec)
    scene.environmentRotation.y = copper ? -0.45 : coupe ? -0.34 : 0
    scene.environmentIntensity = lamp ? 0.32 : olive ? 0.56 : coupe ? 0.83 : 0.8
    sky.intensity = lamp ? 0.14 : 0.32
    sun.intensity = olive ? 4.8 : lamp ? 0.32 : copper ? 3.2 : 2.4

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
        } else if (pagoda) {
            scene.environmentIntensity = 0.85 - value * 0.74
            sky.intensity = 0.85 - value * 0.78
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
        if (paused) return
        if (olive) velocity = 10 * last
        if (pagoda) ripple = 1.8
    }, options)
    canvas.addEventListener('pointermove', e => {
        if (paused || e.buttons || e.pointerType === 'touch') return
        if (olive) velocity = Math.max(-5, Math.min(5, velocity + e.movementX * 0.09 * last))
        if (copper) {
            const box = canvas.getBoundingClientRect()
            aim = 2 * (e.clientX - box.left) / box.width - 1
        }
    }, options)
    canvas.addEventListener('pointerleave', () => { aim = 0 }, options)
    function step(ms) {
        if (paused || !(gust || velocity || sweep !== aim || ripple)) return
        const dt = Math.min(0.05, ms / 1000)
        if (olive) {
            velocity -= (44 * gust + 4.6 * velocity) * dt
            gust += dt * velocity
            if (Math.abs(velocity) + Math.abs(gust) < 0.01) gust = velocity = 0
            for (const part of branches) part.morphTargetInfluences[0] = gust
            viewer.renderManager.resetShadows()
        } else if (copper) {
            sweep += (aim - sweep) * (1 - Math.exp(-9 * dt))
            if (Math.abs(sweep - aim) < 0.002) sweep = aim
            scene.environmentRotation.y = -0.45 + sweep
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
