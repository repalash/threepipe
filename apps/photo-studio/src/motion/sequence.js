import {addRig, BUILT_IN, SOURCES_AT, recipe, rigs} from '../recipes.js'
import {parseSetup, readLighting} from '../setup.js'

// Positions are fractions of the subject's longest dimension. Keyframe
// offsets are fractions of the film gate, so they survive a format change.
export const moves = [
    ['push', 'Push in', 'Camera'],
    ['pull', 'Pull back', 'Camera'],
    ['arc', 'Orbit right', 'Camera'],
    ['reverse', 'Orbit left', 'Camera'],
    ['rise', 'Crane up', 'Camera'],
    ['over', 'Overhead', 'Camera'],
    ['truck', 'Slide across', 'Camera'],
    ['roll', 'Dutch roll', 'Camera'],
    ['macro', 'Macro glide', 'Camera'],
    ['zoom', 'Dolly zoom', 'Camera'],
    ['turn', 'Turntable', 'Product'],
    ['rock', 'Rock gently', 'Product'],
    ['float', 'Levitate', 'Product'],
    ['land', 'Touch down', 'Product'],
    ['sweep', 'Light sweep', 'Light'],
    ['reveal', 'From shadow', 'Light'],
    ['rim', 'Edge to key', 'Light'],
    ['glow', 'Warm shift', 'Light'],
    ['finish', 'Finish cuts', 'Product'],
    ['still', 'Hold frame', 'Camera'],
]
export const watchMoves = [
    ['dial', 'Dial reveal', 'Meridian'],
    ['crown', 'Crown sweep', 'Meridian'],
    ['colors', 'Dial finishes', 'Meridian'],
    ['hero', 'Hero reveal', 'Meridian'],
    ['open', 'First look', 'Meridian'],
]
export const library = [...moves, ...watchMoves]
export const templates = [
    ['campaign', 'Product film'],
    ['short', 'Social spot'],
    ['gallery', 'Saved shots'],
    ['loop', 'Seamless spin'],
    ['current', 'Current photo'],
    ['source', 'Animate light'],
]
export const formats = ['16:9', '9:16', '1:1', '4:5', '3:2']
export const speed = ['Smooth', 'Linear', 'Fast start', 'Slow start']
export const joins = ['Cut', 'Dissolve', 'Through black', 'White flash']
export const limit = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (a, b, t) => a + (b - a) * t
const smooth = t => 0.5 - 0.5 * Math.cos(Math.PI * limit(t))
export const ratio = fmt => {
    const [w, h] = fmt.split(':')
    return w / h
}
export const length = p => p.clips.reduce((t, c) => t + c.seconds, 0)
export function locate(p, time) {
    let at = 0
    for (const [i, c] of p.clips.entries()) {
        if (time < at + c.seconds - 1e-7 || i === p.clips.length - 1) return {i, at, u: limit((time - at) / c.seconds)}
        at += c.seconds
    }
}
export const nameOf = id => library.find(v => v[0] === id)?.[1] || 'Shot'
/** The name of a shot: its move, and that its light changes. */
export const titleOf = c =>
    c.from != null && c.from !== c.to ? 'Moving light' + (c.move === 'still' ? '' : ' · ' + nameOf(c.move)) : nameOf(c.move)
export function clip(take, move = 'push', seconds = 3, rig = -1) {
    return {
        take: structuredClone(take),
        move,
        seconds,
        rig,
        finish: -1,
        easing: move === 'turn' ? 1 : 0,
        join: 0,
        amount: 1,
        exposure: 0,
        light: 0,
        title: '',
        line: '',
        position: 'Auto',
        ink: '#fff4df',
        keys: [
            {x: 0, y: 0, zoom: 1, yaw: 0, tilt: 0},
            {x: 0, y: 0, zoom: 1, yaw: 0, tilt: 0},
        ],
    }
}
export function build(api, kind) {
    const {id, title, takes, choices} = api,
        short = kind === 'short',
        watch = id === 'watch'
    const p = {
        version: 1,
        subject: id,
        model: title,
        format: short ? '9:16' : formats.includes(takes[0].c.aspect) ? takes[0].c.aspect : '16:9',
        clips: [],
    }
    const add = (m, t, n = 0, r = -1) => {
        const c = clip(takes[n] || takes[0], m, t, r)
        p.clips.push(c)
        return c
    }
    if (kind === 'source') {
        const c = add('still', 4),
            i = api.lightIndex >= 0 ? api.lightIndex : takes[0].lighting.lamps.findIndex(l => l.source)
        if (i < 0) c.rig = SOURCES_AT + 3
        c.channel = Math.max(0, i)
        c.from = 0.13
        c.to = 0.91
    } else if (kind === 'current') add('still', 3)
    else if (kind === 'gallery') takes.slice(1, 17).forEach((_, i) => add(['push', 'arc', 'sweep', 'pull'][i % 4], 3, i + 1))
    else if (kind === 'loop') add('turn', 6)
    else if (watch) {
        if (short) add('open', 1, 0, 30)
        add('dial', short ? 1 : 2.5, 0, 32)
        add('crown', short ? 1 : 2.25, 0, 33)
        add('colors', short ? 1.5 : 2.75, 0, 30)
        const last = add('hero', short ? 1.5 : 4.5, 0, 30)
        last.title = 'MERIDIAN 03'
        last.line = 'Automatic chronograph'
    } else {
        const plans = {
            car: [
                ['sweep', 1, 27],
                ['macro', 2, 26],
                ['truck', 3, 29],
                ['reverse', 1, 26],
            ],
            ring: [
                ['reveal', 1, 32],
                ['macro', 2, 41],
                ['rock', 4, 33],
                ['sweep', 1, 31],
            ],
            aster: [
                ['reveal', 1, 2],
                ['rise', 2, 40],
                ['sweep', 4, 20],
                ['arc', 1, 40],
            ],
            shoe: [
                ['land', 1, 34],
                ['macro', 2, 35],
                ['finish', 3, 36],
                ['rock', 1, 34],
            ],
            portrait: [
                ['rim', 1, 37],
                ['macro', 2, 38],
                ['reverse', 4, 39],
                ['glow', 1, 37],
            ],
        }
        const plan = plans[id] || [
            ['reveal', 0],
            ['macro', 0],
            ['arc', 0],
            ['sweep', 0],
        ]
        plan.forEach(([m, n, r], i) => {
            const c = add(i === 0 && short ? 'push' : m, short ? [1, 1.5, 1.5, 2][i] : [2.5, 2.5, 3, 4][i], n, api.ownLight ? -1 : r)
            if (i === 3) {
                c.title = title.slice(0, 36)
                c.line = ''
                c.position = 'Bottom'
            }
            if (i === 1) c.amount = 0.7
            if (id === 'car' && i === 0 && short) c.amount = 0.19
            if (id === 'car' && i === 2) {
                c.amount = 0.39
                c.keys.forEach(k => (k.zoom = 0.93))
            }
            if (id === 'car' && i === 3) c.keys.forEach(k => (k.zoom = 0.96))
            if (c.move === 'finish' && choices.length < 2) c.move = 'sweep'
        })
    }
    // in a walk-in studio (places.js) the film stays there, with its light
    if (takes[0].lighting.place)
        for (const c of p.clips) {
            c.rig = -1
            c.take.lighting = structuredClone(takes[0].lighting)
        }
    return p
}
function watchView(c, t, u, ar, light, variant) {
    const k = c.move,
        tall = ar < 1,
        l = light.lamps
    let a,
        b,
        h,
        x = 0,
        y = 0,
        z = 0,
        roll = 0,
        offset = 0
    const tune = (n, props) => {
        if (c.rig === {dial: 32, crown: 33, colors: 30, hero: 30, open: 30}[k] && l[n]) Object.assign(l[n], props)
    }
    if (k === 'dial') {
        a = mix(-31, -11, t)
        b = mix(-11, -4, t)
        roll = mix(-12, -3, t)
        h = mix(13, 22, t) * (tall ? 1.65 : 1)
        x = mix(-4, 1, t) * (tall ? 0.5 : 1)
        y = mix(9.4, 5.2, t)
        z = 2.5
        if (c.rig === 32)
            Object.assign(light, {bg: '#122324', ambient: 0.14 + 0.26 * smooth(u * 2.2), exposure: -1.35 + 1.12 * smooth(u * 2.6)})
        tune(0, {angle: mix(-14, 59, u), elevation: 9, w: 0.126, h: 1.8, dist: 1.34, ev: 1.42, roll: -19})
        tune(4, {ev: -3 + 2.1 * smooth(u * 2)})
    } else if (k === 'crown') {
        a = mix(84, 57, t)
        b = mix(14, -7, t)
        roll = mix(24, 16, t)
        h = mix(14, 17, t) * (tall ? 1.85 : 1)
        x = mix(21.7, 18.1, t)
        y = mix(-4.6, 3.5, t) * (tall ? 0.4 : 1)
        if (c.rig === 33) Object.assign(light, {bg: '#0c191c', surface: 'plain', exposure: -0.63, ambient: 0.2})
        tune(1, {angle: mix(161, 88, t), elevation: 12, w: 0.18, roll: -23, ev: 1.9})
        tune(3, {angle: 44, elevation: 32, ev: 2.3})
    } else if (k === 'colors') {
        a = 0
        b = 0
        roll = mix(8, 0, smooth(t * 1.5))
        h = mix(24, 46, 1 - (1 - t) ** 2.5) * (tall ? 1.52 : 1)
        z = 2
        variant = c.finish < 0 ? (u < 0.32 ? 0 : u < 0.54 ? 1 : u < 0.76 ? 2 : 3) : c.finish
        if (c.rig === 30)
            Object.assign(light, {bg: ['#182827', '#827463', '#0e1521', '#453329', '#16171b'][variant], ambient: 0.56, exposure: -0.31})
        tune(1, {angle: mix(-36, 40, u), elevation: 5, ev: -0.78})
    } else {
        const f = 1 - (1 - t) ** 3.2,
            open = k === 'open'
        a = mix(46, 23, f)
        b = mix(8, 15, f)
        h = mix(57, 87, f)
        z = mix(-10, -24, f)
        if (open || ar < 1.34) {
            a = open ? mix(34, 13, t) : mix(44, 23, t)
            b = open ? mix(10, 18, t) : mix(6, 14, t)
            h = open ? mix(109, 85, t) : mix(88, c.title ? 115 : 91, t)
            x = open ? mix(-8, -4, t) : mix(-11, -8, t)
            y = open ? -1 : mix(-2, c.title ? -11 : 0, t)
            z = -22
        } else offset = c.title && ['Auto', 'Left'].includes(c.position) ? -0.2 * smooth(t * 2) : 0
        if (c.rig === 30) Object.assign(light, {bg: '#142728', sheen: 0.32, textureAmount: 0.14, ambient: 0.46, exposure: -0.47})
        tune(1, {angle: mix(-75, 4, smooth(t * 1.55)), elevation: 7, w: 0.115, ev: 0.36, roll: 14})
        tune(2, {ev: 0.12 + 0.52 * Math.sin(Math.PI * t)})
    }
    const span = 70.97952
    return {
        cam: {
            angle: a,
            elevation: b,
            dist: (0.00295 * h * 1000) / span,
            lens: 94.4 / Math.min(1, ar),
            zoom: 1,
            x: (offset * h * ar) / span,
            y: y / span,
            focus: [(x - 1.695) / span, 0, (z + 25.975) / span],
            roll,
        },
        variant,
        rot: 0,
        lift: 0,
    }
}
export function evaluate(c, u, ar, api) {
    const f = [smooth(u), u, 1 - (1 - u) ** 3, u ** 3][c.easing],
        t = limit(0.5 + (f - 0.5) * c.amount),
        p = (f - 0.5) * c.amount
    const {take, move} = c
    const light = c.rig < 0 ? structuredClone(take.lighting) : recipe(c.rig)
    let cam = {...take.c},
        rot = take.rot,
        variant = c.finish < 0 ? take.variant : c.finish,
        lift = 0
    if (watchMoves.some(m => m[0] === move)) {
        ;({cam, variant, rot, lift} = watchView(c, t, limit(0.5 + (u - 0.5) * c.amount), ar, light, variant))
    } else {
        const source = ratio(cam.aspect)
        cam.zoom *= (Math.min(1, source) / Math.min(1, ar)) * Math.min(1, ar / source)
        if (['turn', 'over', 'float', 'land'].includes(move)) Object.assign(cam, api.fit(cam, ar, move))
        const drift = light.lamps[0]
        switch (move) {
            case 'push':
                cam.zoom *= 1 + 0.55 * f * c.amount
                break
            case 'pull':
                cam.zoom *= 1 + 0.82 * (1 - f) * c.amount
                break
            case 'arc':
                cam.angle += 55 * p
                break
            case 'reverse':
                cam.angle -= 55 * p
                break
            case 'rise':
                cam.elevation += 32 * p
                break
            case 'over':
                cam.elevation = mix(22, 86, t)
                cam.angle += 32 * p
                break
            case 'truck':
                cam.x += 0.32 * p
                cam.angle -= 14 * p
                break
            case 'roll':
                cam.roll = p * 42
                break
            case 'macro':
                cam.zoom *= 1 + 0.83 * c.amount
                cam.x += 0.174 * p
                cam.elevation -= 12 * p
                break
            case 'zoom': {
                const k = 1 + 0.86 * f * c.amount
                cam.lens *= k
                cam.dist *= k
                break
            }
            case 'turn':
                rot += Math.PI * 2 * f * c.amount
                break
            case 'rock':
                rot += Math.sin(f * Math.PI * 2) * 0.46 * c.amount
                break
            case 'float':
                lift = (0.07 + 0.1 * Math.sin(f * Math.PI) ** 2) * c.amount
                rot += 0.9 * p
                break
            case 'land':
                lift = 0.55 * (1 - t) ** 2 * Math.abs(Math.cos(2.75 * Math.PI * t))
                rot -= 0.48 * (1 - t)
                break
            case 'sweep':
                drift.angle = -cam.angle + 125 * p
                drift.roll = (drift.roll || 0) + 25 * p
                break
            case 'reveal':
                light.exposure -= 4.8 * (1 - t)
                cam.zoom *= 1 + 0.36 * (1 - t)
                drift.angle += 60 * (1 - t)
                break
            case 'rim':
                drift.ev -= 5 * (1 - t)
                light.ambient *= 0.08 + 0.92 * t
                cam.angle += 21 * p
                break
            case 'glow':
                drift.color = api.tint(t)
                drift.angle += 55 * p
                break
            case 'finish':
                if (c.finish < 0 && api.choices.length)
                    variant = (variant + Math.min(api.choices.length - 1, Math.floor(t * api.choices.length))) % api.choices.length
                break
        }
    }
    const a = c.keys[0],
        b = c.keys[1],
        val = k => mix(a[k], b[k], f)
    cam.angle += val('yaw')
    cam.elevation = limit(cam.elevation + val('tilt'), -75, 88)
    cam.zoom *= val('zoom')
    const viewH = (cam.dist * 32) / (cam.zoom * cam.lens * Math.min(1, ar))
    cam.x += val('x') * viewH * ar
    cam.y += val('y') * viewH
    const lamp = light.lamps[c.channel ?? 0]
    if (lamp?.source && Number.isFinite(c.from) && Number.isFinite(c.to)) {
        lamp.amount = mix(c.from, c.to, f)
        if (lamp.source === 'candles') lamp.ev += 0.17 * Math.sin(u * 55) + 0.08 * Math.sin(u * 109)
    }
    light.exposure += c.exposure
    light.lamps[0].angle += c.light * (f - 0.5)
    return {cam, light, rot, lift, variant}
}

// A file names the lighting presets: their numbers change with the person's own presets. One that is not built in comes with its
// lights, because it may not be in the list, or not the same, when the film is opened.
export const writeProject = p => ({
    ...p,
    clips: p.clips.map(c => ({...c, rig: rigs[c.rig]?.[0] ?? -1, ...(c.rig >= BUILT_IN ? {lighting: recipe(c.rig)} : {})})),
})
function rigOf({rig, lighting}) {
    const named = rigs.findIndex(r => r[0] === rig)
    if (!lighting || (named >= 0 && named < BUILT_IN)) return named
    const kept = readLighting(lighting),
        text = JSON.stringify(kept)
    if (named >= 0 && JSON.stringify(readLighting(recipe(named))) === text) return named
    return addRig(kept, {key: 'film:' + text, from: 'film', removed: true}) // only in this film's list
}
// Keep files declarative. Reuse the photo reader for all camera and lighting fields.
export function readProject(data, api) {
    const ok = v => {
        if (!v) throw Error('Invalid motion project')
    }
    const number = (v, a, b) => {
        ok(Number.isFinite(v) && v >= a && v <= b)
        return v
    }
    const index = (v, max, min = 0) => {
        ok(Number.isInteger(v))
        return number(v, min, max)
    }
    const str = (s, n) => {
        ok(typeof s === 'string' && s.length <= n)
        return s
    }
    if (
        (data.subject !== api.id && !(api.id.startsWith('local-') && String(data.subject).startsWith('local-'))) ||
        data.model !== api.title
    )
        throw Error('Open the matching model in Photo first.')
    ok(data.version === 1 && formats.includes(data.format) && Array.isArray(data.clips) && data.clips.length && data.clips.length <= 16)
    const clips = data.clips.map(c => {
        const s = c.take
        const take = parseSetup(
            {longAxisMeters: 1, shots: [s], camera: s.c, rig: s.lighting, finish: s.variant, rotationRadians: s.rot},
            rigs
        ).shots[0]
        ok(api.moves.some(([id]) => c.move === id) && ['Auto', 'Bottom', 'Left', 'Center'].includes(c.position))
        ok(/^#[a-f0-9]{6}$/i.test(c.ink) && Array.isArray(c.keys) && c.keys.length === 2)
        const last = Math.max(0, api.choices.length - 1)
        index(take.variant, last)
        return {
            take,
            ...(c.from == null ? {} : {channel: index(c.channel ?? 0, 7), from: number(c.from, 0, 1), to: number(c.to, 0, 1)}),
            move: c.move,
            seconds: number(c.seconds, 0.5, 12),
            rig: typeof c.rig === 'string' ? rigOf(c) : index(c.rig, rigs.length - 1, -1),
            finish: index(c.finish, last, -1),
            easing: index(c.easing, 3),
            join: index(c.join, 3),
            amount: number(c.amount, 0, 2),
            exposure: number(c.exposure, -3, 3),
            light: number(c.light, -180, 180),
            title: str(c.title, 48),
            line: str(c.line, 64),
            ink: c.ink,
            position: c.position,
            keys: c.keys.map(k => ({
                x: number(k.x, -1, 1),
                y: number(k.y, -1, 1),
                zoom: number(k.zoom, 0.25, 4),
                yaw: number(k.yaw, -180, 180),
                tilt: number(k.tilt, -60, 60),
            })),
        }
    })
    return {version: 1, model: api.title, subject: api.id, format: data.format, clips}
}
