/**
 * Gablecrown's icons: every building, unit and resource has its own, no two drawings alike, and every icon the HUD's
 * actions name is drawn (none falls back to the question mark).
 */
import {describe, expect, test, vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
vi.mock('../../../examples/grammar-rts/sim/defs.js', () => import('../../../examples/grammar-rts/sim/defs.ts'))
vi.mock('../../../examples/grammar-rts/ui/icons.js', () => import('../../../examples/grammar-rts/ui/icons.ts'))
import {BUILDINGS, RESOURCES, UNITS} from '../../../examples/grammar-rts/sim/defs.js'
import {ICONS} from '../../../examples/grammar-rts/ui/icons.js'

describe('the icons', () => {
    test('each building, unit and resource its own drawing', () => {
        for (const k of [...Object.keys(BUILDINGS), ...Object.keys(UNITS), ...RESOURCES]) expect(ICONS[k], k).toBeTruthy()
    })
    test('no two alike', () => {
        const seen = new Map<string, string>()
        for (const [k, v] of Object.entries(ICONS)) {
            expect(seen.get(v), `${k} draws as ${seen.get(v)}`).toBeUndefined()
            seen.set(v, k)
        }
    })
    test('every icon the HUD names is drawn', () => {
        const src = readFileSync(join(import.meta.dirname, '../../../examples/grammar-rts/ui/hud.ts'), 'utf8')
        const named = new Set([...src.matchAll(/icon: '(\w+)'/g), ...src.matchAll(/icon\('(\w+)'\)/g)].map(m => m[1]))
        expect(named.size).toBeGreaterThan(15)
        for (const k of named) expect(ICONS[k], k).toBeTruthy()
    })
})
