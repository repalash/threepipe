// A computer player: it sees what its units see and what it has explored, and gives the same commands a person does
// (World.command). Each second it looks after its economy (villagers on the resources it needs, houses ahead of the
// cap, drop sites by the resources, fields when the berries and deer run out), builds what the next age needs and
// advances, trains an army that answers what it has seen of the enemy, defends what is attacked, and sends waves
// that grow with time and difficulty.

import {type BuildingType, type Cost, type Res, RESOURCES, type TechId, TILE, type UnitType} from './defs.js'
import {type AiLevel, type Building, faceRot, type Unit, type World} from './world.js'

export interface Tuning {
    villagers: number[]
    firstWave: number
    interval: number
    waveSize: number
    growth: number
    ageAt: number[]
    towers: number
    reaction: number
    // ── only what a page hands in has these (`Own.tuning`); the older game's player has not
    /** so many seconds before a wave is due soldiers come before the next age and more villagers */
    arm?: number
    /** a wave that is overdue goes with so many */
    least?: number
    /** what it builds for each age's advance, in order */
    plan?: BuildingType[][]
    /** so many of the enemy by the town, and more than its soldiers there: the horn */
    horn?: number
    /** no wave, and no army, larger than this many times what is due */
    most?: number
    /** it goes on sending scouts, and for each of the others it knows in turn, not always for the nearest */
    turns?: boolean
    /** what is used up round the town it asks nobody to fetch: they do something else, and the market brings it */
    makesDo?: boolean
    /** still in its first age so late (seconds): the next one comes before more people and before the army */
    ageBy?: number
}
const TUNING: Record<AiLevel, Tuning> = {
    easy: {villagers: [14, 20, 26, 30], firstWave: 660, interval: 300, waveSize: 5, growth: 2, ageAt: [12, 18, 24], towers: 0, reaction: 0.6},
    normal: {villagers: [20, 30, 40, 48], firstWave: 420, interval: 130, waveSize: 7, growth: 4, ageAt: [15, 23, 31], towers: 1, reaction: 0.9},
    hard: {villagers: [20, 32, 46, 58], firstWave: 340, interval: 150, waveSize: 9, growth: 4, ageAt: [16, 25, 34], towers: 2, reaction: 1},
}

/** The share of villagers on each resource by age */
const SPLIT: Record<Res, number>[] = [
    {food: 0.5, wood: 0.42, stone: 0.04, ore: 0.04},
    {food: 0.4, wood: 0.34, stone: 0.06, ore: 0.2},
    // (the Guild and Crown Ages' soldiers and siege are ore: armies ore-starved late traded evenly for an hour)
    {food: 0.33, wood: 0.3, stone: 0.05, ore: 0.32},
    {food: 0.31, wood: 0.28, stone: 0.07, ore: 0.34},
]

/** What it builds for each age's advance, in order */
const AGE_BUILDINGS: BuildingType[][] = [['lumber', 'barracks', 'granary', 'quarry'], ['smithy', 'range', 'market'], ['stable', 'workshop'], []]

export interface AiState {
    level: AiLevel
    nextWave: number
    waveSize: number
    attacking: boolean
    waveStart: number
    waveIds: number[]
    target?: [number, number]
    scoutI: number
    lastHouse: number
    seen: Record<string, number>
    defending: boolean
    horn?: boolean
    hornAt?: number
    thinks: number
    /** checks in a row it found itself hopelessly behind (it yields at four: two minutes) */
    hopeless?: number
    /** the enemies' losses when the wave set out (what it cost them, at its end) */
    foeLostAtStart?: number
    /** a raid on the enemy's outlying work: its riders, when the next may go */
    raidIds: number[]
    nextRaid: number
    raidTarget?: [number, number]
}

export function createAi(world: World, player: number, level: AiLevel) {
    const tune = {...TUNING[level], ...world.tuning?.[level]}
    const state: AiState = {level, nextWave: tune.firstWave, waveSize: tune.waveSize, attacking: false, waveStart: 0, waveIds: [], scoutI: 0, lastHouse: -99, seen: {}, defending: false,
        raidIds: [], nextRaid: tune.firstWave + 120, thinks: 0}
    const ai = {player, state, think: (w: World) => think(w, player, state, tune)}
    world.ais.push(ai)
    return ai
}

function think(w: World, p: number, s: AiState, tune: Tuning) {
    // (its own count of thinks for what it does every few: each AI thinks on its own tick, so the world's tick
    // counted in tens never lined up for the second player, who then never rebalanced, traded or reinforced)
    s.thinks = (s.thinks ?? 0) + 1
    // hopelessly behind (from the 18th minute): yield, as a player would, rather than hold out for an hour in a hall
    // with no army against one that has (checked every half minute; two minutes of it)
    if (w.time > 18 * 60 && s.thinks % 30 === 0) {
        const strength = (o: number) => {
            let pop = 0, mil = 0
            for (const u of w.units.values()) if (u.owner === o) { pop++; if (u.type !== 'folk' && u.type !== 'pathfinder') mil++ }
            return {pop, mil}
        }
        const me = strength(p)
        const foes = w.players.filter(o => o.alive && !o.neutral && w.enemies(p, o.id)).map(o => strength(o.id))
        const top = foes.reduce((a, b) => b.mil + b.pop > a.mil + a.pop ? b : a, {pop: 0, mil: 0})
        // (its army a fifth of theirs and its people under three quarters; or a third of their strength in all, its army
        // under a third: a side that keeps a dozen soldiers against fifty is beaten too)
        const behind = top.mil >= 15 && ((me.mil <= top.mil * 0.2 && me.pop <= top.pop * 0.72) || (me.pop + me.mil <= (top.pop + top.mil) * 0.4 && me.mil <= top.mil * 0.34))
        s.hopeless = behind ? (s.hopeless ?? 0) + 1 : 0
        if (s.hopeless >= 4) { w.command({c: 'resign', p}); return }
    }
    const me = w.players[p]
    const units: Unit[] = [], folk: Unit[] = [], army: Unit[] = []
    for (const u of w.units.values()) {
        if (u.owner !== p) continue
        units.push(u)
        if (u.inside !== undefined) continue
        if (u.type === 'folk') folk.push(u)
        else if (u.type !== 'pathfinder') army.push(u)
    }
    const mine: Building[] = [], foundations: Building[] = []
    for (const b of w.buildings.values()) if (b.owner === p) { mine.push(b); if (!b.done) foundations.push(b) }
    const hall = mine.find(b => b.type === 'hall' && b.done) ?? mine.find(b => b.type === 'hall')
    const home: [number, number] = hall ? [hall.x, hall.z] : folk[0] ? [folk[0].x, folk[0].z] : [w.map.w, w.map.h]
    const count = (t: BuildingType, all = true) => mine.filter(b => b.type === t && (all || b.done)).length

    // what it has seen of the enemy: their soldiers by class (for its counters)
    for (const u of w.units.values()) {
        if (!w.enemies(p, u.owner) || !me.visible[Math.floor(u.z / TILE) * w.map.w + Math.floor(u.x / TILE)]) continue
        const c = w.numbers.UNITS[u.type].cls
        s.seen[c] = (s.seen[c] ?? 0) * 0.995 + 1
    }

    // ── No hall: build one (the 120 s grace)
    if (!hall && folk.length) {
        if (w.canAfford(p, w.costOf(p, 'hall'))) build(w, p, 'hall', folk.slice(0, 6), home[0], home[1], 30)
        return
    }

    // fallow fields sown again (40 wood): their farmers stood idle by them for the rest of the match
    for (const b of mine) if (b.type === 'farm' && b.done && b.food <= 0 && me.res.wood >= 40) { w.command({c: 'reseed', p, building: b.id}) }

    // soldiers first: a wave is due soon and there are too few for it (but between the first one and the next the second age
    // comes first: else all food goes into wave after wave, and it never gets on)
    // (a town that has lost half its villagers feeds itself and grows again before anything else)
    const weak = !!tune.makesDo && me.age > 0 && folk.length < tune.villagers[me.age] * 0.5
    const due = tune.ageBy !== undefined && me.age === 0 && w.time > tune.ageBy && folk.length >= tune.ageAt[0] * 0.55
    const arming = !weak && !due && tune.arm !== undefined && (me.age > 0 || s.waveSize === tune.waveSize && s.nextWave === tune.firstWave) && !s.attacking && w.time > s.nextWave - tune.arm && army.length < s.waveSize
    // (and nowhere to train them: all wood is kept for a yard, but for a house when there is no room)
    const yard = arming && count('barracks') === 0
    // ── Villagers
    const vilTarget = tune.villagers[me.age]
    const hallQueue = hall?.queue.filter(j => j.kind === 'unit').length ?? 0
    // (villagers wait for the soldiers only while there is not food for both)
    // (nor while it saves for the age that is due: with just enough for it, a villager was bought first, over and over)
    const saves = due && w.ageProgress(p).have >= w.numbers.AGES[1].needs && !hall?.queue.some(j => j.id.startsWith('age'))
    if (!saves && !(arming && folk.length >= vilTarget * 0.6 && me.res.food < 130) && hall?.done && folk.length + hallQueue < vilTarget && hallQueue < 2 && me.pop < me.popCap) w.command({c: 'train', p, building: hall.id, unit: 'folk'})
    if (!due && hall?.done && w.time > 20 && !units.some(u => u.type === 'pathfinder') && (w.time < 900 || !!tune.turns && s.thinks % 60 === 0) && me.res.food > 300 && hallQueue < 1) w.command({c: 'train', p, building: hall.id, unit: 'pathfinder'})

    // houses ahead of the cap
    const producing = mine.filter(b => b.done && w.numbers.BUILDINGS[b.type].trains).length
    const housing = foundations.filter(b => b.type === 'house').length
    if (me.popCap < 150 && me.popCap - me.pop < 3 + producing * 2 && housing < (me.pop > 40 ? 2 : 1) && w.time - s.lastHouse > 6) {
        if (w.canAfford(p, w.costOf(p, 'house'))) {
            const builder = nearestIdleOr(folk, home, ['wood', 'food'])
            if (builder && build(w, p, 'house', [builder], home[0], home[1], 40, 1)) s.lastHouse = w.time
        }
    }

    // foundations nobody builds: a villager each (two for big ones)
    for (const f of foundations) {
        const builders = folk.filter(u => u.order?.kind === 'build' && u.order.target === f.id).length
        const want = f.type === 'hall' || f.type === 'monument' ? 6 : f.w * f.h > 9 ? 2 : 1
        if (builders < want) {
            const u = nearestIdleOr(folk, [f.x, f.z], ['wood', 'stone', 'ore', 'food'], 40)
            if (u) w.command({c: 'help', p, ids: [u.id], target: f.id})
        }
    }

    // the resources: how many on each, how many wanted; idle villagers to the most short one, and one moved a think
    const on: Record<Res, Unit[]> = {food: [], wood: [], stone: [], ore: []}
    for (const u of folk) {
        const o = u.order
        if (o?.kind === 'gather' || o?.kind === 'drop' || (o?.kind === 'attack' && u.gatherType === 'deer')) {
            const r = u.gatherType ? (u.gatherType === 'farm' ? 'food' : resOf(u.gatherType)) : u.carry
            if (r) on[r].push(u)
        }
    }
    const split = weak ? {food: 0.62, wood: 0.3, stone: 0.02, ore: 0.06} : {...SPLIT[me.age]}
    // the next goal's costs pull villagers to what it lacks
    const goal: Cost = weak ? {} : nextGoalCost(w, p)
    // the next goal's shortfall pulls hands to it (strongly when the villagers for the age are there: the age is the aim)
    const pull = folk.length >= tune.ageAt[Math.min(2, me.age)] ? 0.3 : 0.12
    for (const r of RESOURCES) if ((goal[r] ?? 0) > me.res[r]) split[r] += pull * Math.min(1, ((goal[r] ?? 0) - me.res[r]) / 400)
    // (the first soldiers are ore as much as food: enough hands for those that are missing)
    if (arming && me.res.ore < 20 * (s.waveSize - army.length)) split.ore += 0.22
    if (yard) split.wood += 0.25
    // (wood lies about and there is nothing to eat: from the woods to the fields)
    if (tune.makesDo && me.res.food < 120 && me.res.wood > 160) { split.food += 0.3; split.wood *= me.res.wood > 320 ? 0.2 : 0.5 }
    const none = (r: Res) => !!tune.makesDo && r !== 'food' && !reach(w, p, r, home)
    for (const r of RESOURCES) if (none(r)) split[r] = 0
    // a big pile wants fewer hands, an empty store more (wood is always wanted: houses, fields, buildings)
    for (const r of RESOURCES) {
        if (me.res[r] > 700 || (me.res[r] > 350 && (r === 'stone' || r === 'ore') && !(goal[r] ?? 0))) split[r] *= 0.4
        else if (me.res[r] < 60 && (r === 'wood' || r === 'food')) split[r] += 0.08
    }
    {
        const sum = RESOURCES.reduce((a, r) => a + split[r], 0)
        for (const r of RESOURCES) split[r] /= sum
    }
    const workers = folk.length
    const short = (): Res => {
        let best: Res = 'food', bd = -Infinity
        for (const r of RESOURCES) {
            const d = split[r] * workers - on[r].length
            if (d > bd) { bd = d; best = r }
        }
        return best
    }
    const idle = folk.filter(u => !u.order && w.time - u.idleSince > 0.5)
    for (const u of idle) {
        const r = short()
        if (assign(w, p, u, r, mine, home)) on[r].push(u)
        else if (r !== 'food' && assign(w, p, u, 'food', mine, home)) on.food.push(u)
        else if (tune.makesDo) for (const o of ['wood', 'stone', 'ore'] as Res[]) if (o !== r && assign(w, p, u, o, mine, home)) { on[o].push(u); break }
    }
    // rebalance: one villager from the most over-staffed to the most short
    if (s.thinks % 3 === 0) {
        let over: Res | undefined, od = 1.5
        for (const r of RESOURCES) {
            const d = on[r].length - split[r] * workers
            if (d > od) { od = d; over = r }
        }
        const r = short()
        if (over && over !== r && split[r] * workers - on[r].length > 1.5) {
            for (const u of on[over].filter(v => v.carryN < 2).slice(0, me.res[over] > 600 ? 2 : 1)) assign(w, p, u, r, mine, home)
        }
    }

    // drop sites by the work: a Sawpit by the woodcutters, a Quarry Lodge by the miners, a Granary by the fields
    if (!yard) for (const [r, t] of [['wood', 'lumber'], ['stone', 'quarry'], ['ore', 'quarry']] as [Res, BuildingType][]) {
        if (on[r].length < 3 || foundations.some(f => f.type === t) || count(t) >= (t === 'lumber' ? 6 : 4)) continue
        const far = on[r].filter(u => {
            const d = w.nearestDrop(p, r, u.x, u.z)
            // (a walk of more than ~14 m each way halves a woodcutter's work: a store by them pays for itself)
            return !d || Math.hypot(d.x - u.x, d.z - u.z) > 14
        })
        if (far.length >= 3 && w.canAfford(p, w.costOf(p, t))) {
            const cx = far.reduce((a, u) => a + u.x, 0) / far.length, cz = far.reduce((a, u) => a + u.z, 0) / far.length
            build(w, p, t, [far[0]], cx, cz, 14)
        }
    }
    // fields when the wild food is gone near home
    const farms = mine.filter(b => b.type === 'farm')
    // wild food near home: berries and deer within 34 m (each feeds about two)
    let wild = 0
    for (const n of w.nodes.values()) if ((n.type === 'berry' || n.type === 'deer') && Math.hypot(n.x - home[0], n.z - home[1]) < 34 && me.explored[n.tz * w.map.w + n.tx]) wild += n.type === 'berry' ? 0.4 : 0.6
    const fieldsWanted = Math.ceil(Math.max(0, split.food * workers - wild) / 2)
    if (!yard && farms.length < fieldsWanted && w.canAfford(p, w.costOf(p, 'farm')) && foundations.filter(f => f.type === 'farm').length < 2) {
        const near = mine.find(b => b.type === 'granary' && b.done) ?? hall
        const u = nearestIdleOr(folk, home, ['food', 'wood'])
        if (near && u) build(w, p, 'farm', [u], near.x, near.z, 34, 0)
    }

    // ── The ages: what the advance needs, then the advance
    const plan = (tune.plan ?? AGE_BUILDINGS)[me.age]
    const prog = w.ageProgress(p)
    const vilOk = due || folk.length >= tune.ageAt[Math.min(2, me.age)]
    if (me.age < 3) {
        for (const t of yard ? [] : plan) {
            if (count(t) > 0) continue
            if (t === 'quarry' && on.stone.length + on.ore.length < 2) continue
            if (w.canAfford(p, w.costOf(p, t))) {
                const u = nearestIdleOr(folk, home, ['wood', 'food', 'stone'])
                if (u) build(w, p, t, [u], home[0], home[1], 36, 2)
            }
            break
        }
        const age = `age${me.age + 1}` as TechId
        if (hall?.done && prog.have >= w.numbers.AGES[me.age + 1].needs && vilOk && (!arming || me.res.food > (w.numbers.AGES[me.age + 1].cost.food ?? 0) + 120) && w.canResearch(p, hall, age)) w.command({c: 'research', p, building: hall.id, tech: age})
    }
    const advancing = hall?.queue.some(j => j.id.startsWith('age'))
    // saving for the next age: its buildings are missing, or the villagers are there and the advance waits for its cost
    const missing = me.age < 3 && plan.some(t => count(t) === 0) && prog.have < w.numbers.AGES[me.age + 1].needs
    const saving = me.age < 3 && !advancing && (missing || vilOk) && w.time > 240

    // techs: the economy's first, when there is something to spare
    if (!advancing && !saving) {
        for (const b of mine) {
            if (!b.done || b.queue.length) continue
            for (const t of w.numbers.BUILDINGS[b.type].techs ?? []) {
                if (t.startsWith('age')) continue
                const cost = w.numbers.TECHS[t].cost
                const spare = RESOURCES.every(r => me.res[r] - (cost[r] ?? 0) > (r === 'food' ? 150 : 60))
                if (spare && w.canResearch(p, b, t)) { w.command({c: 'research', p, building: b.id, tech: t}); break }
            }
        }
    }

    // ── The army
    const wantArmy = arming || w.time > tune.firstWave * 0.55 || me.lastAttacked > w.time - 60
    // the enemy's soldiers in sight near home (not a raid on a far woodcutter)
    const underThreat = me.lastAttacked > w.time - 30 && [...w.units.values()].some(u => w.enemies(p, u.owner) && u.type !== 'folk' && Math.hypot(u.x - home[0], u.z - home[1]) < 55 && me.visible[Math.floor(u.z / TILE) * w.map.w + Math.floor(u.x / TILE)])
    if (wantArmy && !(weak && !underThreat) && !(tune.most && !underThreat && army.length >= s.waveSize * tune.most) && (!advancing || arming) && (!saving || arming || underThreat || army.length < 4 + me.age * 2)) {
        // military buildings: a second yard and the age's ones
        // the military buildings (and the market, that turns the surplus into ore), raised again when lost
        const milTypes: BuildingType[] = ['barracks', ...(me.age >= 1 ? ['range' as BuildingType, 'market' as BuildingType] : []), ...(me.age >= 2 ? ['stable' as BuildingType] : []), ...(me.age >= 2 && s.level !== 'easy' ? ['workshop' as BuildingType] : [])]
        for (const t of milTypes) {
            if (count(t) === 0 && w.canAfford(p, w.costOf(p, t)) && !foundations.some(f => f.type === t)) {
                const u = nearestIdleOr(folk, home, ['wood', 'food', 'stone', 'ore'])
                if (u) build(w, p, t, [u], home[0], home[1], 40, 2)
                break
            }
        }
        // floating resources from the Guild Age: more of the yards (one yard trains one at a time: a rich economy
        // with one of each never turns its food into an army)
        const floating = me.res.food + me.res.wood + me.res.ore > 1300 && !foundations.some(f => f.type === 'barracks' || f.type === 'range' || f.type === 'stable')
        if (me.age >= 2 && floating && s.level !== 'easy') {
            const more = (['barracks', 'range', 'stable'] as BuildingType[]).filter(t => count(t) < (me.age >= 3 ? 3 : 2) && w.canAfford(p, w.costOf(p, t))).sort((a, b) => count(a) - count(b))[0]
            if (more) { const u = nearestIdleOr(folk, home, ['wood', 'food', 'stone', 'ore']); if (u) build(w, p, more, [u], home[0], home[1], 40, 2) }
        }
        const counters = pickUnits(w, p, s)
        // what the next age needs is kept back while saving (unless the enemy is at the gate)
        const keep: Cost = saving && (!underThreat || due && army.length >= 3) && !arming ? reserveFor(w, p, plan, count) : {}
        // a town short of its Folk keeps their food back, and a fallow field's seed (soldiers bought with the last food
        // starved two towns that had lost their villagers: neither could grow back, and the war went on for an hour)
        if (folk.length < vilTarget * (arming ? 0.5 : 0.85)) keep.food = Math.max(keep.food ?? 0, 60)
        if (mine.some(b => b.type === 'farm' && b.done && b.food <= 0)) keep.wood = Math.max(keep.wood ?? 0, 45)
        const affordable = (t: UnitType) => RESOURCES.every(r => me.res[r] - (w.numbers.UNITS[t].cost[r] ?? 0) >= (keep[r] ?? 0))
        for (const b of mine) {
            if (!b.done || !w.numbers.BUILDINGS[b.type].trains || b.type === 'hall' || b.queue.length >= 2) continue
            const options = counters.filter(t => w.numbers.BUILDINGS[b.type].trains!.includes(t) && w.canTrain(p, b, t) && affordable(t))
            if (options.length && me.pop < me.popCap) {
                w.command({c: 'train', p, building: b.id, unit: options[0]})
                // gather by the hall's front
                b.rally = {x: home[0] + (b.x - home[0]) * 0.4, z: home[1] + (b.z - home[1]) * 0.4}
            }
        }
    }
    // towers facing the nearest enemy
    if (!yard && me.age >= 1 && count('tower') < tune.towers && w.canAfford(p, w.costOf(p, 'tower')) && !foundations.some(f => f.type === 'tower')) {
        const e = knownEnemy(w, p, home)
        const dir = e ? Math.atan2(e[1] - home[1], e[0] - home[0]) : (count('tower') * 2.1)
        const u = nearestIdleOr(folk, home, ['stone', 'wood'])
        if (u) build(w, p, 'tower', [u], home[0] + Math.cos(dir) * 22, home[1] + Math.sin(dir) * 22, 10, 1)
    }
    // the spire in a lantern game
    if (me.age >= 3 && (w.options.victory ?? 'conquest') === 'lantern' && count('monument') === 0 && w.canAfford(p, w.costOf(p, 'monument'))) {
        build(w, p, 'monument', folk.slice(0, 8), home[0], home[1], 44, 2)
    }

    // (a few outlaws or raiders at home don't hold the army back: a real attack does)
    let homeThreat = 0
    for (const u of w.units.values()) if (w.enemies(p, u.owner) && u.type !== 'folk' && u.inside === undefined && Math.hypot(u.x - home[0], u.z - home[1]) < 55) homeThreat++
    const heldBack = homeThreat >= Math.max(3, army.length * 0.35)

    // ── Defence: soldiers to what is attacked near home; villagers by an attack run to the hall
    const attackedHome = me.lastAttackAt && w.time - me.lastAttacked < 8 && Math.hypot(me.lastAttackAt[0] - home[0], me.lastAttackAt[1] - home[1]) < 60
    if (attackedHome) {
        s.defending = true
        const near = army.filter(u => !s.waveIds.includes(u.id) || !s.attacking)
        const idleArmy = near.filter(u => !u.order || u.order.kind === 'move')
        if (idleArmy.length) w.command({c: 'move', p, ids: idleArmy.map(u => u.id), x: me.lastAttackAt![0], z: me.lastAttackAt![1], attack: true})
        // soldiers near the hall: villagers shelter (the hall shoots more with them inside)
        if (tune.reaction >= 0.9 && !s.horn) {
            const raiders = [...w.units.values()].filter(u => w.enemies(p, u.owner) && u.type !== 'folk' && Math.hypot(u.x - home[0], u.z - home[1]) < 45 && me.visible[Math.floor(u.z / TILE) * w.map.w + Math.floor(u.x / TILE)])
            // (only for a real attack at the hall: every Folk inside is a minute of the town's work lost)
            const atHall = raiders.filter(u => Math.hypot(u.x - home[0], u.z - home[1]) < 30).length
            if (tune.horn ? raiders.length >= tune.horn && raiders.length > near.length : raiders.length >= Math.max(6, army.length * 1.2) && atHall >= 3) { w.command({c: 'horn', p, on: true}); s.horn = true; s.hornAt = w.time }
        }
    } else if (s.defending && w.time - me.lastAttacked > 20) {
        s.defending = false
        if (s.horn) { w.command({c: 'horn', p, on: false}); s.horn = false }
        // the attack beaten off: strike back while they are weak
        if (army.length >= Math.max(5, s.waveSize * 0.6) && !s.attacking) s.nextWave = Math.min(s.nextWave, w.time)
    }

    if (s.horn) {
        const danger = [...w.units.values()].some(u => w.enemies(p, u.owner) && u.type !== 'folk' && u.inside === undefined && Math.hypot(u.x - home[0], u.z - home[1]) < 50)
        if (!danger && w.time - me.lastAttacked > 8 || w.time - (s.hornAt ?? 0) > 45) { w.command({c: 'horn', p, on: false}); s.horn = false }
    }

    // ── Raids: a few fast soldiers at the enemy's outlying work (woodcutters, miners, fields), out before the army comes
    if (s.level !== 'easy') {
        const raiders = s.raidIds.map(id => w.units.get(id)).filter((u): u is Unit => !!u)
        if (!raiders.length && w.time > s.nextRaid && !heldBack) {
            const fast = army.filter(u => (w.numbers.UNITS[u.type].cls === 'cavalry' || u.type === 'hewer') && !s.waveIds.includes(u.id) && (!u.order || u.order.kind === 'move'))
            const target = workSite(w, p, home)
            if (fast.length >= 4 && target) {
                const pick = fast.sort((a, b) => w.numbers.UNITS[b.type].speed - w.numbers.UNITS[a.type].speed).slice(0, 6)
                s.raidIds = pick.map(u => u.id)
                s.raidTarget = target
                w.command({c: 'move', p, ids: s.raidIds, x: target[0], z: target[1]})
            }
            s.nextRaid = w.time + (s.level === 'hard' ? 110 : 160)
        } else if (raiders.length) {
            const hp = raiders.reduce((a, u) => a + u.hp / w.maxHp(u), 0) / Math.max(1, s.raidIds.length)
            if (hp < 0.4) {
                w.command({c: 'move', p, ids: raiders.map(u => u.id), x: home[0], z: home[1]})
                s.raidIds = []
            } else {
                for (const u of raiders) {
                    if (u.order?.kind === 'attack') continue
                    // at the site: its villagers first, then what stands there
                    let best: Unit | undefined, bd = 22
                    for (const v of w.units.values()) {
                        if (!w.enemies(p, v.owner) || v.inside !== undefined || !me.visible[Math.floor(v.z / TILE) * w.map.w + Math.floor(v.x / TILE)]) continue
                        const d = Math.hypot(v.x - u.x, v.z - u.z) * (v.type === 'folk' ? 0.6 : 1)
                        if (d < bd) { bd = d; best = v }
                    }
                    if (best) w.command({c: 'attack', p, ids: [u.id], target: best.id})
                    else if (!u.order && s.raidTarget) {
                        const b = w.nearestEnemyBuilding(p, u.x, u.z, 20)
                        if (b && b.type !== 'tower' && b.type !== 'hall') w.command({c: 'attack', p, ids: [u.id], target: b.id})
                        else { w.command({c: 'move', p, ids: raiders.map(r => r.id), x: home[0], z: home[1]}); s.raidIds = []; break }
                    }
                }
            }
        }
    }

    // ── Waves: gather, march (attack-moving), then at the enemy fight what fights and break the buildings, the hall first
    const popRoom = Math.max(6, (me.popCap - folk.length) * 0.8)
    const want = Math.min(s.waveSize, popRoom)
    const overdue = w.time > s.nextWave + 150 && army.length >= Math.max(tune.least ?? 5, want * 0.6)
    if (!s.attacking && w.time >= s.nextWave && (army.length >= want || overdue) && !heldBack) {
        // a wave goes for the hall when it is known (the buildings on the way are the raids' work)
        const target = (tune.turns ? knownHalls(w, p)[w.rng.int(Math.max(1, knownHalls(w, p).length))] : undefined) ?? knownHall(w, p, home) ?? knownEnemy(w, p, home)
        s.target = target ?? scoutPoint(w, p, s, home)
        s.attacking = true
        s.waveStart = w.time
        s.foeLostAtStart = foesLost(w, p)
        s.waveIds = army.filter(u => !s.raidIds.includes(u.id)).map(u => u.id).slice(0, tune.most ? Math.ceil(s.waveSize * tune.most) : undefined)
        w.command({c: 'move', p, ids: s.waveIds, x: s.target[0], z: s.target[1], attack: true})
    }
    if (s.attacking) {
        const wave = s.waveIds.map(id => w.units.get(id)).filter((u): u is Unit => !!u)
        const strength = wave.length / Math.max(1, s.waveIds.length)
        // late in a match a wave holds on longer (it is the push that ends it)
        const holdOn = w.time > 1500 ? 0.18 : 0.3
        // (a wave at a hall half down stays while it has six, at one a quarter down while it has any: the push that ends it)
        const foeHallNow = s.target ? [...w.buildings.values()].find(o => o.type === 'hall' && w.enemies(p, o.owner) && Math.hypot(o.x - s.target![0], o.z - s.target![1]) < 30) : undefined
        const finishing = !!foeHallNow && wave.length > 0 && (foeHallNow.hp < foeHallNow.maxHp * 0.25 || (foeHallNow.hp < foeHallNow.maxHp * 0.5 && wave.length >= 6))
        if (!finishing && (strength < holdOn || (w.time - s.waveStart > 420 && strength < 0.6) || !wave.length)) {
            // a wave that cost the enemy more than itself was winning: it waits half way and goes again soon (the
            // pressure that ends a match); one that lost: home, regroup, the next one bigger
            const ownLost = s.waveIds.length - wave.length, foeLost = foesLost(w, p) - (s.foeLostAtStart ?? 0)
            const winning = foeLost > ownLost * 1.2 && foeLost >= 5
            const stage: [number, number] = winning && s.target ? [home[0] + (s.target[0] - home[0]) * 0.5, home[1] + (s.target[1] - home[1]) * 0.5] : home
            if (wave.length) w.command({c: 'move', p, ids: wave.map(u => u.id), x: stage[0], z: stage[1]})
            s.attacking = false
            s.nextWave = w.time + tune.interval * (winning ? 0.4 : 1)
            if (!winning) s.waveSize += tune.growth
        } else {
            const lead = wave.reduce((a, u) => a.x + a.z > 0 ? a : u, wave[0])
            const there = Math.hypot(lead.x - s.target![0], lead.z - s.target![1]) < 26
            const near = knownHall(w, p, [lead.x, lead.z]) ?? knownEnemy(w, p, [lead.x, lead.z])
            for (const u of wave) {
                if (u.order?.kind === 'attack') {
                    // busy: with a Folk or a building on the way while the hall is near and no soldier is: the hall
                    // (a wave that stops for every Folk and shed never brings the hall down)
                    const cur = u.order.target !== undefined ? w.entities.get(u.order.target) : undefined
                    const sideshow = !cur || (cur.kind === 'unit' && cur.type === 'folk' && Math.hypot(cur.x - u.x, cur.z - u.z) > 4) || (cur.kind === 'building' && cur.type !== 'hall' && cur.type !== 'tower')
                    if (!sideshow) continue
                    const foeHall = [...w.buildings.values()].find(o => o.type === 'hall' && w.enemies(p, o.owner) && Math.hypot(o.x - u.x, o.z - u.z) < 45 && me.explored[o.tz * w.map.w + o.tx])
                    const soldier = w.numbers.UNITS[u.type].siegeOnly ? undefined : w.nearestEnemyUnit(p, u.x, u.z, 14)
                    if (soldier && soldier.type !== 'folk') { if (soldier.id !== cur?.id) w.command({c: 'attack', p, ids: [u.id], target: soldier.id}); continue }
                    if (foeHall && foeHall.id !== cur?.id) w.command({c: 'attack', p, ids: [u.id], target: foeHall.id})
                    continue
                }
                const close = Math.hypot(u.x - s.target![0], u.z - s.target![1]) < 26
                if (!close && u.order) continue
                // at the target: enemies near first, else the buildings (siege always the buildings)
                // (soldiers near; Folk only when close: a wave that chases Folk round the fields never reaches the hall)
                let foe = w.numbers.UNITS[u.type].siegeOnly ? undefined : w.nearestEnemyUnit(p, u.x, u.z, 16)
                if (foe && foe.type === 'folk' && Math.hypot(foe.x - u.x, foe.z - u.z) > 6) foe = undefined
                const b = w.nearestEnemyBuilding(p, u.x, u.z, 60)
                const hallNear = [...w.buildings.values()].find(o => o.type === 'hall' && w.enemies(p, o.owner) && Math.hypot(o.x - u.x, o.z - u.z) < 50 && me.explored[o.tz * w.map.w + o.tx])
                const t = foe ?? hallNear ?? b
                if (t) w.command({c: 'attack', p, ids: [u.id], target: t.id})
                else if (!u.order) w.command({c: 'move', p, ids: [u.id], x: s.target![0], z: s.target![1], attack: true})
            }
            if (there && near && Math.hypot(near[0] - s.target![0], near[1] - s.target![1]) > 1) s.target = near
            if (there && !near) {
                const next = scoutPoint(w, p, s, home)
                s.target = next
                w.command({c: 'move', p, ids: wave.map(u => u.id), x: next[0], z: next[1], attack: true})
            }
        }
        // new soldiers join the wave
        if (s.thinks % 30 === 0) {
            const fresh = army.filter(u => !s.waveIds.includes(u.id) && !u.order)
            if (fresh.length >= 4 && s.target) { s.waveIds.push(...fresh.map(u => u.id)); w.command({c: 'move', p, ids: fresh.map(u => u.id), x: s.target[0], z: s.target[1], attack: true}) }
        }
    }

    // ── The market: surplus into ore, ore into what is short
    const market = mine.find(b => b.type === 'market' && b.done)
    if (market && s.thinks % 3 === 0) {
        // (ore is not to be had any more, or there is nothing to eat: whatever there is enough of is sold)
        const poor = me.res.ore < 250 && (none('ore') || !!tune.makesDo && me.res.food < 60)
        for (const r of ['stone', 'food', 'wood'] as Res[]) {
            const keep = poor ? r === 'stone' ? 150 : 350 : r === 'stone' ? 450 : 1100
            if (me.res[r] > keep && me.res.ore < 800) { w.command({c: 'trade', p, res: r, buy: false}); break }
            if (r !== 'stone' && me.res[r] < 60 && me.res.ore > (tune.makesDo ? 140 : 350)) { w.command({c: 'trade', p, res: r, buy: true}); break }
        }
    }

    // ── Scouting: the pathfinder goes round
    const scout = units.find(u => u.type === 'pathfinder')
    if (scout && !scout.order) {
        const pt = scoutPoint(w, p, s, home)
        w.command({c: 'move', p, ids: [scout.id], x: pt[0], z: pt[1]})
    }
}

const resOf = (t: string): Res => t === 'tree' ? 'wood' : t === 'stone' ? 'stone' : t === 'ore' ? 'ore' : 'food'

/** A villager: an idle one, else one working on these resources (nearest the point) */
function nearestIdleOr(folk: Unit[], at: [number, number], from: Res[], max = 9999): Unit | undefined {
    let best: Unit | undefined, bd = Infinity
    for (const u of folk) {
        if (u.order?.kind === 'build') continue
        const idle = !u.order
        const r = u.gatherType ? resOf(u.gatherType === 'farm' ? 'food' : u.gatherType) : null
        if (!idle && (!r || !from.includes(r) || u.carryN > 3)) continue
        const d = Math.hypot(u.x - at[0], u.z - at[1]) * (idle ? 0.5 : 1) * (from.indexOf(r ?? from[0]) + 1)
        if (d < bd && d < max) { bd = d; best = u }
    }
    return best
}

/** Sends a villager to gather a resource: the nearest known node of it (berries and deer before fields) */
function assign(w: World, p: number, u: Unit, r: Res, mine: Building[], home: [number, number]): boolean {
    if (r === 'food') {
        // a field with room, then wild food near home
        const farm = mine.find(b => b.type === 'farm' && b.done && b.food > 0 && w.farmers(b) < 2)
        if (farm) { w.command({c: 'gather', p, ids: [u.id], target: farm.id}); return true }
        const n = w.nearestNode(p, 'food', home[0], home[1], 48, undefined, m => w.crowd(m) * 4 + (m.type === 'fish' ? 99 : 0))
        if (n && n.type !== 'fish') { w.command({c: 'gather', p, ids: [u.id], target: n.id}); return true }
        return false
    }
    const type = r === 'wood' ? 'tree' : r
    const drop = w.nearestDrop(p, r, u.x, u.z)
    const from = drop ? [drop.x, drop.z] : home
    const n = w.nearestNode(p, type, from[0], from[1], 70, undefined, m => w.crowd(m) * 5)
    if (!n) return false
    w.command({c: 'gather', p, ids: [u.id], target: n.id})
    return true
}

/** whether there is any of it left that it knows, near enough to one of its places that take it */
function reach(w: World, p: number, r: Res, home: [number, number]): boolean {
    const type = r === 'wood' ? 'tree' : r, from: [number, number][] = [home]
    for (const b of w.buildings.values()) if (b.owner === p && b.done && b.type !== 'hall' && w.numbers.BUILDINGS[b.type].drop?.includes(r)) from.push([b.x, b.z])
    return from.some(([x, z]) => !!w.nearestNode(p, type as 'tree' | 'stone' | 'ore', x, z, 70))
}

/** What to keep for the next age: its cost and its missing buildings' */
function reserveFor(w: World, p: number, plan: BuildingType[], count: (t: BuildingType) => number): Cost {
    const me = w.players[p]
    if (me.age >= 3) return {}
    const out: Cost = {...w.numbers.AGES[me.age + 1].cost}
    const need = w.numbers.AGES[me.age + 1].needs - w.ageProgress(p).have
    for (const t of plan.filter(b => count(b) === 0).slice(0, Math.max(0, need))) {
        const c = w.costOf(p, t)
        for (const r of RESOURCES) if (c[r]) out[r] = (out[r] ?? 0) + c[r]!
    }
    return out
}

/** The costs of what it wants next (the advance, or its plan's next building) */
function nextGoalCost(w: World, p: number) {
    const me = w.players[p]
    if (me.age < 3) return w.numbers.AGES[me.age + 1].cost
    return w.costOf(p, 'monument')
}

/** Places a building near (x, z): the nearest spot within r that fits and leaves `gap` tiles clear round it */
function build(w: World, p: number, type: BuildingType, builders: Unit[], x: number, z: number, r: number, gap = 1): boolean {
    // tidy first (a walkway round it), then closer, then further out
    for (const [g, rr] of [[gap, r], [Math.min(gap, 1), r * 1.4], [0, r * 1.8]] as [number, number][]) {
        if (tryBuild(w, p, type, builders, x, z, rr, g)) return true
        if (g === 0) break
    }
    return false
}

function tryBuild(w: World, p: number, type: BuildingType, builders: Unit[], x: number, z: number, r: number, gap: number): boolean {
    // its front toward the hall (houses round a green); walls and the hall itself unturned
    const hall = [...w.buildings.values()].find(b => b.owner === p && b.type === 'hall')
    const turns = hall && type !== 'wall' && type !== 'hall' && type !== 'farm'
    const [fw0, fh0] = w.footprint(type)
    const cx = Math.floor(x / TILE - fw0 / 2), cz = Math.floor(z / TILE - fh0 / 2)
    const R = Math.ceil(r / TILE)
    // a spiral of rings from a turn of the clock (not always the same side)
    for (let ring = 1; ring <= R; ring++) {
        const start = (w.tick + p * 7) % (ring * 8)
        const ringTiles: [number, number][] = []
        for (let dz = -ring; dz <= ring; dz++) for (let dx = -ring; dx <= ring; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) === ring) ringTiles.push([dx, dz])
        for (let k = 0; k < ringTiles.length; k++) {
            const [dx, dz] = ringTiles[(k + start) % ringTiles.length]
            const tx0 = cx + dx, tz0 = cz + dz
            const rot = turns ? faceRot((tx0 + fw0 / 2) * TILE, (tz0 + fh0 / 2) * TILE, hall!.x, hall!.z) : 0
            const [fw, fh] = w.footprint(type, rot)
            const tx = tx0 + Math.round((fw0 - fw) / 2), tz = tz0 + Math.round((fh0 - fh) / 2)
            if (!w.canPlace(p, type, tx, tz, rot).ok) continue
            if (gap && !clear(w, tx - gap, tz - gap, fw + gap * 2, fh + gap * 2)) continue
            w.command({c: 'build', p, ids: builders.map(u => u.id), type, tx, tz, rot})
            return true
        }
    }
    return false
}

/** No building nor resource on the tiles (a walkway round a new building) */
function clear(w: World, tx: number, tz: number, fw: number, fh: number) {
    for (let z = tz; z < tz + fh; z++) for (let x = tx; x < tx + fw; x++) {
        if (x < 0 || z < 0 || x >= w.map.w || z >= w.map.h) return false
        const i = z * w.map.w + x
        if (w.occupied[i] || w.nodeAt[i]) return false
    }
    return true
}

/** The units it trains: what counters what it has seen, within its age */
function pickUnits(w: World, p: number, s: AiState): UnitType[] {
    const age = w.players[p].age
    const seen = s.seen
    const cav = seen.cavalry ?? 0, rng = seen.ranged ?? 0, inf = seen.infantry ?? 0
    const out: UnitType[] = []
    const can = (t: UnitType) => w.numbers.UNITS[t].age <= age
    if (cav > inf && cav > rng && can('pikeward')) out.push('pikeward')
    if (rng > inf && can('outrider')) out.push('outrider')
    if (inf >= rng && can('yewbow')) out.push('yewbow')
    // a mix by default
    const mix: UnitType[] = age >= 2 ? ['hewer', 'yewbow', 'outrider', 'pikeward'] : age >= 1 ? ['hewer', 'yewbow', 'pikeward'] : ['hewer']
    const turn = Math.floor(w.time / 20) % mix.length
    for (let k = 0; k < mix.length; k++) out.push(mix[(turn + k) % mix.length])
    const mine = [...w.units.values()].filter(u => u.owner === p)
    const rams = mine.filter(u => u.type === 'gatebreaker').length, casters = mine.filter(u => u.type === 'stonecaster').length
    const soldiers = mine.filter(u => u.type !== 'folk' && w.numbers.UNITS[u.type].cls !== 'siege').length
    // rams with the waves: one for every five soldiers (the hall falls to them, not to arrows)
    if (age >= 2 && s.level !== 'easy' && soldiers >= 5 && rams < Math.min(s.level === 'hard' ? 7 : 5, Math.ceil(soldiers / 5))) out.unshift('gatebreaker')
    if (age >= 3 && s.level !== 'easy' && soldiers >= 8 && casters < Math.min(s.level === 'hard' ? 5 : 4, Math.ceil(soldiers / 6))) out.unshift('stonecaster')
    return out.filter(can)
}

/** An enemy work site it knows of (a sawpit, quarry, granary or field), the nearest to home */
function workSite(w: World, p: number, home: [number, number]): [number, number] | undefined {
    const me = w.players[p]
    let best: [number, number] | undefined, bd = Infinity
    for (const b of w.buildings.values()) {
        if (!w.enemies(p, b.owner) || !['lumber', 'quarry', 'granary', 'farm'].includes(b.type) || !me.explored[b.tz * w.map.w + b.tx]) continue
        // away from their towers
        let guarded = false
        for (const t of w.buildings.values()) if (t.owner === b.owner && (t.type === 'tower' || t.type === 'hall') && Math.hypot(t.x - b.x, t.z - b.z) < 20) guarded = true
        const d = Math.hypot(b.x - home[0], b.z - home[1]) + (guarded ? 200 : 0)
        if (d < bd) { bd = d; best = [b.x, b.z] }
    }
    return best
}

/** The nearest enemy building it knows of (explored), else undefined */
function knownEnemy(w: World, p: number, from: [number, number]): [number, number] | undefined {
    const me = w.players[p]
    let best: [number, number] | undefined, bd = Infinity
    for (const b of w.buildings.values()) {
        if (!w.enemies(p, b.owner) || !me.explored[b.tz * w.map.w + b.tx]) continue
        // halls and military first
        const d = Math.hypot(b.x - from[0], b.z - from[1]) * (b.type === 'hall' ? 0.7 : b.type === 'wall' ? 2 : 1)
        if (d < bd) { bd = d; best = [b.x, b.z] }
    }
    return best
}

/** All its enemies' units lost so far (the outlaws not counted) */
function foesLost(w: World, p: number) {
    let n = 0
    for (const o of w.players) if (!o.neutral && w.enemies(p, o.id)) n += o.stats.lost
    return n
}

/** All the enemy halls it has seen */
const knownHalls = (w: World, p: number): [number, number][] => [...w.buildings.values()].filter(b => b.type === 'hall' && w.enemies(p, b.owner) && !w.players[b.owner].neutral && w.players[p].explored[b.tz * w.map.w + b.tx]).map(b => [b.x, b.z])

/** The nearest enemy hall it has seen */
function knownHall(w: World, p: number, from: [number, number]): [number, number] | undefined {
    const me = w.players[p]
    let best: [number, number] | undefined, bd = Infinity
    for (const b of w.buildings.values()) {
        if (b.type !== 'hall' || !w.enemies(p, b.owner) || w.players[b.owner].neutral || !me.explored[b.tz * w.map.w + b.tx]) continue
        const d = Math.hypot(b.x - from[0], b.z - from[1])
        if (d < bd) { bd = d; best = [b.x, b.z] }
    }
    return best
}

/** A point to explore: round the map's ring of starts, the unexplored ones first */
function scoutPoint(w: World, p: number, s: AiState, home: [number, number]): [number, number] {
    const me = w.players[p]
    const W = w.map.w * TILE, H = w.map.h * TILE
    // (on a land without such a ring: where towns can have begun, the nearest first)
    const places = (w.large ? w.map.starts : []).map(o => [o.tx * TILE, o.tz * TILE] as [number, number]).filter(([x, z]) => Math.hypot(x - home[0], z - home[1]) > 40 && !me.explored[Math.floor(z / TILE) * w.map.w + Math.floor(x / TILE)]).sort((a, b) => Math.hypot(a[0] - home[0], a[1] - home[1]) - Math.hypot(b[0] - home[0], b[1] - home[1]))
    if (places.length) return places[s.scoutI++ % Math.min(2, places.length)]
    for (let k = 0; k < 16; k++) {
        s.scoutI++
        const a = Math.atan2(home[1] - H / 2, home[0] - W / 2) + Math.PI + (s.scoutI % 8 - 3.5) * 0.45
        const r = (0.18 + (s.scoutI % 3) * 0.12) * W
        const x = Math.min(W - 8, Math.max(8, W / 2 + Math.cos(a) * r)), z = Math.min(H - 8, Math.max(8, H / 2 + Math.sin(a) * r))
        // (out at sea, behind rock: there is nothing to be found)
        const [gx, gz] = w.reachable(home[0], home[1], x, z)
        if (Math.hypot(gx - x, gz - z) > 12) continue
        if (!me.explored[Math.floor(gz / TILE) * w.map.w + Math.floor(gx / TILE)]) return [gx, gz]
    }
    return w.reachable(home[0], home[1], W / 2, H / 2)
}
