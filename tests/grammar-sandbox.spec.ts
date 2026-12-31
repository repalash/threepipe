import {expect, test} from '@playwright/test'

// examples/grammar-sandbox in the browser: a flat land with four people who stand there, and nothing else. (`npm run build-examples` first.)

test.describe.configure({timeout: 300_000})

test('grammar-sandbox: a flat land, four people, nothing else', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url}`) })
    page.on('pageerror', e => errors.push(e.message))
    await page.setViewportSize({width: 900, height: 560})
    await page.goto('/examples/grammar-sandbox/index.html')
    await page.waitForFunction(() => (window as any).__sandbox && !document.getElementById('loading'), null, {timeout: 200_000, polling: 500})
    const is = async() => page.evaluate(() => { const {game} = (window as any).__sandbox, s = game.play.state; return {people: s.people.map((p: any) => [p.x, p.z]), else: [game.things.all.length, s.houses.length, s.sources.length]} })
    const first = await is()
    expect(first.people.length).toBe(4)
    expect(first.else).toEqual([0, 0, 0])
    await page.waitForTimeout(4000)
    expect(await is()).toEqual(first)
    expect(errors).toEqual([])
})
