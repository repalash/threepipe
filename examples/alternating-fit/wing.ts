import {BoxGeometry, GenerateContext, GeneratorInfo, Group, Mesh, MeshStandardMaterial} from 'threepipe'

export const generator: GeneratorInfo = {name: 'Flat roof proxy', params: {
    width: {type: 'number', default: 13, min: 8, max: 20, step: 0.05},
    depth: {type: 'number', default: 7, min: 4, max: 12, step: 0.05},
    height: {type: 'number', default: 3, min: 2, max: 5, step: 0.05},
}}
export function generate({params: {width, depth, height}}: GenerateContext) {
    const group = new Group()
    const wall = new MeshStandardMaterial({color: 0xcccccc})
    function box(x: number, y: number, z: number, w: number, d: number, h: number) {
        const part = new Mesh(new BoxGeometry(w, d, h), wall)
        part.position.set(x, y, z)
        group.add(part)
    }
    // The same eleven-box approximation for all three photos. Z up in scan space.
    const origin = 2.7, base = -1, back = -12.5
    box(origin, back + 15, 1.4, 30, 30, 4.8)
    box(origin, back - depth / 2, base + height / 2, width, depth, height)
    box(origin, back - (depth + 1.2) / 2, base + height + 0.13, width + 1.2, depth + 1.2, 0.26)
    for (let i = 0; i <= 9; i++) {
        if (Math.abs(i - 4.5) < 1) continue
        box(origin + width * (i / 9 - 0.5), back - depth - 0.45, base + height / 2, 0.2, 1, height)
    }
    return group
}
