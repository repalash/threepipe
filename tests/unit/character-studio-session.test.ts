import {beforeEach, expect, it, vi} from 'vitest'
import type {Character} from '../../apps/character-studio/src/person'

const cloud = vi.hoisted(() => ({auth: {signedIn: true, email: 'a@x.test'}, saveCharacter: vi.fn(), ChangedElsewhere: class extends Error {}}))
vi.mock('../../apps/character-studio/src/cloud', () => cloud)
vi.mock('../../apps/character-studio/src/ui/ask', () => ({ask: async() => true}))
const {Session} = await import('../../apps/character-studio/src/session')

const person = (name: string): Character => ({format: 'threepipe-character', version: 1, revision: 1, name, recipe: {seed: 1}})
// a studio whose picture takes as long as the test wants
const slow = () => {
    let ready!: () => void
    const wait = new Promise<void>(done => { ready = done })
    return {ready, studio: {sideNow: () => 0, still: async() => { await wait; throw new Error('no picture here') }} as any}
}
beforeEach(() => {
    cloud.auth.signedIn = true
    cloud.saveCharacter.mockReset().mockImplementation(async(c: Character, _: unknown, saved?: {item: string}) => ({item: saved?.item ?? 'new-' + c.name, stamp: 's' + c.revision}))
})

it('a save that is running keeps to its own character when another one is opened', async() => {
    const session = new Session({character: person('Anna'), saved: {item: 'anna', stamp: 's0'}}, () => { /* told */ }), {ready, studio} = slow()
    const saving = session.save(studio)
    await session.open(person('Ben'), {item: 'ben', stamp: 'b0'})
    ready()
    await saving
    expect(cloud.saveCharacter).toHaveBeenCalledTimes(1)
    expect(cloud.saveCharacter.mock.calls[0]).toMatchObject([{name: 'Anna', revision: 2}, null, {item: 'anna'}])
    // and Ben is still where Ben was
    expect(session.saved).toEqual({item: 'ben', stamp: 'b0'})
})

it('two saves go one after the other, to the same item', async() => {
    const session = new Session({character: person('Anna')}, () => { /* told */ }), {ready, studio} = slow(), both = [session.save(studio), session.save(studio)]
    ready()
    await Promise.all(both)
    expect(cloud.saveCharacter.mock.calls.map(c => c[2]?.item)).toEqual([undefined, 'new-Anna'])
})

it('is saved as a copy when it was changed elsewhere, and forgets an item that was deleted', async() => {
    const session = new Session({character: person('Anna'), saved: {item: 'anna', stamp: 's0'}}, () => { /* told */ }), {ready, studio} = slow()
    ready()
    cloud.saveCharacter.mockRejectedValueOnce(new cloud.ChangedElsewhere('changed.'))
    await session.save(studio)
    expect(session.desk.character.name).toBe('Anna (copy)')
    expect(session.saved!.item).toBe('new-Anna (copy)')
    session.deleted('someone else')
    expect(session.saved).toBeDefined()
    session.deleted('new-Anna (copy)')
    expect(session.saved).toBeUndefined()
})
