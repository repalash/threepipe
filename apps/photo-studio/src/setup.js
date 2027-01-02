import {placeIDs} from './places.js'
import {ids} from './sources.js'
import {swatches} from './materials.js'
import {byGoal} from './goals.js'
// Names are drawn into the page: no characters that mean something in HTML, whoever wrote the file
export const NAME = /^[^\p{C}<>&"]{1,60}$/u
export const cleanName = (s, fallback = 'Untitled') =>
    String(s ?? '')
        .replace(/[\p{C}<>&"]+/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60) || fallback
// The room around the subject: built in, or an environment of the catalog by its key
export const ROOM = /^(studio|daylight|sunset|place:[a-z]+|catalog:[a-z0-9-]+\/[\w.-]+)$/
// Rebuild a plain typed subset of a local recipe. Never inject arbitrary file
// properties into the scene or interpret asset URLs from the lighting file.
const check = condition => {
    if (!condition) throw Error('Invalid studio setup')
}
const finite = (n, min, max) => {
    check(Number.isFinite(n) && n >= min && n <= max)
    return n
}
const color = c => {
    check(typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
    return c
}
const title = n => {
    check(typeof n === 'string' && NAME.test(n))
    return n
}
const pose = p => ({angle: finite(p.angle, -100000, 100000), elevation: finite(p.elevation, -9, 90), dist: finite(p.dist, 0.25, 12)})
function lamp(l) {
    const light = {
        ...pose(l),
        name: title(l.name),
        w: finite(l.w, 0.01, 8),
        h: finite(l.h, 0.01, 8),
        ev: finite(l.ev, -5, 5),
        color: color(l.color),
        on: !!l.on,
    }
    if (l.pattern == null) light.pattern = 0
    if (l.source != null) {
        check(ids.includes(l.source))
        Object.assign(light, {
            source: l.source,
            meter: finite(l.meter ?? l.ev, -5, 5),
            amount: finite(l.amount, 0, 1),
            outside: l.outside === 'sunset' ? 'sunset' : 'daylight',
            straight: !!l.straight,
            showSource: l.showSource !== false,
        })
    }
    if (l.pattern != null) {
        light.pattern = finite(l.pattern, 0, 9)
        check(Number.isInteger(light.pattern))
    }
    if (l.cone != null) light.cone = finite(l.cone, 6, 140)
    if (l.feather != null) light.feather = finite(l.feather, 0, 1)
    if (l.shift != null) light.shift = finite(l.shift, -1.5, 1.5)
    if (l.roll != null) light.roll = finite(l.roll, -180, 180)
    if (['softbox', 'silk', 'spot', 'panel', 'octa'].includes(l.kind)) light.kind = l.kind
    if (l.temp) light.temp = finite(l.temp, 2000, 11000)
    if (l.aim) {
        check(Array.isArray(l.aim) && l.aim.length === 3)
        light.aim = l.aim.map(v => finite(v, -2, 2))
    }
    return light
}
// The lights, the backdrop and the room: a take's, or a lighting preset's
export function readLighting(l) {
    check(l && Array.isArray(l.lamps) && l.lamps.length >= 1 && l.lamps.length <= 8 && Number.isInteger(l.solo ?? -1))
    const room = l.room || 'studio'
    check(typeof room === 'string' && ROOM.test(room))
    const surface = l.surface ?? 'auto'
    check(typeof surface === 'string' && (['auto', 'plain'].includes(surface) || Object.hasOwn(swatches, surface)))
    return {
        scenery: l.scenery !== false,
        ...(l.place != null ? {place: (check(placeIDs.includes(l.place)), l.place)} : {}),
        surface,
        textureAmount: finite(l.textureAmount ?? (l.surface ? 1 : 0), 0, 1),
        textureScale: finite(l.textureScale ?? 1, 0.25, 4),
        bounce: finite(l.bounce ?? 0, 0, 1),
        title: title(l.title),
        bg: color(l.bg),
        ambient: finite(l.ambient, 0, 2),
        lamps: l.lamps.map(lamp),
        exposure: finite(l.exposure ?? 0, -3, 3),
        solo: finite(l.solo ?? -1, -1, l.lamps.length - 1),
        shadow: !!(l.shadow ?? true),
        room,
        sheen: finite(l.sheen ?? 0.1, 0, 1),
        beam: finite(l.beam ?? 0, 0, 1),
        tilt: finite(l.tilt ?? 22, -70, 70),
        // Quick edit's Direction, which the lamps' angles already have
        ...(l.easyAngle ? {easyAngle: finite(l.easyAngle, -180, 180)} : {}),
    }
}
export function parseSetup(config, rigs) {
    function take(name, c, l, r, variant) {
        check(['1:1', '4:5', '16:9', '3:2', '9:16'].includes(c.aspect) && Number.isInteger(variant))
        const lighting = readLighting(l)
        const camera = {
            ...pose(c),
            lens: finite(c.lens, 24, 150),
            aspect: c.aspect,
            zoom: finite(c.zoom, 0.35, 5),
            x: finite(c.x, -100, 100),
            y: finite(c.y, -100, 100),
            ...(c.goal != null && byGoal(c.goal) ? {goal: c.goal} : {}),
        }
        return {
            title: title(name),
            lighting,
            c: camera,
            current: Math.max(
                0,
                rigs.findIndex(r => r[0] === l.title)
            ),
            rot: finite(r, -1e8, 1e8),
            variant: finite(variant, 0, 9999),
        }
    }
    finite(config.longAxisMeters, 0.000001, 1e6)
    check(Array.isArray(config.shots) && config.shots.length >= 1 && config.shots.length <= 16)
    const state = take('Imported', config.camera, config.rig, config.rotationRadians, config.finish)
    state.shots = config.shots.map(s => take(s.title, s.c, s.lighting, s.rot, s.variant))
    return state
}
