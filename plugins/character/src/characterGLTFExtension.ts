import type {AssetManager, GLTFWriter2, Object3D} from 'threepipe'
import {AnimationClip, InterpolateDiscrete, KeyframeTrack, NumberKeyframeTrack, QuaternionKeyframeTrack, VectorKeyframeTrack} from 'threepipe'
import {CharacterRig, type CharacterExpression, type CharacterInfo, type CharacterTrack} from './CharacterRig'

const NAME = 'WEBGI_character'
/** The draft of Khronos (KhronosGroup/glTF#2512), for other programs. Nothing else here knows its names */
const KHR = {character: 'KHR_character', expression: 'KHR_character_expression', morphs: 'KHR_character_expression_morphtarget', joints: 'KHR_character_expression_joint'}

interface CharacterDef extends Omit<CharacterInfo, 'eyes' | 'head' | 'expressions'> {
    eyes?: number[]
    head?: number
    /** Each expression is an animation that goes from its rest to its full strength */
    expressions?: {name: string, animation: number}[]
}

const toClip = ({name, tracks}: CharacterExpression) => new AnimationClip(name, -1, tracks.map(t => {
    const Type = t.name.includes('.morphTargetInfluences') ? NumberKeyframeTrack : t.name.endsWith('.quaternion') ? QuaternionKeyframeTrack : VectorKeyframeTrack
    return new (Type as any)(t.name, t.times, t.values, ...t.step ? [InterpolateDiscrete] : []) as KeyframeTrack
}))
const toTracks = (clip: AnimationClip): CharacterTrack[] => clip.tracks.map(t => {
    // a curve of glTF has its tangents in its values: only its own interpolant can read it
    if ((t.createInterpolant as any).isInterpolantFactoryMethodGLTFCubicSpline) {
        const read = (t as any).createInterpolant(), end = t.times[t.times.length - 1], times = Array.from({length: 17}, (_, i) => end * i / 16)
        return {name: t.name, times, values: times.flatMap(x => Array.from(read.evaluate(x) as ArrayLike<number>))}
    }
    return {name: t.name, times: Array.from(t.times), values: Array.from(t.values), ...t.getInterpolation() === InterpolateDiscrete ? {step: true} : {}}
})

/** Characters that are at rest while the writer goes over them. Nothing is drawn in between */
const resting: (() => void)[] = []
/** Gives them their face back, also when a writer failed */
export function endRest() { for (const f of resting.splice(0)) f() }

/** Saves a character: which nodes are its eyes and its head, and its expressions as animations */
export const characterGLTFExtension = {
    name: NAME,
    export: (w: GLTFWriter2) => {
        const writer = w as any, found: {object: Object3D, info: CharacterInfo, def: CharacterDef}[] = []
        return {
            beforeParse: (input: Object3D | Object3D[]) => [input].flat().forEach(root => root.traverse(o => {
                const info = o.userData.character as CharacterInfo | undefined
                if (!info) return
                // an animation moves places, turns and sizes, which a node with a matrix does not have
                if (info.expressions?.some(e => e.tracks.some(t => !t.name.includes('.morphTargetInfluences')))) writer.options.trs = true
                // the shape of a character is without its expression of now, which its component keeps
                const rig = (o as any).getComponent?.('CharacterComponent', true)?.rig as CharacterRig | undefined
                if (rig) resting.push(rig.rest())
            })),
            writeNode: (object: any, nodeDef: any) => {
                const info = object.userData.character as CharacterInfo | undefined
                if (!info) return
                if (nodeDef.extras) delete nodeDef.extras.character
                // nodes and animations have numbers in a file, given when all are written
                const def = Object.fromEntries(Object.entries(info).filter(([k]) => !['eyes', 'head', 'expressions'].includes(k))) as CharacterDef
                nodeDef.extensions = {...nodeDef.extensions, [NAME]: def}
                w.extensionsUsed[NAME] = true
                found.push({object, info, def})
            },
            // now all nodes have their numbers
            afterParse: () => {
                endRest()
                for (const {object, info, def} of found) {
                    const index = (name: string) => {
                        const node = object.getObjectByName(name)
                        return node ? writer.nodeMap.get(node) as number | undefined : undefined
                    }
                    const eyes = (info.eyes ?? []).map(index).filter(i => i !== undefined), head = info.head === undefined ? undefined : index(info.head)
                    if (eyes.length) def.eyes = eyes
                    if (head !== undefined) def.head = head
                    const expressions = (info.expressions ?? []).map(e => ({name: e.name, animation: writer.processAnimation(toClip(e), object) as number})).filter(e => typeof e.animation === 'number')
                    if (!expressions.length) continue
                    def.expressions = expressions
                    // the draft has one character in a file
                    if (found.length > 1) continue
                    w.extensionsUsed[KHR.character] = w.extensionsUsed[KHR.expression] = true
                    writer.json.extensions = {...writer.json.extensions, [KHR.expression]: {expressions: expressions.map(e => {
                        const extensions: any = {}
                        ;(writer.json.animations[e.animation].channels as any[]).forEach((c, i) => {
                            const kind = c.target.path === 'weights' ? KHR.morphs : KHR.joints
                            ;(extensions[kind] ??= {channels: []}).channels.push(i)
                            w.extensionsUsed[kind] = true
                        })
                        return {...e, extensions}
                    })}}
                }
            },
        }
    },
    import: (parser: any) => ({
        name: NAME,
        afterRoot: (gltf: {scene: Object3D, scenes: Object3D[], animations: AnimationClip[]}) => {
            const {json} = parser, clips = [...gltf.animations], used = new Set<AnimationClip>()
            const nodes = new Map<number, Object3D>(), characters: [Object3D, CharacterDef][] = []
            for (const scene of gltf.scenes) {
                scene.traverse(o => {
                    const i = parser.associations.get(o)?.nodes
                    if (i === undefined || nodes.has(i)) return
                    nodes.set(i, o)
                    const def = json.nodes[i].extensions?.[NAME]
                    if (def) characters.push([o, def])
                })
            }
            // a file of another program
            const theirs = json.extensions?.[KHR.expression]?.expressions as CharacterDef['expressions']
            if (!characters.length && theirs && gltf.scene) characters.push([gltf.scene, {expressions: theirs}])
            for (const [object, {eyes, head, expressions, ...rest}] of characters) {
                const nameOf = (i: number) => {
                    const node = nodes.get(i)
                    if (node && !node.name) node.name = 'node_' + i
                    return node?.name
                }
                const info: CharacterInfo = {...rest}
                if (eyes) info.eyes = eyes.map(nameOf).filter(n => !!n) as string[]
                if (head !== undefined) info.head = nameOf(head)
                if (expressions) {
                    info.expressions = expressions.filter(e => clips[e.animation]).map(e => {
                        used.add(clips[e.animation])
                        return {name: e.name, tracks: toTracks(clips[e.animation])}
                    })
                }
                object.userData.character = info
                if (object.userData.gltfExtensions) delete object.userData.gltfExtensions[NAME]
            }
            // they are not for playing
            for (let i = gltf.animations.length - 1; i >= 0; i--) if (used.has(gltf.animations[i])) gltf.animations.splice(i, 1)
            return null
        },
    }),
    textures: undefined,
} satisfies AssetManager['gltfExtensions'][number]
