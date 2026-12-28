import {GroundState, type Stroke} from '../field/state.js'
import type {Place} from './places.js'

// What a town begins with besides its buildings: the lane past its gate and a way to every door, the square before the hall, the
// stream along its near side; and where it is all in flower. In metres about the town centre's middle, its front to -z (places.ts
// has where the buildings stand).

/** the cottages' plots by the lane: x, z of their middles */
export const COTTAGES: Place[] = [[-24, -4], [24.5, -4.5]]
const LANE = [-62, -20.5, -46, -17.2, -30, -16.4, -12, -16.2, 4, -16.4, 20, -16, 34, -16.8, 48, -19.5, 62, -24]
const STREAM = [-58, -34, -42, -31.5, -26, -29.4, -12, -30.2, 2, -31.6, 16, -30.4, 30, -30.2, 44, -33, 58, -37.5]
/** a road, a square, a stream: what is done to the ground, item by item */
const DONE: [item: string, stroke: Stroke][] = [
    ['stream', {tool: 'stream', wide: 5, at: STREAM}],
    ['paved-lane', {tool: 'road', wide: 3, at: LANE}],
    ['paved-lane', {tool: 'road', wide: 8.5, at: [0, -16.6, 0.4, -16.6]}],
    ['paved-lane', {tool: 'road', wide: 2.8, at: [0, -16, 0, -11.6]}],
    ...COTTAGES.map(([x]): [string, Stroke] => ['cottage-plot', {tool: 'road', wide: 1.7, at: [x, -16, x, -12]}]),
]
/** where flowers grow thick: along the fences, by the lane, on the bank (x, z, how far) */
const GARDENS: [x: number, z: number, r: number][] = [
    [-9, -13.6, 3.4], [9.5, -13.8, 3.6], [-15.4, -10, 3], [15.6, -11, 3], [-31.5, -13.6, 3.4], [-19, -13.8, 2.8], [19.6, -13.9, 2.8], [31.5, -14, 3.6],
    [-6, -19.6, 3.2], [7.5, -20, 3.6], [-20, -20, 4.4], [21, -20.4, 4.8], [-34, -21, 4], [36, -22, 4.4], [-12, -25.6, 3.4], [12.5, -26, 3.8], [28, -26.4, 3.2], [-28, -25.4, 3.2],
    [-14, 6, 3], [15.4, 5, 3], [-9, 14, 3.4], [8, 14.6, 3.4],
]
/** open ground, so that one sees the town over it */
const FRONT: [x: number, z: number, r: number][] = [[-20, -24, 10], [0, -24, 12], [20, -24, 11], [-34, -26, 8], [36, -26, 8], [10, -40, 8], [-6, -42, 8]]
export interface Village {strokes: Stroke[], /** x, z, how far; grass all round, no bare earth, so far from its middle */ gardens: [number, number, number][], calm: [number, number, number][], /** nothing of the land's stands there: on the ways, in the water, and between them and the one who looks */ clear: [number, number, number][]}
/** all of it at each town: turned as the town is */
export function village(towns: Place[], has: (item: string) => boolean): Village {
    const turned = ([x, z, turn = 0]: Place) => { const c = Math.cos(turn), s = Math.sin(turn); return (a: number, b: number): [number, number] => [+(x + c * a + s * b).toFixed(2), +(z - s * a + c * b).toFixed(2)] }
    return {
        strokes: towns.flatMap(t => { const at = turned(t); return DONE.filter(([i]) => has(i)).map(([, s]) => ({...s, at: Array.from({length: s.at.length / 2}, (_, k) => at(s.at[k * 2], s.at[k * 2 + 1])).flat()})) }),
        gardens: towns.flatMap(t => { const at = turned(t); return GARDENS.map(([x, z, r]) => [...at(x, z), r] as [number, number, number]) }),
        calm: towns.map(([x, z]) => [x, z, 44]),
        clear: towns.flatMap(t => { const at = turned(t); return [...DONE.flatMap(([, s]) => GroundState.dabs({...s, wide: 12}).map(([x, z]): [number, number, number] => [...at(x, z), s.wide / 2 + (s.tool === 'stream' ? 4 : 2.6)])), ...FRONT.map(([x, z, r]): [number, number, number] => [...at(x, z), r])] }),
    }
}
