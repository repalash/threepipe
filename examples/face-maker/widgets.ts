import {type ThreeViewer, Vector3} from 'threepipe'
import {IRIS_COLORS} from '@threepipe/plugin-human'
import type {Face, FaceModel} from '@threepipe/plugin-character-creator'
import {chips, colors, el, lightBall, pad, range, type Widget} from '../examples-utils/widgets.js'

const CSS = `
.fm{position:fixed;left:0;right:0;bottom:0;z-index:5;display:flex;flex-direction:column;align-items:center;gap:8px;padding:0 10px max(12px,env(safe-area-inset-bottom));pointer-events:none}
.fm>*{pointer-events:auto;background:var(--card);border-radius:18px;max-width:min(640px,100%)}
.fm-sheet{width:100%;padding:12px;display:flex;flex-direction:column;gap:12px}
.fm-sheet:empty{display:none}
@media(max-width:900px){.fm-sheet{gap:6px;max-height:44vh;overflow:auto}.fm-sheet .tpw-range{flex-basis:130px;min-width:130px;gap:6px}.fm-sheet .tpw-range span{min-width:54px;font-size:13px}.fm-sheet .tpw-pad{height:84px}.fm .tpw-colors{gap:6px}.fm .tpw-color{width:36px;height:36px;min-height:36px}}
@media(min-width:901px){.fm-sheet{position:fixed;left:32px;top:50%;transform:translateY(-50%);width:min(300px,calc(50vw - 226px));max-height:calc(100vh - 32px);overflow:auto}.fm-sheet .tpw-pad{flex-basis:100%;height:170px}.fm-sheet .tpw-range{flex-basis:100%}}
.fm-bar{display:flex;gap:2px;padding:4px;border-radius:24px;overflow-x:auto;scrollbar-width:none}
.fm-age{display:flex;align-items:center;gap:12px;width:100%;padding:4px 16px;border-radius:24px}
.fm-age output{font-size:20px;font-variant-numeric:tabular-nums;min-width:28px;text-align:right}
.fm-note{color:var(--soft);font-size:13.5px;line-height:1.4}
.fm-note a{color:#a9c6ff}
.fm-drop{border:1.5px dashed #ffffff55!important;border-radius:12px!important}
.fm-handle{position:fixed;left:0;top:0;width:40px;height:40px;margin:-20px;z-index:4;padding:0;border:0;background:none;touch-action:none;cursor:grab}
.fm-handle::before{content:'';position:absolute;inset:12px;border-radius:50%;background:#ffffffd9;box-shadow:0 0 0 2px #0006;transition:inset .12s}
.fm-handle:hover::before,.fm-handle:focus-visible::before{inset:9px;background:#fff}
.fm-handle:active{cursor:grabbing}
.fm-line{position:fixed;left:0;top:0;height:44px;margin:-22px;z-index:4;min-height:0!important;padding:0!important;touch-action:none;cursor:ns-resize;display:flex;align-items:center;gap:8px;border-radius:22px;text-shadow:0 1px 3px #000,0 0 8px #000a}
.fm-line.left{flex-direction:row-reverse}
.fm-line i{position:relative;flex:none;width:44px;height:44px}
.fm-line i::before{content:'';position:absolute;inset:8px;border-radius:50%;background:conic-gradient(#fff calc(var(--v)*1%),#0009 0);box-shadow:0 0 0 1.5px #000a}
.fm-line i::after{content:'';position:absolute;inset:13px;border-radius:50%;background:#1c1c20}
.fm-line:hover{background:none!important}
@media(max-width:900px){.fm-line span{font-size:12.5px}}
.fm-handle:active::before{inset:7px;background:#a9c6ff}
`

/** Places to pull at, in metres on the head of the model. The other side goes along */
const HANDLES: [string, number, number, number][] = [
    ['Tip of the nose', 0, -0.016, 0.126], ['Bridge of the nose', 0, 0.014, 0.107], ['Side of the nose', 0.018, -0.02, 0.1], ['Forehead', 0, 0.066, 0.092], ['Brow', 0.036, 0.036, 0.092], ['Temple', 0.068, 0.04, 0.045],
    ['Cheekbone', 0.057, -0.006, 0.07], ['Cheek', 0.05, -0.045, 0.072], ['Corner of the mouth', 0.026, -0.054, 0.092], ['Upper lip', 0, -0.047, 0.108], ['Lower lip', 0, -0.06, 0.105], ['Chin', 0, -0.082, 0.105], ['Jaw', 0.055, -0.07, 0.045], ['Ear', 0.09, 0.01, 0],
]
/** Where the lines of each kind are, and the side for its name */
const LINES: [string, number, number, number, 'left' | 'right'][] = [
    ['forehead', 0, 0.064, 0.092, 'right'], ['frown', 0, 0.036, 0.1, 'right'], ['crowsFeet', 0.058, 0.014, 0.056, 'right'], ['eyeBags', 0.034, -0.01, 0.086, 'right'],
    ['smileFolds', -0.03, -0.038, 0.092, 'left'], ['mouthCorners', 0.032, -0.074, 0.088, 'right'], ['hollows', 0.058, -0.036, 0.055, 'right'], ['neck', 0, -0.118, 0.045, 'right'],
]
const HAIR: Record<string, string> = {black: '#17130f', darkBrown: '#35261a', brown: '#5a4028', lightBrown: '#85633f', auburn: '#6e3018', ginger: '#a7552a', blond: '#c8a566', platinum: '#e6d8b8'}
const BEARDS: Record<string, any> = {'No beard': {amount: 0}, 'Stubble': {amount: 0.9, length: 1, style: 'full'}, 'Beard': {amount: 0.9, length: 10, style: 'full'}, 'Goatee': {amount: 0.9, length: 6, style: 'goatee'}}

/** Expressions with one press */
const STILL = {smile: 0, frown: 0, blink: 0, pucker: 0, grin: 0, open: 0}
const MOODS: Record<string, Partial<typeof STILL>> = {Calm: {}, Grin: {grin: 1}, Laugh: {grin: 0.9, open: 0.5}, Ah: {open: 1}, Kiss: {pucker: 1}}

/** For a picture that has its own colour, freckles and moles */
const PLAIN = {melanin: 0, blood: 0, unevenness: 0, freckles: 0, moles: 0, spots: 0, blemishes: 0, lips: 0, clear: 0}

export interface FaceMakerParts {
    lineNames: Record<string, string>
    viewer: ThreeViewer, face: Face, model: FaceModel, recipe: any, view: any, zero: Record<string, number>
    /** The shape, at once / everything, a moment later */
    change: () => void, later: () => void, pose: () => void
    /** Keeps the recipe of now, for undo */
    remember: () => void, undo: () => unknown, another: (skin?: Record<string, number | string>) => unknown
    /** After a widget changed something: for the panel at the side */
    changed: () => void
    light: {state: {lightAngle: number, lightHeight: number}, setLights: () => void}
    onPhone: boolean
}

/** Controls on the picture itself: handles on the face, pads, colours, and the age along the bottom */
export function faceWidgets(p: FaceMakerParts) {
    document.head.append(Object.assign(document.createElement('style'), {textContent: CSS}))
    const {viewer, face, model, recipe, view} = p, begin = p.remember
    let shown: Widget[] = []
    const after = (f: () => void) => {
        f()
        shown.forEach(w => w.refresh())
        p.changed()
    }
    const skin = (key: string) => (v: number) => after(() => { recipe.skin[key] = v; p.later() })

    // --- pictures: of a skin, and of where a beard grows. They are in the recipe by their URL
    const names = new Map<string, string>()
    const bring = async(file?: File | null, part: 'skin' | 'beard' = 'skin') => {
        if (!file?.type.startsWith('image/')) return
        const size = p.onPhone ? 2048 : 4096
        let blob: Blob = file
        const image = await createImageBitmap(file, {premultiplyAlpha: 'none'}), side = Math.min(size, Math.max(image.width, image.height))
        if (image.width !== side || image.height !== side) {
            const canvas = Object.assign(document.createElement('canvas'), {width: side, height: side}), c = canvas.getContext('2d')!
            c.imageSmoothingQuality = 'high'
            c.drawImage(image, 0, 0, side, side)
            blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', 0.95)) ?? file
        }
        image.close()
        begin()
        const url = URL.createObjectURL(blob)
        names.set(url, file.name)
        // a picture of a skin has its own colour, freckles and moles
        if (part === 'skin') Object.assign(recipe.skin, PLAIN, {picture: url})
        else Object.assign(recipe.beard, {mask: url, amount: recipe.beard.amount || 0.9})
        open(part === 'skin' ? 'Skin' : 'Hair')
        after(p.later)
    }
    const choose = (part: 'skin' | 'beard') => {
        const input = el('input', '', [], {type: 'file', accept: 'image/*'})
        input.onchange = async() => bring(input.files?.[0], part)
        input.click()
    }
    addEventListener('dragover', e => e.preventDefault())
    addEventListener('drop', e => {
        e.preventDefault()
        void bring(e.dataTransfer?.files[0])
    })

    // --- handles on the face
    const rest = model.rest, snap = (x: number, y: number, z: number) => {
        let best = 0, near = Infinity
        for (let i = 0; i < rest.length; i += 3) {
            const d = (rest[i] - x) ** 2 + (rest[i + 1] - y) ** 2 + (rest[i + 2] - z) ** 2
            if (d < near) {
                near = d
                best = i / 3
            }
        }
        return best
    }
    const camera = viewer.scene.mainCamera, v = new Vector3(), n = new Vector3(), layer = el('div', 'tpw')
    const place = (vertex: number, out: Vector3) => face.head.getVertexPosition(vertex, out).applyMatrix4(face.head.matrixWorld)
    const handles = HANDLES.flatMap(([name, x, y, z]) => (x ? [1, -1] : [1]).map(side => ({name, side, vertex: snap(side * x, y, z)}))).map(h => {
        const node = el('button', 'fm-handle', [], {'type': 'button', 'aria-label': `${h.name}: drag, or use the arrow keys`, 'title': h.name})
        let pull: ReturnType<FaceModel['pull']> | undefined, waiting = false
        const start = new Vector3(), hand = new Vector3(), across = new Vector3(), up = new Vector3(), ray = new Vector3()
        const take = () => {
            begin()
            // from now on the person is these numbers, and no longer a seed with sliders
            const modes = face.modes
            recipe.modes = Array.from(modes)
            Object.assign(recipe.shape, p.zero)
            pull = model.pull(modes, h.vertex)
            place(h.vertex, start)
        }
        const go = () => {
            if (waiting) return
            waiting = true
            requestAnimationFrame(() => {
                waiting = false
                if (!pull) return
                const m = hand.clone().sub(start)
                // the head is turned: back into its own directions
                m.applyQuaternion(face.neck.getWorldQuaternion((face.neck as any).quaternion.clone()).invert())
                recipe.modes = Array.from(pull(m.x, m.y, m.z))
                p.change()
            })
        }
        const follow = (e: PointerEvent) => {
            const r = viewer.canvas.getBoundingClientRect(), facing = camera.getWorldDirection(n)
            ray.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2, 0.5).unproject(camera as any).sub(camera.position).normalize()
            hand.copy(camera.position).addScaledVector(ray, v.copy(start).sub(camera.position).dot(facing) / ray.dot(facing))
            go()
        }
        node.addEventListener('pointerdown', e => {
            e.preventDefault()
            node.setPointerCapture(e.pointerId)
            take()
        })
        node.addEventListener('pointermove', e => node.hasPointerCapture(e.pointerId) && follow(e))
        node.addEventListener('lostpointercapture', () => {
            pull = undefined
            p.changed()
        })
        node.addEventListener('keydown', e => {
            const step = ({ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]} as Record<string, number[]>)[e.key]
            if (!step) return
            e.preventDefault()
            take()
            camera.matrixWorld.extractBasis(across, up, ray)
            hand.copy(start).addScaledVector(across, 0.0015 * step[0]).addScaledVector(up, 0.0015 * step[1])
            go()
        })
        // the wheel zooms, also over a handle
        node.addEventListener('wheel', e => {
            e.preventDefault()
            viewer.canvas.dispatchEvent(new WheelEvent('wheel', e))
        }, {passive: false})
        layer.append(node)
        return {...h, node}
    })
    document.body.append(layer)

    // --- the lines of age: a point for each kind, up is deeper
    const lineLayer = el('div', 'tpw'), knobs = LINES.map(([key, x, y, z, side]) => {
        const node = el('button', 'fm-line', [el('i'), el('span', '', [p.lineNames[key]])], {'type': 'button', 'role': 'slider', 'aria-label': `${p.lineNames[key]}: lines`, 'aria-valuemin': '0', 'aria-valuemax': '160'})
        const refresh = () => {
            const much = Math.round(100 * (recipe.lines[key] ?? 1))
            node.style.setProperty('--v', String(much / 1.6))
            node.setAttribute('aria-valuenow', String(much))
        }
        const set = (much: number) => {
            recipe.lines[key] = Math.round(100 * Math.min(1.6, Math.max(0, much))) / 100
            refresh()
            after(p.change)
        }
        let from = 0, value = 0
        node.addEventListener('pointerdown', e => {
            e.preventDefault()
            node.setPointerCapture(e.pointerId)
            begin()
            from = e.clientY
            value = recipe.lines[key] ?? 1
        })
        node.addEventListener('pointermove', e => node.hasPointerCapture(e.pointerId) && set(value + (from - e.clientY) / 90))
        node.addEventListener('keydown', e => {
            const step = ({ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1} as Record<string, number>)[e.key]
            if (!step) return
            e.preventDefault()
            if (!e.repeat) begin()
            set((recipe.lines[key] ?? 1) + step)
        })
        node.addEventListener('wheel', e => {
            e.preventDefault()
            viewer.canvas.dispatchEvent(new WheelEvent('wheel', e))
        }, {passive: false})
        lineLayer.append(node)
        return {node, refresh, side, vertex: snap(x, y, z)}
    })
    document.body.append(lineLayer)
    viewer.addEventListener('postFrame', () => {
        const points = state.tool === 'Shape' ? handles : state.tool === 'Lines' ? knobs : []
        if (!points.length) return
        const r = viewer.canvas.getBoundingClientRect(), normals = face.head.geometry.attributes.normal
        for (const h of points) {
            place(h.vertex, v)
            n.fromBufferAttribute(normals as any, h.vertex).transformDirection(face.neck.matrixWorld)
            const seen = n.dot(camera.position.clone().sub(v).normalize())
            v.project(camera as any)
            const x = (v.x * 0.5 + 0.5) * r.width
            let to = ''
            if ('refresh' in h) {
                // names go to where there is room, and one to the left of its point ends there
                const left = x > r.width - 160 || h.side === 'left' && x > 150
                h.node.classList.toggle('left', left)
                if (left) to = ' translateX(calc(44px - 100%))'
            }
            h.node.style.transform = `translate(${r.left + x}px,${r.top + (0.5 - v.y * 0.5) * r.height}px)` + to
            h.node.style.opacity = String(Math.min(1, Math.max(0, 5 * (seen - 0.08))))
            h.node.style.visibility = seen > 0.12 ? '' : 'hidden'
        }
    })

    // --- what each tool shows
    const note = (...children: (Node | string)[]) => ({node: el('div', 'fm-note', children), refresh: () => { /* nothing */ }})
    const templates = () => el('a', '', ['these templates'], {href: 'https://files.threepipe.org/p/face-assets/index.html', target: '_blank', rel: 'noopener'})
    const row = (...w: Widget[]): Widget => ({node: el('div', 'tpw-row', w.map(x => x.node)), refresh: () => w.forEach(x => x.refresh())})
    const button = (label: string, run: () => unknown, className = '') => {
        const b = el('button', className, [label], {type: 'button'})
        b.onclick = run
        return {node: b, refresh: () => { /* nothing */ }}
    }
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t, part = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)))
    const tools: Record<string, () => Widget[]> = {
        'Shape': () => [note('Drag a white point on the face. The rest follows, so that it stays a real face.')],
        'Lines': () => [note('Drag a point up for deeper lines, down for smoother skin. They show more with age.'), row(button('Other lines', () => {
            begin()
            recipe.lines.seed = Math.floor(1e6 * Math.random()) + 1
            after(p.change)
        }), button('None', () => {
            begin()
            for (const [key] of LINES) recipe.lines[key] = 0
            after(p.change)
        }), button('As usual', () => {
            begin()
            for (const [key] of LINES) recipe.lines[key] = 1
            after(p.change)
        })), {node: el('span', '', [], {hidden: ''}), refresh: () => knobs.forEach(k => k.refresh())}],
        'Skin': () => [
            row(pad({name: 'Tone and redness', labels: {left: 'Light', right: 'Dark', top: 'Red', bottom: 'Pale'}, background: 'linear-gradient(to top,#0000,#c0303055),linear-gradient(to right,#f0cdb4,#cf9a76,#8f5b3f,#5a3524,#2c1a13)', begin,
                get: () => [part(-0.4, 2.2, recipe.skin.melanin), part(0, 1.2, recipe.skin.blood)], set: (x, y) => after(() => { Object.assign(recipe.skin, {melanin: lerp(-0.4, 2.2, x), blood: lerp(0, 1.2, y)}); p.later() })})),
            row(range('Freckles', 0, 1.5, () => recipe.skin.freckles, skin('freckles'), begin), range('Oil', 0, 1.5, () => recipe.skin.oil, skin('oil'), begin)),
            row(range('Pore size', 0.5, 2, () => recipe.skin.poreSize, skin('poreSize'), begin), range('Wrinkles', 0, 2, () => recipe.skin.wrinkles, skin('wrinkles'), begin)),
            ...recipe.skin.picture ? [
                row(range('Picture', 0, 1, () => recipe.skin.pictureAmount, skin('pictureAmount'), begin), range('Its pores', 0, 2, () => recipe.skin.pictureRelief, skin('pictureRelief'), begin)),
                row(note((names.get(recipe.skin.picture) ?? 'A picture').slice(0, 28)), button('Another picture', () => choose('skin')), button('Remove', () => {
                    begin()
                    after(() => { recipe.skin.picture = ''; p.later() })
                    rebuild()
                })),
            ] : [row(button('Use your own skin picture', () => choose('skin'), 'fm-drop'), note('Make one from ', templates(), '. It stays on this device.'))],
        ],
        'Hair': () => [
            row(colors(Object.entries(HAIR).map(([name, css]) => ({name, css})), () => recipe.hair.color, c => after(() => { recipe.hair.color = c; p.later() }), begin)),
            // short hair needs finer steps than long hair
            row(pad({name: 'Curls and length', labels: {left: 'Straight', right: 'Curly', top: 'Long', bottom: 'Short'}, begin,
                get: () => [recipe.hair.curls, Math.sqrt(part(2, 300, recipe.hair.length))], set: (x, y) => after(() => { Object.assign(recipe.hair, {curls: x, length: Math.round(lerp(2, 300, y * y)), sides: Math.round(lerp(2, 300, y * y)), comb: y > 0.32 && recipe.hair.comb === 'none' ? 'parted' : recipe.hair.comb}); p.later() })})),
            row(range('Grey', 0, 1, () => recipe.hair.grey, x => after(() => { recipe.hair.grey = x; p.later() }), begin), range('Amount', 0, 1, () => recipe.hair.amount, x => after(() => { recipe.hair.amount = x; p.later() }), begin)),
            row(...[['Hairline', 'line'], ['Temples', 'temples'], ['Bald spot', 'crown']].map(([label, key]) => range(label, 0, 1, () => recipe.hair[key], x => after(() => { recipe.hair[key] = x; p.later() }), begin))),
            row(chips(Object.keys(BEARDS), () => recipe.beard.amount <= 0 ? 'No beard' : recipe.beard.style === 'goatee' ? 'Goatee' : recipe.beard.length < 3 ? 'Stubble' : 'Beard', b => {
                after(() => { Object.assign(recipe.beard, BEARDS[b]); p.later() })
                rebuild()
            }, begin)),
            ...recipe.beard.amount > 0 ? [
                row(...([['Length', 'length', 1, 40], ['Moustache', 'moustache', 0, 2], ['Chin', 'chin', 0, 2], ['Sides', 'sides', 0, 2], ['Curls', 'curls', 0, 1]] as [string, string, number, number][]).map(([label, key, a, b]) => range(label, a, b, () => recipe.beard[key], x => after(() => { recipe.beard[key] = x; p.later() }), begin))),
                recipe.beard.mask ? row(note((names.get(recipe.beard.mask) ?? 'A picture').slice(0, 28)), button('Another picture', () => choose('beard')), button('Remove', () => {
                    begin()
                    after(() => { recipe.beard.mask = ''; p.later() })
                    rebuild()
                })) : row(button('Paint where it grows', () => choose('beard'), 'fm-drop'), note('White on black, like Beard in ', templates(), '.')),
            ] : [],
        ],
        'Eyes': () => [
            row(colors(Object.entries(IRIS_COLORS).map(([name, c]) => ({name, css: `radial-gradient(circle,#0b0b0b 0 26%,${c.ring} 30%,${c.color} 58%,#15130f 100%)`})), () => recipe.eyes.color, c => after(() => { recipe.eyes.color = c; p.later() }), begin)),
            row(range('Open', 0, 2.5, () => recipe.eyes.open, x => after(() => { recipe.eyes.open = x; p.later() }), begin), range('Pupil', 0.9, 4, () => recipe.eyes.pupil, x => after(() => { recipe.eyes.pupil = x; p.later() }), begin)),
            row(range('Brows', 0.4, 2, () => recipe.brows.width, x => after(() => { recipe.brows.width = x; p.later() }), begin), range('Veins', 0, 3, () => recipe.eyes.veins, x => after(() => { recipe.eyes.veins = x; p.later() }), begin)),
            row(...([['Lashes', 'amount', 0, 3], ['Length', 'length', 0.4, 1.8], ['Curl', 'curl', 0, 1]] as [string, string, number, number][]).map(([label, key, a, b]) => range(label, a, b, () => recipe.eyes.lashes[key], x => after(() => { recipe.eyes.lashes[key] = x; p.later() }), begin))),
        ],
        'Mood': () => [
            row(pad({name: 'Mood', labels: {left: 'Sad', right: 'Happy', top: 'Awake', bottom: 'Eyes closed'}, begin: () => { /* not a part of the person */ },
                get: () => [0.5 + 0.5 * (view.smile - view.frown), 1 - view.blink], set: (x, y) => after(() => { Object.assign(view, {smile: Math.max(0, 2 * x - 1), frown: Math.max(0, 1 - 2 * x), blink: 1 - y, pucker: 0, grin: 0, open: 0}); p.pose() })})),
            row(chips(Object.keys(MOODS), () => Object.keys(MOODS).find(m => Object.entries({...STILL, ...MOODS[m]}).every(([key, much]) => view[key] === much)) ?? '', m => after(() => { Object.assign(view, STILL, MOODS[m]); p.pose() }), () => { /* not a part of the person */ })),
        ],
        'Light': () => [row(lightBall(() => [p.light.state.lightAngle / 110, (p.light.state.lightHeight - 25) / 55], (x, y) => after(() => { Object.assign(p.light.state, {lightAngle: 110 * x, lightHeight: 25 + 55 * y}); p.light.setLights(); viewer.setDirty() }), () => { /* not a part of the person */ }), note('Drag the light over the ball.'))],
    }

    const sheet = el('div', 'fm-sheet'), bar = el('div', 'fm-bar', [], {role: 'toolbar'}), state = {tool: ''}
    // on a narrow screen the head gets smaller and moves up, out from behind the sheet
    let lifted = 0, away = 1
    const lift = () => {
        const px = innerWidth > 900 ? 0 : sheet.offsetHeight, k = innerHeight / (innerHeight - px)
        camera.position.y += lifted
        camera.target.y += lifted
        camera.position.sub(camera.target).multiplyScalar(k / away).add(camera.target)
        lifted = px * camera.position.distanceTo(camera.target) * Math.tan((camera as any).fov * Math.PI / 360) / innerHeight
        away = k
        camera.position.y -= lifted
        camera.target.y -= lifted
        camera.setDirty()
    }
    const rebuild = () => {
        shown = tools[state.tool]?.() ?? []
        sheet.replaceChildren(...shown.map(w => w.node))
        layer.style.display = state.tool === 'Shape' ? '' : 'none'
        lineLayer.style.display = state.tool === 'Lines' ? '' : 'none'
        shown.forEach(w => w.refresh())
        for (const b of bar.querySelectorAll<HTMLButtonElement>('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === state.tool))
        lift()
        viewer.setDirty()
    }
    const open = (tool: string) => {
        state.tool = tool
        rebuild()
    }
    bar.append(button('New face', () => p.another(recipe.skin.picture ? {...PLAIN, picture: recipe.skin.picture} : undefined)).node, button('Undo', p.undo).node)
    for (const tool of Object.keys(tools)) {
        const {node} = button(tool, () => open(state.tool === tool ? '' : tool))
        node.dataset.tool = tool
        bar.append(node)
    }
    const years = el('output'), age = range('Age', 24, 90, () => recipe.age, x => {
        recipe.age = x
        years.textContent = String(x)
        after(p.change)
    }, begin, 1)
    ;(age.node.firstChild as HTMLElement).style.minWidth = '0'
    document.body.append(el('div', 'tpw fm', [sheet, bar, el('div', 'fm-age', [age.node, years])]))
    // what a sheet has goes by these: another person, or undo, changes them
    const parts = () => [!!recipe.skin.picture, !!recipe.beard.mask, recipe.beard.amount > 0].join()
    let had = parts()
    const refresh = () => {
        age.refresh()
        years.textContent = String(recipe.age)
        if (had !== parts()) rebuild()
        had = parts()
        shown.forEach(w => w.refresh())
    }
    refresh()
    open(p.onPhone ? '' : 'Shape')
    return {refresh, open, bring}
}
