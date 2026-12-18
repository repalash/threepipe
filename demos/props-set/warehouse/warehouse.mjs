/** warehouse: a dock-high steel warehouse, 100 x 150 ft, 28 ft eave, six 9 x 10 ft dock doors (farm-set.spec.md 1.9; farm/warehouse.mjs). */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildWarehouse, L, W, EAVE, DOCK, BAY} from '../farm/warehouse.mjs'

export const meta = {id: 'warehouse', label: 'Warehouse (steel, dock-high, 100 x 150 ft)', colors: {'steel-paint': '#c8ccc9'}, originPart: 'base',
    poses: [{label: 'dock doors open', params: {open: 1}}]}

export function build(b) {
    const g = buildWarehouse(b)
    if (!b.params.open) {
        b.landmark('dock height 48 in: the floor over the truck court', 'base', 'max', 'y', DOCK)
        b.landmark('dock doors 9 x 10 ft: the leaf', 'dock-0/section-0', 'size', 'x', 9 * FT)
        b.landmark('one door a 25 ft bay: the second door\'s centre', 'dock-1/section-0', 'centre', 'x', -L / 2 + 1.5 * BAY)
        b.landmark('bumpers 4 1/2 in out from the dock face', b.lod === 0 ? 'bumpers' : 'bumper-0-0', 'max', 'z', W / 2 + 4.5 * IN)
        b.landmark('the 100 ft span: the wall\'s inner line', 'base', 'size', 'z', W)
        b.landmark('roof 1:12: the ridge cap over the eave', 'ridge-cap', 'min', 'y', DOCK + EAVE + (W / 2 - 0.3) / 12 + 1.25 * IN + 1 * MM + 2 * MM, 2 * MM)
    }
    b.budget([60000, 26000, 4000][b.lod])
    return b
}
