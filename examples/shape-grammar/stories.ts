import type {Pick} from './blocks.js'

// How each thing is told: small steps, one plain sentence each, in the order a builder would go. A step says what is done,
// and to which blocks; build.ts works out how that moves. The words are the story's, every block in it is the grammar's.

export interface Step {
    say: string
    /** the rule it is about: its text is shown to who asks for it */
    rule: string
    /** draws the lines round some rules' ground with lime on the grass */
    line?: string[]
    /** draws a spot for each block of some rules, with chalk on what is there */
    spot?: string[]
    /** lowers blocks onto their places: from the left to the right (default), round the middle, along to the front, or one after the other as the rules lay them */
    set?: Pick[]
    order?: 'round' | 'front' | 'chain'
    /** they are pushed home from outside, as a panel into a frame */
    fit?: boolean
    /** saws the blocks of some rules into their pieces */
    cut?: string[]
    /** what is not dry: water is let in */
    pour?: Pick[]
    /** time passes, and what the dice say breaks; up to here nothing is broken */
    years?: boolean
    /** each block is worked into its real piece */
    carve?: boolean
    /** what grows, and what is put about it, last of all */
    grow?: boolean
    /** the engines are lit, and what these rules made goes up */
    fly?: string[]
}

/** what grows or is put there last */
export const LATE = ['Tree', 'Shrub', 'Jar', 'Tuft']
const PLOT: Step = {say: 'Start with an empty plot.', rule: 'Lot', line: ['Lot']}, PAD: Step = {...PLOT, rule: 'Start', line: ['Start']}
const AREAS = (what: string): Step => ({say: `Mark it out: a strip for trees at the back, an edge all round, and the middle for ${what}.`, rule: 'Lot', line: ['Grove', 'Ruin']})
const YEARS = (rule: string): Step => ({say: 'Let a few hundred years pass. The dice decide what breaks.', rule, years: true})
const CARVE: Step = {say: '', rule: '', carve: true}, GROW: Step = {say: 'Trees come up, and somebody leaves a jar or two.', rule: 'Grove', grow: true}
const NOT = ['Litter', 'Grove', 'Fallen']

/** by the ruins' Plan */
export const RUINS: Record<number, Step[]> = {
    1: [PLOT, AREAS('a hall'),
        {say: 'Mark a strip along each side of it, with a gap to walk in.', rule: 'Hall', spot: ['WallBay']},
        {say: 'Set a long block on every mark: the walls.', rule: 'WallX', set: [{rule: 'WallBay', whole: true, not: ['Inside']}], order: 'round'},
        {say: 'Two more for a small room.', rule: 'Inside', set: [{rule: 'WallBay', whole: true, not: ['HallFront']}]},
        {say: 'Lay a floor, slab by slab.', rule: 'PaveRow', set: [{mesh: ['Slab'], not: NOT}]},
        {say: 'Saw every wall into rows, and every row into stones, their joints never over each other.', rule: 'Row', cut: ['WallBay']},
        YEARS('Row'), CARVE, GROW],
    2: [PLOT, AREAS('an arcade and a pool'),
        {say: 'Lay a path, slab by slab.', rule: 'Path', set: [{rule: 'Path', not: NOT}]},
        {say: 'Stand two pillars every 3 metres.', rule: 'ArchBay', set: [{rule: 'Pier', whole: true}]},
        {say: 'Lay an arch between them: stone after stone from both sides, the last one in the middle holds them all.', rule: 'Bend', set: [{mesh: ['Wedge']}], order: 'chain'},
        {say: 'Fill the corners, and lay the beams.', rule: 'Beams', set: [{rule: 'Spandrel'}, {rule: 'Beams'}]},
        {say: 'Lay stones in a ring for the pool, each turned a little more than the last.', rule: 'Turn', set: [{rule: 'PoolRim'}], order: 'chain'},
        {say: 'Let the water in.', rule: 'PoolWater', pour: [{mesh: ['Water']}]},
        {say: 'Saw the pillars into stones.', rule: 'Pier', cut: ['Pier']},
        YEARS('Beam'), CARVE, GROW],
    3: [PLOT, AREAS('a shrine'),
        {say: 'Set down four blocks, each smaller than the one below.', rule: 'Tier', set: [{rule: 'Tier', whole: true}]},
        {say: 'Eight steps up the front.', rule: 'Stair', set: [{mesh: ['Step']}], order: 'front'},
        {say: 'Two legs for a gate, a beam over them, a stone on top.', rule: 'GateLot', set: [{rule: 'Pier', whole: true}, {rule: 'GateTop'}, {rule: 'GateCrown'}]},
        {say: 'Saw the blocks and the legs into stones.', rule: 'TierPlan', cut: ['Tier', 'Pier']},
        YEARS('Chipped'), CARVE, GROW],
    4: [PLOT, AREAS('a temple'),
        {say: 'Lay the floor: a big slab, and a smaller one on it.', rule: 'Platform', set: [{rule: 'Base', whole: true}]},
        {say: 'Mark a spot every 2 metres round its edge.', rule: 'ColumnBay', spot: ['Column']},
        {say: 'Stand a column on every spot: a foot, a shaft, a cap.', rule: 'Column', set: [{rule: 'Foot'}, {rule: 'Shaft', whole: true}, {rule: 'Cap'}], order: 'round'},
        {say: 'Lay the beams across the back row.', rule: 'BackRow', set: [{rule: 'Beams'}]},
        {say: 'Set an altar in the middle: two feet and a slab.', rule: 'AltarStone', set: [{rule: 'AltarStone'}]},
        {say: 'Saw every shaft into round stones.', rule: 'Drums', cut: ['Shaft']},
        {say: 'Saw the floor into slabs.', rule: 'TierPlan', cut: ['Base']},
        YEARS('Column'), CARVE, GROW],
    5: [PLOT, AREAS('a theatre'),
        {say: 'Lay one stone. Then the next one, turned a little. And again, until it is a ring; and rings on rings.', rule: 'SeatTurn', set: [{rule: 'RingWall'}], order: 'chain'},
        {say: 'A stone in the middle to stand on.', rule: 'Stage', set: [{rule: 'Stage'}]},
        YEARS('Seat'), CARVE, GROW],
}

export const COTTAGE: Step[] = [PLOT,
    {say: 'Put a fence round it, open at the front.', rule: 'FrontFace', set: [{mesh: ['Fence']}], order: 'round'},
    {say: 'Mark out the house in the middle.', rule: 'Middle', line: ['House']},
    {say: 'Lay a stone foot, and two steps to the door.', rule: 'PlinthMass', set: [{rule: 'PlinthMass'}], order: 'round'},
    {say: 'Stand a frame of timber on it: beams below, posts, beams on top.', rule: 'Tiers', set: [{rule: 'Storey', mesh: ['Timber']}], order: 'round'},
    {say: 'Close the gaps with panels.', rule: 'BayBody', set: [{rule: 'Storey', mesh: ['Infill']}], order: 'round', fit: true},
    {say: 'The dice say what goes in each: a window, a shutter, a brace. The door is in the middle.', rule: 'BayFront', set: [{rule: 'Storey', mesh: ['BraceLeft', 'BraceRight', 'Trim', 'Glass', 'WinFrame', 'Shutter', 'Door']}], order: 'round', fit: true},
    {say: 'Stand a gable on each end.', rule: 'Gable', set: [{rule: 'Gable'}]},
    {say: 'Lay the thatch, one side and the other.', rule: 'RoofDeck', set: [{mesh: ['Thatch']}]},
    {say: 'A roll along the ridge, and a chimney.', rule: 'RidgeRun', set: [{rule: 'RidgeLine'}]},
    {say: 'Lay out the yard: turf, a path to the door, a well, logs and barrels.', rule: 'Grounds', set: [{rule: 'Grounds', not: ['House', 'ShrubLayer', 'TreeLayer', 'Tufts'], mesh: undefined}, {rule: 'FrontFence', mesh: ['Ground']}, {rule: 'BackFence', mesh: ['Ground']}, {rule: 'SideFence', mesh: ['Ground']}]},
    CARVE, {say: 'And the garden grows.', rule: 'Tufts', grow: true},
]

export const ROCKET: Step[] = [PAD,
    {say: 'Lay the pad: thick slabs, side by side.', rule: 'PadRow', set: [{rule: 'Ground'}], order: 'round'},
    {say: 'Four arms, to hold it until it goes.', rule: 'ClampAt', set: [{mesh: ['Disc'], rule: 'Scorch'}, {rule: 'ClampRing'}], order: 'round'},
    {say: 'Four engines in a square, and the ring that holds them.', rule: 'EngineRow', set: [{rule: 'Engines'}, {rule: 'Body', mesh: ['Tube'], not: ['Lower', 'Between', 'Upper', 'Cabin', 'Trim', 'Nose']}]},
    {say: 'Stack the tanks, ring on ring, as many as it takes.', rule: 'Ring', set: [{rule: 'Lower'}, {rule: 'Between'}, {rule: 'Upper', not: ['Lower', 'BoosterRing']}]},
    {say: 'A cabin with a window, and a nose on top.', rule: 'Cabin', set: [{rule: 'Cabin'}, {rule: 'Trim', not: ['Between', 'BoosterRing']}, {rule: 'Nose', not: ['BoosterRing']}]},
    {say: 'Make one booster. The next is the same rule again, turned on by a part of the circle.', rule: 'Booster', set: [{rule: 'BoosterRing'}]},
    {say: 'The fins go round it the same way. A duct for the cables runs up the front.', rule: 'Fin', set: [{rule: 'FinRing'}, {rule: 'Duct'}]},
    {say: 'A tower beside it: one level, repeated up to the cabin, and a crane on top.', rule: 'TowerUp', set: [{rule: 'TowerLevel', whole: true}, {rule: 'Crane'}]},
    {say: 'An arm to the door. A fuel tank with its pipe, and lamps for the night.', rule: 'ArmAt', set: [{rule: 'ArmAt'}, {rule: 'Fuel'}]},
    CARVE, {say: 'And up it goes.', rule: 'Core', fly: ['Core', 'BoosterRing', 'FinRing', 'Duct']},
]
/** each thing's story, for its numbers */
export const storyOf = (name: string, params: Record<string, number>): Step[] => name === 'ruins' ? RUINS[Math.round(params.Plan)] : name === 'rocket' ? ROCKET : COTTAGE
