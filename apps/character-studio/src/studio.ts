import {Vector3} from 'threepipe'
import {Face, FaceModel, type FaceRecipe} from '@threepipe/plugin-character-creator'
import type {Desk} from './person'
import {makeStage, type Shot, small} from './stage'

/** The head, how heads differ and expressions: GNM by Google (Apache 2.0). Folds of age and skin: "nobody" by Ediz Ege Mercan (MIT) */
export const MODEL = 'https://files.threepipe.org/a/a8b0aa7fa8ac942d/'
const PARTS = 44

export const EXPRESSIONS = {smile: 'Smile', grin: 'Laugh', open: 'Open mouth', pucker: 'Kiss', frown: 'Frown', blink: 'Eyes shut'} as const
export type Expression = keyof typeof EXPRESSIONS

/** The person on the stage: follows what is on the desk */
export async function makeStudio(canvas: HTMLCanvasElement, desk: Desk, progress: (share: number, what: string) => void) {
    const stage = makeStage(canvas), {viewer} = stage
    let there = 0
    const model = await FaceModel.Load(async file => {
        const r = await fetch(MODEL + file)
        if (!r.ok) throw new Error(`${file}: ${r.status}`)
        const data = await r.arrayBuffer()
        progress(0.9 * Math.min(1, ++there / PARTS), 'Loading')
        return data
    })
    progress(0.92, 'Casting')
    const face = await Face.Create(model, viewer.renderManager.webglRenderer as any, desk.recipe, small ? {scale: 0.5, strands: 0.5} : {})
    viewer.scene.addObject(face.object)

    const target = new Vector3(), mood: Partial<Record<Expression, number>> = {}
    let pointer: {x: number, y: number} | null = null, follows = true
    const look = () => {
        const {mainCamera: camera} = viewer.scene
        target.copy(camera.position)
        if (pointer && follows) target.set(pointer.x, pointer.y, 0.5).unproject(camera as any).sub(camera.position).setLength(camera.position.length() * 0.6).add(camera.position)
        face.lookAt(target)
        viewer.setDirty()
    }
    viewer.scene.mainCamera.addEventListener('update', look)
    canvas.addEventListener('pointermove', e => {
        const box = canvas.getBoundingClientRect()
        pointer = e.buttons ? null : {x: (e.clientX - box.left) / box.width * 2 - 1, y: 1 - (e.clientY - box.top) / box.height * 2}
        look()
    })
    stage.focusOn(() => face.eyes)

    // one change after the other: the last one wins
    let waiting: ReturnType<typeof setTimeout> | undefined, busy = 0, shown = ''
    const listeners = new Set<() => void>()
    const show = async(recipe: FaceRecipe, quick: boolean) => {
        stage.speed.busy = ++busy > 0
        try {
            await face.set(recipe, quick)
        } finally {
            stage.speed.busy = --busy > 0
        }
        look()
        if (!quick && !busy) for (const fn of listeners) fn()
    }
    const follow = (quick: boolean) => {
        const text = JSON.stringify(desk.recipe)
        clearTimeout(waiting)
        if (quick) {
            if (text !== shown) show(desk.recipe, true)
            shown = text
            waiting = setTimeout(() => show(desk.recipe, false), 450)
        } else {
            shown = text
            waiting = setTimeout(() => show(desk.recipe, false), 60)
        }
    }
    desk.onChange(follow)
    look()
    progress(1, 'Ready')
    return {
        ...stage, model, face,
        /** The numbers of the shape of a recipe, to mix people */
        shapeOf: (r: FaceRecipe) => model.identity(r as any),
        mood,
        express(values: Partial<Record<Expression, number>>) {
            Object.assign(mood, values)
            face.setExpression(mood)
            viewer.setDirty()
        },
        turn(yaw: number, pitch = 0) {
            face.turn(yaw, pitch)
            look()
        },
        set follows(v: boolean) {
            follows = v
            look()
        },
        get follows() { return follows },
        /** After a change was applied in full */
        onShown(fn: () => void) {
            listeners.add(fn)
            return () => listeners.delete(fn)
        },
        /** A picture of someone else in a still, `aspect` wide for its height: the one on the desk comes back with {@link showAgain} */
        async pictureOf(recipe: FaceRecipe, shot: Shot, aspect: number): Promise<string> {
            clearTimeout(waiting)
            await face.set(recipe)
            stage.shoot(shot, 0, 0)
            look()
            const all = await stage.still(), {width, height} = all, w = Math.min(width, Math.round(height * aspect)), c = new OffscreenCanvas(w, height)
            c.getContext('2d')!.drawImage(all, (width - w) / 2, 0, w, height, 0, 0, w, height)
            all.close()
            return URL.createObjectURL(await c.convertToBlob({type: 'image/jpeg', quality: 0.9}))
        },
        showAgain() {
            shown = ''
            follow(false)
        },
        async glb() { return face.baked(o => viewer.export(o as any, {exportExt: 'glb'})) },
    }
}
export type Studio = Awaited<ReturnType<typeof makeStudio>>
