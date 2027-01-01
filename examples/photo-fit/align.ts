import {Euler, Quaternion, Vector3, Vector3Tuple} from 'threepipe'
import type {Pose} from '../reference-fit/camera-fit'
import {distanceField, features, Pixel, Pixels} from './features.js'

// The silhouette of a convex part is determined by its support in each direction.
// Use the stable housing, excluding the movable orange shutter. Interior edges
// on the viewfinder and flash disambiguate the two sides of the camera.
const directions: Pixel[] = Array.from({length: 64}, (_, i) => [Math.cos(i * Math.PI / 32), Math.sin(i * Math.PI / 32)])
function support(points: Pixel[]) {
    return directions.map(([u, v]) => {
        let best = -Infinity
        for (const [x, y] of points) best = Math.max(best, x * u + y * v)
        return best
    })
}

// Sample the rounded block profiles from the fixture, including their bevels.
function housing() {
    const points: Vector3Tuple[] = []
    for (const [y, w, h, d, r] of [[0, 1.4, 0.85, 0.39, 0.2], [-0.22, 1.42, 0.56, 0.42, 0.14]]) {
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
            for (let i = 0; i <= 4; i++) {
                const t = i / 4
                const x = w - r * (1 - t) ** 2, v = h - r * t ** 2
                const k = 0.035 / Math.hypot(t, 1 - t)
                points.push([sx * x, y + sy * v, sz * (d + 0.035)])
                points.push([sx * (x + k * t), y + sy * (v + k * (1 - t)), sz * d])
            }
        }
    }
    return points
}

const body = housing()
const guides: Vector3Tuple[] = []
for (const [x, y, w, h, z] of [[-0.94, 0.6, 0.289, 0.164, 0.48], [0.96, 0.61, 0.216, 0.136, 0.485]]) {
    for (const sign of [-1, 1]) {
        for (let i = -4; i <= 4; i++) guides.push([x + w * i / 5, y + h * sign, z])
        for (let i = -2; i <= 2; i++) guides.push([x + w * sign, y + h * i / 3, z])
    }
}

export function alignHousing(image: Pixels, mask: Uint8Array) {
    const {width, height, data} = image
    const {edges, contour} = features(image, mask)
    const field = distanceField(edges, width)
    const stable = contour.filter(([x, y]) => {
        // JPEG chroma subsampling can move the colour boundary a few pixels away from the silhouette.
        for (let v = Math.max(0, Math.floor(y) - 3); v <= Math.min(height - 1, y + 3); v++) {
            for (let u = Math.max(0, Math.floor(x) - 3); u <= Math.min(width - 1, x + 3); u++) {
                const i = 4 * (v * width + u)
                if (data[i] > 1.4 * data[i + 1] && data[i] > 1.6 * data[i + 2] && data[i] > 90) return false
            }
        }
        return true
    })
    if (stable.length < 24) throw new Error('Too few housing edges')
    const target = support(stable)
    const inv = new Quaternion(), v = new Vector3()
    function evaluate(params: number[], detail: number) {
        const [yaw, pitch, roll, distance, offsetX, offsetY, scale] = params
        inv.setFromEuler(new Euler(-pitch, yaw, roll, 'YXZ')).invert()
        const project = (p: Vector3Tuple): Pixel => {
            v.fromArray(p).applyQuaternion(inv)
            return [v.x / (distance - v.z), -v.y / (distance - v.z)]
        }
        const outline = support(body.map(project))
        // Regress the focal length and principal image translation for this pose.
        let dx = 0, dy = 0, xx = 0, xy = 0, sx = 0, sy = 0
        for (let i = 0; i < target.length; i++) {
            const [x, y] = directions[i]
            sx += x * outline[i]
            sy += y * outline[i]
            dx += x * target[i]
            dy += y * target[i]
            xx += outline[i] ** 2
            xy += outline[i] * target[i]
        }
        const m = directions.length / 2
        const f = (xy - (sx * dx + sy * dy) / m) / (xx - (sx * sx + sy * sy) / m) * scale
        const tx = (dx - sx * f) / m + offsetX, ty = (dy - sy * f) / m + offsetY
        // The regression gives the image centre of the object at z=0. A physical
        // camera translation has a different pixel displacement at each depth.
        const cx = (width / 2 - tx) * distance / f, cy = (ty - height / 2) * distance / f
        const pixel = (p: Vector3Tuple): Pixel => {
            v.fromArray(p).applyQuaternion(inv)
            const k = f / (distance - v.z)
            return [width / 2 + (v.x - cx) * k, height / 2 - (v.y - cy) * k]
        }
        const projected = support(body.map(pixel))
        let loss = 0
        for (let i = 0; i < target.length; i++) {
            const e = Math.abs(projected[i] - target[i] - 0.35)
            loss += Math.min(e * e, 6 * e) / target.length
        }
        const markers: Pixel[] = guides.map(p => {
            const [x, y] = pixel(p)
            const d = x >= 0 && y >= 0 && x < width && y < height ? field[Math.floor(y) * width + Math.floor(x)] : 40
            loss += detail * Math.min(400, d * d) / guides.length
            return [x, y]
        })
        const position = v.set(cx, cy, distance).applyQuaternion(inv.invert())
        const pose: Pose = {rotation: [-pitch, yaw, roll], position: position.toArray(), fov: Math.atan(height / (2 * f)) * 360 / Math.PI}
        return {params, loss, pose, markers}
    }
    const trials = []
    for (let i = -5; i <= 5; i++) for (const pitch of [0.08, 0.25, 0.42]) for (const roll of [-0.18, 0, 0.18]) {
        trials.push(evaluate([i * 0.15, pitch, roll, 6, 0, 0, 1], 0.3))
    }
    const bounds = [[-1, 1], [-0.1, 0.7], [-0.5, 0.5], [3.5, 11], [-12, 12], [-12, 12], [0.94, 1.06]]
    const solutions = trials.sort((a, b) => a.loss - b.loss).slice(0, 5).map(start => {
        let best = start
        for (let k = 0; k < 13; k++) {
            const detail = k < 5 ? 0.3 : 1
            best = evaluate(best.params, detail)
            for (const [j, step] of [0.09, 0.08, 0.065, 0.9, 2, 2, 0.008].entries()) {
                if (j >= 4 && k < 5) continue
                const prev = best.params[j]
                for (const sign of [-1, 1]) {
                    const p = best.params.slice()
                    p[j] = prev + sign * step * 0.5 ** Math.floor((k - (j >= 4 ? 5 : 0)) / 2)
                    if (p[j] < bounds[j][0] || p[j] > bounds[j][1]) continue
                    const trial = evaluate(p, detail)
                    if (trial.loss < best.loss) best = trial
                }
            }
        }
        return best
    })
    return solutions.sort((a, b) => a.loss - b.loss)[0]
}
