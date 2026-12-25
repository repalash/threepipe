// Move the actual directional light and shadow casters. The architecture and
// the lamp positions stay fixed, including during split comparisons.
export function courtyardMotion(canvas, model, sun, camera, viewer, motion) {
    const {Vector3} = window.threepipe
    const tree = [model.getObjectByName('Bark'), model.getObjectByName('Olive')]
    const root = new Vector3(-1.12, 0.38, -0.73)
    const offset = new Vector3()
    const right = new Vector3()
    const listeners = new AbortController()
    const options = {signal: listeners.signal}
    let x = 0, y = 0, targetX = 0, targetY = 0, hold = 0
    let angle = 0, speed = motion.matches ? 0.12 : 0
    let pressed, paused = !viewer.enabled

    function point(event) {
        const r = canvas.getBoundingClientRect()
        const u = 2 * (event.clientX - r.left) / r.width - 1
        const v = 1 - 2 * (event.clientY - r.top) / r.height
        // A quick sweep pushes the crown in the same direction.
        speed = Math.max(-0.2, Math.min(0.2, speed + (u - targetX) * 0.12))
        targetX = u
        targetY = v
    }

    canvas.addEventListener('pointermove', event => {
        if (pressed && Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) > 6) pressed = null
        if (!paused && motion.matches && !event.buttons && event.pointerType !== 'touch') point(event)
    }, options)
    canvas.addEventListener('pointerdown', event => {
        pressed = event.isPrimary && event.button === 0 ? event : null
    }, options)
    canvas.addEventListener('pointerup', event => {
        if (!pressed || pressed.pointerId !== event.pointerId) return
        pressed = null
        if (paused || !motion.matches) return
        point(event)
        speed = targetX < 0 ? 0.23 : -0.23
        if (event.pointerType === 'touch') hold = 1.5
    }, options)
    canvas.addEventListener('pointercancel', () => { pressed = null }, options)
    canvas.addEventListener('pointerleave', event => {
        if (event.pointerType !== 'touch') targetX = targetY = 0
    }, options)

    function aim(time) {
        // Steer parallel to the image plane even after orbiting. Keep the
        // light above the roof and the shadow camera centred on the room.
        right.setFromMatrixColumn(camera.matrixWorld, 0)
        sun.position.set(-1.5 - 5 * time, 13 - 5 * time + 3 * y, 2 - 4 * time)
            .addScaledVector(right, 5 * x)
        sun.lookAt(0, 2, 0)
    }

    function apply(time) {
        aim(time)
        // Both meshes use courtyard coordinates. Pivot around the root so
        // that the trunk stays planted and the leaves follow the branches.
        for (const part of tree) {
            part.rotation.z = -angle
            offset.copy(root).applyQuaternion(part.quaternion)
            part.position.subVectors(root, offset)
        }
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }

    function step(deltaTime, time) {
        if (paused || !motion.matches) return
        const dt = Math.min(deltaTime / 1000, 0.05)
        if (hold > 0) {
            hold -= dt
            if (hold <= 0) targetX = targetY = 0
        }
        if (!speed && !angle && x === targetX && y === targetY) return
        const blend = 1 - Math.exp(-9 * dt)
        x += (targetX - x) * blend
        y += (targetY - y) * blend
        if (Math.abs(targetX - x) < 0.001) x = targetX
        if (Math.abs(targetY - y) < 0.001) y = targetY
        // Damped angular spring. Stop invalidating frames once it settles.
        speed -= (58 * angle + 4.8 * speed) * dt
        angle += speed * dt
        if (Math.abs(angle) < 0.0002 && Math.abs(speed) < 0.001) angle = speed = 0
        apply(time)
    }

    function pause(value, time) {
        paused = value
        if (!paused) return
        pressed = null
        x = y = targetX = targetY = hold = speed = angle = 0
        apply(time)
    }

    return {aim, step, pause, dispose: () => listeners.abort()}
}
