// How each thing is told: a few steps, each a plain sentence and a stage of its making (replay.ts): the rules whose
// boxes are shown whole, the rest cut down to its pieces, and what is left out until the end. The words are the
// story's; every box in it is the grammar's own.

export interface Step {
    say: string
    /** the rule it is about: its text is shown to who asks for it */
    rule: string
    whole: string[]
    without?: string[]
}

const AROUND = ['Grove', 'Fallen', 'Litter']

/** by the ruins' Plan */
export const RUINS: Record<number, Step[]> = {
    1: [
        {say: 'Start with an empty plot.', rule: 'Lot', whole: ['Lot']},
        {say: 'Cut a strip off each side, and raise it: four walls. One has a gap to walk in.', rule: 'Hall', whole: ['WallBay', 'Paving'], without: [...AROUND, 'Room', 'Threshold']},
        {say: 'Put up two more walls for a small room, and leave the rest as floor.', rule: 'Inside', whole: ['WallBay', 'Paving'], without: AROUND},
        {say: 'Cut every wall into rows, and every row into stones. The dice say how high each stretch still stands.', rule: 'Row', whole: ['Paving'], without: AROUND},
        {say: 'Cut the floor into slabs. The dice take a few away.', rule: 'PathSlab', whole: [], without: AROUND},
    ],
    2: [
        {say: 'Start with an empty plot.', rule: 'Lot', whole: ['Lot']},
        {say: 'Cut a strip off the back for a wall, a strip for a path, and a square for a pool.', rule: 'Cloister', whole: ['Arcade', 'Path', 'Pool'], without: AROUND},
        {say: 'Cut the wall into bays, one every 3 metres, each with a pillar on both sides.', rule: 'ArchBay', whole: ['Pier', 'Beams', 'Path', 'Pool'], without: [...AROUND, 'Opening']},
        {say: 'Between the pillars, lay small stones one by one, each turned a little more than the last: an arch.', rule: 'Bend', whole: ['Pier', 'Beams', 'Path', 'Pool'], without: AROUND},
        {say: 'Do the same lying flat, all the way round: the pool.', rule: 'Turn', whole: ['Pier', 'Beams', 'Path'], without: AROUND},
        {say: 'Cut what is left into stones.', rule: 'Pier', whole: [], without: AROUND},
    ],
    3: [
        {say: 'Start with an empty plot.', rule: 'Lot', whole: ['Lot']},
        {say: 'Stack four blocks, each smaller than the one below.', rule: 'Tier', whole: ['Tier'], without: [...AROUND, 'StairLot', 'GateLot']},
        {say: 'Lay stairs up the front: eight steps, each higher than the last.', rule: 'Stair', whole: ['Tier'], without: [...AROUND, 'GateLot']},
        {say: 'Set a gate on top: two legs and a beam.', rule: 'GateLot', whole: ['Tier', 'Pier'], without: AROUND},
        {say: 'Cut it all into stones.', rule: 'TierPlan', whole: [], without: AROUND},
    ],
    4: [
        {say: 'Start with an empty plot.', rule: 'Lot', whole: ['Lot']},
        {say: 'Raise a floor of two steps on it.', rule: 'Platform', whole: ['Base'], without: [...AROUND, 'Colonnade']},
        {say: 'Stand a column every 2 metres round the edge.', rule: 'ColumnBay', whole: ['Base', 'Column'], without: [...AROUND, 'Altar', 'Beams']},
        {say: 'Lay beams over the back row, and an altar in the middle.', rule: 'BackRow', whole: ['Base', 'Column'], without: AROUND},
        {say: 'Cut the columns and the floor into stones. The dice decide which columns are broken.', rule: 'Drums', whole: [], without: AROUND},
    ],
    5: [
        {say: 'Start with an empty plot.', rule: 'Lot', whole: ['Lot']},
        {say: 'Lay stones one by one, each turned a little more than the last: a ring.', rule: 'SeatTurn', whole: [], without: [...AROUND, 'Stage']},
        {say: 'Put a stone in the middle to stand on.', rule: 'Stage', whole: [], without: AROUND},
    ],
}

const YARD = ['LeftYard', 'RightYard', 'FrontYard', 'BackYard']

export const COTTAGE: Step[] = [
    {say: 'Start with an empty plot.', rule: 'Lot', whole: ['Lot']},
    {say: 'Put a fence round the edge, and mark the middle for a house.', rule: 'Middle', whole: ['FenceRun', 'House'], without: [...YARD, 'GrassSlab']},
    {say: 'Raise the house: a stone base, a block for the walls, a roof on top.', rule: 'House', whole: ['FenceRun', 'PlinthMass', 'Storey'], without: [...YARD, 'GrassSlab', 'RidgeLine', 'Steps']},
    {say: 'Cut each wall into bays between posts. The dice choose: a window, a closed shutter, or plain wall.', rule: 'Bay', whole: ['FenceRun'], without: YARD},
    {say: 'Fill the yard the same way: a path to the door, grass, a well, a tree.', rule: 'Grounds', whole: ['Tree', 'Shrub'], without: ['Tufts']},
]
