/**
 * Everything on the field can be looked at, like in every strategy game: your own things and those of others, people, homes and scrap heaps. This says what
 * there is, how high it is, and what one reads about it. Only what you have found can be looked at
 */
import {DOING, stateOf} from './report.js'
import {
    AGES, amount, BASES, isHome, BuildingId, BUILDINGS, count, Doer, EACH, FIRMS, Game, FLOORED, GARDENS, GOODS, HALL, HEAPS, HOMES, Hall, hallRect, isFound, isSeen, signRect, serversOf, usersOf, NPCS, officesOf, Placed, placesOf, rankOf, Rect, ResourceId, ROLES, RoleId, SIGHTS, SIGHTS_THERE, SIZES, sides, sizeOfFirm, STAND, stockOf, STUFF, StuffId, takesOf, team, Worker, dayOf, floorsOf, isGrowing, wantsOf,
} from './sim.js'

/** What is selected, when it is nobody of yours. `side`: whose it is, and 0 is you. `at`: its place among those of its kind, and of somebody in the other company the id */
export interface Look {what: 'stand' | 'office' | 'hall' | 'plan' | 'heap' | 'home' | 'garage' | 'sight' | 'garden' | 'neighbour' | 'other', at: number, side: number}
/** Something that one can look at, where it is, and how high (m) */
export interface Seen extends Look {rect: Rect, high: number}
/** What one reads about it: a name, some numbers with a picture, and a sentence */
export interface Told {name: string, has: [ResourceId | RoleId | 'office' | 'worker' | 'users' | 'data', string][], says: string}

/** Each building once. HOMES has an entry for everybody who lives there */
const BUILT = HOMES.flatMap(({house}, i) => HOMES.findIndex(o => o.house.x === house.x && o.house.y === house.y) === i ? [i] : [])
const livesAt = (i: number) => HOMES.flatMap(({house}, k) => house.x === HOMES[i].house.x && house.y === HOMES[i].house.y ? [k] : [])
export const highOf = (i: number, day: number): number => ({block: 11, tower: 17, firm: 0.8 + 2.9 * floorsOf(NPCS[i].firm ?? 0, day), house: 4, quarters: 4} as Record<BuildingId, number>)[NPCS[i].building]

/** All that stands somewhere and that you know of. People are found by where one sees them */
export function seenOf(g: Game): Seen[] {
    const there = (rect: Rect) => isFound(g, rect), signed = (o: Seen, high: number): Seen[] => [o, {...o, high, rect: signRect(o.rect)}]
    const plan = g.saving as {what: Placed, at?: number, x?: number, y?: number} | undefined, size = plan?.what === 'office' ? FLOORED : plan?.what === 'hall' ? HALL : STAND
    return [
        ...plan && plan.at === undefined && plan.what in SIZES ? [{what: 'plan' as const, at: 0, side: 0, high: 2.5, rect: {x: plan.x! - size.w / 2, y: plan.y! - size.h / 2, w: size.w, h: size.h}}] : [],
        ...sides(g).flatMap(c => [
            ...c.stands.map((s, at): Seen => ({what: 'stand', at, side: c.side, high: 3.5, rect: {x: s.x - STAND.w / 2, y: s.y - STAND.h / 2, w: STAND.w, h: STAND.h}})).filter((_, k) => !c.side || isSeen(g, c.stands[k])),
            ...officesOf(c).map(({office}, at): Seen => ({what: 'office', at, side: c.side, high: 1.2, rect: office})).filter(o => !c.side || there(o.rect)).flatMap(o => signed(o, 3.2)),
            ...c.halls.map((h, at): Seen => ({what: 'hall', at, side: c.side, high: 1.8, rect: hallRect(h)})).filter(o => !c.side || there(o.rect)).flatMap(o => signed(o, 3.4)),
            ...!c.side || there(BASES[c.side].garage) ? [{what: 'garage' as const, at: 0, side: c.side, high: 4.5, rect: BASES[c.side].garage}] : [],
        ]),
        ...HEAPS.map((rect, at): Seen => ({what: 'heap', at, side: 0, high: 1.8, rect})).filter(o => there(o.rect)),
        ...BUILT.map((at): Seen => ({what: 'home', at, side: 0, high: highOf(at, dayOf(g)), rect: HOMES[at].house})).filter(o => there(o.rect)),
        ...SIGHTS.map((rect, at): Seen => ({what: 'sight', at, side: 0, high: 6, rect})).filter(o => there(o.rect)),
        ...GARDENS.map((rect, at): Seen => ({what: 'garden', at, side: 0, high: 0.4, rect})).filter(o => there(o.rect)),
    ]
}
export const isSame = (a?: Look, b?: Look) => !!a && !!b && a.what === b.what && a.at === b.at && a.side === b.side

const some = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
export const listed = (all: string[]) => all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0]

/** What one reads about something. Your own stands and offices have more to say: see `script.ts` */
export function told(g: Game, {what, at, side}: Look): Told | undefined {
    const c = sides(g)[side], whose = side ? `of ${g.names[side]}` : ''
    if (what === 'plan') {
        const plan = g.saving as {what: Placed, at?: number} | undefined
        if (!plan || plan.at !== undefined || !(plan.what in SIZES)) return undefined
        const takes = Object.entries(takesOf(g, plan.what)) as [StuffId, number][]
        return {name: `${GOODS[plan.what].name}: not built yet`, has: takes.map(([k, n]) => [k, `${Math.min(n, stockOf(g, k))} of ${n}`]), says: 'It stands here as soon as all of that is in your offices. Collectors bring what is missing, and nobody uses it for something else.'}
    }
    if (what === 'heap') {
        const all = g.places.heap.slice(at * EACH, (at + 1) * EACH), has = STUFF.map((k): [StuffId, string] => [k, String(count(all, k))]).filter(([, n]) => n !== '0')
        return {name: 'Scrap heap', has, says: has.length ? 'Collectors bring this to your offices. What people throw away comes to a heap too.' : 'Nothing is left here. Sometimes people throw something away, and then there is a little again.'}
    }
    if (what === 'garage') return side ? {name: `Garage ${whose}`, has: [], says: 'The other company began here, just like you in yours.'} : {name: isHome(g) ? 'Your home' : 'Your garage', has: [], says: isHome(g) ? 'You sleep here at night. In the garage beside it you work: that is your headquarters.' : 'Here it all began. You sleep here at night.'}
    if (what === 'office') {
        if (!c.offices[at]) return undefined
        const n = (k: StuffId | 'done') => placesOf(c, k, at).filter(i => c.places[k][i]).length
        return {name: `${SIZES.office[c.offices[at].level].name} ${whose}`, has: [[c.age ? 'desktop' : 'computer', String(n('done'))]], says: `They work here, in the ${AGES[c.age].name}. They play by the same rules as you.`}
    }
    if (what === 'hall') {
        const h = c.halls[at] as Hall | undefined, all = sides(g)
        return h && {name: `${SIZES.hall[h.level].name} ${whose}`.trim(), has: [['server', `${count(h.racks)} of ${h.racks.length}`], ['users', String(usersOf(c))]], says: `Their search machine. It has ${some(serversOf(c), 'server')}, and yours has ${serversOf(all[0])}. The more there are, the more people use it.`}
    }
    if (what === 'stand') {
        const s = c.stands[at]
        return s && {name: `${SIZES.stand[s.level].name} ${whose}`, has: [[c.age ? 'desktop' : 'computer', `${count(s.shelf)} of ${s.shelf.length}`]], says: 'People who buy here do not buy from you. A stand of yours nearby wins some of them.'}
    }
    if (what === 'sight') {
        const name = SIGHTS_THERE[SIGHTS[at].what].name
        return {name: name[0].toUpperCase() + name.slice(1), has: [], says: 'People go for a walk here. So a stand close by is seen by many.'}
    }
    if (what === 'garden') return {name: {pond: 'Garden with a pond', flowers: 'Garden with flowers', cinema: 'Cinema', cafe: 'Café'}[GARDENS[at].what], has: [], says: 'People come here in their free time. So a stand close by is seen by many.'}
    if (what === 'other') {
        const u = team(c).find(o => (o as Partial<Worker>).id === (at < 0 ? undefined : at)) as Doer | undefined
        return u && {name: at < 0 ? `The boss ${whose}` : (u as Worker).name, has: u.role ? [[u.role, ROLES[u.role].name]] : [], says: `Works for ${g.names[side]}. ${u.job ? DOING[u.job] : ''}`}
    }
    if (what !== 'home') return undefined
    const people = livesAt(at), n = NPCS[at], all = people.map(i => g.npcs[i]), product = (k: 'computers' | 'desktops') => all.reduce((sum, o) => sum + amount(o.has, k), 0), state = stateOf(g, people)
    const has: Told['has'] = [...product('desktops') ? [['desktop', String(product('desktops'))] as Told['has'][0]] : [], ...product('computers') ? [['computer', String(product('computers'))] as Told['has'][0]] : []]
    if (n.building === 'quarters') return {name: n.house.side ? `House of the workers of ${g.names[n.house.side]}` : 'House of your workers', has: [['worker', String(people.length)]], says: `${listed(people.map(i => NPCS[i].name))} live here.`}
    // most of them
    const with_ = sides(g).map(o => all.filter(k => k.uses === o.side).length), search = with_.some(Boolean) ? ` ${with_[0] >= Math.max(...with_) ? 'They search with you.' : `They search with ${g.names[with_.indexOf(Math.max(...with_))]}.`}` : ''
    const line = {online: 'They are online with you, and pay you every morning.', cable: 'Your cable is there. Whoever gets a desktop is online at once.', owns: 'No cable comes here yet.', none: 'They have no computer yet. They buy one at a stand that they see.', theirs: `They are online with ${g.names[1]}.`}[state] + search
    if (n.building === 'firm') {
        const firm = FIRMS[n.firm!], place = rankOf(sizeOfFirm(g, all[0])), owned = product(g.age ? 'desktops' : 'computers'), day = dayOf(g)
        return {name: firm.name, has: [[g.age ? 'desktop' : 'computer', `${owned} of ${wantsOf(g, people[0])}`]], says: `“${owned ? firm.then : firm.says}” ${isGrowing(n.firm!, day) ? 'They build: tomorrow they have a floor more, and want one more. ' : ''}${place ? `No. ${place} of the biggest companies. ` : ''}${line}`}
    }
    return {name: BUILDINGS[n.building].name, has: [['worker', String(people.length)], ...has], says: `${people.length > 3 ? some(people.length, 'person', 'people') : listed(people.map(i => NPCS[i].name))} live${people.length === 1 ? 's' : ''} here. ${line}`}
}
