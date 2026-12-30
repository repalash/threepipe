import type {How} from './motion.js'

// How each thing is told: small steps, each one plain sentence, one change and one kind of movement. A step is a stage
// of the making (replay.ts): the rules whose boxes are shown whole, the rest cut down to its pieces, and what is left
// out until later. The words are the story's; every box in it is the grammar's own.

export interface Step {
    say: string
    /** the rule it is about: its text is shown to who asks for it */
    rule: string
    whole: string[]
    without?: string[]
    /** how what is new comes */
    how: How
    /** in which order: from the ground up, round the middle, or from the left to the right (default) */
    order?: 'up' | 'round'
    /** rules whose boxes are only their spot on the ground yet */
    flat?: string[]
    /** nothing is broken yet: the grammar's Decay is 0 up to here */
    young?: boolean
}

/** what lies and grows about the ruins: it comes last */
export const AROUND = ['Grove', 'Fallen', 'Litter']
const G = ['Grove', 'Fallen'], PLOT: Step = {say: 'Start with an empty plot.', rule: 'Lot', whole: ['Lot'], how: 'raise', young: true}
const YEARS = {say: 'Let a few hundred years pass. The dice decide what breaks.', rule: 'Lot', how: 'go' as How}

/** by the ruins' Plan */
export const RUINS: Record<number, Step[]> = {
    1: [
        PLOT,
        {say: 'Cut off a strip for trees and an edge all round. The middle is for the hall.', rule: 'Lot', whole: [...G, 'Ruin'], how: 'cut', young: true},
        {say: 'Mark a strip along each side of it, with a gap to walk in.', rule: 'Hall', whole: [...G, 'WallBay'], without: ['Inside', 'Threshold'], how: 'raise', flat: ['WallBay'], order: 'round', young: true},
        {say: 'Raise the strips: four walls.', rule: 'WallX', whole: [...G, 'WallBay'], without: ['Inside', 'Threshold'], how: 'raise', order: 'round', young: true},
        {say: 'Put up two more for a small room.', rule: 'Inside', whole: [...G, 'WallBay'], without: ['Litter', 'Paving', 'Threshold'], how: 'raise', young: true},
        {say: 'Fill the rest with a floor.', rule: 'Paving', whole: [...G, 'WallBay', 'Paving'], without: ['Litter'], how: 'raise', young: true},
        {say: 'Cut every wall into rows.', rule: 'WallBay', whole: [...G, 'Row', 'Paving'], without: ['Litter'], how: 'cut', order: 'up', young: true},
        {say: 'Cut every row into stones, the joints never over each other.', rule: 'Row', whole: [...G, 'Paving'], without: ['Litter'], how: 'cut', young: true},
        {say: 'Cut the floor into slabs.', rule: 'PaveRow', whole: G, without: ['Litter'], how: 'cut', young: true},
        {...YEARS, rule: 'Row', whole: G, without: ['Litter']},
    ],
    2: [
        PLOT,
        {say: 'Cut off a strip for trees and an edge all round.', rule: 'Lot', whole: [...G, 'Ruin'], how: 'cut', young: true},
        {say: 'Cut the middle: a strip for a wall, one for a path, a square for a pool.', rule: 'Cloister', whole: [...G, 'Arcade', 'Path', 'Pool'], without: ['Litter'], how: 'cut', young: true},
        {say: 'Raise a pair of pillars every 3 metres.', rule: 'ArchBay', whole: [...G, 'Pier', 'Path', 'Pool'], without: ['Litter', 'Opening', 'Beams'], how: 'raise', young: true},
        {say: 'Between them lay small stones, each turned a little more than the last: an arch.', rule: 'Bend', whole: [...G, 'Pier', 'Path', 'Pool'], without: ['Litter', 'Beams', 'Spandrel'], how: 'lay', young: true},
        {say: 'Fill the corners, and lay beams on top.', rule: 'Beams', whole: [...G, 'Pier', 'Path', 'Pool'], without: ['Litter'], how: 'drop', order: 'up', young: true},
        {say: 'Lay stones the same way, flat on the ground and all the way round: the pool.', rule: 'Turn', whole: [...G, 'Pier', 'Path'], without: ['Litter'], how: 'lay', young: true},
        {say: 'Cut the pillars into stones.', rule: 'Pier', whole: [...G, 'Path'], without: ['Litter'], how: 'cut', order: 'up', young: true},
        {say: 'Cut the path into slabs.', rule: 'Path', whole: G, without: ['Litter'], how: 'cut', young: true},
        {...YEARS, rule: 'Beam', whole: G, without: ['Litter']},
    ],
    3: [
        PLOT,
        {say: 'Cut off a strip for trees and an edge all round.', rule: 'Lot', whole: [...G, 'Ruin'], how: 'cut', young: true},
        {say: 'Stack four blocks, each smaller than the one below.', rule: 'Tier', whole: [...G, 'Tier'], without: ['Litter', 'StairLot', 'GateLot'], how: 'drop', order: 'up', young: true},
        {say: 'Mark eight steps up the front.', rule: 'StairLot', whole: [...G, 'Tier'], without: ['Litter', 'GateLot'], how: 'raise', flat: ['Step'], young: true},
        {say: 'Raise them, each higher than the last.', rule: 'Stair', whole: [...G, 'Tier'], without: ['Litter', 'GateLot'], how: 'raise', young: true},
        {say: 'Raise two legs for a gate.', rule: 'GateLegs', whole: [...G, 'Tier', 'Pier'], without: ['Litter', 'GateTop', 'GateCrown'], how: 'raise', young: true},
        {say: 'Lay a beam over them.', rule: 'GateTop', whole: [...G, 'Tier', 'Pier'], without: ['Litter'], how: 'drop', order: 'up', young: true},
        {say: 'Cut the legs and the blocks into stones.', rule: 'TierPlan', whole: G, without: ['Litter'], how: 'cut', order: 'up', young: true},
        {...YEARS, rule: 'Chipped', whole: G, without: ['Litter']},
    ],
    4: [
        PLOT,
        {say: 'Cut off a strip for trees and an edge all round. The middle is for the temple.', rule: 'Lot', whole: [...G, 'Ruin'], how: 'cut', young: true},
        {say: 'Raise a floor of two steps in the middle.', rule: 'Platform', whole: [...G, 'Base'], without: ['Litter', 'Colonnade'], how: 'raise', order: 'up', young: true},
        {say: 'Mark a spot every 2 metres round its edge.', rule: 'ColumnBay', whole: [...G, 'Base', 'Column'], without: ['Litter', 'Altar', 'Beams'], how: 'raise', flat: ['Column'], order: 'round', young: true},
        {say: 'Raise a column on every spot.', rule: 'ColumnBay', whole: [...G, 'Base', 'Column'], without: ['Litter', 'Altar', 'Beams'], how: 'raise', order: 'round', young: true},
        {say: 'Lay beams across the back row.', rule: 'BackRow', whole: [...G, 'Base', 'Column'], without: ['Litter', 'Altar'], how: 'drop', order: 'up', young: true},
        {say: 'Set an altar in the middle.', rule: 'AltarStone', whole: [...G, 'Base', 'Column'], without: ['Litter'], how: 'drop', order: 'up', young: true},
        {say: 'Cut every column into round stones.', rule: 'Drums', whole: [...G, 'Base'], without: ['Litter'], how: 'cut', order: 'up', young: true},
        {say: 'Cut the floor into slabs.', rule: 'TierPlan', whole: G, without: ['Litter'], how: 'cut', young: true},
        {...YEARS, rule: 'ColumnBay', whole: G, without: ['Litter']},
    ],
    5: [
        PLOT,
        {say: 'Cut off a strip for trees and an edge all round.', rule: 'Lot', whole: [...G, 'Ruin'], how: 'cut', young: true},
        {say: 'Lay one stone. Then the next one, turned a little. And again, until it is a ring.', rule: 'SeatTurn', whole: G, without: ['Litter', 'Stage'], how: 'lay', young: true},
        {say: 'Put a stone in the middle to stand on.', rule: 'Stage', whole: G, without: ['Litter'], how: 'drop', young: true},
        {...YEARS, rule: 'Seat', whole: G, without: ['Litter']},
    ],
}

const YARD = ['LeftYard', 'RightYard', 'FrontYard', 'BackYard'], LOW = [...YARD, 'GrassSlab']

export const COTTAGE: Step[] = [
    {say: 'Start with an empty plot.', rule: 'Lot', whole: ['Lot'], how: 'raise'},
    {say: 'Put a fence round the edge, open at the front.', rule: 'FrontFace', whole: ['FenceRun'], without: [...LOW, 'House'], how: 'raise', order: 'round'},
    {say: 'Mark the middle for a house.', rule: 'Middle', whole: ['FenceRun', 'House'], without: LOW, how: 'raise'},
    {say: 'Raise a stone base.', rule: 'PlinthMass', whole: ['FenceRun', 'PlinthMass'], without: [...LOW, 'Storey', 'RoofBase', 'Steps'], how: 'raise'},
    {say: 'Raise the walls on it, as one block.', rule: 'House', whole: ['FenceRun', 'PlinthMass', 'Storey'], without: [...LOW, 'RoofBase', 'Steps'], how: 'raise'},
    {say: 'Put a roof on top.', rule: 'RoofDeck', whole: ['FenceRun', 'PlinthMass', 'Storey'], without: [...LOW, 'RidgeLine', 'Steps'], how: 'drop', order: 'up'},
    {say: 'A ridge along the roof, and a chimney.', rule: 'RidgeLine', whole: ['FenceRun', 'PlinthMass', 'Storey'], without: [...LOW, 'Steps'], how: 'drop', order: 'up'},
    {say: 'Cut each wall into bays between posts. The dice choose what is in a bay: a window, a shutter, or plain wall.', rule: 'Bay', whole: ['FenceRun', 'PlinthMass'], without: [...LOW, 'Steps'], how: 'cut'},
    {say: 'Steps up to the door.', rule: 'Steps', whole: ['FenceRun'], without: LOW, how: 'raise', order: 'up'},
    {say: 'Cut up the yard: a path to the door, grass, and a well.', rule: 'Grounds', whole: ['Tree', 'Shrub'], without: ['Tufts'], how: 'raise'},
]
