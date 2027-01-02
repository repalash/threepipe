/** Registered image, top row first. Extra channels must be present on both sides of a comparison. */
export interface VisualFrame {
    width: number
    height: number
    /** RGBA8, e.g. ImageData.data */
    data: Uint8Array | Uint8ClampedArray
    /** Nonzero means foreground. Defaults to nonzero alpha. */
    mask?: Uint8Array
    /** Linear depth, 0 at the near plane and 1 at the far plane. */
    depth?: Float32Array
    /** XYZ unit vectors in view space. */
    normals?: Float32Array
    /** Stable per-material labels. */
    materialIds?: Uint8Array
    /** View and projection matrices, for rejecting accidental camera drift. */
    camera?: number[]
}

export interface VisualTolerances {
    /** Maximum absolute difference in any RGBA channel, 0–255. */
    color?: number
    /** Fraction of the near-to-far range, 0–1. */
    depth?: number
    /** Angle between normals in degrees, 0–180. */
    normalDegrees?: number
    /** Maximum fraction of the full image that may change, 0–1. */
    maxChangedFraction?: number
    /** Minimum silhouette intersection over union, 0–1. */
    minIoU?: number
}

export interface VisualRegion {
    x: number
    y: number
    width: number
    height: number
    pixels: number
}

function checkFrame(frame: VisualFrame) {
    const {width, height, data, mask, depth, normals, materialIds, camera} = frame
    const n = width * height
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        data.length !== n * 4 || mask && mask.length !== n || depth && depth.length !== n ||
        normals && normals.length !== n * 3 || materialIds && materialIds.length !== n ||
        camera && (camera.length !== 32 || !camera.every(Number.isFinite))) {
        throw new Error('Invalid visual frame dimensions or buffer length')
    }
}

// Four-connected components. Keep the largest three without sorting or allocating an object for every speck.
function regions(changed: Uint8Array, width: number) {
    const result: VisualRegion[] = []
    const stack: number[] = []
    const visit = (i: number) => {
        if (!changed[i]) return
        changed[i] = 0
        stack.push(i)
    }
    for (let i = 0; i < changed.length; i++) {
        if (!changed[i]) continue
        let left = width, right = 0, bottom = 0, pixels = 0
        const top = Math.floor(i / width)
        visit(i)
        while (stack.length) {
            const p = stack.pop()!, x = p % width
            pixels++
            left = Math.min(left, x)
            right = Math.max(right, x)
            bottom = Math.max(bottom, Math.floor(p / width))
            if (x) visit(p - 1)
            if (x < width - 1) visit(p + 1)
            if (p >= width) visit(p - width)
            if (p + width < changed.length) visit(p + width)
        }
        if (result.length === 3 && pixels <= result[2].pixels) continue
        const at = result.findIndex(r => pixels > r.pixels)
        result.splice(at < 0 ? result.length : at, 0, {x: left, y: top, width: right - left + 1, height: bottom - top + 1, pixels})
        if (result.length > 3) result.pop()
    }
    return result
}

function tolerance(value: number, max: number) {
    if (!Number.isFinite(value) || value < 0 || value > max) throw new RangeError('Invalid visual tolerance')
    return value
}

/**
 * Compare registered frames without rescaling or realigning them. Defaults to exact comparison.
 * Colour covers the whole image. Geometry and IDs are compared only in the foreground intersection.
 * The heatmap is RGBA8: pink for missing, cyan for added, yellow to red for colour, violet for geometry/ID alone.
 */
export function compareVisualFrames(a: VisualFrame, b: VisualFrame, options: VisualTolerances = {}) {
    checkFrame(a)
    checkFrame(b)
    if (a.width !== b.width || a.height !== b.height) throw new Error('Visual frame sizes differ')
    for (const key of ['mask', 'depth', 'normals', 'materialIds', 'camera'] as const) {
        if (!!a[key] !== !!b[key]) throw new Error('Unpaired visual channel: ' + key)
    }
    if (a.camera?.some((v, i) => Math.abs(v - b.camera![i]) > 1e-6)) throw new Error('Visual frame cameras differ')
    const color = tolerance(options.color ?? 0, 255)
    const depth = tolerance(options.depth ?? 0, 1)
    const normal = tolerance(options.normalDegrees ?? 0, 180)
    const chordLimit = 4 * Math.sin(normal * Math.PI / 360) ** 2 * (1 + Number.EPSILON * 2)
    const maxChanged = tolerance(options.maxChangedFraction ?? 0, 1)
    const minIoU = tolerance(options.minIoU ?? 0, 1)
    const {width, height} = a
    const n = width * height, changed = new Uint8Array(n), heatmap = new Uint8ClampedArray(n * 4)
    let intersection = 0, added = 0, missing = 0, changedPixels = 0
    let colorPixels = 0, depthPixels = 0, normalPixels = 0, materialPixels = 0
    for (let i = 0; i < n; i++) {
        const k = 4 * i
        const before = !!(a.mask ? a.mask[i] : a.data[k + 3])
        const after = !!(b.mask ? b.mask[i] : b.data[k + 3])
        let delta = Math.abs(a.data[k + 3] - b.data[k + 3])
        if (a.data[k + 3] || b.data[k + 3]) {
            for (let j = k; j < k + 3; j++) delta = Math.max(delta, Math.abs(a.data[j] - b.data[j]))
        }
        if (delta > color) colorPixels++
        let geometry = false
        if (before && after) {
            intersection++
            if (a.depth && b.depth) {
                const d = Math.abs(a.depth[i] - b.depth[i])
                if (!Number.isFinite(d)) throw new Error('Invalid depth')
                if (d > depth) {
                    depthPixels++
                    geometry = true
                }
            }
            if (a.normals && b.normals) {
                const j = 3 * i, u = a.normals, v = b.normals
                // Chord length avoids acos and rounding errors for two identical Float32 vectors.
                const chord = (u[j] - v[j]) ** 2 + (u[j + 1] - v[j + 1]) ** 2 + (u[j + 2] - v[j + 2]) ** 2
                if (!Number.isFinite(chord)) throw new Error('Invalid normal')
                if (Math.min(4, chord) > chordLimit) {
                    normalPixels++
                    geometry = true
                }
            }
            if (a.materialIds && b.materialIds && a.materialIds[i] !== b.materialIds[i]) {
                materialPixels++
                geometry = true
            }
        }
        heatmap[k + 3] = 255
        if (before !== after) {
            if (before) missing++
            else added++
            heatmap[k] = before ? 255 : 36
            heatmap[k + 1] = before ? 55 : 216
            heatmap[k + 2] = before ? 128 : 255
        } else if (delta > color) {
            heatmap[k] = 255
            heatmap[k + 1] = 225 - delta
        } else if (geometry) {
            heatmap[k] = 156
            heatmap[k + 1] = 99
            heatmap[k + 2] = 255
        } else continue
        changed[i] = 1
        changedPixels++
    }
    const union = intersection + added + missing
    const iou = union ? intersection / union : 1
    const changedFraction = changedPixels / n
    const metrics = {
        passed: changedFraction <= maxChanged && iou >= minIoU,
        changedPixels, changedFraction, iou, added, missing, intersection, colorPixels,
        depthPixels: a.depth ? depthPixels : undefined,
        normalPixels: a.normals ? normalPixels : undefined,
        materialPixels: a.materialIds ? materialPixels : undefined,
        regions: regions(changed, width),
    }
    return {width, height, metrics, heatmap}
}

/** Match views by name. A missing view or a single failing angle cannot be hidden by averaging. */
export function compareVisualViews(reference: Record<string, VisualFrame>, candidate: Record<string, VisualFrame>, options?: VisualTolerances) {
    const names = Object.keys(reference)
    if (!names.length || names.length !== Object.keys(candidate).length || names.some(name => !Object.prototype.hasOwnProperty.call(candidate, name))) {
        throw new Error('Expected matching non-empty visual view sets')
    }
    const views = names.map(name => ({name, ...compareVisualFrames(reference[name], candidate[name], options)}))
    return {passed: views.every(view => view.metrics.passed), views}
}

export interface VisualSequenceTolerances extends Pick<VisualTolerances, 'color' | 'maxChangedFraction'> {
    /** Maximum RMS flicker of any step between two frames, 0–255. No limit by default. */
    maxFlicker?: number
    /** Magnification of the heatmap. It does not affect the measurements. */
    gain?: number
}

/**
 * Compare how two registered sequences change over time: flicker, shimmer, jitter and pops. Motion that both
 * have cancels, and so does a difference that stays the same in every frame (use compareVisualFrames for that).
 *
 * Each step is the candidate's change from one frame to the next, less the reference's change. `flicker` is its
 * RMS over RGB in 8-bit units. PSNR of the same finite differences is the tPSNR of Hasselgren et al. 2020,
 * Neural Temporal Adaptive Sampling and Denoising: 20 * log10(255 / flicker).
 *
 * For a still view, the reference can be a single frame. It is compared with every frame of the candidate.
 * The heatmap is opaque RGBA8, black to red, yellow and white: the RMS flicker of each pixel, times `gain`.
 */
export function compareVisualSequences(reference: VisualFrame[], candidate: VisualFrame[], options: VisualSequenceTolerances = {}) {
    const still = reference.length === 1
    if (candidate.length < 2 || !still && reference.length !== candidate.length) {
        throw new Error('Expected visual sequences of the same length, at least two frames')
    }
    const color = tolerance(options.color ?? 0, 255)
    const maxChanged = tolerance(options.maxChangedFraction ?? 0, 1)
    const maxFlicker = tolerance(options.maxFlicker ?? 255, 255)
    const gain = tolerance(options.gain ?? 8, Number.MAX_VALUE)
    const {width, height} = candidate[0]
    for (const [i, b] of candidate.entries()) {
        const a = reference[still ? 0 : i]
        checkFrame(a)
        checkFrame(b)
        if (a.width !== width || a.height !== height || b.width !== width || b.height !== height) throw new Error('Visual frame sizes differ')
        if (!!a.camera !== !!b.camera) throw new Error('Unpaired visual channel: camera')
        if (a.camera?.some((v, j) => Math.abs(v - b.camera![j]) > 1e-6)) throw new Error('Visual frame cameras differ')
    }
    const n = width * height, changed = new Uint8Array(n), energy = new Float64Array(n)
    const steps = candidate.slice(1).map((b1, step) => {
        const a0 = reference[still ? 0 : step].data, a1 = reference[still ? 0 : step + 1].data
        const b0 = candidate[step].data, b = b1.data
        let sum = 0, changedPixels = 0
        for (let i = 0; i < n; i++) {
            const k = 4 * i
            let squares = 0, delta = 0
            for (let j = k; j < k + 4; j++) {
                // Over black, as RGB under a transparent pixel is not visible. Alpha itself counts for the tolerance only.
                const rgb = j < k + 3
                const d = rgb ? (b[j] * b[k + 3] - b0[j] * b0[k + 3] - a1[j] * a1[k + 3] + a0[j] * a0[k + 3]) / 255 : b[j] - b0[j] - a1[j] + a0[j]
                if (rgb) squares += d * d
                delta = Math.max(delta, Math.abs(d))
            }
            energy[i] += squares
            sum += squares
            if (delta <= color) continue
            changed[i] = 1
            changedPixels++
        }
        return {frame: step + 1, flicker: Math.sqrt(sum / (3 * n)), changedPixels, changedFraction: changedPixels / n}
    })
    const heatmap = new Uint8ClampedArray(4 * n)
    let total = 0
    for (let i = 0; i < n; i++) {
        total += energy[i]
        const v = Math.sqrt(energy[i] / (3 * steps.length)) * gain * 3
        heatmap[4 * i] = v
        heatmap[4 * i + 1] = v - 255
        heatmap[4 * i + 2] = v - 510
        heatmap[4 * i + 3] = 255
    }
    const metrics = {
        // Every step has to pass: a pop in one frame is not averaged away by a long sequence.
        passed: steps.every(s => s.changedFraction <= maxChanged && s.flicker <= maxFlicker),
        /** RMS over all the steps */
        flicker: Math.sqrt(total / (3 * n * steps.length)),
        /** One for each pair of frames. `frame` is the index of the second. */
        steps,
        /** The step with the most flicker */
        worst: steps.reduce((w, s) => s.flicker > w.flicker ? s : w),
        /** The largest connected areas of pixels above the tolerance in any step */
        regions: regions(changed, width),
    }
    return {width, height, metrics, heatmap}
}
