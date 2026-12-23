// A texture generator (output 'texture'): a checker board drawn on the CPU into a DataTexture, so it also builds in
// Node. RuntimeGeneratorPlugin copies each new build into the first texture: materials that use it follow the panel.
export const generator = {
    name: 'checker-texture',
    label: 'Checker',
    output: 'texture',
    version: '1',
    params: {
        squares: {type: 'number', default: 8, min: 2, max: 32, step: 1, doc: 'Squares along each side'},
        a: {type: 'color', default: '#e8e2d4', label: 'Colour A', group: 'look'},
        b: {type: 'color', default: '#3a3f4a', label: 'Colour B', group: 'look'},
        size: {type: 'number', default: 256, min: 64, max: 1024, step: 64, label: 'Pixels', group: 'detail'},
    },
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

export function generate({params, provided}) {
    const {DataTexture, RepeatWrapping, SRGBColorSpace} = provided.threepipe
    const n = params.size, cell = n / params.squares
    const a = rgb(params.a), b = rgb(params.b)
    const data = new Uint8Array(n * n * 4)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const c = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 ? b : a
        data.set([c[0], c[1], c[2], 255], (y * n + x) * 4)
    }
    const texture = new DataTexture(data, n, n)
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.generateMipmaps = true
    texture.needsUpdate = true
    return texture
}
