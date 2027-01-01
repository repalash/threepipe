import {PieceBuilder, rotationX, type V3} from '../lib/grammar/pieces-mesh.js'
import {meshGeometry} from '../lib/grammar/three.js'

type Role = 'wall' | 'frame' | 'roof' | 'paint' | 'wood' | 'stone' | 'glass' | 'metal' | 'abs' | 'lamp' | 'cord'
export type Finish = [role: Role, color: string]
export const iron: Finish = ['metal', '#343a3b']
export const zinc: Finish = ['metal', '#98a5a6']
export const oak: Finish = ['wood', '#ad7044']

/** One buffer per finish in each detachable assembly. Sizes and centres are in metres. */
export class Parts {
    private readonly _bins = new Map<string, {finish: Finish, builder: PieceBuilder}>()
    constructor(readonly lod: number) {}

    batch(finish: Finish) {
        const key = finish.join('/')
        if (!this._bins.has(key)) this._bins.set(key, {finish, builder: new PieceBuilder()})
        return this._bins.get(key)!.builder
    }

    box(finish: Finish, centre: V3, size: V3, bevel = 0, tilt = 0) {
        const [x, y, z] = size.map(n => n / 2)
        this.batch(finish).addBox([-x, -y, -z], [x, y, z], {
            radius: this.lod >= 2 ? bevel : 0, segments: this.lod === 3 ? 2 : 1,
            matrix: rotationX(tilt, centre),
        })
    }

    build(tp: typeof import('threepipe'), name: string) {
        const group = new tp.Group()
        group.name = name
        for (const {finish: [role, color], builder} of this._bins.values()) {
            const geometry = meshGeometry(tp, builder.finish())
            const material = new tp.MeshStandardMaterial({
                color, roughness: role === 'glass' ? 0.095 : 0.69, metalness: role === 'metal' ? 0.45 : 0,
            })
            material.userData.role = role
            if (role === 'lamp') material.emissive.set(color)
            material.name = role + ' ' + color
            const mesh = new tp.Mesh(geometry, material)
            mesh.castShadow = mesh.receiveShadow = true
            group.add(mesh)
        }
        return group
    }
}
