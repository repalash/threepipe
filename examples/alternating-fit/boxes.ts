import {BoxGeometry, GenerateContext, GeneratorInfo, Group, Mesh, MeshStandardMaterial, Vector3Tuple} from 'threepipe'

/** Independently prepared fixtures. Scale all box centres and extents about the floor centre. */
export function boxes(name: string, initial: Vector3Tuple, nominal: Vector3Tuple, parts: number[][]) {
    const generator: GeneratorInfo = {name, params: {}}
    const axes = ['width', 'height', 'depth']
    axes.forEach((key, i) => {
        const value = initial[i]
        generator.params[key] = {type: 'number', default: value, min: 0.5 * value, max: 1.5 * value, step: value / 100}
    })
    function generate({params}: GenerateContext) {
        const root = new Group()
        const material = new MeshStandardMaterial()
        for (const [x, y, z, w, h, d] of parts) {
            const mesh = new Mesh(new BoxGeometry(w, h, d), material)
            mesh.position.set(x, y, z)
            root.add(mesh)
        }
        root.scale.set(...axes.map((k, i) => params[k] / nominal[i]) as Vector3Tuple)
        return root
    }
    return {generator, generate}
}
