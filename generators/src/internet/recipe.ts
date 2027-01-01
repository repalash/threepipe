import {hash32, pieceRandom} from '../lib/grammar/pieces-mesh.js'

// Pairs keep the roof legible against the wall in the field view. The order is part of v1.
const finishes = [
    ['Redwood', '#a64732', '#16746e', '#f1d9ad'],
    ['Marina', '#527b84', '#273f4f', '#e8dabe'],
    ['Ochre', '#ca8139', '#394f49', '#ffefc7'],
    ['Orchard', '#738969', '#76382c', '#f2e3c5'],
    ['Cream', '#e5ceb0', '#367a7b', '#486365'],
    ['Brick', '#91432f', '#455565', '#e6d5ac'],
] as const

// One draw per property. An inserted rule cannot advance a neighbour's stream.
export function recipe(world: number, lot: string, equipment: string) {
    const pick = <T>(id: string, slot: string, values: readonly T[]) =>
        values[Math.floor(pieceRandom(hash32('aoi-v1', world, id, slot))() * values.length)]
    const [name, wall, roof, trim] = pick(lot, 'finish', finishes)
    return {
        version: 1, world, lot, equipment,
        garage: {
            name, wall, roof, trim,
            rise: pick(lot, 'ridge', [0.94, 1.22, 1.5]),
            panels: pick(lot, 'panels', [4, 5, 6, 7]),
            panes: pick(lot, 'panes', [2, 3, 4]),
            seams: pick(lot, 'seams', [8, 10, 12, 14]),
            windowTrim: pick(lot, 'shutters', ['shutters', 'visor', 'plain'] as const),
            roofVent: pick(lot, 'vent', [true, false]),
            mast: pick(lot, 'aerial', [-2.5, -1.8, -1.1, 1.35]),
            vertical: pick(lot, 'siding', [true, false]),
        },
        computer: {
            casing: pick(equipment, 'case', ['#e1cdad', '#c6c2b5', '#eeddb6', '#b6bda5']),
            band: pick(equipment, 'stripe', ['#b74e2c', '#1a7676', '#96502e', '#31465c']),
            phosphor: pick(equipment, 'phosphor', ['#81f5b0', '#ffbe61']),
            vents: pick(equipment, 'vents', [8, 10, 14]),
        },
    }
}
export type Recipe = ReturnType<typeof recipe>
