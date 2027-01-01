import {Box3, IObject3D, Matrix4, Object3D, ThreeViewer, Vector3} from 'threepipe'
import {asset} from './assets.js'

const cache = new Map<string, Promise<IObject3D | undefined>>()

/** The largest texture of a loaded model, pixels (0: as it is). A phone has little memory and shows a leaf on a few pixels. */
export const maxTexture = {size: 0}

/** Makes a model's larger textures `max` pixels wide, before they go to the GPU. */
async function shrink(root: Object3D, max: number) {
    const done = new Map<any, Promise<void>>()
    root.traverse((o: any) => {
        for (const m of o.isMesh ? [o.material].flat() : []) for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'emissiveMap']) {
            const source = m[key]?.source, img = source?.data
            if (!img || !(img.width > max) || done.has(source)) continue
            done.set(source, createImageBitmap(img, {resizeWidth: max, resizeHeight: Math.round(max * img.height / img.width), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none'}).then(b => {
                source.data = b
                source.needsUpdate = true
                img.close?.()
            }).catch(() => undefined))
        }
    })
    await Promise.all(done.values())
}

/** Loads a model file once; the result is a template, never added to the scene. */
export function loadTemplate(viewer: ThreeViewer, url: string): Promise<IObject3D | undefined> {
    let p = cache.get(url)
    if (!p) {
        p = viewer.import<IObject3D>(asset(url)).then(async(o) => {
            if (!o?.isObject3D) return undefined
            if (maxTexture.size) await shrink(o as any, maxTexture.size)
            o.updateMatrixWorld(true)
            return o
        }).catch((e) => {
            console.error('scatter: could not load', url, e)
            return undefined
        })
        cache.set(url, p)
    }
    return p
}

/**
 * The variants of a multi-object scan (fern_02_a, _b, ... laid out side by side in one file), each as its own
 * template, centred on the origin and standing on y = 0, so a scatter places each variant where it is sampled.
 */
export function variants(template: IObject3D): IObject3D[] {
    let parent: Object3D = template as any
    while (parent.children.length === 1) parent = parent.children[0]
    return parent.children.map((v) => {
        const box = new Box3().setFromObject(v)
        const c = box.getCenter(new Vector3())
        const copy = v.clone(true)
        copy.matrixAutoUpdate = true
        new Matrix4().makeTranslation(-c.x, -box.min.y, -c.z).multiply(v.matrixWorld)
            .decompose(copy.position, copy.quaternion, copy.scale)
        const root = new Object3D()
        root.name = v.name
        root.add(copy)
        root.updateMatrixWorld(true)
        return root as any as IObject3D
    })
}
