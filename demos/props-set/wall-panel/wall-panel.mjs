/** wall-panel: the building kit's 2 m wall panel, variant plain (wall-panel/wall.mjs; kit-set.spec.md 1.1). */
import {buildWall} from '../wall-panel/wall.mjs'
export const meta = {id: 'wall-panel', label: 'Wall panel (2 m)', colors: {}, lods: [0, 1]}
export const build = b => buildWall(b, 'plain')
