import {describe, expect, it} from 'vitest'
import {readPreset, readProject, writePreset, writeProject} from '../src/cloud/project'
import {fixtures} from '../src/equipment.js'
import {resourceOf, withPath} from '../src/files.js'
import {clip, library, readProject as readFilm, writeProject as writeFilm} from '../src/motion/sequence.js'
import {isProjector} from '../src/profiles.js'
import {addRig, BUILT_IN, listed, recipe, removeRig, rigs, SOURCES_AT} from '../src/recipes.js'
import {cleanName} from '../src/setup.js'

const camera = {angle: 14, elevation: 9, lens: 85, dist: 3.24, zoom: 1, x: 0, y: 0, aspect: '4:5'}
const take = (title: string, more = {}) => ({title, c: {...camera, ...more}, lighting: recipe(2), current: 2, rot: .5, variant: 0})
const state = () => ({size: .14, stage: 'Tabletop', current: take('Current', {goal: 'spin'}), shots: [take('Hero'), take('Detail')], selectedShot: 1, motion: null})
const saved = (s = state()) => JSON.parse(JSON.stringify(writeProject(s, {type: 'sample', id: 'ring'}, 'My ring')))

describe('project file', () => {
    it('reads back what it wrote', () => {
        const s = state()
        s.current.lighting.easyAngle = 60
        const p = readProject(saved(s))
        expect(p).toMatchObject({name: 'My ring', size: .14, stage: 'Tabletop', selectedShot: 1, model: {type: 'sample', id: 'ring'}})
        expect(p.current.c).toMatchObject({goal: 'spin', aspect: '4:5'})
        expect(p.current.lighting.easyAngle).toBe(60)
        expect(p.shots.map(x => x.title)).toEqual(['Hero', 'Detail'])
        expect(p.current.lighting.lamps).toMatchObject(recipe(2).lamps)
    })
    it('reads every built-in rig', () => {
        for (let i = 0; i < BUILT_IN; i++) expect(readPreset(writePreset(rigs[i][0] as string, recipe(i))).lighting).toMatchObject({title: rigs[i][0], bg: rigs[i][1]})
    })
    it('keeps a set and its light, and refuses a source it does not know', () => {
        const s = state()
        s.current.lighting = recipe(SOURCES_AT + 3)
        Object.assign(s.current.lighting.lamps[0], {amount: .2, outside: 'sunset', showSource: false})
        s.current.lighting.scenery = false
        const {lighting} = readProject(saved(s)).current
        expect(lighting.scenery).toBe(false)
        expect(lighting.lamps[0]).toMatchObject({source: 'blinds', pattern: 7, amount: .2, outside: 'sunset', showSource: false})
        const p = saved(s)
        p.current.lighting.lamps[0].source = '__proto__'
        expect(() => readProject(p)).toThrow()
    })
    it('refuses values that are out of range or would run in the page', () => {
        const bad = (change: (p: any) => void) => () => { const p = saved(); change(p); readProject(p) }
        expect(bad(p => { p.current.lighting.lamps[0].ev = 1e9 })).toThrow()
        expect(bad(p => { p.current.lighting.lamps[0].name = '<img src=x onerror=alert(1)>' })).toThrow()
        expect(bad(p => { p.current.lighting.room = 'https://example.com/x.exr' })).toThrow()
        expect(bad(p => { p.current.lighting.bg = 'red;}' })).toThrow()
        expect(bad(p => { p.shots = [] })).toThrow()
        expect(bad(p => { p.format = 'other' })).toThrow(/not a project of/)
        expect(bad(p => { p.version = 2 })).toThrow(/newer/)
        expect(bad(p => { delete p.model })).toThrow(/which model/)
    })
    it('takes a room of the catalog, and names in any language', () => {
        const p = saved()
        p.current.lighting.room = 'catalog:poly-haven/studio_small_08'
        p.shots[0].title = 'Vorderansicht · 正面'
        expect(readProject(p).current.lighting.room).toBe('catalog:poly-haven/studio_small_08')
        expect(readProject(p).shots[0].title).toBe('Vorderansicht · 正面')
        expect(cleanName('  <b>R&D</b> "x"\n ')).toBe('b R D /b x')
    })
})

describe('presets', () => {
    it('adds a rig once per key, under a free name, and takes it out of the lists', () => {
        const {lighting} = writePreset('Sunbeam', recipe(4))
        const i = addRig(lighting, {key: 'drive:a', from: 'mine'})
        expect([i >= BUILT_IN, rigs[i][0], addRig(lighting, {key: 'drive:a', from: 'mine'})]).toEqual([true, 'Sunbeam (2)', i])
        expect(recipe(i)).toMatchObject({title: 'Sunbeam (2)', bg: recipe(4).bg})
        removeRig(i)
        expect(listed(i)).toBe(false)
    })
    it('a film names its presets: their numbers change', () => {
        const api = {id: 'ring', title: 'Solitaire', choices: [], moves: [['push', 'Push in', 'Camera']]}
        const shot = {take: take('Hero'), move: 'push', seconds: 3, rig: 7, finish: -1, easing: 0, join: 0, amount: 1, exposure: 0, light: 0, title: '', line: '',
            position: 'Auto', ink: '#fff4df', keys: [0, 1].map(() => ({x: 0, y: 0, zoom: 1, yaw: 0, tilt: 0}))}
        const film = JSON.parse(JSON.stringify(writeFilm({version: 1, subject: 'ring', model: 'Solitaire', format: '16:9', clips: [shot, {...shot, rig: -1}]})))
        expect(film.clips.map((c: any) => c.rig)).toEqual(['Blue hour', -1])
        expect(readFilm(film, api).clips.map((c: any) => c.rig)).toEqual([7, -1])
        film.clips[0].rig = 'A preset that is gone'
        expect(readFilm(film, api).clips[0].rig).toBe(-1)
    })
})

describe('files of a glTF', () => {
    const file = (path: string) => withPath(new Blob([path]), path)
    it('finds a texture by its path, never another of the same name', () => {
        const main = file('lamp/lamp.gltf'), files = [main, file('lamp/a/color.png'), file('lamp/b/color.png')]
        expect(resourceOf(files, 'b/color.png', main)).toBe(files[2])
        expect(resourceOf(files, './a/color.png', main)).toBe(files[1])
        expect(() => resourceOf(files, 'c/color.png', main)).toThrow(/Two files/)
    })
    it('finds files picked one by one by their name', () => {
        const main = file('lamp.gltf'), files = [main, file('wood grain.png')]
        expect(resourceOf(files, 'textures/wood%20grain.png', main)).toBe(files[1])
        expect(() => resourceOf(files, 'metal.png', main)).toThrow('Missing file: metal.png')
    })
})

it('a film brings the light of a preset that is not in the list any more', () => {
    const api = {id: 'ring', title: 'Solitaire', choices: [], moves: library}
    const i = addRig({...recipe(3), title: 'Of the catalog', bg: '#123456'}, {key: 'catalog:x', from: 'catalog'})
    const file = JSON.parse(JSON.stringify(writeFilm({version: 1, format: '1:1', subject: 'ring', model: 'Solitaire', clips: [clip(take('Hero'), 'push', 3, i)]})))
    // here it is in the list; on the next visit it is not, or another preset has its name
    expect(readFilm(file, api).clips[0].rig).toBe(i)
    file.clips[0].rig = 'Not here'
    const at = readFilm(file, api).clips[0].rig
    expect([recipe(at).bg, listed(at)]).toEqual(['#123456', false])
    expect(readFilm(file, api).clips[0].rig).toBe(at)
})

it('a light with a cut-out pattern is drawn as a projector, a round spot as a Fresnel', () => {
    const lamp = (name: string) => fixtures.find(([label]: any) => label === name)![1]
    expect([lamp('Window pattern'), lamp('Spot'), lamp('Softbox')].map(isProjector)).toEqual([true, false, false])
})

it('two presets with one long name are both readable from a file', () => {
    const title = 'Soft morning light for bottles and jars on the marble table!'
    expect(title).toHaveLength(60)
    const [first, second] = ['a', 'b'].map(key => addRig({...recipe(3), title}, {key: 'drive:' + key, from: 'mine'}))
    expect(rigs[first][0]).toBe(title)
    expect(rigs[second][0]).not.toBe(title)
    expect(readPreset(writePreset(rigs[second][0] as string, recipe(second))).title).toBe(rigs[second][0])
    expect((rigs[second][0] as string).length).toBeLessThanOrEqual(60)
})
