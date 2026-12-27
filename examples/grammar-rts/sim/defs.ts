// Gablecrown's data: resources, folk, ages, units, buildings, technologies. Plain data, no three.js: the simulation
// (sim/world.ts), the AI, the UI and the tests read the same tables. Distances are metres, times seconds of game time.

export type Res = 'food' | 'wood' | 'stone' | 'ore'
export const RESOURCES: Res[] = ['food', 'wood', 'stone', 'ore']
export type Cost = Partial<Record<Res, number>>

/** A tile of the map grid is TILE metres square */
export const TILE = 2
/** Simulation ticks per second of game time */
export const TICK_RATE = 10
export const DT = 1 / TICK_RATE
export const MAX_POP = 150

// ── The folk (the grammars' Culture)
export type FolkId = 'meadow' | 'fell' | 'sun'
export interface FolkDef {
    id: FolkId, name: string, short: string, culture: number, blurb: string
    /** gather rate factors by resource (farms count as food) */
    gather: Partial<Record<Res, number>>
    farmBonus: number
    /** hunting and fishing (deer, fish) rate factor */
    hunt?: number
    houseWood: number
    hewerHp: number
    towerRange: number
    marketFee: number
}
export const FOLK: Record<FolkId, FolkDef> = {
    meadow: {id: 'meadow', name: 'Meadowfolk of Ambry', short: 'Meadowfolk', culture: 0, blurb: 'Timber, plaster and thatch. Farmers work 10% faster; Homesteads cost less wood.',
        gather: {}, farmBonus: 1.1, houseWood: 0.8, hewerHp: 1, towerRange: 0, marketFee: 0},
    fell: {id: 'fell', name: 'Fellmark Clans', short: 'Fellmark', culture: 1, blurb: 'Logs, rough stone and turf. Woodcutters 15% and hunters and fishers 30% faster; Hewers are 15% tougher.',
        gather: {wood: 1.15}, farmBonus: 1, hunt: 1.3, houseWood: 1, hewerHp: 1.15, towerRange: 0, marketFee: 0},
    sun: {id: 'sun', name: 'Sunreach Leagues', short: 'Sunreach', culture: 2, blurb: 'Stone, ochre plaster and hipped tile roofs. Masons and miners 15% faster; towers reach further; better trade.',
        gather: {stone: 1.15, ore: 1.15}, farmBonus: 1, houseWood: 1, hewerHp: 1, towerRange: 2, marketFee: -0.08},
}
export const FOLK_IDS = Object.keys(FOLK) as FolkId[]

// ── Ages
export interface AgeDef {name: string, short: string, cost: Cost, time: number, needs: number, blurb: string}
export const AGES: AgeDef[] = [
    {name: 'Hearth Age', short: 'Hearth', cost: {}, time: 0, needs: 0, blurb: 'Timber, wattle and thatch.'},
    {name: 'Kiln Age', short: 'Kiln', cost: {food: 350, wood: 50}, time: 50, needs: 2, blurb: 'Fired tile, stone footings, brick. Pikewards, Yewbows, the Forge and the Market.'},
    {name: 'Guild Age', short: 'Guild', cost: {food: 650, ore: 200}, time: 80, needs: 2, blurb: 'Two storeys, glazing and guild ornament. Outriders and the Siegeworks.'},
    {name: 'Crown Age', short: 'Crown', cost: {food: 800, ore: 400, stone: 150}, time: 100, needs: 2, blurb: 'Cut stone, slate and towers. Stonecasters and the Lantern Spire.'},
]

// ── Units
export type UnitType = 'folk' | 'pathfinder' | 'hewer' | 'pikeward' | 'yewbow' | 'outrider' | 'gatebreaker' | 'stonecaster'
export type UnitClass = 'villager' | 'infantry' | 'ranged' | 'cavalry' | 'siege'
export type Target = UnitClass | 'building'
export interface UnitDef {
    type: UnitType, name: string, plural: string, cls: UnitClass, age: number, cost: Cost, time: number
    hp: number, attack: number, kind: 'melee' | 'pierce', armour: [number, number]
    /** reach (m) beyond the two bodies' radii: melee about 0.5 */
    range: number, minRange?: number, rate: number, speed: number, sight: number, radius: number
    bonus: Partial<Record<Target, number>>
    /** only attacks buildings */
    siegeOnly?: boolean
    /** a projectile and its speed (m/s); splash radius (m) */
    projectile?: 'arrow' | 'stone', projectileSpeed?: number, splash?: number
    from?: BuildingType, hotkey: string, blurb: string
}
export const UNITS: Record<UnitType, UnitDef> = {
    folk: {type: 'folk', name: 'Folk', plural: 'Folk', cls: 'villager', age: 0, cost: {food: 50}, time: 20, hp: 25, attack: 3, kind: 'melee', armour: [0, 0],
        range: 0.4, rate: 2, speed: 1.9, sight: 14, radius: 0.45, bonus: {}, from: 'hall', hotkey: 'F', blurb: 'Gathers, builds and repairs.'},
    pathfinder: {type: 'pathfinder', name: 'Pathfinder', plural: 'Pathfinders', cls: 'cavalry', age: 0, cost: {food: 80}, time: 30, hp: 60, attack: 3, kind: 'melee', armour: [0, 2],
        range: 0.5, rate: 2, speed: 3.4, sight: 24, radius: 0.7, bonus: {}, from: 'hall', hotkey: 'P', blurb: 'A fast scout with a long view.'},
    hewer: {type: 'hewer', name: 'Hewer', plural: 'Hewers', cls: 'infantry', age: 0, cost: {food: 55, ore: 20}, time: 21, hp: 55, attack: 7, kind: 'melee', armour: [1, 0],
        range: 0.5, rate: 2, speed: 1.9, sight: 16, radius: 0.45, bonus: {building: 6, infantry: 2}, from: 'barracks', hotkey: 'H', blurb: 'Axe and buckler. Strong against infantry and buildings.'},
    pikeward: {type: 'pikeward', name: 'Pikeward', plural: 'Pikewards', cls: 'infantry', age: 1, cost: {food: 35, wood: 25}, time: 22, hp: 55, attack: 4, kind: 'melee', armour: [0, 1],
        range: 1.1, rate: 2.5, speed: 1.9, sight: 16, radius: 0.45, bonus: {cavalry: 26, siege: 6}, from: 'barracks', hotkey: 'K', blurb: 'A long spear. Holds off riders.'},
    yewbow: {type: 'yewbow', name: 'Yewbow', plural: 'Yewbows', cls: 'ranged', age: 1, cost: {wood: 25, ore: 40}, time: 27, hp: 38, attack: 6, kind: 'pierce', armour: [0, 0],
        range: 10, rate: 2, speed: 1.9, sight: 18, radius: 0.45, bonus: {infantry: 3}, projectile: 'arrow', projectileSpeed: 22, from: 'range', hotkey: 'Y', blurb: 'Archers. Thin out infantry from afar; easy prey for riders.'},
    outrider: {type: 'outrider', name: 'Outrider', plural: 'Outriders', cls: 'cavalry', age: 2, cost: {food: 80, ore: 70}, time: 30, hp: 100, attack: 8, kind: 'melee', armour: [2, 2],
        range: 0.5, rate: 1.8, speed: 3.2, sight: 18, radius: 0.7, bonus: {ranged: 5, siege: 8}, from: 'stable', hotkey: 'O', blurb: 'Fast riders. Run down archers and siege.'},
    gatebreaker: {type: 'gatebreaker', name: 'Gatebreaker', plural: 'Gatebreakers', cls: 'siege', age: 2, cost: {wood: 160, ore: 75}, time: 36, hp: 260, attack: 40, kind: 'melee', armour: [3, 60],
        range: 0.5, rate: 4, speed: 1.1, sight: 10, radius: 1.1, bonus: {}, siegeOnly: true, from: 'workshop', hotkey: 'G', blurb: 'A covered ram. Breaks buildings; arrows barely scratch it.'},
    stonecaster: {type: 'stonecaster', name: 'Stonecaster', plural: 'Stonecasters', cls: 'siege', age: 3, cost: {wood: 200, ore: 135}, time: 40, hp: 70, attack: 30, kind: 'pierce', armour: [0, 4],
        range: 18, minRange: 6, rate: 5, speed: 1.1, sight: 20, radius: 1.1, bonus: {building: 30}, projectile: 'stone', projectileSpeed: 14, splash: 1.8, from: 'workshop', hotkey: 'C', blurb: 'A throwing engine. Shatters buildings and packed ranks.'},
}
export const UNIT_TYPES = Object.keys(UNITS) as UnitType[]
export const isMilitary = (t: UnitType) => UNITS[t].cls !== 'villager'

// ── Buildings
export type BuildingType = 'hall' | 'house' | 'farm' | 'granary' | 'lumber' | 'quarry' | 'barracks' | 'tower' | 'wall' | 'gate' |
    'range' | 'smithy' | 'market' | 'stable' | 'workshop' | 'monument'
export interface BuildingDef {
    type: BuildingType, name: string, grammar: string, size: [number, number], age: number, cost: Cost, hp: number, build: number
    armour: [number, number], sight: number, pop?: number, drop?: Res[], trains?: UnitType[], techs?: TechId[]
    attack?: {attack: number, range: number, rate: number, arrows: number}
    /** counts towards advancing (a building of its age) */
    counts?: boolean
    hotkey: string, blurb: string
    /** the lot of its grammar (m) when it is not the footprint */
    lot?: [number, number]
}
export const BUILDINGS: Record<BuildingType, BuildingDef> = {
    hall: {type: 'hall', name: 'Hearthhall', grammar: 'rts-hall', size: [8, 8], age: 0, cost: {wood: 300, stone: 200}, hp: 2000, build: 150, armour: [3, 8], sight: 22, pop: 5,
        drop: ['food', 'wood', 'stone', 'ore'], trains: ['folk', 'pathfinder'], techs: ['handcarts', 'lanternwatch', 'age1', 'age2', 'age3'],
        attack: {attack: 5, range: 12, rate: 2, arrows: 1}, hotkey: 'H', blurb: 'The heart of a settlement. Trains Folk, takes every resource and leads the ages.'},
    house: {type: 'house', name: 'Homestead', grammar: 'rts-house', size: [5, 5], age: 0, cost: {wood: 30}, hp: 550, build: 20, armour: [1, 6], sight: 8, pop: 5,
        hotkey: 'E', blurb: 'Houses five. It grows as the village prospers.'},
    farm: {type: 'farm', name: 'Field', grammar: 'rts-farm', size: [6, 6], age: 0, cost: {wood: 50}, hp: 300, build: 15, armour: [0, 0], sight: 4,
        hotkey: 'F', blurb: 'Grain for two farmers. Reseeded for 40 wood when it runs out.'},
    granary: {type: 'granary', name: 'Granary', grammar: 'rts-granary', size: [5, 5], age: 0, cost: {wood: 100}, hp: 800, build: 30, armour: [1, 7], sight: 8,
        drop: ['food'], techs: ['heavyplough', 'croprotation'], counts: true, hotkey: 'G', blurb: 'Stores food. Better ploughs and crop rotation.'},
    lumber: {type: 'lumber', name: 'Sawpit', grammar: 'rts-lumber', size: [5, 5], age: 0, cost: {wood: 100}, hp: 800, build: 30, armour: [1, 7], sight: 8,
        drop: ['wood'], techs: ['fellingaxes', 'twomansaw'], counts: true, hotkey: 'L', blurb: 'Takes wood. Sharper axes and longer saws.'},
    quarry: {type: 'quarry', name: 'Quarry Lodge', grammar: 'rts-quarry', size: [5, 5], age: 0, cost: {wood: 100}, hp: 800, build: 30, armour: [1, 7], sight: 8,
        drop: ['stone', 'ore'], techs: ['ironpicks', 'oresluices'], counts: true, hotkey: 'Q', blurb: 'Takes stone and ore. Iron picks and ore sluices.'},
    barracks: {type: 'barracks', name: 'Muster Yard', grammar: 'rts-barracks', size: [7, 7], age: 0, cost: {wood: 175}, hp: 1400, build: 45, armour: [1, 7], sight: 10,
        trains: ['hewer', 'pikeward'], techs: ['drill', 'veterans'], counts: true, hotkey: 'M', blurb: 'Trains Hewers and Pikewards.'},
    tower: {type: 'tower', name: 'Watchtower', grammar: 'rts-tower', size: [3, 3], age: 0, cost: {wood: 50, stone: 125}, hp: 900, build: 45, armour: [1, 8], sight: 26,
        techs: ['arrowslits', 'hoardings'], attack: {attack: 5, range: 14, rate: 2, arrows: 1}, hotkey: 'T', blurb: 'Shoots at enemies in reach and watches far.'},
    wall: {type: 'wall', name: 'Wall', grammar: 'rts-wall', size: [1, 1], age: 0, cost: {wood: 3}, hp: 400, build: 6, armour: [4, 10], sight: 4,
        hotkey: 'W', blurb: 'A palisade; stone from the Kiln Age. Drag to raise a line.'},
    gate: {type: 'gate', name: 'Gate', grammar: 'rts-gate', size: [3, 1], age: 1, cost: {stone: 30}, hp: 1600, build: 30, armour: [4, 10], sight: 6,
        hotkey: 'D', blurb: 'A wall its owner can pass.'},
    range: {type: 'range', name: 'Fletchery', grammar: 'rts-range', size: [7, 7], age: 1, cost: {wood: 175}, hp: 1400, build: 45, armour: [1, 7], sight: 10,
        trains: ['yewbow'], techs: ['waxedstrings'], counts: true, hotkey: 'R', blurb: 'Trains Yewbows.'},
    smithy: {type: 'smithy', name: 'Forge', grammar: 'rts-smithy', size: [5, 5], age: 1, cost: {wood: 150}, hp: 1200, build: 40, armour: [1, 7], sight: 8,
        techs: ['blades1', 'bodkin1', 'mail1', 'blades2', 'bodkin2', 'plate2'], counts: true, hotkey: 'O', blurb: 'Sharper blades, better arrows and armour.'},
    market: {type: 'market', name: 'Market', grammar: 'rts-market', size: [7, 7], age: 1, cost: {wood: 175}, hp: 1500, build: 50, armour: [1, 7], sight: 10,
        techs: ['guildcharter'], counts: true, hotkey: 'K', blurb: 'Buy and sell food, wood and stone for ore.'},
    stable: {type: 'stable', name: 'Paddock', grammar: 'rts-stable', size: [7, 7], age: 2, cost: {wood: 175, stone: 50}, hp: 1400, build: 50, armour: [1, 7], sight: 10,
        trains: ['outrider'], techs: ['bloodlines'], counts: true, hotkey: 'P', blurb: 'Trains Outriders.'},
    workshop: {type: 'workshop', name: 'Siegeworks', grammar: 'rts-workshop', size: [7, 7], age: 2, cost: {wood: 200, ore: 100}, hp: 1400, build: 55, armour: [1, 7], sight: 10,
        trains: ['gatebreaker', 'stonecaster'], techs: ['counterweights'], counts: true, hotkey: 'S', blurb: 'Builds Gatebreakers and Stonecasters.'},
    monument: {type: 'monument', name: 'Lantern Spire', grammar: 'rts-monument', size: [9, 9], age: 3, cost: {wood: 1000, stone: 1000, ore: 800}, hp: 5000, build: 360, armour: [3, 10], sight: 16,
        hotkey: 'X', blurb: 'Keep it standing and lit for eight minutes to win.'},
}
export const BUILDING_TYPES = Object.keys(BUILDINGS) as BuildingType[]
/** The lot of a building's grammar in metres (width, depth) */
export const lotOf = (t: BuildingType): [number, number] => BUILDINGS[t].lot ?? (t === 'gate' ? [6, 2] : [BUILDINGS[t].size[0] * TILE, BUILDINGS[t].size[1] * TILE])

// ── Technologies (and the ages, researched at the Hearthhall)
export type TechId = 'age1' | 'age2' | 'age3' | 'handcarts' | 'lanternwatch' | 'heavyplough' | 'croprotation' | 'fellingaxes' | 'twomansaw' |
    'ironpicks' | 'oresluices' | 'blades1' | 'blades2' | 'bodkin1' | 'bodkin2' | 'mail1' | 'plate2' | 'drill' | 'veterans' | 'hoardings' |
    'arrowslits' | 'bloodlines' | 'counterweights' | 'guildcharter' | 'waxedstrings'
export interface TechDef {id: TechId, name: string, at: BuildingType, age: number, cost: Cost, time: number, blurb: string, needs?: TechId}
export const TECHS: Record<TechId, TechDef> = {
    age1: {id: 'age1', name: 'Advance to the Kiln Age', at: 'hall', age: 0, cost: AGES[1].cost, time: AGES[1].time, blurb: AGES[1].blurb},
    age2: {id: 'age2', name: 'Advance to the Guild Age', at: 'hall', age: 1, cost: AGES[2].cost, time: AGES[2].time, blurb: AGES[2].blurb},
    age3: {id: 'age3', name: 'Advance to the Crown Age', at: 'hall', age: 2, cost: AGES[3].cost, time: AGES[3].time, blurb: AGES[3].blurb},
    handcarts: {id: 'handcarts', name: 'Hand carts', at: 'hall', age: 1, cost: {food: 150, wood: 100}, time: 30, blurb: 'Folk carry 15 instead of 10 and gather 10% faster.'},
    lanternwatch: {id: 'lanternwatch', name: 'Lantern watch', at: 'hall', age: 2, cost: {food: 150, ore: 50}, time: 25, blurb: 'Everything sees 4 m further; the Hearthhall shoots a second arrow.'},
    heavyplough: {id: 'heavyplough', name: 'Heavy plough', at: 'granary', age: 1, cost: {food: 125, wood: 75}, time: 30, blurb: 'Farmers work 15% faster; Fields hold 75 more.'},
    croprotation: {id: 'croprotation', name: 'Crop rotation', at: 'granary', age: 2, cost: {food: 250, wood: 150}, time: 45, blurb: 'Farmers work 15% faster again; Fields hold 125 more.', needs: 'heavyplough'},
    fellingaxes: {id: 'fellingaxes', name: 'Felling axes', at: 'lumber', age: 0, cost: {food: 100, wood: 50}, time: 25, blurb: 'Woodcutters work 15% faster.'},
    twomansaw: {id: 'twomansaw', name: 'Two-man saw', at: 'lumber', age: 2, cost: {food: 200, wood: 125}, time: 40, blurb: 'Woodcutters work 15% faster again.', needs: 'fellingaxes'},
    ironpicks: {id: 'ironpicks', name: 'Iron picks', at: 'quarry', age: 1, cost: {food: 100, wood: 75}, time: 30, blurb: 'Stone and ore come 15% faster.'},
    oresluices: {id: 'oresluices', name: 'Ore sluices', at: 'quarry', age: 2, cost: {food: 200, wood: 150}, time: 40, blurb: 'Ore 20% and stone 10% faster.', needs: 'ironpicks'},
    blades1: {id: 'blades1', name: 'Tempered blades', at: 'smithy', age: 1, cost: {food: 150, ore: 50}, time: 30, blurb: '+1 attack for infantry and riders.'},
    blades2: {id: 'blades2', name: 'Folded steel', at: 'smithy', age: 2, cost: {food: 250, ore: 150}, time: 45, blurb: '+1 attack for infantry and riders.', needs: 'blades1'},
    bodkin1: {id: 'bodkin1', name: 'Bodkin points', at: 'smithy', age: 1, cost: {food: 100, ore: 60}, time: 30, blurb: '+1 attack for Yewbows, towers and the Hearthhall.'},
    bodkin2: {id: 'bodkin2', name: 'Barbed bodkins', at: 'smithy', age: 2, cost: {food: 200, ore: 150}, time: 45, blurb: '+1 attack and +1 m range for Yewbows and towers.', needs: 'bodkin1'},
    mail1: {id: 'mail1', name: 'Quilted mail', at: 'smithy', age: 1, cost: {food: 125, wood: 50}, time: 30, blurb: '+1/+1 armour for infantry and Yewbows.'},
    plate2: {id: 'plate2', name: 'Plate harness', at: 'smithy', age: 2, cost: {food: 250, ore: 150}, time: 45, blurb: '+1/+2 armour for infantry and riders.', needs: 'mail1'},
    drill: {id: 'drill', name: 'Drill', at: 'barracks', age: 1, cost: {food: 150, wood: 100}, time: 30, blurb: 'The Muster Yard trains 25% faster.'},
    veterans: {id: 'veterans', name: 'Veteran companies', at: 'barracks', age: 2, cost: {food: 250, ore: 100}, time: 40, blurb: 'Hewers and Pikewards have 15% more health.'},
    hoardings: {id: 'hoardings', name: 'Hoardings', at: 'tower', age: 2, cost: {wood: 200, stone: 100}, time: 40, blurb: 'Towers get 40% more health and shoot a second arrow.'},
    arrowslits: {id: 'arrowslits', name: 'Arrow slits', at: 'tower', age: 1, cost: {food: 100, wood: 100}, time: 30, blurb: 'Towers shoot harder (+2).'},
    bloodlines: {id: 'bloodlines', name: 'Bloodlines', at: 'stable', age: 2, cost: {food: 200, ore: 100}, time: 40, blurb: 'Riders have 20 more health.'},
    counterweights: {id: 'counterweights', name: 'Counterweights', at: 'workshop', age: 3, cost: {food: 300, ore: 200}, time: 45, blurb: 'Siege hits 25% harder.'},
    guildcharter: {id: 'guildcharter', name: 'Guild charter', at: 'market', age: 2, cost: {food: 200, ore: 100}, time: 40, blurb: 'The market takes a smaller fee.'},
    waxedstrings: {id: 'waxedstrings', name: 'Waxed strings', at: 'range', age: 2, cost: {food: 200, wood: 100}, time: 35, blurb: 'Yewbows reach 2 m further and shoot 10% faster.'},
}
export const TECH_IDS = Object.keys(TECHS) as TechId[]

// ── Resources on the map
export type NodeType = 'tree' | 'berry' | 'deer' | 'fish' | 'stone' | 'ore'
export const NODE_RES: Record<NodeType, Res> = {tree: 'wood', berry: 'food', deer: 'food', fish: 'food', stone: 'stone', ore: 'ore'}
export const NODE_AMOUNT: Record<NodeType, number> = {tree: 100, berry: 125, deer: 120, fish: 225, stone: 350, ore: 400}
/** Gather rates per second of a villager, before techs and folk bonuses */
export const GATHER_RATE: Record<NodeType | 'farm', number> = {tree: 0.67, berry: 0.72, deer: 0.95, fish: 0.66, stone: 0.54, ore: 0.53, farm: 0.6}
export const FARM_FOOD = 300
export const FARM_WORKERS = 2
export const CARRY = 10

export const START_RESOURCES: Record<Res, number> = {food: 200, wood: 250, stone: 150, ore: 50}

/** The team colours (the grammars' Banner material, the units' sashes, the minimap) */
export const TEAM_COLOURS = ['#2f6fd6', '#c9342b', '#e0b524', '#2e9b55', '#8a46c2', '#e07a24', '#20a6b3', '#d04b8f']
export const TEAM_NAMES = ['Azure', 'Crimson', 'Saffron', 'Verdant', 'Violet', 'Amber', 'Teal', 'Rose']

export function costText(c: Cost): string {
    return RESOURCES.filter(r => c[r]).map(r => `${c[r]} ${r}`).join(', ')
}

/** All the numbers a match is played by. A page may hand in its own (sim/world.ts: `Own`); these are the older game's */
export const NUMBERS = {AGES, BUILDINGS, CARRY, FARM_FOOD, FARM_WORKERS, FOLK, GATHER_RATE, MAX_POP, NODE_AMOUNT, START_RESOURCES, TECHS, UNITS}
export type Numbers = typeof NUMBERS
