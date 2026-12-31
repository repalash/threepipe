import {_testFinish, _testStart, LoadingScreenPlugin, MathUtils, ProgressivePlugin, SSAAPlugin, ThreeViewer, Vector3} from 'threepipe'
import {IRIS_COLORS} from '@threepipe/plugin-human'
import {CharacterPlugin} from '@threepipe/plugin-character'
import {Face, FACE_LINES, FaceModel, type FaceRecipe, HAIR_COLORS, randomFace} from '@threepipe/plugin-character-creator'
import {AreaLightShadowPlugin, PortraitCameraPlugin, SoftboxPlugin} from '@threepipe/webgi-plugins'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {onPhone, portraitStudio} from '../examples-utils/portrait-studio.js'
import {faceWidgets} from './widgets.js'

// People who do not exist, from numbers. The head, how heads differ and expressions: GNM by Google (Apache 2.0,
// https://github.com/google/gnm). Folds and skin: "nobody" by Ediz Ege Mercan (MIT, https://github.com/EddizEge/nobody)
const MODEL = 'https://files.threepipe.org/a/a8b0aa7fa8ac942d/'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    rgbm: false,
    tonemap: false, // the portrait camera has its own curve
    maxQueuedFrames: 2, // changes do not wait for many frames of the picture before
    plugins: [LoadingScreenPlugin, new ProgressivePlugin(64), SSAAPlugin, AreaLightShadowPlugin, SoftboxPlugin, CharacterPlugin, new PortraitCameraPlugin(1.85)],
})

type Full = Required<{[K in keyof FaceRecipe]: Required<NonNullable<FaceRecipe[K]>>}>
const LABELS: Record<string, string> = {
    faceWidth: 'Face width', faceLength: 'Face length', jawWidth: 'Jaw width', chinWidth: 'Chin width', chinLength: 'Chin length', chinForward: 'Chin forward', cheekbones: 'Cheekbones', cheeks: 'Cheeks',
    foreheadHeight: 'Forehead', browHeight: 'Brow height', browForward: 'Brow ridge', eyeSpacing: 'Eye distance', noseWidth: 'Nose width', noseLength: 'Nose length', noseForward: 'Nose forward', noseBridge: 'Nose bridge',
    noseTip: 'Nose tip', mouthWidth: 'Mouth width', lips: 'Lips', mouthForward: 'Mouth forward', earSize: 'Ear size', earsOut: 'Ears out',
}

const LINES: Record<typeof FACE_LINES[number], string> = {forehead: 'Forehead', frown: 'Between the brows', crowsFeet: 'Beside the eyes', eyeBags: 'Under the eyes', smileFolds: 'Nose to mouth', mouthCorners: 'Below the mouth', neck: 'Neck', hollows: 'Hollow cheeks'}

/** Pictures of this device have a URL that only this page knows. A file has them inside, and is a whole person */
const inOne = async(r: any) => {
    const inside = async(url?: string) => {
        if (!url?.startsWith('blob:')) return url ?? ''
        const blob = await (await fetch(url)).blob()
        return new Promise<string>((done, failed) => {
            const reader = new FileReader()
            reader.onload = () => done(reader.result as string)
            reader.onerror = () => failed(reader.error)
            reader.readAsDataURL(blob)
        })
    }
    return {...r, skin: {...r.skin, picture: await inside(r.skin?.picture)}, beard: {...r.beard, mask: await inside(r.beard?.mask)}, brows: {...r.brows, mask: await inside(r.brows?.mask)}}
}
/** The other way: short URLs, as each step of undo has a copy of the recipe */
const apart = (r: any) => {
    const short = (url?: string) => {
        const [, type, data] = url?.match(/^data:(image\/[\w+.-]+);base64,(.*)$/s) ?? []
        return data ? URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], {type})) : linked(url)
    }
    return {...r, skin: {...r.skin, picture: short(r.skin?.picture)}, beard: {...r.beard, mask: short(r.beard?.mask)}, brows: {...r.brows, mask: short(r.brows?.mask)}}
}
const linked = (url?: string) => url?.startsWith('https://') ? url : ''

async function init() {
    const lens = viewer.getPlugin(PortraitCameraPlugin)!, target = new Vector3()
    const made: {face?: Face, panel?: any, widgets?: ReturnType<typeof faceWidgets>} = {}
    let pointer: {x: number, y: number} | null = null
    const look = () => {
        const camera = viewer.scene.mainCamera
        target.copy(camera.position)
        if (pointer) target.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).setLength(camera.position.length() * 0.6).add(camera.position)
        made.face?.lookAt(target)
    }
    const studio = portraitStudio(viewer, lens, look)
    // the loading screen: files, then what is made of them (long on a first visit, when the shaders are compiled)
    let files = 0, there = 0
    const progress = (state?: string, percent = 0) => viewer.assetManager.setProcessState('A person', state ? {state, progress: percent} : undefined)
    const model = await FaceModel.Load(async name => {
        files++
        const r = await fetch(MODEL + name)
        if (!r.ok) throw new Error(`${name}: ${r.status}`)
        const data = await r.arrayBuffer()
        there++
        if (!made.face) progress(there < 44 ? 'Loading' : 'Making', 100 * there / Math.max(files, 44))
        return data
    })

    // a link holds a whole person
    const link = new URLSearchParams(location.hash.slice(1)), seed = Number(new URLSearchParams(location.search).get('seed') ?? 0)
    // someone of an age that the model has, so that only one set of skin maps loads first
    const someone = () => seed ? randomFace(seed) : randomFace(204, {age: 58})
    const recipe = someone() as Full, view = {ancestry: ['Middle Eastern', 'Asian', 'European', 'African'], parent: 0.5, turn: 0, nod: 0, smile: 0, pucker: 0, frown: 0, blink: 0, grin: 0, open: 0}
    const zero = Object.fromEntries(model.sliders.map(s => [s, 0])) as Full['shape']
    // what a recipe does not say
    const plain: FaceRecipe = {
        seed: 0, feminine: 0.5, ancestry: [1, 1, 1, 1], variety: 1, neck: 0.6, age: 30, shape: {}, eyes: {color: 'brown', pupil: 1.7, open: 1, veins: 1, yellow: 0.15, white: 1, shine: 1, lashes: {amount: 1, length: 1, curl: 0.5}},
        skin: {melanin: 0, blood: 0.2, unevenness: 0.5, freckles: 0, moles: 4, spots: 0, blemishes: 0, clear: 0.3, lips: 0.2, shaved: 0, oil: 0.5, wrinkles: 1, poreSize: 1, seed: 0, shine: 1, pores: 1.9, scatter: 1, picture: '', pictureAmount: 1, pictureRelief: 1},
        hair: {amount: 1, length: 12, sides: 12, curls: 0.1, color: 'brown', grey: 0, comb: 'none', volume: 0.5, line: 0, temples: 0, crown: 0, coils: 0}, brows: {amount: 1, width: 1, length: 8, mask: ''}, beard: {amount: 0, length: 3, style: 'full', moustache: 1, chin: 1, sides: 1, curls: 0.1, width: 1, mask: ''}, fuzz: 1, top: {style: 'crew', material: 'cotton', color: '#101014'}, jewelry: {cuff: 'none', metal: 'silver'},
        lines: Object.fromEntries(FACE_LINES.map(k => [k, 1])),
    }
    const plainObject = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v)
    // into the objects that are there: the panel holds on to them
    const put = (into: any, from: any) => {
        for (const [key, value] of Object.entries<any>(from)) {
            if (plainObject(into[key]) && plainObject(value)) put(into[key], value)
            else if (Array.isArray(into[key]) && Array.isArray(value)) into[key].splice(0, into[key].length, ...value)
            else into[key] = structuredClone(value)
        }
        return into
    }
    const whole = (given: FaceRecipe): FaceRecipe => put({...structuredClone(plain), shape: {...zero}}, given)
    const take = (given: FaceRecipe) => {
        const r: any = whole(given)
        // a recipe that does not speak of a picture leaves the one that is on
        if (given.skin?.picture === undefined) for (const key of ['picture', 'pictureAmount', 'pictureRelief']) r.skin[key] = recipe.skin[key as 'picture'] ?? r.skin[key]
        for (const key of Object.keys(recipe) as (keyof Full)[]) if (!(key in r)) delete (recipe as any)[key]
        put(recipe, r)
    }
    take(link.has('face') ? JSON.parse(atob(link.get('face')!)) : someone())

    const face = made.face = await Face.Create(model, viewer.renderManager.webglRenderer, recipe, onPhone ? {scale: 0.5, strands: 0.5} : {})
    viewer.scene.addObject(face.object)
    progress()
    const pose = () => {
        face.setExpression({smile: view.smile, pucker: view.pucker, frown: view.frown, blink: view.blink, grin: view.grin, open: view.open})
        face.turn(view.turn - 7, view.nod + 5)
        look()
        viewer.setDirty()
    }
    pose()
    studio.focusOn(() => face.eyes)
    viewer.canvas.addEventListener('pointermove', e => {
        const box = viewer.canvas.getBoundingClientRect()
        pointer = e.buttons ? null : {x: (e.clientX - box.left) / box.width * 2 - 1, y: 1 - (e.clientY - box.top) / box.height * 2}
        look()
    })

    let waiting: any, working = 0, shown = JSON.stringify(recipe)
    // the sliders also say that they changed when they are set to another person
    const same = () => JSON.stringify(recipe) === shown
    const show = async(quick = false) => {
        shown = JSON.stringify(recipe)
        // the time of these frames is not that of the GPU
        studio.speed.busy = ++working > 0
        await face.set(recipe, quick).finally(() => { studio.speed.busy = --working > 0 })
        made.widgets?.refresh()
        look()
        viewer.setDirty()
    }
    // a slider that moves changes the shape at once, and the rest a moment after it stops
    const change = () => {
        if (same()) return
        clearTimeout(waiting)
        // counted from when the quick change is there, so that it does not come in the middle of a drag
        show(true).then(() => {
            clearTimeout(waiting)
            waiting = setTimeout(() => show(), 400)
        })
    }
    const later = () => {
        if (same()) return
        clearTimeout(waiting)
        waiting = setTimeout(() => show(), 120)
    }
    // the next person is worked out while one looks at this one, so that the button only has to show them
    let next = randomFace(), soon: any
    const prepare = (person = randomFace()) => {
        next = person
        clearTimeout(soon)
        // a phone has no room for two people
        if (!onPhone) soon = setTimeout(async() => face.prepare(whole(next)), 250)
    }
    const history: string[] = []
    const remember = () => {
        const now = JSON.stringify(recipe)
        if (history[history.length - 1] !== now) history.push(now)
        if (history.length > 100) history.shift()
    }
    const undo = async() => {
        const now = JSON.stringify(recipe)
        let last = history.pop()
        while (last === now) last = history.pop()
        if (!last) return
        await become(JSON.parse(last))
        history.pop()
    }
    /** @param skin what the skin of the next person should have instead of its own */
    const another = async(skin?: FaceRecipe['skin']) => {
        clearTimeout(soon)
        await become({...next, skin: {...next.skin, ...skin}})
        prepare()
    }
    const become = async(r: FaceRecipe) => {
        remember()
        take(r)
        await show()
        made.panel?.uiRefresh?.(true, 'postFrame')
    }
    const saved: {first?: Float32Array, second?: Float32Array} = {}

    const slider = (o: any, key: string | number, label: string, min: number, max: number, onChange: () => void, stepSize?: number) => ({type: 'slider', label, bounds: [min, max], stepSize, property: [o, key], onChange})
    // a colour of one's own, as numbers, is not in the list, and stays until another one is chosen
    const choice = (o: any, key: string, label: string, names: string[]) => ({
        type: 'dropdown', label, children: [...names, 'own'].map(n => ({label: n, value: n})), onChange: later,
        getValue: () => typeof o[key] === 'object' ? 'own' : o[key], setValue: (v: string) => { if (v !== 'own') o[key] = v },
    })
    const button = (label: string, value: () => unknown) => ({type: 'button', label, value})
    const save = (blob: Blob, name: string) => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = name
        a.click()
        URL.revokeObjectURL(a.href)
    }
    const shapes = (label: string, names: string[]) => ({type: 'folder', label, children: names.map(n => slider(recipe.shape, n, LABELS[n], -3, 3, change))})

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(false))
    // someone who was mixed from others has no group of their own
    const group = (s: any) => ({...s, hidden: () => !!recipe.modes})
    made.panel = {
        type: 'folder', label: 'All settings', expanded: true, children: [
            button('New person', async() => another()),
            button('A relative', async() => {
                // half of this person, half of another one
                const other = randomFace(undefined, {ancestry: [...recipe.ancestry]}), own = face.modes
                await become({...recipe, shape: {}, modes: Array.from(FaceModel.Blend([own, model.identity(other)], [0.6, 0.4])), feminine: other.feminine, age: other.age, hair: other.hair, beard: other.beard, brows: other.brows, skin: {...other.skin, melanin: recipe.skin.melanin}})
            }),
            button('Undo', undo),
            {type: 'folder', label: 'Person', expanded: true, children: [
                slider(recipe, 'age', 'Age', 24, 90, change, 1), group(slider(recipe, 'feminine', 'Feminine', 0, 1, change)), slider(recipe, 'neck', 'Neck', 0, 1.4, change), group(slider(recipe, 'variety', 'Unlike average', 0, 1.6, change)),
                ...view.ancestry.map((name, i) => group(slider(recipe.ancestry, i, name, 0, 1, change))),
            ]},
            {type: 'folder', label: 'Face', children: [
                shapes('Head', ['faceWidth', 'faceLength', 'foreheadHeight', 'cheekbones', 'cheeks', 'jawWidth']), shapes('Chin and mouth', ['chinWidth', 'chinLength', 'chinForward', 'mouthWidth', 'lips', 'mouthForward']),
                shapes('Nose', ['noseWidth', 'noseLength', 'noseForward', 'noseBridge', 'noseTip']), shapes('Eyes, brows, ears', ['eyeSpacing', 'browHeight', 'browForward', 'earSize', 'earsOut']),
                button('Clear these', async() => become({...recipe, shape: {}})),
            ]},
            {type: 'folder', label: 'Skin', children: [
                slider(recipe.skin, 'melanin', 'Melanin', -0.4, 2.2, later), slider(recipe.skin, 'blood', 'Redness', 0, 1.2, later), slider(recipe.skin, 'unevenness', 'Unevenness', 0, 2, later), slider(recipe.skin, 'freckles', 'Freckles', 0, 1.5, later),
                slider(recipe.skin, 'moles', 'Moles', 0, 24, later, 1), slider(recipe.skin, 'spots', 'Age spots', 0, 1.5, later), slider(recipe.skin, 'blemishes', 'Blemishes', 0, 1.5, later), slider(recipe.skin, 'clear', 'Clear skin', 0, 1, later),
                slider(recipe.skin, 'lips', 'Lips', 0, 1.5, later), slider(recipe.skin, 'shaved', 'Shaved beard', 0, 1, later), slider(recipe.skin, 'wrinkles', 'Fine wrinkles', 0, 2, later), slider(recipe.skin, 'poreSize', 'Pore size', 0.5, 2, later), slider(recipe.skin, 'oil', 'Oil', 0, 1.5, later), slider(recipe, 'fuzz', 'Fine hair of the face', 0, 3, later), slider(recipe.skin, 'shine', 'Shine', 0, 2, later), slider(recipe.skin, 'pores', 'Pores', 0, 3, later),
                button('Other marks', async() => become({...recipe, skin: {...recipe.skin, seed: MathUtils.randInt(1, 1e6)}})),
            ]},
            {type: 'folder', label: 'Lines', children: [
                ...FACE_LINES.map(k => slider(recipe.lines!, k, LINES[k], 0, 1.6, change)),
                button('Other lines', async() => become({...recipe, lines: {...recipe.lines, seed: MathUtils.randInt(1, 1e6)}})),
            ]},
            {type: 'folder', label: 'Top and jewelry', children: [
                choice(recipe.top, 'style', 'Neck', ['crew', 'funnel']), choice(recipe.top, 'material', 'Made of', ['cotton', 'leather']), {type: 'color', label: 'Colour of the top', property: [recipe.top, 'color'], onChange: later},
                choice(recipe.jewelry, 'cuff', 'Ear cuff', ['none', 'left', 'right', 'both']), choice(recipe.jewelry, 'metal', 'Metal', ['silver', 'gold', 'rose', 'black']),
            ]},
            {type: 'folder', label: 'Hair', children: [
                slider(recipe.hair, 'amount', 'Amount', 0, 3, later), slider(recipe.hair, 'length', 'Length (mm)', 2, 320, later, 1), slider(recipe.hair, 'sides', 'Length at the sides', 2, 320, later, 1), slider(recipe.hair, 'curls', 'Curls', 0, 1, later), slider(recipe.hair, 'coils', 'Ringlets (mm wide)', 0, 14, later), slider(recipe.hair, 'volume', 'Volume', 0, 1, later), slider(recipe.hair, 'line', 'Hairline', 0, 1, later), slider(recipe.hair, 'temples', 'Temples', 0, 1, later), slider(recipe.hair, 'crown', 'Bald spot', 0, 1, later),
                choice(recipe.hair, 'color', 'Hair colour', Object.keys(HAIR_COLORS)), slider(recipe.hair, 'grey', 'White hair', 0, 1, later), choice(recipe.hair, 'comb', 'Combed', ['none', 'back', 'forward', 'left', 'right', 'parted']),
                slider(recipe.brows, 'amount', 'Brows', 0, 3, later), slider(recipe.brows, 'width', 'Brow width', 0.4, 2, later), slider(recipe.beard, 'amount', 'Beard', 0, 1, later), slider(recipe.beard, 'length', 'Beard length', 1, 30, later, 1), choice(recipe.beard, 'style', 'Beard style', ['full', 'goatee', 'curtain']),
                slider(recipe.beard, 'moustache', 'Moustache', 0, 2, later), slider(recipe.beard, 'chin', 'Chin', 0, 2, later), slider(recipe.beard, 'sides', 'Sides', 0, 2, later), slider(recipe.beard, 'curls', 'Beard curls', 0, 1, later), slider(recipe.beard, 'width', 'Width of its hairs', 0.5, 2, later),
            ]},
            {type: 'folder', label: 'Eyes', children: [choice(recipe.eyes, 'color', 'Eye colour', Object.keys(IRIS_COLORS)), slider(recipe.eyes, 'pupil', 'Pupil', 0.9, 4, later), slider(recipe.eyes, 'open', 'Open', 0, 2.5, later),
                slider(recipe.eyes, 'veins', 'Veins', 0, 3, later), slider(recipe.eyes, 'yellow', 'Yellow', 0, 1, later), slider(recipe.eyes, 'white', 'White', 0.4, 1.2, later), slider(recipe.eyes, 'shine', 'Shine', 0, 2, later), slider(recipe.eyes.lashes, 'amount', 'Lashes', 0, 3, later), slider(recipe.eyes.lashes, 'length', 'Lash length', 0.4, 1.8, later), slider(recipe.eyes.lashes, 'curl', 'Lash curl', 0, 1, later)]},
            {type: 'folder', label: 'Expression', children: [
                slider(view, 'smile', 'Smile', 0, 1, pose), slider(view, 'grin', 'Show teeth', 0, 1, pose), slider(view, 'open', 'Open mouth', 0, 1, pose), slider(view, 'pucker', 'Kiss', 0, 1, pose), slider(view, 'frown', 'Frown', 0, 1, pose), slider(view, 'blink', 'Close eyes', 0, 1, pose), slider(view, 'turn', 'Turn', -35, 35, pose), slider(view, 'nod', 'Nod', -20, 20, pose),
            ]},
            {type: 'folder', label: 'Mix two people', children: [
                button('Keep as first', () => { saved.first = face.modes }), button('Keep as second', () => { saved.second = face.modes }),
                slider(view, 'parent', 'First to second', 0, 1, () => {
                    if (!saved.first || !saved.second) return
                    recipe.modes = Array.from(FaceModel.Blend([saved.first, saved.second], [1 - view.parent, view.parent])) as any
                    Object.assign(recipe.shape, zero)
                    change()
                }),
            ]},
            studio.lightUi, studio.cameraUi,
            {type: 'folder', label: 'Save', children: [
                button('Copy link', async() => {
                    // a picture from this device cannot be in a link: the file of a recipe has it
                    location.hash = 'face=' + btoa(JSON.stringify({...recipe, skin: {...recipe.skin, picture: linked(recipe.skin.picture)}, beard: {...recipe.beard, mask: linked(recipe.beard.mask)}, brows: {...recipe.brows, mask: linked(recipe.brows.mask)}}))
                    await navigator.clipboard?.writeText(location.href)
                }),
                button('Save recipe (JSON)', async() => save(new Blob([JSON.stringify(await inOne(recipe), null, 2)], {type: 'application/json'}), 'face.json')),
                button('Save head (GLB)', async() => {
                    const blob = await face.baked(async o => viewer.export(o, {exportExt: 'glb'}))
                    if (blob) save(blob, 'face.glb')
                }),
                button('Load recipe', () => {
                    const input = document.createElement('input')
                    input.type = 'file'
                    input.accept = '.json'
                    input.onchange = async() => input.files?.[0] && become(apart(JSON.parse(await input.files[0].text())))
                    input.click()
                }),
            ]},
        ],
    }
    ui.appendChild(made.panel)
    made.widgets = faceWidgets({lineNames: LINES, viewer, face, model, recipe, view, zero, change, later, pose, remember, undo, another, onPhone, light: studio, changed: () => made.panel.uiRefresh?.(true, 'postFrame')})
    // so that the first change of age does not wait
    face.skin.load(41).then(async() => face.skin.load(74)).then(() => prepare(next))
    ;(window as any).faceMaker = {widgets: made.widgets, panel: made.panel, load: async(r: any) => become(apart(r)), random: randomFace, face, recipe, become, model, prepare, next: () => next}
}

_testStart()
init().finally(_testFinish)
