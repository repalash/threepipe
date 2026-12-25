// A look at an exported GLB (export-*.mjs --shots): window.__shot(base64) loads the file back with threepipe, as a
// viewer would, under a plain light rig (no environment map: the files carry none) and frames it from the front-left
// and above. Software GL: a check that the model is whole and coloured, not a preview render.
import {Box3, Color, DirectionalLight2, HemisphereLight2, IObject3D, ThreeViewer, Vector3} from 'threepipe'

export function installShot(viewer: ThreeViewer) {
    const w = window as any
    w.__shot = async(b64: string) => {
        for (const c of [...viewer.scene.modelRoot.children]) c.removeFromParent()
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
        const url = URL.createObjectURL(new Blob([bytes], {type: 'model/gltf-binary'}))
        const obj = await viewer.load<IObject3D>(url, {fileExtension: 'glb'})
        URL.revokeObjectURL(url)
        if (!obj) throw new Error('the GLB did not load')
        if (!w.__shotRig) {
            const sun = new DirectionalLight2(0xffffff, 2.5)
            sun.position.set(-3, 6, 5)
            const sky = new HemisphereLight2(0xdfeaff, 0x5a5048, 1.6)
            viewer.scene.addObject(sun as any, {addToRoot: true} as any)
            viewer.scene.addObject(sky as any, {addToRoot: true} as any)
            viewer.scene.backgroundColor = new Color('#b9c4cc')
            w.__shotRig = true
        }
        // from the front-left (+z, -x) and a little above, far enough for the bounding sphere to fill the view
        obj.updateMatrixWorld(true)
        const b = new Box3().setFromObject(obj, true), c = b.getCenter(new Vector3()), r = b.getSize(new Vector3()).length() / 2
        const cam = viewer.scene.mainCamera as any
        const fov = (cam.fov ?? 45) * Math.PI / 180
        cam.position.copy(c).addScaledVector(new Vector3(-0.55, 0.45, 1).normalize(), r / Math.sin(fov / 2) * 1.05)
        cam.target.copy(c)
        cam.near = r / 100
        cam.far = r * 100
        cam.setDirty()
        viewer.setDirty()
        for (let i = 0; i < 4; i++) await viewer.doOnce('postFrame')
        return true
    }
}
