import * as T from 'threepipe'
import {evaluate, limit, locate, ratio, speed} from './sequence.js'
const rad = Math.PI / 180
const point = (...xyz) => new T.Vector3(...xyz)
export function renderEngine(api) {
    const {root, renderer, canvas, scene, camera, d, center, setup, prepare, choices} = api
    const hand = api.id === 'watch' ? root.getObjectByName('Vermilion') : null,
        angle = hand?.rotation.z
    const origin = root.position.clone()
    const variants = []
    root.traverse(o => {
        if (o.isMesh && o.userData._variantMaterials) variants.push(o)
    })
    api.tint = f => '#' + new T.Color(0x8cbcff).lerp(new T.Color(0xff965a), f).getHexString()
    const fitCache = new Map()
    api.fit = (cam, ar, move) => {
        const key = [ar, cam.angle, cam.elevation, cam.lens, move].join(',')
        if (fitCache.has(key)) return fitCache.get(key)
        // A circumscribed cylinder keeps every azimuth inside the image.
        const r = root.rotation.y
        root.rotation.y = 0
        root.position.copy(origin)
        root.updateMatrixWorld(true)
        const bounds = new T.Box3().setFromObject(root, true),
            size = bounds.getSize(point()).divideScalar(d)
        root.rotation.y = r
        const tall = size.y * 0.5,
            wide = Math.hypot(size.x, size.z) * 0.5
        const tangent = 16 / (cam.lens * Math.min(1, ar))
        const a = cam.elevation * rad,
            ub = move === 'over' ? Math.hypot(tall, wide) : tall * Math.abs(Math.cos(a)) + wide * Math.abs(Math.sin(a))
        const depth = move === 'over' ? ub : tall * Math.abs(Math.sin(a)) + wide * Math.abs(Math.cos(a))
        const pad = move === 'land' ? 0.275 : move === 'float' ? 0.09 : 0
        const dist = depth + Math.max(wide / ar, ub + pad) / (0.91 * tangent)
        const value = {dist, zoom: 1, x: 0, y: pad}
        fitCache.set(key, value)
        return value
    }
    let last = -1
    function draw(out, clip, u, time, fast) {
        const w = out.width,
            h = out.height,
            ar = w / h
        const {cam, rot, lift, light, variant} = evaluate(clip, u, ar, api)
        const moved = last !== variant || root.rotation.y !== rot || root.position.y !== origin.y + lift * d
        if (last !== variant) {
            for (const o of variants) {
                const mat = o.userData._variantMaterials[choices[variant]]?.material
                if (mat) o.material = mat
            }
            prepare(root)
            last = variant
        }
        if (hand) hand.rotation.z = angle - (2 * Math.PI * Math.floor(time * 8)) / 480
        root.rotation.y = rot
        root.position.y = origin.y + d * lift
        const a = cam.angle * rad,
            b = cam.elevation * rad
        const target = center.clone().add(point(Math.cos(a) * cam.x, cam.y, -Math.sin(a) * cam.x).multiplyScalar(d))
        if (cam.focus) target.addScaledVector(point(...cam.focus), d)
        camera.position
            .set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
            .multiplyScalar(d * cam.dist)
            .add(target)
        camera.up.set(0, 1, 0)
        camera.lookAt(target)
        camera.rotateZ((cam.roll || 0) * rad)
        Object.assign(camera, {
            near: 0.003 * d,
            far: Math.max(65, cam.dist + 4) * d,
            aspect: ar,
            fov: (2 * Math.atan(16 / (cam.lens * cam.zoom * Math.min(1, ar)))) / rad,
        })
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false)
        setup(light, d, center, moved, fast)
        renderer.render(scene, camera)
        const ctx = out.getContext('2d')
        ctx.drawImage(canvas, 0, 0)
        if (!clip.title && !clip.line) return
        const opacity = limit((u - 0.18) * 3.4)
        const side = clip.position === 'Left' || (clip.position === 'Auto' && clip.move === 'hero' && ar >= 1.34)
        const mid = clip.position === 'Center'
        const x = w * (side ? 0.275 : 0.5),
            y = h * (side || mid ? 0.492 : 0.84),
            font = (side ? 0.038 : 0.065) * Math.min(w, side ? w : h)
        ctx.save()
        ctx.globalAlpha = opacity
        if (!side && !mid) {
            const grad = ctx.createLinearGradient(0, h * 0.68, 0, h)
            grad.addColorStop(0, 'rgba(0,0,0,0)')
            grad.addColorStop(1, 'rgba(0,0,0,.55)')
            ctx.fillStyle = grad
            ctx.fillRect(0, h * 0.68, w, h * 0.32)
        }
        ctx.translate(x, y + font * 0.35 * (1 - opacity))
        ctx.fillStyle = clip.ink
        ctx.textAlign = 'center'
        ctx.shadowColor = '#0009'
        ctx.shadowBlur = font * 0.31
        for (const [str, size, dy] of [
            [clip.title, font, 0],
            [clip.line, font * 0.41, clip.title ? font * 1.12 : 0],
        ]) {
            if (!str) continue
            ctx.font = '500 ' + size + 'px Arial, sans-serif'
            ctx.letterSpacing = size * 0.125 + 'px'
            ctx.fillText(str, 0, dy, w * (side ? 0.392 : 0.84))
        }
        ctx.restore()
    }
    const blend = document.createElement('canvas')
    function paint(out, p, time, fast = false) {
        const {i, u, at} = locate(p, time),
            c = p.clips[i]
        const k = i && c.join ? limit((time - at) / Math.min(0.4, c.seconds * 0.33)) : 1
        if (k < 1 && c.join !== 3) {
            if (blend.width !== out.width || blend.height !== out.height) {
                blend.width = out.width
                blend.height = out.height
            }
            draw(blend, p.clips[i - 1], 1, at, fast)
        }
        draw(out, c, u, time, fast)
        if (k < 1) {
            const ctx = out.getContext('2d')
            ctx.save()
            if (c.join === 1 || (c.join === 2 && k < 0.5)) {
                ctx.globalAlpha = c.join === 1 ? 1 - k : 1
                ctx.drawImage(blend, 0, 0)
            }
            if (c.join !== 1) {
                ctx.fillStyle = c.join === 2 ? 'black' : 'white'
                ctx.globalAlpha = c.join === 2 ? 1 - Math.abs(2 * k - 1) : 1 - k
                ctx.fillRect(0, 0, out.width, out.height)
            }
            ctx.restore()
        }
    }
    return {
        paint,
        draw,
        close() {
            if (hand) hand.rotation.z = angle
        },
    }
}
