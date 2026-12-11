import {Box3B, IObject3D, PhysicalMaterial, Vector3} from 'threepipe'

/**
 * Metals for the parts of samples.threepipe.org/minimal/Pistons.3dm, by the names of its objects: polished aluminium
 * pistons, steel rods, brass spindles and a dark forged crankshaft. The file has no materials of its own (all its
 * objects use the default material), and some of its objects are hidden: they are shown.
 */
export function dressPistons(root: IObject3D) {
    const metals = {
        piston: new PhysicalMaterial({name: 'Aluminium', color: '#dfe3e8', metalness: 1, roughness: 0.18}),
        rod: new PhysicalMaterial({name: 'Steel', color: '#9aa1a9', metalness: 1, roughness: 0.32}),
        spindle: new PhysicalMaterial({name: 'Brass', color: '#d6a956', metalness: 1, roughness: 0.25}),
        crankshaft: new PhysicalMaterial({name: 'Forged steel', color: '#4a4d52', metalness: 1, roughness: 0.42}),
    }
    const parts: IObject3D[] = []
    root.traverse((o: any) => {
        o.visible = true
        if (o.isLine) o.visible = false // the axis lines of the drawing
        if (!o.isMesh) return
        const kind = (Object.keys(metals) as (keyof typeof metals)[]).find(k => o.name.toLowerCase().startsWith(k))
        if (kind) o.material = metals[kind]
        parts.push(o)
    })
    root.setDirty?.()
    return parts
}

/**
 * An exploded view: each part moves away from the centre of the assembly, `amount` times its distance from it (0 is
 * the assembled engine)
 */
export function explodeParts(parts: IObject3D[]) {
    // measured with the current transforms (the assembly may have been scaled or moved since its last render)
    parts.forEach(p => p.updateWorldMatrix(true, false))
    const box = new Box3B()
    parts.forEach(p => box.expandByObject(p))
    const center = box.getCenter(new Vector3())
    // offsets in the space of each part's parent, so they stay right when the assembly turns
    const rest = parts.map(p => {
        const parent = p.parent!
        const partCenter = new Box3B().expandByObject(p).getCenter(new Vector3())
        const offset = parent.worldToLocal(partCenter.clone()).sub(parent.worldToLocal(center.clone()))
        return {part: p, position: p.position.clone(), offset}
    })
    return (amount: number) => {
        for (const r of rest) {
            r.part.position.copy(r.position).addScaledVector(r.offset, amount)
            r.part.setDirty?.()
        }
    }
}
