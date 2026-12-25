// Not an example: export-soma.mjs bundles this page with three-motionbricks' source (`@motionbricks/` = its src/)
// and calls window.__export('soma-mannequin'): the wooden mannequin as SOMAMannequin builds it (default colours, as
// the park's own character), in the SOMA skeleton's reference pose, exported by threepipe as a GLB.
import {ThreeViewer} from 'threepipe'
import {SOMAMannequin} from '@motionbricks/SOMAMannequin'
import {SOMA_SKELETON} from '@motionbricks/SOMASkeleton'
import {installShot} from './shot'

const w = window as any
let viewer: ThreeViewer
try {
    viewer = new ThreeViewer({canvas: document.getElementById('mcanvas') as HTMLCanvasElement, renderScale: 1, dropzone: false})
    const gl = (viewer.renderManager.renderer as any).getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    w.__renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
} catch (e: any) {
    w.__failed = String(e?.stack ?? e)
    throw e
}

function base64(bytes: Uint8Array) {
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
}

async function mannequin() {
    for (const c of [...viewer.scene.modelRoot.children]) c.removeFromParent()
    // the constructor builds the figure in the reference pose (its parts are placed from the joints' world positions there)
    const m = new SOMAMannequin()
    m.object.name = 'SOMA mannequin'
    const added = viewer.scene.addObject(m.object as any, {addToRoot: true} as any)
    try {
        const blob = await viewer.export(added as any, {exportExt: 'glb', embedUrlImages: true, viewerConfig: false} as any)
        if (!blob) throw new Error('nothing to export')
        const meshes: string[] = []
        m.object.traverse((o: any) => { if (o.isMesh) meshes.push(`${o.parent?.name}: ${o.geometry.type}`) })
        return {glb: new Uint8Array(await (blob as Blob).arrayBuffer()), info: {
            joints: m.joints.length, jointNames: SOMA_SKELETON.names, pose: 'referencePose() (SOMA_SKELETON.reference)',
            options: 'defaults (shadows on)', materials: m.materials.map((x: any) => ({type: x.type, color: '#' + x.color.getHexString(), roughness: x.roughness})), parts: meshes,
        }}
    } finally {
        ;(added as any).removeFromParent()
    }
}

w.__names = ['soma-mannequin']
w.__export = async(name: string) => {
    if (name !== 'soma-mannequin') return {error: 'unknown asset ' + name}
    try {
        const {glb, info} = await mannequin()
        return {glb: base64(glb), info}
    } catch (e: any) {
        return {error: String(e?.stack ?? e)}
    }
}
installShot(viewer)
w.__ready = true
