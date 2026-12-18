/**
 * Example towns: fixed grids and seeds run through the solver. Layers are listed from the ground up; in each, rows
 * run along +z and characters along +x (`#` building, `.` empty).
 */

import {gridFromLayers, solveTown, TownGrid, TownSolution} from './solver'

export interface TownPreset {grid: TownGrid, seed: number, description: string}

export const TOWN_GRIDS: Record<string, TownPreset> = {
    /** Houses stepping up a slope: the back rows stand taller, low wings in front are roof terraces reached by stairs. */
    'hillside-cluster': {
        seed: 7,
        description: 'A small hillside cluster: houses climbing towards the back, terraces with stairs, hip and gable roofs.',
        grid: gridFromLayers([
            ['.......', '.##.##.', '.#####.', '.######', '..#####', '...###.', '.......'],
            ['.......', '.......', '.#..##.', '.#####.', '..#####', '...###.', '.......'],
            ['.......', '.......', '.......', '.#..#..', '..###..', '...##..', '.......'],
            ['.......', '.......', '.......', '.......', '...#...', '...#...', '.......'],
        ]),
    },
    /** A row of narrow houses along a quay, each its own height and colour, with a covered passage through the row. */
    'canal-row': {
        seed: 3,
        description: 'A canal row: narrow houses of different heights along the quay (z = 0), a passage through the row, an annex with a roof terrace behind.',
        grid: gridFromLayers([
            ['........', '###.####', '###.####', '.....##.', '........', '........'],
            ['........', '########', '########', '........', '........', '........'],
            ['........', '##.####.', '##.####.', '........', '........', '........'],
            ['........', '.#..#.#.', '.#..#.#.', '........', '........', '........'],
            ['........', '....#...', '....#...', '........', '........', '........'],
        ]),
    },
    /** A tower with a bridge to a neighbouring house over an arched passage, and a terrace wing reached by a stair. */
    'tower-arches': {
        seed: 11,
        description: 'A tower with arches and stairs: a six-storey tower, a bridge on an arcade to a small house, a terrace wing with a stair.',
        grid: gridFromLayers([
            ['......', '..#...', '..#.#.', '.##...', '......', '......'],
            ['......', '..#...', '..###.', '......', '......', '......'],
            ['......', '......', '..###.', '......', '......', '......'],
            ['......', '......', '..#...', '......', '......', '......'],
            ['......', '......', '..#...', '......', '......', '......'],
            ['......', '......', '..#...', '......', '......', '......'],
        ]),
    },
}

export const TOWN_SOLUTIONS: Record<string, TownSolution> = Object.fromEntries(
    Object.entries(TOWN_GRIDS).map(([name, p]) => [name, solveTown(p.grid, p.seed)]))
