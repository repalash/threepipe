import {expect, test} from '@playwright/test'

// examples/grammar-sandbox in the browser: a flat land with four people. One is picked and told something; the agent loop runs with the page's two
// tables, and the one who was picked walks where they say. (`npm run build-examples` first; the libraries come from jsDelivr.)

test.describe.configure({timeout: 300_000})

test('grammar-sandbox: click one, type, and the agent loop looks up and moves', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url}`) })
    page.on('pageerror', e => errors.push(e.message))
    await page.setViewportSize({width: 1000, height: 640})
    await page.goto('/examples/grammar-sandbox/index.html')
    await page.waitForFunction(() => (window as any).__sandbox && !document.getElementById('loading'), null, {timeout: 200_000, polling: 500})
    const people = async() => page.evaluate(() => { const {game} = (window as any).__sandbox, s = game.play.state; return {at: s.people.map((p: any) => [p.id, Math.round(p.x), Math.round(p.z)]), else: [game.things.all.length, s.houses.length, s.sources.length]} })
    const first = await people()
    expect(first.at.length).toBe(4)
    expect(first.else).toEqual([0, 0, 0])
    // the code that is shown is the code that runs
    await expect(page.locator('.p-panel pre')).toContainText('new ToolLoopAgent({')

    const input = page.locator('.p-say input'), id = first.at[0][0]
    await page.evaluate(() => { (window as any).__sandbox.viewer.renderManager.renderScale = 0.35 })
    await expect(input).toBeDisabled()
    await page.evaluate(i => (window as any).__sandbox.sandbox.pick(i), id)
    await expect(input).toBeEnabled()
    // what is written into the tables counts: the middle is elsewhere, and so the second prompt and its response are other ones
    const box = (name: string, k: number) => page.getByLabel(name).nth(k), other = async(name: string, k: number, from: string, to: string) => { const t = await box(name, k).inputValue(); expect(t).toContain(from); await box(name, k).fill(t.replace(from, to)) }
    await box('table value', 0).fill('{"x": -8, "z": -4}')
    await other('responses name', 1, '{"middle":{"x":0,"z":0}}', '{"middle":{"x":-8,"z":-4}}')
    await other('responses value', 1, '{"x": 0, "z": 0}', '{"x": -8, "z": -4}')
    await input.fill('go to the middle')
    await page.keyboard.press('Enter')
    const rows = page.locator('.p-log > :not(.p-text-in)')
    await expect(rows).toHaveText([
        'yougo to the middle', 'Round 1', /lookup/, 'actionlookup({"query":"middle"})', 'result{"middle":{"x":-8,"z":-4}}',
        'Round 2', /move/, 'actionmove({"x":-8,"z":-4})', 'resultarrived at x -8, z -4', 'Round 3', /not in table 2/, 'endno more actions',
    ], {timeout: 90_000})
    // the text that went in is the prompt of the table, letter by letter
    expect(await page.locator('.p-text-in span').nth(1).textContent()).toBe(await box('responses name', 1).inputValue())
    const last = await people(), of = (all: number[][]) => all.find(p => p[0] === id)!.slice(1)
    expect(Math.hypot(of(last.at)[0] + 8, of(last.at)[1] + 4)).toBeLessThan(2)
    // the switch to the real model: here is no graphics card for it, so it says so and goes back to the table
    await page.getByRole('button', {name: 'Model', exact: true}).click()
    await expect(page.locator('.p-error')).toContainText('no WebGPU', {timeout: 30_000})
    await expect(page.getByRole('button', {name: 'Table', exact: true})).toHaveAttribute('aria-pressed', 'true')
    // the others stand where they were
    expect(last.at.filter((p: number[]) => p[0] !== id)).toEqual(first.at.filter((p: number[]) => p[0] !== id))
    expect(errors).toEqual([])
})
