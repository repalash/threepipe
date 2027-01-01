/** The one list of what we make (scripts/asset-families.mjs): what stands where, claims, and what a submission needs */
import {describe, expect, test} from 'vitest'
// @ts-expect-error a script without types
import {add, asWritten, claim, familiesOf, find, groupsOf, link, pending, publishNewest, release, setProject, stand, taken} from '../../scripts/asset-families.mjs'
// @ts-expect-error a script without types
import {check} from '../../scripts/asset-inventory.mjs'

const doc = () => ({
    format: 'threepipe-asset-inventory/1', revision: 1, genres: [], styles: [],
    library: [{id: 'plants', name: 'Plants', children: [{id: 'trees', name: 'Trees', children: [
        {id: 'oak', name: 'Oak', variants: ['english'], models: ['oak_a', 'oak_b']}, {id: 'elm', name: 'Elm'}, {id: 'ash', name: 'Ash'}, {id: 'yew', name: 'Yew', models: ['yew_a']},
    ]}]}],
    projects: [{id: 'city', name: 'City', items: {'street-elm': 'elm', 'park-ash': 'ash'}, made: ['street-elm']}],
})
const models = [{name: 'oak_a', status: 'ok'}, {name: 'oak_b', status: 'pending'}, {name: 'yew_a', status: 'pending', label: 'Churchyard tree'}]
const by = {by: 'Ann', where: 'PR 1', date: '2027-01-01'}
const row = (r = {}) => ({name: 'elm_a', label: 'Elm', family: 'elm', license: 'MIT', url: 'https://files.threepipe.org/a/0123456789abcdef/elm.glb', thumb_url: 'https://files.threepipe.org/p/samples/threepipe/elm_a/thumb-512.webp', tags: '[]', metadata: '{}', ...r})

describe('asset families', () => {
    test('where a family stands is worked out from the catalog, the projects and the claims', () => {
        const d = doc()
        const at = () => Object.fromEntries(stand(d, models).map((s: any) => [s.id, s.state]))
        expect(at()).toEqual({oak: 'catalog', elm: 'making', ash: 'wanted', yew: 'review'})
        claim(d, 'ash', by)
        expect(at().ash).toBe('making')
    })
    test('find: by name, plural, kind, model and project item', () => {
        const ids = (...w: string[]) => find(stand(doc(), models), w).map((s: any) => s.id)
        expect(ids('oaks')).toEqual(['oak'])
        expect(ids('english', 'oak')).toEqual(['oak'])
        expect(ids('churchyard')).toEqual(['yew'])
        expect(ids('street-elm')).toEqual(['elm'])
        expect(ids('garage')).toEqual([])
    })
    test('one family has one maker', () => {
        const d = doc()
        claim(d, 'elm', by)
        claim(d, 'elm', {...by, where: 'PR 2'})
        expect(() => claim(d, 'elm', {...by, by: 'Ben'})).toThrow('elm is claimed by Ann since 2027-01-01 (PR 2)')
        expect(() => claim(d, 'palm', by)).toThrow('no family "palm"')
        expect(() => release(d, 'elm', 'Ben')).toThrow('elm is claimed by Ann')
        expect(() => release(d, 'ash', 'Ben')).toThrow('nobody has claimed ash')
        claim(d, 'yew', by)
        release(d, 'yew', 'Ann')
        expect(familiesOf(d).get('yew').node.claim).toBeUndefined()
        link(d, [{name: 'elm_a', family: 'elm'}], 'Ben')
        expect(familiesOf(d).get('elm').node.claim.by).toBe('Ann')
        link(d, [{name: 'elm_a', family: 'elm'}], 'Ann')
        expect(familiesOf(d).get('elm').node).toEqual({id: 'elm', name: 'Elm', models: ['elm_a']})
    })
    test('a model is in one family, also after it moves', () => {
        const d = doc()
        link(d, [{name: 'oak_b', family: 'elm'}], 'Ann')
        expect(familiesOf(d).get('oak').node.models).toEqual(['oak_a'])
        expect(check(d).errors).toEqual([])
        familiesOf(d).get('oak').node.models.push('oak_b')
        expect(check(d).errors.join()).toContain('model oak_b is in')
    })
    test('the groups, each with the one around it', () => {
        expect(groupsOf(doc())).toEqual([{id: 'plants', name: 'Plants', in: undefined}, {id: 'trees', name: 'Trees', in: 'plants'}])
        expect(familiesOf(doc()).get('oak').in).toBe('trees')
    })
    test('a family is added once', () => {
        const d = doc()
        add(d, {id: 'palm', under: 'trees', name: 'Palm'})
        expect(familiesOf(d).get('palm').path).toEqual(['Plants', 'Trees'])
        expect(() => add(d, {id: 'oak-tree', under: 'trees', name: 'oak'})).toThrow('there is oak (Oak) already')
        expect(() => add(d, {id: 'lamp', under: 'lights', name: 'Lamp'})).toThrow('no group "lights"')
    })
    test('a submission waits for review, and needs a family', async() => {
        const families = familiesOf(doc())
        const {assets, problems} = await pending([row()], families)
        expect(problems).toEqual([])
        expect(assets[0]).toMatchObject({name: 'elm_a', source: 'threepipe', kind: 'model', status: 'pending'})
        expect(assets[0].family).toBeUndefined()
        const bad = async(r: any) => (await pending([r], families)).problems.join()
        expect(await bad(row({family: undefined}))).toContain('no family')
        expect(await bad(row({family: 'palm'}))).toContain('no family "palm"')
        expect(await bad(row({kind: 'image', url: 'https://files.threepipe.org/p/elm.png'}))).toContain('is image: only models')
        expect(await bad(row({thumb_url: undefined}))).toContain('no picture')
        const claimed = doc()
        claim(claimed, 'elm', by)
        expect((await pending([row()], familiesOf(claimed), 'Ben')).problems.join()).toContain('elm is claimed by Ann (PR 1)')
        expect((await pending([row()], familiesOf(claimed), 'Ann')).problems).toEqual([])
        familiesOf(claimed).get('elm').node.models = ['elm_a']
        expect((await pending([row()], familiesOf(claimed), 'Ben')).problems).toEqual([])
        expect(await bad(row({source: 'kenney'}))).toContain('only our own models')
        expect(await bad(row({url: 'elm.glb'}))).toContain('elm_a:')
        expect((await pending([row(), row()], families)).problems.join()).toContain('twice')
    })
    test('the page of the slower of two writers does not stay', async() => {
        let live = {revision: 2}, page: any
        // while this one writes the page of revision 2, another writes the list and the page of 3
        await publishNewest(async() => live, async(d: any) => { if (d.revision === 2) live = {revision: 3}; page = d })
        expect(page.revision).toBe(3)
    })
    test('a submission takes no name that is in use, of whatever kind', () => {
        expect(taken(undefined)).toBe('')
        expect(taken({kind: 'model', status: 'pending'})).toBe('')
        for (const a of [{kind: 'model', status: 'ok'}, {kind: 'model', status: 'hidden'}, {kind: 'image', status: 'ok'}, {kind: 'image', status: 'pending'}]) expect(taken(a)).toContain('has this name already')
    })
    test('a list sent again takes the place of the last one, and keeps its pictures', () => {
        const d: any = doc()
        d.projects[0].picture = 'https://files.threepipe.org/p/city/{item}.jpg'
        setProject(d, {id: 'city', name: 'City', items: {'park-ash': 'ash'}})
        expect(d.projects).toEqual([{id: 'city', name: 'City', items: {'park-ash': 'ash'}, picture: 'https://files.threepipe.org/p/city/{item}.jpg'}])
    })
    test('approving keeps what the catalog has, and sends none of what it works out', () => {
        const a = asWritten({key: 'threepipe/elm_a', name: 'elm_a', kind: 'model', files: [{url: 'x'}], parts: [], rank: 1, links: {}, files_main: [], created: 'x'})
        expect(a.files).toEqual([{url: 'x'}])
        for (const k of ['key', 'links', 'files_main', 'created', 'rank']) expect(a).not.toHaveProperty(k)
    })
})
