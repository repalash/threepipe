// A material generator (output 'material'): square tiles with grout, the tiles' colour and the grout's roughness and
// depth as maps it draws on the CPU. RuntimeGeneratorPlugin copies each new build into the first material, so the
// meshes that use it follow the panel; dispose gives back the maps of the build being replaced.
export const generator = {
    name: 'tiles-material',
    label: 'Tiles',
    output: 'material',
    version: '1',
    seed: 1,
    params: {
        tiles: {type: 'number', default: 6, min: 1, max: 24, step: 1, doc: 'Tiles along each side'},
        grout: {type: 'number', default: 0.06, min: 0.01, max: 0.3, step: 0.01, label: 'Grout width', doc: 'Of a tile'},
        tile: {type: 'color', default: '#b0563c', label: 'Tile colour', group: 'look'},
        groutColor: {type: 'color', default: '#d8d2c6', label: 'Grout colour', group: 'look'},
        variation: {type: 'number', default: 0.15, min: 0, max: 0.5, step: 0.01, doc: 'How much each tile\'s shade varies (by the seed)', group: 'look'},
        roughness: {type: 'number', default: 0.45, min: 0, max: 1, step: 0.01, label: 'Tile roughness', group: 'look'},
    },
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
// a small seeded random number per tile, so the same seed gives the same tiles
const hash = (x, y, seed) => {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

export function generate({params, seed, provided}) {
    const {DataTexture, PhysicalMaterial, RepeatWrapping, SRGBColorSpace} = provided.threepipe
    const n = 512, cell = n / params.tiles, g = params.grout * cell / 2
    const tile = rgb(params.tile), grout = rgb(params.groutColor)
    const color = new Uint8Array(n * n * 4), rough = new Uint8Array(n * n * 4)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const tx = Math.floor(x / cell), ty = Math.floor(y / cell)
        const u = x - tx * cell, v = y - ty * cell
        const inGrout = u < g || v < g || u > cell - g || v > cell - g
        const shade = 1 + (hash(tx, ty, seed) - 0.5) * 2 * params.variation
        const c = inGrout ? grout : tile.map(k => Math.min(255, k * shade))
        const i = (y * n + x) * 4
        color.set([c[0], c[1], c[2], 255], i)
        // roughness in the green channel (three.js reads it there); the grout is rough
        rough.set([0, inGrout ? 245 : params.roughness * 255, 0, 255], i)
    }
    const texture = (data, srgb) => {
        const t = new DataTexture(data, n, n)
        if (srgb) t.colorSpace = SRGBColorSpace
        t.wrapS = t.wrapT = RepeatWrapping
        t.generateMipmaps = true
        t.needsUpdate = true
        return t
    }
    const map = texture(color, true), roughnessMap = texture(rough, false)
    const material = new PhysicalMaterial({map, roughnessMap, roughness: 1, metalness: 0})
    return {material, dispose() { map.dispose(); roughnessMap.dispose() }}
}
