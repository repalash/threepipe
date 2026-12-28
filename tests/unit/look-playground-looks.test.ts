import {describe, expect, it} from 'vitest'
import {GAMES, type Thing} from '../../examples/look-playground/games/index'
import {BASE, EVEN, LAYER_IDS, LAYERS, PALETTES, PRESETS, sheet} from '../../examples/look-playground/looks'
import {FILLS, MODELS, ROLES} from '../../examples/look-playground/models'
import {buildModel, LEAVES} from '../../examples/look-playground/shapes'

describe('look playground looks', () => {
    it('every preset and the plain look choose an option there is, in every layer', () => {
        for (const {id, look} of [...PRESETS, {id: 'base', look: BASE}]) for (const l of LAYER_IDS) expect(LAYERS[l].options.map(o => o.id), `${id}: ${l}`).toContain(look[l])
        expect(new Set(PRESETS.map(p => p.id)).size).toBe(PRESETS.length)
        // no two are the same look
        expect(new Set(PRESETS.map(p => JSON.stringify(p.look))).size).toBe(PRESETS.length)
    })
    it('every option of every layer has an id of its own, a code, a name and a note', () => {
        for (const l of LAYER_IDS) {
            const {options} = LAYERS[l]
            expect(new Set(options.map(o => o.id)).size, l).toBe(options.length)
            for (const o of options) expect(o.id && o.code && o.name && o.note, `${l} ${o.id}`).toBeTruthy()
        }
    })
    it('every palette has a colour for every role', () => {
        for (const p of PALETTES) for (const c of [...ROLES.map(r => p.colours[r]), p.ink, p.paper, ...p.sky ?? []]) expect(c, p.id).toMatch(/^#[0-9a-f]{6}$/)
    })
    it('every set fills every slot with models there are, and every game asks only for models there are', () => {
        for (const [set, slots] of Object.entries(FILLS)) for (const [slot, list] of Object.entries(slots)) for (const m of list) expect(MODELS[m], `${set} ${slot} ${m}`).toBeDefined()
        for (const G of GAMES) {
            const g = new G(), things: Thing[] = []
            g.reset(1)
            for (let i = 0; i < 1200; i++) { g.step(1 / 60, g.bot()); if (i % 60 === 0) g.things(things) }
            for (const m of new Set(things.map(t => t.m))) expect(m[0] === '@' ? FILLS.garden[m.slice(1) as 'tall'] : MODELS[m], `${g.id} ${m}`).toBeDefined()
        }
    })
    it('every model can be cut in every shape, with no broken point and all of its joints', () => {
        for (const s of LAYERS.shape.options) for (const [name, model] of Object.entries(MODELS)) {
            const made = buildModel(name, model, s.id, s)
            const crowned = made.has(LEAVES)
            expect(crowned, name).toBe(!!s.leaves && !!model.leafy)
            if (!crowned) expect([...made.keys()].sort(), name).toEqual([...new Set(model.parts.map(p => p.j ?? ''))].sort())
            for (const g of made.values()) {
                expect(g.getAttribute('position').count, `${s.id} ${name}`).toBeGreaterThan(0)
                for (const a of ['position', 'normal', 'aIn', 'aHalf']) expect((g.getAttribute(a).array as Float32Array).every(Number.isFinite), `${s.id} ${name} ${a}`).toBe(true)
                // (dozens of each may stand in one picture)
                expect(g.getAttribute('position').count / 3, `${s.id} ${name}: triangles`).toBeLessThan(26000)
            }
        }
    }, 60000)
    it('a look written down names every layer and can be read back', () => {
        const p = PRESETS[0], text = sheet(p.look, {...EVEN, glow: 1.5}, p)
        for (const l of LAYER_IDS) expect(text).toContain(LAYERS[l].name + ':')
        expect(JSON.parse(text.match(/Settings:\s+(.*)/)![1])).toEqual(p.look)
        expect(text).toContain('glow ×1.5')
    })
})
