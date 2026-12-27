import type {Mesh, Object3D, PhysicalMaterial, Texture} from 'threepipe'
import {BUILT, ITEM_OF, type Match} from '../play/match.js'
import {rowsOf} from '../view/figure-rig.js'
import {doing, PANELS} from './interface.js'
import {type Place, WALKERS} from './places.js'
import type {Item, Table} from './table.js'

// How each item is represented: its class (what every one of its kind has), and its objects (what each one of them is now).
// Read from what is really there, the table, the shape on show and the running game, not told beside it.

export interface Representation {
    /** in a sentence: what kind of data it is */
    is: string
    /** what the class has: a name, a value */
    fields: [name: string, value: string][]
    /** its objects: the names of what each has, and a row for each */
    objects?: {of: string, head: string[], rows: string[][]}
}
const num = (v: number, d = 1) => String(+v.toFixed(d)), deg = (a: number) => `${Math.round((a * 180 / Math.PI % 360 + 360) % 360)}°`
const DEFAULT_RULE = 'none: no rule out of scratch tells them anything'

export function represent(i: Item, table: Table, o: {shape?: Object3D, play: Match, places: Place[] | null, inGame: boolean, light: () => {towards: number[], strength: number} | null, land: () => {n: number, size: number}}): Representation {
    const fields: [string, string][] = [], s = o.play.state
    for (const [k, v] of Object.entries(i.settings ?? {})) fields.push([k, typeof v.value === 'number' ? `${+v.value.toFixed(3)}${'unit' in v && v.unit ? ' ' + v.unit : ''}` : v.value])
    if (i.made?.length) fields.push(['made of', i.made.map(m => table.get(m.item).name + (m.count ? ` ×${m.count}` : '')).join(', ')])
    let is = (i.code?.is ?? 'Not made yet').replace(/\.?$/, '.'), objects: Representation['objects']
    // the shape on show, as it is on the graphics card
    let corners = 0, triangles = 0, meshes = 0
    const mats = new Set<PhysicalMaterial>()
    o.shape?.traverse(c => {
        const m = c as Mesh & {count?: number}
        if (!m.isMesh || !m.visible) return
        const g = m.geometry, all = g.index?.count ?? g.attributes.position.count, n = m.count === undefined ? 1 : m.count
        if (!n) return
        meshes++
        corners += g.attributes.position.count
        triangles += Math.min(all, g.drawRange.count) / 3 * n
        mats.add(m.material as PhysicalMaterial)
    })
    if (i.kind === 'material') {
        const m = [...mats][0]
        is = 'A material: numbers and images that say how a surface answers to light. Many shapes share one.'
        if (m) {
            fields.push(['shine', `roughness ${num(m.roughness, 2)} (0 a mirror, 1 chalk)`], ['metal', num(m.metalness, 2)])
            const maps = (['map', 'normalMap', 'roughnessMap'] as const).map(k => [k, m[k] as Texture | null] as const).filter(([, t]) => t?.image)
            for (const [k, t] of maps) fields.push([k === 'map' ? 'colour photo' : k === 'normalMap' ? 'bumps' : 'roughness photo', `${(t!.image as any).width} × ${(t!.image as any).height} dots`])
        }
    } else if (i.kind === 'shape' && i.code?.type === 'Shape') {
        is = 'A shape: a list of corners, each a place (x, y, z), and triangles that join them.'
        if (corners) fields.push(['corners', Math.round(corners).toLocaleString('en')], ['triangles', Math.round(triangles).toLocaleString('en')])
        const p = (() => { let f: Mesh | undefined; o.shape?.traverse(c => { if (!f && (c as Mesh).isMesh) f = c as Mesh }); return f?.geometry.attributes.position })()
        if (p) fields.push(['first corners', [0, 1, 2].filter(k => k < p.count).map(k => `(${num(p.getX(k), 2)}, ${num(p.getY(k), 2)}, ${num(p.getZ(k), 2)})`).join(' ')])
    } else if (i.kind === 'movement' && i.code?.type !== 'Animation') {
        is = `A movement: ${i.code!.is}.`
    } else if (i.kind === 'movement') {
        is = 'A movement: for each moment, the angles of the joints. Played one after another, thirty a second.'
        const clip = {'stand-movement': 'idle', 'walk-movement': 'walk', 'carry-movement': 'carry', 'fall-movement': 'die', 'work-movement': 'chop'}[i.id]
        if (clip) { const n = rowsOf(clip); fields.push(['joints', '16: hips, chest, head, and two each of shoulder, elbow, hand, hip, knee, foot'], ['moments', `${n} (${num(n / 30)} seconds)`]) }
    } else if (i.id === 'sun-light' || i.id === 'sky-light') {
        const l = o.light()
        is = i.id === 'sun-light' ? 'A light: a direction, a colour and a strength. It has no place: its rays all run the same way.' : 'A light from everywhere: one colour from above, one from below, and a strength.'
        if (l && i.id === 'sun-light') fields.push(['comes from', `(${l.towards.map(v => num(v, 2)).join(', ')}): across, up, along`])
    } else if (i.kind === 'rule') {
        is = 'A rule: steps that are followed many times a second, with these numbers.'
        const by = s.people.filter(p => p.why.startsWith(i.id))
        if (o.inGame && by.length) objects = {of: 'Following it now', head: ['who', 'step', 'does'], rows: by.map(p => [`${p.kind} ${p.id}`, p.why.split('.')[1], doing(p, o.play)])}
        if (i.id === 'starting-stock-rule') objects = {of: 'In stock now', head: ['food', 'wood', 'stone', 'ore'], rows: [[s.stock.food, s.stock.wood, s.stock.stone, s.stock.ore].map(String)]}
        if (i.id === 'training-rule' && s.town) objects = {of: 'Waiting to come out', head: ['who', 'seconds left'], rows: s.town.queue.map(q => [q.kind, num(q.left)])}
    } else if ((PANELS as readonly string[]).includes(i.id)) {
        is = 'A panel: a part of the page over the picture. It keeps nothing itself; it reads the game and shows it.'
        const reads: Record<string, [string, string][]> = {
            'stock-panel': [['reads', `stock: food ${s.stock.food}, wood ${s.stock.wood}, stone ${s.stock.stone}, ore ${s.stock.ore}; people: ${s.people.length}`]],
            'map-panel': [['reads', `the land from above; places of ${s.people.length} people and ${s.sources.filter(q => q.left > 0).length} things to gather; what the camera sees`]],
            'picked-panel': [['reads', `picked: ${s.townPicked ? 'the town centre' : s.picked.length ? s.picked.map(id => `person ${id}`).join(', ') : 'nobody'}`]],
            'order-panel': [['asks', 'the Training rule for a new person; the Picking rule for all villagers']],
            'building-panel': [['asks', 'the Building rule what can be built now, and what is missing'], ['gives', 'a kind of building and a place for it, to the Building rule']],
            'trading-panel': [['reads', `prices for a hundred, in ore: food ${s.prices.food.buy}, wood ${s.prices.wood.buy}, stone ${s.prices.stone.buy}`], ['asks', 'the Trading rule to buy or to sell']],
            'message-panel': [['reads', `the last message: ${s.said || 'none yet'}`]],
            'menu-panel': [['asks', 'the game to begin again']],
        }
        fields.push(...reads[i.id] ?? [])
    } else if (WALKERS.includes(i.id)) {
        is = 'A class: every one of them is made of the same parts and follows the same rules. Each one of them is an object, with its own values.'
        objects = {of: 'Its objects in the game', head: i.id === 'villager' ? ['nr', 'x', 'z', 'faces', 'does', 'carries', 'by rule, step'] : ['nr', 'x', 'z', 'faces', 'does', 'by rule, step'],
            rows: s.people.filter(p => p.kind === i.id).map(p => [String(p.id), num(p.x), num(p.z), deg(p.angle), doing(p, o.play), ...i.id === 'villager' ? [p.carrying ? `${p.carrying.amount} ${p.carrying.what}` : '–'] : [], p.why ? `${table.get(p.why.split('.')[0]).name}, ${p.why.split('.')[1]}` : DEFAULT_RULE])}
    } else if (BUILT.some(k => ITEM_OF[k] === i.id)) {
        const own = s.houses.filter(h => h.item === i.id && h.looks)
        is = `A class: ${is.charAt(0).toLowerCase()}${is.slice(1)} Each one that is built is an object, with its own place, its own health, and how far it is up.`
        if (o.inGame) objects = {of: 'Its objects in the game', head: ['nr', 'x', 'z', 'built', 'health', ...i.id === 'farm-field' ? ['food', 'at work'] : []], rows: own.map((h, k) => [String(k + 1), num(h.x), num(h.z), `${Math.round(h.progress * 100)}%`, `${Math.round(h.health * 100)}%`, ...i.id === 'farm-field' ? [String(h.food), String(h.workers)] : []])}
    } else if (o.places) {
        is = `A class: ${is.charAt(0).toLowerCase()}${is.slice(1)} Each one that stands in the world is an object: a copy of it with its own place.`
        const src = s.sources.filter(q => q.item === i.id), town = i.id === 'town-centre' ? s.town : null
        objects = {of: 'Its objects in the world', head: ['nr', 'x', 'z', 'turned', ...src.length ? ['left to gather'] : [], ...town ? ['in training'] : []],
            rows: o.places.map(([x, z, turn = 0], k) => { const mine = src.filter(q => q.index === k); return [String(k + 1), num(x), num(z), deg(turn), ...src.length ? [mine.length ? `${mine.reduce((a, q) => a + q.left, 0)} ${mine[0].what}` : '–'] : [], ...town ? [String(town.queue.length)] : []] })}
    } else if (i.id === 'ground-cell') {
        fields.push(['each has', 'height (metres), edge (0 smooth, 1 bank, 2 step), cover (0 grass, 1 bare, 2 sand)'], ['how many', `${o.land().n} × ${o.land().n}, side by side, over ${o.land().size} m`])
    } else if (i.id === 'gablecrown') {
        is = 'The game: its state, and the rules that change it. The state is plain data; this is all of it.'
        objects = {of: 'The state now', head: ['what', 'is'], rows: [['time', `${num(s.time)} s`], ['stock', `food ${s.stock.food}, wood ${s.stock.wood}, stone ${s.stock.stone}, ore ${s.stock.ore}`], ['buildings', s.houses.map(h => `${o.play.nameOf(h.type)}${h.done ? '' : ` (${Math.round(h.progress * 100)}% built)`}`).join(', ') || 'none'], ['people', s.people.map(p => `${p.kind} ${p.id}`).join(', ') || 'none'], ['things to gather', `${s.sources.filter(q => q.left > 0).length} of ${s.sources.length}`], ['town centre', s.town ? `at ${num(s.town.x)}, ${num(s.town.z)}; ${s.town.queue.length} in training` : 'none'], ['picked', s.townPicked ? 'the town centre' : s.picked.join(', ') || 'nobody'], ['last said', s.said || 'nothing']]}
    }
    if (triangles && i.kind !== 'shape' && i.kind !== 'material' && i.kind !== 'rule') fields.push(['drawn with', `${meshes} mesh${meshes > 1 ? 'es' : ''}, ${Math.round(triangles).toLocaleString('en')} triangles, ${mats.size} material${mats.size > 1 ? 's' : ''}`])
    return {is, fields, objects}
}
