import {type ICamera, type ThreeViewer, Vector3} from 'threepipe'
import type {MapControls} from '../board/map-controls.js'
import type {Field as Ground} from '../field/field.js'
import type {About, Table, Thing} from '../together/together.js'
import type {Game} from './game.js'
import {doing, type Interface} from './interface.js'

// What somebody who plays along (together/) is told of this game: where things are on the page, what they are called, how it stands.
// Only what the player can see too: nothing of those one has not met.

export interface Seen {viewer: ThreeViewer, canvas: HTMLCanvasElement, camera: ICamera, controls: MapControls, game: Game, ground: Ground, face: Interface, touch: boolean, playing(): boolean, /** the game stands still, or goes on */ hold(on: boolean): void}
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, text = (e: Element | null | undefined) => (e as HTMLElement | null)?.innerText?.replace(/\s+/g, ' ').trim() ?? ''

export function seen({viewer, canvas, camera, controls, game, ground, face, touch, playing, hold}: Seen): Table {
    const {play} = game, high = (x: number, z: number) => ground.land.height(x, z), v = new Vector3(), HINTS = `- ${touch ?
        'They play with a finger: a tap picks somebody, a tap on a tree, a field or an open place sends those who are picked. To build: tap "Build", the building, then the place, then "Build it here".' :
        'They play with a mouse: a click picks somebody, the right button sends those who are picked. To build: "Build", the building, then a click on the place.'}
- A wall is drawn: "Build", "Town wall", then \`drag\` along its way.
- Villagers gather, build and mend; soldiers fight. More people need homes. A new age needs stores and buildings: the panel at the bottom says which.`
    const people = () => [...play.state.people, ...play.state.foes.filter(p => p.health > 0)]
    const things = (): Thing[] => {
        const s = play.state, town = s.town, out: Thing[] = []
        for (const h of s.houses) out.push({id: `${h.type === 'hall' ? 'town centre' : play.nameOf(h.type).toLowerCase()} ${h.id}`, kind: play.nameOf(h.type).toLowerCase(), says: h.done ? h.health < 0.995 ? `Hurt: ${Math.round(h.health * 100)}%` : 'Stands' : `Is being built: ${Math.round(h.progress * 100)}%`, at: () => h, high: 2})
        for (const p of people()) out.push({id: `${p.foe ? 'enemy ' : ''}${p.kind.replace(/-/g, ' ')} ${p.id}`, kind: p.kind.replace(/-/g, ' '), says: p.foe ? 'An enemy' : doing(p, play), at: () => people().find(o => o.id === p.id) ?? p, high: 1})
        for (const h of s.theirs) out.push({id: `their ${play.nameOf(h.type).toLowerCase()} ${h.id}`, kind: 'enemy building', says: 'Belongs to a rival', at: () => h, high: 2})
        // (of what one gathers the nearest to the town, a few of each)
        const {x, z} = town ?? controls.goal, NAMES = {tree: 'tree', berry: 'berry bush', stone: 'stone', ore: 'ore', deer: 'deer'} as const
        for (const [kind, name] of Object.entries(NAMES)) for (const o of s.sources.filter(q => q.kind === kind && q.left > 0 && play.seenAt(q.x, q.z)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 5)) out.push({id: `${name} ${o.id}`, kind: name, says: `${Math.ceil(o.left)} ${o.what}`, at: () => o, high: kind === 'tree' ? 1.5 : 0.5})
        return out
    }
    return {
        id: 'everytown', name: 'Everytown', is: 'one builds a town and leads its people through the ages, in peace or against rivals.', windows: '.g-card, #together', hints: HINTS, things,
        field: {
            canvas, range: [14, 260],
            page: ({x, z}, up = 0) => { const r = canvas.getBoundingClientRect(); v.set(x, high(x, z) + up, z).project(camera as any); return v.z > 1 ? {x: -999, y: -999} : {x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height} },
            ground: p => { const r = canvas.getBoundingClientRect(), q = ground.under((p.x - r.left) / r.width * 2 - 1, 1 - (p.y - r.top) / r.height * 2); return q && {x: q.x, z: q.z} },
            get view() { const {x, z, dist} = controls.goal; return {x, z, far: dist} },
            set view({x, z, far}) { controls.flyTo({x, z, dist: far}, true) },
        },
        room: () => ({top: face.root.querySelector('.g-top')?.getBoundingClientRect().bottom ?? 0, bottom: innerHeight - (face.root.querySelector('.g-bottom')?.getBoundingClientRect().top ?? innerHeight)}),
        screen: () => {
            const s = play.state, name = (id: number) => { const p = s.people.find(o => o.id === id), h = s.houses.find(o => o.id === id); return p ? `${p.kind.replace(/-/g, ' ')} ${id}` : h ? `${play.nameOf(h.type).toLowerCase()} ${id}` : String(id) }, guide = face.root.querySelector<HTMLElement>('.g-guide-panel')
            return {...face.sheet || !playing() ? {menu: face.sheet ?? 'title'} : {}, selected: [...s.picked, ...s.pickedHouses].map(name), ...guide && !guide.hidden && text(guide) ? {next: text(guide)} : {}, says: [face.root.querySelector<HTMLElement>('.g-message-panel'), document.querySelector<HTMLElement>('.s-said:not([hidden])')].map(text).filter(Boolean).join(' '), pointer: touch ? 'touch' : 'mouse'}
        },
        top: () => { const s = play.state, {food, wood, stone, ore} = s.stock; return {time: clock(s.time), food: Math.floor(food), wood: Math.floor(wood), stone: Math.floor(stone), ore: Math.floor(ore), people: `${s.people.length}${s.room === null ? '' : ` of ${s.room}`}`, age: s.age + 1, speed: game.paused ? 'stands still' : game.speed + 'x'} },
        state: () => {
            const s = play.state, count = <T>(all: T[], of: (o: T) => string) => all.reduce<Record<string, number>>((o, e) => { const k = of(e); o[k] = (o[k] ?? 0) + 1; return o }, {})
            return {time: clock(s.time), stores: s.stock, people: count(s.people, p => p.kind), theyDo: count(s.people, p => doing(p, play)), buildings: count(s.houses.filter(h => h.done), h => play.nameOf(h.type)), beingBuilt: s.houses.filter(h => !h.done).map(h => `${play.nameOf(h.type)} ${Math.round(h.progress * 100)}%`), age: s.age + 1, enemiesInSight: s.foes.length, rivals: s.rivals.map(q => ({name: q.name, age: q.age + 1, points: q.score})), underAttack: !!s.alarm}
        },
        about: ({el}): About | undefined => face.about(el),
        hold,
        looked: () => { controls.touched = true },
        shot: async() => new Promise(done => { const f = () => { viewer.removeEventListener('postFrame', f); done(canvas.toDataURL('image/jpeg', 0.85)) }; viewer.addEventListener('postFrame', f); viewer.setDirty() }),
    }
}
