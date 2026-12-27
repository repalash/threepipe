import type {Game} from '../game.js'
import type {Authored} from './shots.js'
import {KeyartMeadow, meadowMaterials, type Obstacle} from './meadow.js'
import {buildKit, buildWall} from './kit.js'
import {Fields} from './fields.js'
import {berriesAsShrubs, restyleTiles} from './restyle.js'
import {heightAt} from '../sim/map.js'
import {TEAM_COLOURS} from '../sim/defs.js'
import {dyedCloth} from '../view/buildings.js'

// The key art's dressing over the game's own views: what the game cannot afford yet but the target shows (no game
// budget). Each part can be turned off from the page's query (?meadow=0 …) to compare.

export interface Dressing {
    meadow?: KeyartMeadow
    stats: Record<string, number>
}

export async function dress(game: Game, authored: Authored, q: URLSearchParams): Promise<Dressing> {
    const viewer = game.viewer
    const stats: Record<string, number> = {}
    const out: Dressing = {stats}
    const obstacles: Obstacle[] = []
    let replaced = new Set<number>()
    if (q.get('kit') !== '0') {
        const t0 = performance.now()
        const list = [...game.world.buildings.values()].filter(b => b.done && (b.type === 'house' || b.type === 'hall' || b.type === 'market'))
        const farms = q.get('fields') !== '0' ? [...game.world.buildings.values()].filter(b => b.type === 'farm') : []
        const kit = await buildKit(game.world, list, farms)
        if (farms.length) {
            const fields = new Fields(game.world)
            for (const b of farms) fields.add(b)
            fields.finish()
            for (const m of [fields.root]) m.traverse((o: any) => { if (o.material) game.fog.apply(o.material) })
            viewer.scene.addObject(fields.root, {addToRoot: true})
            stats.fields = farms.length
            stats.stalks = fields.stalks
        }
        viewer.scene.addObject(kit.object, {addToRoot: true})
        viewer.scene.addObject(kit.yards, {addToRoot: true})
        obstacles.push(...kit.obstacles)
        // the game's own buildings there give way (and stay away: the view rebuilds only what it sees)
        const sees = game.buildings.sees
        game.buildings.sees = b => !kit.replaced.has(b.id) && sees(b)
        for (const id of kit.replaced) game.buildings.remove(id)
        // the homes' yards are lawns (the game wears every yard to soil): the wear eased inside their lots
        const t = game.terrain.troddenData, W = game.world.map.w + 1
        for (const b of list) if (b.type === 'house') {
            for (let z = b.tz; z <= b.tz + b.h; z++) for (let x = b.tx; x <= b.tx + b.w; x++) t[z * W + x] *= 0.25
        }
        ;(game.terrain.geometry.attributes.trodden as any).needsUpdate = true
        // the wall and its gate: the kit's gate family over the authored line, with a parapet and a batter
        if (q.get('wall') !== '0') {
            const g = authored.gate
            const wallSet = [...game.world.buildings.values()].filter(b => (b.type === 'wall' || b.type === 'gate') &&
                Math.abs((b.x - g.x) * g.out[0] + (b.z - g.z) * g.out[1]) < 2 && Math.abs((b.x - g.x) * g.along[0] + (b.z - g.z) * g.along[1]) < 20)
            const owner = '#' + dyedCloth(TEAM_COLOURS[game.world.players[0].colour] ?? '#ffffff').getHexString()
            const wall = await buildWall({x: g.x, z: g.z, y: heightAt(game.world.map, g.x, g.z), along: g.along}, 19, owner)
            viewer.scene.addObject(wall.object, {addToRoot: true})
            viewer.scene.addObject(wall.extra, {addToRoot: true})
            for (const b of wallSet) { kit.replaced.add(b.id); game.buildings.remove(b.id) }
            const ax = Math.abs(g.along[0]) * 19.5 + Math.abs(g.out[0]) * 1.6, az = Math.abs(g.along[1]) * 19.5 + Math.abs(g.out[1]) * 1.6
            obstacles.push({x0: g.x - ax, x1: g.x + ax, z0: g.z - az, z1: g.z + az, kind: 'wall'})
            stats.wallPieces = wallSet.length
        }
        stats.kitBuildings = kit.replaced.size
        stats.kitMs = Math.round(performance.now() - t0)
        replaced = kit.replaced
    }
    if (q.get('tiles') !== '0') stats.tileMaterials = await restyleTiles(game)
    const mats = meadowMaterials()
    for (const m of Object.values(mats)) game.fog.apply(m)
    if (q.get('shrubs') !== '0') {
        const b = berriesAsShrubs(game, mats)
        viewer.scene.addObject(b.root, {addToRoot: true})
        stats.shrubs = b.shrubs
    }
    if (q.get('meadow') !== '0') {
        const t0 = performance.now()
        // the game's card tufts and flowers give way to the editor's blades
        for (const m of game.meadow.meshes) m.visible = false
        const a = authored
        const meadow = new KeyartMeadow(game.world, mats, {
            areas: [[a.hall.x, a.hall.z, 100], [a.gate.x, a.gate.z, 50], [a.river.x, a.river.z, 60], [a.openHouse.x, a.openHouse.z, 40]],
            trodden: game.terrain.troddenData,
            obstacles,
            skip: replaced,
        })
        meadow.build()
        viewer.scene.addObject(meadow.root, {addToRoot: true})
        out.meadow = meadow
        stats.blades = meadow.blades
        stats.flowers = meadow.flowers
        stats.meadowMs = Math.round(performance.now() - t0)
    }
    return out
}
