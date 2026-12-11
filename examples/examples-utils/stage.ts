import {Box3B, Color, ContactShadowGroundPlugin, IObject3D, PhysicalMaterial, ThreeViewer, Vector3} from 'threepipe'

export interface StageOptions {
    /** The colour behind the models, also under them: the ground draws only their shadows on it */
    background?: string
    /** The colour of the shadows */
    shadow?: string
}

/**
 * A plain backdrop for models: the background colour, and soft contact shadows on it (a ground that draws only the
 * shadows, so there is no edge of a ground plane). Set an environment map for the light.
 */
export function setupStage(viewer: ThreeViewer, {background = '#ebe7e1', shadow = '#3b332c'}: StageOptions = {}) {
    const ground = viewer.getOrAddPluginSync(ContactShadowGroundPlugin)
    viewer.scene.backgroundColor = new Color(background)
    ground.size = 60
    ground.mapMode = 'alphaMap'
    const material = ground.material as PhysicalMaterial | undefined
    if (material) {
        material.transparent = true
        material.color.set(shadow)
        material.roughness = 1
        material.setDirty()
    }
    return ground
}

export interface ArrangeOptions {
    /** The largest side of each object after it is scaled. Objects keep their relative sizes with `keepScale` */
    size?: number
    /** Space between the objects, in the same units */
    gap?: number
    /** Objects in a row before the next row starts (all in one row by default) */
    columns?: number
    /** Scale all objects by one factor (the largest one gets `size`), so they keep their sizes relative to each other */
    keepScale?: boolean
}

/**
 * Places objects side by side on the ground (y = 0), centred on the origin: each one scaled to the same size (or all by
 * one factor with `keepScale`), standing on the ground, in rows from left to right and back to front.
 */
export function arrange(objects: (IObject3D | undefined)[], {size = 1, gap = 0.3, columns, keepScale = false}: ArrangeOptions = {}) {
    const items = objects.filter((o): o is IObject3D => !!o)
    const sizeOf = (o: IObject3D) => {
        o.updateMatrixWorld(true)
        return new Box3B().expandByObject(o).getSize(new Vector3())
    }
    const largest = Math.max(...items.map(o => Math.max(...sizeOf(o).toArray())))
    items.forEach(o => {
        const s = sizeOf(o)
        const side = keepScale ? largest : Math.max(s.x, s.y, s.z)
        // an object with nothing to measure (no geometry, like a skeleton alone) keeps its scale
        if (side > 0 && isFinite(side)) o.scale.multiplyScalar(size / side)
    })
    const cols = columns ?? items.length
    const rows = Math.ceil(items.length / cols)
    // the width of each column and the depth of each row, so objects of different sizes do not overlap
    const boxes = items.map(o => {
        o.updateMatrixWorld(true)
        return new Box3B().expandByObject(o)
    })
    const extent = (b: Box3B, axis: 'x' | 'z') => b.isEmpty() ? 0 : b.max[axis] - b.min[axis]
    const colWidth = Array.from({length: cols}, (_, c) => Math.max(0, ...boxes.filter((_b, i) => i % cols === c).map(b => extent(b, 'x'))))
    const rowDepth = Array.from({length: rows}, (_, r) => Math.max(0, ...boxes.filter((_b, i) => Math.floor(i / cols) === r).map(b => extent(b, 'z'))))
    const width = colWidth.reduce((a, b) => a + b, 0) + gap * (cols - 1)
    const depth = rowDepth.reduce((a, b) => a + b, 0) + gap * (rows - 1)
    items.forEach((o, i) => {
        const c = i % cols, r = Math.floor(i / cols)
        const x = -width / 2 + colWidth.slice(0, c).reduce((a, b) => a + b, 0) + gap * c + colWidth[c] / 2
        const z = -depth / 2 + rowDepth.slice(0, r).reduce((a, b) => a + b, 0) + gap * r + rowDepth[r] / 2
        const box = boxes[i]
        if (box.isEmpty()) {
            o.position.set(x, 0, z)
        } else {
            const center = box.getCenter(new Vector3())
            o.position.add(new Vector3(x - center.x, -box.min.y, z - center.z))
        }
        o.updateMatrixWorld(true)
        o.setDirty?.()
    })
    return {width, depth}
}

/**
 * Moves the camera back along its current direction until the whole scene fits, on any screen: it fits the bounding
 * sphere of the models in the narrower field of view (the width on a phone held upright), so the models also stay in
 * view as they turn. `margin` > 1 leaves space around them.
 */
export function frame(viewer: ThreeViewer, margin = 1.1) {
    const camera = viewer.scene.mainCamera as any
    const box = new Box3B().expandByObject(viewer.scene.modelRoot)
    const center = box.getCenter(new Vector3())
    const radius = box.getSize(new Vector3()).length() / 2
    const vfov = (camera.fov ?? 50) * Math.PI / 180
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (camera.aspect || 1))
    const distance = radius * margin / Math.sin(Math.min(vfov, hfov) / 2)
    const direction = camera.position.clone().sub(camera.target).normalize()
    camera.target.copy(center)
    camera.position.copy(center).addScaledVector(direction, distance)
    camera.setDirty()
}
