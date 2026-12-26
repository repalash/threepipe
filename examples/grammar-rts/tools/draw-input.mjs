// Drawing with the placement tool through real mouse input (for the tutorial and smoke runs): select a Folk, the
// build page and the item's key, then a drag over the ground in world coordinates projected to the screen.

/** A free square of n × n tiles in the player's territory near the hall where a field may go (and the camera over it) */
export async function fieldSpot(page, n = 7) {
    return page.evaluate(k => {
        const w = __game.world, h = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
        for (let r = 6; r < 22; r++) for (const [dx, dz] of [[r, -3], [-r - k, -3], [-3, r], [-3, -r - k], [r, r], [-r - k, -r - k], [r, -r - k], [-r - k, r]]) {
            const x = h.tx + dx, z = h.tz + dz, cells = []
            for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) cells.push((z + j) * w.map.w + x + i)
            if (w.checkLot(0, 'farm', cells).ok) return [x, z]
        }
        return null
    }, n)
}

/** A place (world metres) where an L-shaped wall of 6 tiles one way and 5 the other may go whole */
export async function wallSpot(page) {
    return page.evaluate(() => {
        const w = __game.world, h = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')
        for (let r = 4; r < 20; r++) for (const [dx, dz] of [[r, -8], [-r - 7, -8], [-8, r], [-8, -r - 6], [r, r], [-r - 7, -r - 6]]) {
            const x = h.tx + dx, z = h.tz + dz, path = []
            for (let i = 0; i <= 6; i++) path.push([x + i, z])
            for (let j = 1; j <= 5; j++) path.push([x + 6, z + j])
            const c = w.checkWall(0, path)
            if (c.ok && c.tiles === path.length) return [x * 2 + 1, z * 2 + 1]
        }
        return null
    })
}

const frames = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
const screen = (page, x, z) => page.evaluate(([a, b]) => __game.screenOf(a, __game.heightAt(a, b), b), [x, z])

/** A Folk clicked (the camera to it first), the build page (B) and the item's key */
export async function startDrawing(page, key, type) {
    const id = await page.evaluate(() => { const v = [...__game.world.units.values()].find(u => u.owner === 0 && u.type === 'folk' && u.inside === undefined); __game.camera(v.x, v.z, 40); return v.id })
    await frames(page)
    const p = await page.evaluate(i => __game.screenOf(i), id)
    await page.mouse.click(p[0], p[1])
    await page.waitForFunction(() => __game.input.selection.size > 0, null, {timeout: 30000})
    await page.keyboard.press('Escape')
    await page.evaluate(i => __game.input.select([i]), id)
    await page.waitForTimeout(200)
    await page.keyboard.press('b')
    await page.waitForTimeout(250)
    await page.keyboard.press(key)
    await page.waitForFunction(t => __game.input.placing?.type === t, type, {timeout: 30000})
}

/** A drag through world points (each move in steps) */
export async function drag(page, pts, steps = 8) {
    let p = await screen(page, pts[0][0], pts[0][1])
    await page.mouse.move(p[0], p[1])
    await page.mouse.down()
    for (const [x, z] of pts.slice(1)) { p = await screen(page, x, z); await page.mouse.move(p[0], p[1], {steps}) }
    const drawn = await page.evaluate(() => ({ok: __game.input.drawing?.check?.ok, tiles: __game.input.drawing?.check?.tiles, reason: __game.input.drawing?.check?.reason}))
    await page.mouse.up()
    return drawn
}

/** A field painted over the n × n tiles at (x, z): back and forth, rows every 2.2 m */
export async function drawField(page, [x0, z0], n = 7) {
    await startDrawing(page, 'f', 'farm')
    await page.evaluate(([x, z, k]) => __game.camera((x + k / 2) * 2, (z + k / 2) * 2, 40), [x0, z0, n])
    await frames(page)
    const pts = [[(x0 + 1) * 2, (z0 + 1) * 2]]
    for (let k = 0; (z0 + 1) * 2 + k * 2.2 <= (z0 + n - 1) * 2; k++) for (const x of k % 2 ? [(x0 + n - 1) * 2, (x0 + 1) * 2] : [(x0 + 1) * 2, (x0 + n - 1) * 2]) pts.push([x, (z0 + 1) * 2 + k * 2.2])
    return drag(page, pts)
}

/** A wall along an L stroke from (x, z): 12 m one way, then 10 m the other, wobbling a little */
export async function drawWall(page, [x, z]) {
    await startDrawing(page, 'w', 'wall')
    await page.evaluate(([a, b]) => __game.camera(a + 6, b + 4, 40), [x, z])
    await frames(page)
    return drag(page, [[x, z], [x + 6, z + 0.2], [x + 12, z - 0.2], [x + 12.2, z + 5], [x + 12, z + 10]], 10)
}
