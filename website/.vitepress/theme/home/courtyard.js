// The GLB's Breeze targets share a bend field across the trunk, twigs and
// leaves. The sedge has its own, faster response. Both stay fixed at the roots.
export function courtyardMotion(canvas, model, sun, camera, viewer, motion) {
    const {Vector3} = window.threepipe
    const right = new Vector3()
    const up = new Vector3(0, 1, 0)
    const listeners = new AbortController()
    const options = {signal: listeners.signal, passive: true}
    const crown = ['Bark', 'Shoots', 'Olive'].map(name => model.getObjectByName(name))
    const grass = model.getObjectByName('Sedge')
    const ivy = model.getObjectByName('Ivy')
    let x = 0, y = 0, targetX = 0, targetY = 0, hold = 0
    let bend = 0, speed = 0, sway = 0, swaySpeed = 0
    let pressed, previousX, paused = !viewer.enabled, orbited = false
    let scroll = window.scrollY, yaw = 0, targetYaw = 0

    function gust(amount) {
        speed = Math.max(-6, Math.min(6, speed + amount))
        swaySpeed = Math.max(-11, Math.min(11, swaySpeed + amount * 2))
    }

    // Six degrees over a canvas height. After a drag the visitor owns the view.
    function followScroll(height) {
        if (!orbited) targetYaw = Math.min(1, Math.max(0, scroll / height)) * 0.105
    }

    window.addEventListener('scroll', () => {
        const delta = window.scrollY - scroll
        scroll = window.scrollY
        if (paused || !motion.matches || !delta || pressed) return
        const height = Math.max(1, canvas.clientHeight)
        const travel = delta / height
        followScroll(height)
        gust(Math.max(-3, Math.min(3, travel * 14)))
    }, options)

    function point(event) {
        // Over the whole window, not the canvas: the sun goes with the pointer behind the copy and the controls too.
        const u = 2 * event.clientX / window.innerWidth - 1
        const v = 1 - 2 * event.clientY / window.innerHeight
        if (previousX !== undefined) gust((event.clientX - previousX) * 7 / window.innerWidth)
        previousX = event.clientX
        targetX = u
        targetY = v
    }

    window.addEventListener('pointermove', event => {
        if (pressed && Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) > 6) {
            pressed = null
            orbited = true
            targetYaw = yaw
        }
        if (!paused && motion.matches && !event.buttons && event.pointerType !== 'touch') point(event)
    }, options)
    canvas.addEventListener('pointerdown', event => {
        previousX = undefined
        pressed = event.isPrimary && event.button === 0 ? event : null
    }, options)
    canvas.addEventListener('pointerup', event => {
        if (!pressed || pressed.pointerId !== event.pointerId) return
        pressed = null
        if (paused || !motion.matches) return
        point(event)
        gust(targetX < 0 ? 12 : -12)
        if (event.pointerType === 'touch') hold = 1.5
    }, options)
    canvas.addEventListener('pointercancel', () => { pressed = null }, options)
    // Out of the window the sun stays where it is; the wind doesn't jump when the pointer comes back elsewhere.
    document.documentElement.addEventListener('pointerleave', () => { previousX = undefined }, options)

    function aim(time) {
        right.setFromMatrixColumn(camera.matrixWorld, 0)
        sun.position.set(1 + 4.5 * time, 13 - 4.5 * time + 1.65 * y, 3 * time)
            .addScaledVector(right, 2.45 * x)
        sun.lookAt(0, 2, 0)
    }

    function apply(time) {
        aim(time)
        for (const part of crown) part.morphTargetInfluences[0] = bend
        grass.morphTargetInfluences[0] = sway
        ivy.morphTargetInfluences[0] = 0.65 * bend + 0.35 * sway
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
        if (!speed && !bend && !sway && !swaySpeed && x === targetX && y === targetY && yaw === targetYaw) return
        const blend = 1 - Math.exp(-10 * dt)
        x += (targetX - x) * blend
        y += (targetY - y) * blend
        if (Math.abs(targetX - x) < 0.001) x = targetX
        if (Math.abs(targetY - y) < 0.001) y = targetY
        if (yaw !== targetYaw) {
            const next = Math.abs(targetYaw - yaw) < 0.0001 ? targetYaw : yaw + (targetYaw - yaw) * blend
            camera.position.sub(camera.target).applyAxisAngle(up, next - yaw).add(camera.target)
            camera.lookAt(camera.target)
            camera.setDirty()
            yaw = next
        }
        // Damped springs. Let progressive rendering settle once both stop.
        speed -= (64 * bend + 6.5 * speed) * dt
        bend += speed * dt
        swaySpeed -= (210 * sway + 9 * swaySpeed) * dt
        sway += swaySpeed * dt
        if (Math.abs(bend) < 0.002 && Math.abs(speed) < 0.01) bend = speed = 0
        if (Math.abs(sway) < 0.002 && Math.abs(swaySpeed) < 0.01) sway = swaySpeed = 0
        apply(time)
    }

    function pause(value, time) {
        paused = value
        if (!paused) {
            followScroll(Math.max(1, canvas.clientHeight))
            return
        }
        previousX = undefined
        pressed = null
        targetYaw = yaw
        x = y = targetX = targetY = hold = speed = bend = sway = swaySpeed = 0
        apply(time)
    }

    return {
        aim, step, pause,
        get yaw() { return yaw },
        dispose: () => listeners.abort(),
    }
}
