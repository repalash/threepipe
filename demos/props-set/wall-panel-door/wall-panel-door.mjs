/** wall-panel-door: the building kit's 2 m wall panel, variant door (wall-panel/wall.mjs; kit-set.spec.md 1.1). */
import {buildWall} from '../wall-panel/wall.mjs'
export const meta = {id: 'wall-panel-door', label: 'Wall panel (2 m, door opening)', colors: {}, lods: [0, 1]}
export const build = b => buildWall(b, 'door')
