import type {Mesh, MeshPhysicalMaterial, Vector3, Group} from 'threepipe'

// This sealed ThreePipe Cloud folder contains the models, their catalog, the material
// thumbnails and the CC0 environments by Greg Zaal (Poly Haven, assets/HDRI-credits.txt).
export const root = 'https://files.threepipe.org/a/1a2863a45b287b0c/'
export interface Form {
    id: string
    title: string
    angle: number
    detail: string
    triangles: number
    parts: string[]
    finishes: string[]
}
export interface Assembly {
    group: Group
    items: {
        mesh: Mesh
        variants: MeshPhysicalMaterial[]
        home: Vector3
        shift: Vector3
        grid: boolean
    }[]
    materials: MeshPhysicalMaterial[]
    bytes: Uint8Array<ArrayBuffer>
}
export const element = (id: string) => document.getElementById(id)!
export const input = (id: string) => element(id) as HTMLInputElement
export async function getFile(path: string) {
    const res = await fetch(root + path)
    if (!res.ok) throw new Error(path + ' (' + res.status + ')')
    return res
}
