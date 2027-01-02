/**
 * What somebody who plays along has to know, in words and numbers: every thing that one can point at has a name ("stand 1", "heap 3", "Vito"), and the
 * state of the company. It says only what the player can know too: nothing of places that nobody has found yet
 */
import {
    RoleId, AGES, amount, biggerThan, clock, costOf, count, DAY, Doer, FIRMS, Game, GARDENS, Good, GOODS, goodsOf, HEAPS, HEAPS_OF, hallRect, serversOf, usersOf, EACH, HOMES, hourOf, inStock, InOffice, isFound, isSeen, Job, lacksFor, lineOf, LIST, nextAge, NPCS, officesOf, online, onStands, owns, phaseAt, PHASES, placesOf, Point, rankOf, Rect, RESOURCES, ResourceId, ROLES, ROUTE_OF, seats, sides, SIGHTS, SIGHTS_THERE, sizeOf, sizeOfFirm, stockOf, STUFF, takesOf, team, waitsFor, whyNot, Worker, yearOf, wantsOf,
} from './sim.js'

/** What somebody in a company does now, in a sentence */
export const DOING: Record<Job, string> = {
    fetch: 'Brings something from a scrap heap to an office.', build: 'Makes a computer from metal, wires and a chip.', desktop: 'Makes a desktop from metal, wires and two chips.', server: 'Makes a server from metal, chips and data, and brings it to the server hall.', wire: 'Makes cable from wires.', connect: 'Puts up poles and cable to a home.', raise: 'Puts up the stand.',
    stuck: 'It does not go on for them.', stock: 'Brings computers to the stand.', tend: 'Sells at the stand.', come: 'On the way to work.', home: 'Goes home for the night.',
}
/** Each building once, with all who live there */
export const HOUSES: {house: Rect, people: number[]}[] = HOMES.flatMap(({house}, i) => {
    const people = HOMES.flatMap((o, k) => o.house.x === house.x && o.house.y === house.y ? [k] : [])
    return people[0] === i && NPCS[i].building !== 'quarters' ? [{house, people}] : []
})
/** Whose a building is: online with you, only your cable, a computer without cable, nothing, or with somebody else */
export type HouseState = 'online' | 'cable' | 'owns' | 'none' | 'theirs'
export function stateOf(g: Game, people: number[]): HouseState {
    const line = lineOf(g, ROUTE_OF[people[0]]), has = (what: 'desktops' | 'computers') => people.some(i => owns(g.npcs[i], what))
    return line === 0 ? has('desktops') ? 'online' : 'cable' : line > 0 ? 'theirs' : has('computers') || has('desktops') ? 'owns' : 'none'
}
const STATE: Record<HouseState, string> = {online: 'online with you', cable: 'your cable is there, no desktop yet', owns: 'has a computer, no cable', none: 'no computer', theirs: 'online with the other company'}

/** Something that one can point at */
export interface Thing extends Point {
    id: string
    kind: 'person' | 'office' | 'hall' | 'stand' | 'heap' | 'building' | 'place'
    /** How high its middle is (m) */
    high: number
    says: string
    /** Its place among those of its kind: a worker's id, an index in `stands`, `offices`, HEAPS or HOUSES */
    at?: number
    /** The other company's */
    theirs?: boolean
}
const middle = (o: Rect): Point => ({x: o.x + o.w / 2, y: o.y + o.h / 2})
const some = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
export const roleOf = (u: Doer) => u.role ? ROLES[u.role].name.toLowerCase() : 'no role'
/** What somebody in your company does, or what they wait for */
export const saysOf = (g: Game, u: Doer) => u.away ? 'At home until the morning.' : u.job && u.job !== 'stuck' ? DOING[u.job] : u.path.length ? 'On the way.' : u.role ? waitsFor(g, u) : u === g.you ? 'Free.' : 'Has no role yet.'
const knowsOther = (g: Game) => sides(g).slice(1).filter(c => !c.over && (sides(g).some(o => o.age) || isFound(g, officesOf(c)[0].office)))

/** All that you know of and that one can point at */
export function thingsOf(g: Game): Thing[] {
    const names = new Map<string, number>(), firm = (i: number) => FIRMS[NPCS[i].firm!]
    // of two with the same name the second one has a number
    const only = (name: string) => {
        const n = (names.get(name) ?? 0) + 1
        names.set(name, n)
        return n > 1 ? `${name} ${n}` : name
    }
    const has = (c: Game, k: number, place: InOffice) => placesOf(c, place, k).filter(i => c.places[place][i]).length, product = (c: Game) => c.age ? 'desktop' : 'computer'
    return [
        {id: 'you', kind: 'person', x: g.you.x, y: g.you.y, high: 1.2, says: `${roleOf(g.you)}. ${saysOf(g, g.you)}`},
        ...g.workers.map((w): Thing => ({id: only(w.name), kind: 'person', at: w.id, x: w.x, y: w.y, high: 1.2, says: `${roleOf(w)}. ${saysOf(g, w)}`})),
        ...[g, ...knowsOther(g)].flatMap(c => {
            const mine = c.side === g.side, of = mine ? '' : g.names[c.side] + ' '
            return [
                ...officesOf(c).flatMap(({office}, k): Thing[] => mine || isFound(g, office) ? [{
                    id: `${of}office ${k + 1}`, kind: 'office', at: k, ...middle(office), high: 0.4, theirs: !mine,
                    says: mine ? `${[...STUFF.map(o => `${has(c, k, o)} ${o}`), some(has(c, k, 'done'), product(c))].join(', ')}` : 'the other company\'s',
                }] : []),
                ...c.halls.flatMap((h, k): Thing[] => mine || isFound(g, hallRect(h)) ? [{id: `${of}server hall`, kind: 'hall', at: k, x: h.x, y: h.y, high: 1, theirs: !mine, says: `${count(h.racks)} of ${h.racks.length} servers. ${usersOf(c)} desktops search with them`}] : []),
                ...c.stands.flatMap((s, k): Thing[] => {
                    const who = team(c).find(u => u.at === k)
                    return mine || isSeen(g, s) ? [{id: `${of}stand ${k + 1}`, kind: 'stand', at: k, x: s.x, y: s.y, high: 1.4, theirs: !mine, says: mine ? `${count(s.shelf)} of ${s.shelf.length} on it. ${who ? `${who === g.you ? 'you' : (who as Worker).name} sells` : 'needs a seller'}` : 'the other company\'s'}] : []
                }),
            ]
        }),
        ...HEAPS_OF[g.side].flatMap((k, i): Thing[] => isFound(g, HEAPS[k]) ? [{id: `heap ${i + 1}`, kind: 'heap', at: k, ...middle(HEAPS[k]), high: 1, says: STUFF.map(o => [o, count(g.places.heap.slice(k * EACH, (k + 1) * EACH), o)] as const).filter(([, n]) => n).map(([o, n]) => `${n} ${o}`).join(', ') || 'empty'}] : []),
        ...HOUSES.flatMap(({house, people}, i): Thing[] => {
            if (!isFound(g, house)) return []
            const n = g.npcs[people[0]], {building} = NPCS[people[0]], wants = wantsOf(g, people[0]), state = STATE[stateOf(g, people)]
            return [{
                id: building === 'firm' ? firm(people[0]).name : `building ${i + 1}`, kind: 'building', at: i, ...middle(house), high: 1.5,
                says: building === 'firm' ? `company, ${amount(n.has, product(g))} of ${wants} ${product(g)}s, ${state}` : `${{house: 'house', block: 'block of flats', tower: 'high-rise'}[building as 'house']}, ${some(people.length, 'person', 'people')}, ${state}`,
            }]
        }),
        ...SIGHTS.filter(o => isFound(g, o)).map((o): Thing => ({id: only(SIGHTS_THERE[o.what].name.replace(/^(the|a) /, '')), kind: 'place', ...middle(o), high: 2, says: 'people go for a walk there'})),
        ...GARDENS.filter(o => isFound(g, o)).map((o): Thing => ({id: only({pond: 'garden with a pond', flowers: 'flower garden', cinema: 'cinema', cafe: 'café'}[o.what]), kind: 'place', ...middle(o), high: 0.5, says: 'people sit there in their free time'})),
    ]
}
/** The thing with this name, however it is written */
export function thingAt(g: Game, name: string): Thing | undefined {
    const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').replace(/^(the|my|your) /, '').trim(), all = thingsOf(g), k = plain(name === 'me' ? 'you' : name)
    return all.find(o => plain(o.id) === k) ?? all.find(o => plain(o.id) === k + ' 1')
}

/** What something costs, and whether one can have it now */
const offer = (g: Game, what: Good, name: string, at?: number) => {
    const no = whyNot(g, what, at), lacks = lacksFor(g, what, at), needs = takesOf(g, what, at)
    return {what: name, cash: costOf(g, what, at), ...Object.keys(needs).length ? {needs} : {}, ...no ? {notNow: no} : Object.keys(lacks).length ? {missing: lacks} : {canHaveNow: true}}
}

/** How the company stands: all that one needs to decide what to do next */
export function stateReport(g: Game) {
    const hour = hourOf(g), phase = PHASES[phaseAt(hour)], product = g.age ? 'desktops' : 'computers', found = HOUSES.filter(o => isFound(g, o.house)), states = found.map(o => stateOf(g, o.people)), place = rankOf(sizeOf(g)), age = nextAge(g)
    const all = thingsOf(g), of = (kind: Thing['kind']) => all.filter(o => o.kind === kind), known = knowsOther(g), size = sizeOf(g)
    const row = ({id, says}: Thing) => ({id, is: says})
    return {
        time: {year: yearOf(g), clock: `${Math.floor(hour)}:${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}`, part: phase.name.toLowerCase(), day: Math.floor(clock(g) / DAY) + 1},
        company: {name: g.names[g.side], age: AGES[g.age].name, place: place ? `No. ${place} of the 500 biggest companies` : 'not in the top 500 yet', size, wonAt: `No. ${LIST.top}, that is a size of ${LIST.needs}`, ...g.won ? {won: true} : {}},
        has: {cash: Math.floor(amount(g.you.has, 'money')), ...Object.fromEntries(STUFF.map(k => [k, stockOf(g, k)])), [product]: inStock(g), [product + 'OnStands']: onStands(g), ...g.age > 1 ? {rollsOfCable: count(g.places.cables)} : {}, ...g.age > 2 ? {data: g.data, servers: serversOf(g), desktopsThatSearchWithYou: usersOf(g)} : {}},
        ...g.saving ? {setAside: {for: g.saving.at === undefined ? g.saving.what : `a bigger ${g.saving.what} ${g.saving.at + 1}`, needs: takesOf(g, g.saving.what as Good, g.saving.at), missing: lacksFor(g, g.saving.what as Good, g.saving.at)}} : {},
        people: of('person').map(({id, says, at}) => {
            const u = at === undefined ? g.you : g.workers.find(w => w.id === at)!
            return {id, role: roleOf(u), now: says.replace(/^[^.]*\. /, ''), ...u.role && !u.job && !u.away && !u.path.length ? {waits: true} : {}}
        }),
        tables: `${g.workers.length + 1} of ${seats(g)} in use`,
        offices: of('office').map(row), ...g.halls.length ? {serverHall: of('hall').map(row)} : {}, stands: of('stand').map(row), heaps: of('heap').map(row),
        customers: {
            buildingsFound: `${found.length} of ${HOUSES.length}`, desktopsOnline: online(g), ...Object.fromEntries((Object.keys(STATE) as HouseState[]).map(k => [STATE[k], states.filter(o => o === k).length]).filter(([, n]) => n)),
            companies: of('building').filter(o => o.says.startsWith('company')).map(row), knowYourStands: `${g.npcs.filter(n => n.ties[g.side].knows).length} of ${g.npcs.length} people`,
        },
        ...known.length ? {otherCompany: known.map(c => ({name: g.names[c.side], age: AGES[c.age].name, place: rankOf(sizeOf(c)) ? `No. ${rankOf(sizeOf(c))}` : 'not in the top 500 yet'}))} : {},
        biggestInTheCity: g.npcs.filter(n => NPCS[n.id].firm !== undefined && isFound(g, HOMES[n.id].house)).map(n => ({name: NPCS[n.id].name, place: rankOf(sizeOfFirm(g, n)) ?? null})).sort((a, b) => (a.place ?? 999) - (b.place ?? 999)).slice(0, 5),
        canBuy: goodsOf(g).map(k => k === 'age' ? {...offer(g, k, 'next age'), name: age!.name} : offer(g, k, k in GOODS ? GOODS[k as keyof typeof GOODS].name.toLowerCase() : RESOURCES[k as ResourceId].name.toLowerCase())),
        canMakeBigger: (['stand', 'office', 'hall'] as const).flatMap(what => g[`${what}s`].flatMap((_, at) => biggerThan(g, what, at) ? [offer(g, what, `${what} ${at + 1}`, at)] : [])),
        seen: `${Math.round(g.seen.filter(Boolean).length / g.seen.length * 100)}% of the field`,
    }
}
/** What something is, in the words of the game. `kind`: once one knows it, it needs no words again. `always`: one is asked each time */
export interface About {kind: string, title: string, text: string, always?: boolean}
/** What a button of the page does, by what is written into it (`data-id`, `data-do`) */
export function aboutButton(g: Game, {id = '', do: does = ''}: {id?: string, do?: string}): About | undefined {
    if (does === 'play') return {kind: 'new game', title: 'A new game', text: 'It begins from the start. The game that you play now ends.', always: true}
    if (id === 'you' || /^\d+$/.test(id)) return SELECT
    if (id in ROLES) {
        const {name, says} = ROLES[id as keyof typeof ROLES]
        return {kind: 'role ' + id, title: name, text: `${says} Whoever is selected gets this role.`}
    }
    if (id === 'walk') return WALK
    if (id === 'hq') return {kind: 'hq', title: 'Your headquarters', text: 'Your first office. Here you buy everything: people, stands and offices, what helps everybody, and the next age.'}
    if (id === 'send') return {kind: 'send', title: 'Send a builder', text: 'One of your builders makes servers for this hall from now on, and no more desktops.'}
    if (id === 'back') return {kind: 'back', title: 'Send one back', text: 'One of them makes desktops again.'}
    if (id === 'hire') return {kind: 'worker', title: 'Hire one more', text: 'All of your builders are here already. A new one comes, and makes servers too.'}
    if (id.startsWith('hire-')) {
        const k = id.slice(5) as RoleId
        return {kind: 'hire ' + k, title: `Hire a ${ROLES[k].name.toLowerCase()}`, text: `${ROLES[k].says} They come after a few seconds, and need a table.`}
    }
    if (id === 'cancel') return {kind: 'cancel', title: 'Cancel it', text: 'It is not built, and your people use the material again.'}
    if (id === 'bigger') return {kind: 'bigger', title: 'Make it bigger', text: 'A bigger office has more tables and more room. A bigger stand has room for more computers, and one sees it from further away.'}
    const what = id as Good
    if (what !== 'worker' && !goodsOf(g).includes(what)) return undefined
    const lacks = Object.keys(lacksFor(g, what)).length ? ' Some material is missing: your people set it aside for this, and you get it as soon as all of it is there.' : ''
    const costs = `It costs ${costOf(g, what)} cash${Object.entries(takesOf(g, what)).map(([k, n]) => ` and ${n} ${k}`).join('')}.${lacks}`, age = nextAge(g)
    if (what === 'hall') return {kind: 'hall', title: 'A server hall', text: `The servers in it are your search machine: the more there are, the more people use it. ${costs} You choose the place, and a builder makes the servers.`}
    return what === 'worker' ? {kind: 'worker', title: 'Hire somebody', text: `${costs} Everybody needs a table in an office, and then a role.`} :
        what === 'stand' ? {kind: 'stand', title: 'A stand', text: `Here people buy our computers. ${costs} You choose the place, and it needs a seller.`} :
            what === 'office' ? {kind: 'office', title: 'An office', text: `It has tables for more people, and room for more things. ${costs} You choose the place.`} :
                what === 'age' ? {kind: 'age', title: `The ${age?.name}`, text: `${age?.news ?? ''} ${costs}`} : {kind: 'better', title: RESOURCES[what as ResourceId].name, text: `${RESOURCES[what as ResourceId].says ?? ''} ${costs} You buy it once, and it helps everybody.`}
}
const WALK: About = {kind: 'go', title: 'Send them somewhere', text: 'Whoever is selected walks there, and then goes on working. What is white nobody has seen yet: customers, scrap heaps and a city are out there.'}
const SELECT: About = {kind: 'select', title: 'Select somebody', text: 'You tap one of your people, or their name on the left. Then you can tell them what to do.'}
/** What a click on the field does: on a thing, or on the ground, with somebody selected or not */
export function aboutField(thing: Thing | undefined, isSelected: boolean, isRight: boolean): About | undefined {
    if (thing?.kind === 'person') return SELECT
    if (!isSelected) return thing ? {kind: 'look at', title: 'Look at something', text: 'You can tap everything on the field: then you read at the bottom what it is, and what you can do there.'} : undefined
    if (thing && (thing.kind === 'heap' || thing.kind === 'stand' || thing.kind === 'office' || thing.kind === 'hall')) return {kind: 'work', title: 'Say where they work', text: `The role says what they do, and the place says where. You tap ${thing.kind === 'heap' ? 'a scrap heap, and they collect there' : thing.kind === 'stand' ? 'a stand, and they sell there' : thing.kind === 'hall' ? 'the server hall, and a builder makes servers for it' : 'an office, and they build there'}.`}
    return isRight ? WALK : undefined
}
