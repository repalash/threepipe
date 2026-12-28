import {type AssetManager, BufferGeometry, type GLTFWriter2, type IMaterial, type Mesh, type Mesh2, type Object3D, type PhysicalMaterial} from 'threepipe'
import {createUserDataGLTFExtension} from '../utils/userDataGLTFExtension'
import {HAIR_DEFAULTS, HairPlugin} from './HairPlugin'
import {packHair, type PackedHairInfo, unpackHair} from './packHair'
import {strandsOf} from './strandsOf'

const NAME = 'WEBGI_hair_strands'
interface HairDef extends PackedHairInfo {
    bufferView: number
    /** How the bytes are compressed */
    compression?: 'deflate-raw'
    material?: number
    /** It moves with the mesh of the node that it is a child of */
    follow?: boolean
    castShadow?: boolean
    receiveShadow?: boolean
}
interface Through {readable: ReadableStream<Uint8Array>, writable: WritableStream<BufferSource>}
const through = async(bytes: Uint8Array, stream: Through) => new Uint8Array(await new Response(new Blob([bytes as BufferSource]).stream().pipeThrough(stream as any)).arrayBuffer())

/** The settings of the hair material */
export const hairMaterialGLTFExtension = createUserDataGLTFExtension('WEBGI_materials_hair', '_hair', m => { m.userData._hair = {...HAIR_DEFAULTS} })

const isHair = (o: any): o is Mesh2 => !!o?.geometry?.userData.__hair?.strands
/** The hair whose mesh the writer goes by now: an empty geometry is in its place, as glTF has nothing for strands */
const swapped = new Map<Object3D, Mesh2['geometry']>()
/** Gives back the geometry of hair, when a writer failed in between */
export function restoreHair() {
    for (const hair of swapped.keys()) (hair as any).forcedOverrideGeometry = undefined
    swapped.clear()
}

/** Saves the strands of a hair object in its node */
export const hairStrandsGLTFExtension = {
    name: NAME,
    export: (w: GLTFWriter2) => {
        const writer = w as any
        // one after the other, so that the same scene gives the same file
        let turn: Promise<unknown> = Promise.resolve()
        return {
            // from here to afterParse nothing is drawn: the writer waits for images and other data only later
            beforeParse: (input: Object3D | Object3D[]) => [input].flat().forEach(root => root.traverse((o: any) => {
                if (!isHair(o)) return
                swapped.set(o, o.geometry)
                ;(o as any).forcedOverrideGeometry = new BufferGeometry()
            })),
            afterParse: restoreHair,
            writeNode: (object: any, nodeDef: any) => {
                const geometry = swapped.get(object)
                if (!geometry) return
                const {info, bytes} = packHair(strandsOf({geometry} as Mesh2)), def: HairDef = {...info, bufferView: -1}
                if (geometry.userData.__hair.follow) def.follow = true
                if (object.castShadow) def.castShadow = true
                if (object.receiveShadow) def.receiveShadow = true
                const material = writer.processMaterial(object.material)
                if (typeof material === 'number') def.material = material
                nodeDef.extensions = {...nodeDef.extensions, [NAME]: def}
                w.extensionsUsed[NAME] = true
                turn = turn.then(async() => {
                    let data = bytes
                    if (typeof CompressionStream !== 'undefined') {
                        data = await through(bytes, new CompressionStream('deflate-raw'))
                        def.compression = 'deflate-raw'
                    }
                    const padded = new Uint8Array(Math.ceil(data.length / 4) * 4)
                    padded.set(data)
                    const json = writer.json
                    json.bufferViews ??= []
                    def.bufferView = json.bufferViews.push({buffer: writer.processBuffer(padded.buffer), byteOffset: writer.byteOffset, byteLength: data.length}) - 1
                    writer.byteOffset += padded.length
                })
                writer.pending.push(turn)
            },
        }
    },
    import: (parser: any) => {
        const made: Mesh2[] = []
        return {
            name: NAME,
            createNodeMesh: (node: number) => {
                const def = parser.json.nodes[node].extensions?.[NAME] as HairDef | undefined
                if (!def) return null
                return (async() => {
                    const [buffer, material] = await Promise.all([parser.getDependency('bufferView', def.bufferView), def.material === undefined ? undefined : parser.getDependency('material', def.material)])
                    let bytes = new Uint8Array(buffer)
                    if (def.compression) bytes = await through(bytes, new DecompressionStream(def.compression)) as any
                    const {_hair: settings} = (material as IMaterial | undefined)?.userData ?? {}
                    const hair = HairPlugin.CreateHair(unpackHair(def, bytes), settings, material as PhysicalMaterial | undefined)
                    hair.castShadow = !!def.castShadow
                    hair.receiveShadow = !!def.receiveShadow
                    if (def.follow) made.push(hair)
                    return hair
                })()
            },
            // only now it has a parent, with its skeleton
            afterRoot: () => {
                for (const hair of made) {
                    let surface = hair.parent as Mesh | null
                    if (surface && !surface.isMesh) surface = surface.children.find(c => (c as Mesh).isMesh && !isHair(c)) as Mesh | undefined ?? null
                    if (surface) HairPlugin.Follow(hair, surface)
                    else console.warn('HairPlugin: the hair has no mesh to follow', hair)
                }
                return null
            },
        }
    },
    textures: undefined,
} satisfies AssetManager['gltfExtensions'][number]
