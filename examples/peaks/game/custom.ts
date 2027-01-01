import {CARS, VehicleConfig} from '../physics/config.js'
import {RULES} from '../track/rules.js'
import type {StageRules} from '../track/surface.js'
import type {TrackCharacter} from '../track/procedural.js'
import type {FeatureKind} from '../track/profile.js'

/** The features the editor places (in order) or weighs (random mix). */
export const EDIT_FEATURES = ['flat', 'hill', 'climb', 'descent', 'bumps', 'jump', 'chasm'] as const
export type EditFeature = typeof EDIT_FEATURES[number]

/**
 * A stage and a car made in the editor (ui/editor.ts): the look of a biome, a seed, the stage's physics, the track's
 * shape (slopes, heights, roughness, the feature mix or a placed sequence) and a car of the garage with its main
 * values tuned. It fits in a URL (#custom=...), and the browser keeps a few saved ones.
 */
export interface CustomDef {
    v: 1
    name: string
    biome: string
    seed: number
    rules: {gravity: number, friction: number, restitution: number, drag: number}
    track: {slope: number, amp: number, rough: number, bridges: number, weights: Record<EditFeature, number>, sequence: EditFeature[]}
    car: string
    tune: {torque: number, topSpeed: number, grip: number, suspension: number, damping: number, air: number, mass: number, wheels: number}
}

/** A starting point: a biome's own rules and an even mix, the car's own values (multipliers of 1). */
export function defaultDef(biome = 'countryside', car = 'jeep', character: TrackCharacter = {}): CustomDef {
    const r = RULES[biome] ?? {label: ''}
    const w = character.weights ?? {}
    return {
        v: 1, name: 'My track', biome, seed: 1 + Math.floor(Math.random() * 9999),
        rules: {gravity: r.gravity ?? 9.8, friction: r.friction ?? 0.9, restitution: r.restitution ?? 0, drag: r.drag ?? 0},
        track: {slope: character.slope ?? 1, amp: character.amp ?? 1, rough: character.rough ?? 1, bridges: character.bridges ?? 0.4,
            weights: Object.fromEntries(EDIT_FEATURES.map(k => [k, (w as any)[k] ?? 1])) as Record<EditFeature, number>, sequence: []},
        car, tune: {torque: 1, topSpeed: 1, grip: 1, suspension: 1, damping: 1, air: 1, mass: 1, wheels: 1},
    }
}

/** The stage's rules for the physics (the biome's surface patches are kept). */
export function customRules(d: CustomDef): StageRules {
    const base = RULES[d.biome]
    return {label: 'Custom rules', patches: base?.patches, gravity: d.rules.gravity, friction: d.rules.friction, restitution: d.rules.restitution, drag: d.rules.drag || undefined}
}

/** The track's character (weights are multipliers of the distance-based defaults; a sequence overrides them). */
export function customCharacter(d: CustomDef): TrackCharacter {
    return {slope: d.track.slope, amp: d.track.amp, rough: d.track.rough, bridges: d.track.bridges, weights: {...d.track.weights},
        sequence: d.track.sequence.length ? d.track.sequence.slice() as FeatureKind[] : undefined}
}

/** The car's config with the tuned values (a copy: the garage's cars stay as they are). */
export function customCar(d: CustomDef): VehicleConfig {
    const base = CARS[d.car] ?? CARS.jeep, t = d.tune
    const c: VehicleConfig = JSON.parse(JSON.stringify(base))
    c.name = base.name + ' (tuned)'
    c.engine.torque *= t.torque
    c.engine.power *= t.torque
    c.engine.topSpeed *= t.topSpeed
    c.chassisMass *= t.mass
    c.suspension.frequency *= t.suspension
    c.suspension.damping = Math.min(1, c.suspension.damping * t.damping)
    c.lean.spin *= t.air
    c.lean.accel *= t.air
    for (const w of c.wheels) {
        w.friction *= t.grip
        // bigger wheels hang lower (the hub stays where it was relative to the top of the tyre)
        w.anchor[1] -= w.radius * (t.wheels - 1)
        w.radius *= t.wheels
        w.mass *= t.wheels * t.wheels
    }
    return c
}

/** A short stable key of a definition (best distances and the world's cache use it). */
export function defKey(d: CustomDef) {
    const s = JSON.stringify({...d, name: ''})
    let h = 2166136261
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
    return (h >>> 0).toString(36)
}

export function encodeDef(d: CustomDef) {
    const bytes = new TextEncoder().encode(JSON.stringify(d))
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** A definition from a URL value, checked and completed from the defaults (null when it does not parse). */
export function decodeDef(s: string): CustomDef | null {
    try {
        const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
        const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))))
        if (d?.v !== 1) return null
        const base = defaultDef(String(d.biome ?? 'countryside'), String(d.car ?? 'jeep'))
        const num = (v: any, def: number, lo: number, hi: number) => Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : def
        const out: CustomDef = {...base, name: String(d.name ?? base.name).slice(0, 40), seed: Math.floor(num(d.seed, base.seed, 1, 1e9))}
        for (const k of Object.keys(base.rules) as (keyof CustomDef['rules'])[]) out.rules[k] = num(d.rules?.[k], base.rules[k], 0, 30)
        for (const k of ['slope', 'amp', 'rough', 'bridges'] as const) out.track[k] = num(d.track?.[k], base.track[k], 0, 3)
        for (const k of EDIT_FEATURES) out.track.weights[k] = num(d.track?.weights?.[k], 1, 0, 10)
        out.track.sequence = (Array.isArray(d.track?.sequence) ? d.track.sequence : []).filter((k: any) => (EDIT_FEATURES as readonly string[]).includes(k)).slice(0, 40)
        for (const k of Object.keys(base.tune) as (keyof CustomDef['tune'])[]) out.tune[k] = num(d.tune?.[k], 1, 0.2, 3)
        if (!CARS[out.car]) out.car = 'jeep'
        return out
    } catch {
        return null
    }
}

const SAVES = 'peaks.custom'

/** The definitions saved in this browser, newest first. */
export function savedDefs(): CustomDef[] {
    try {
        const list = JSON.parse(localStorage.getItem(SAVES) ?? '[]')
        return Array.isArray(list) ? list.map((s: string) => decodeDef(s)).filter(Boolean) as CustomDef[] : []
    } catch {
        return []
    }
}

/** Saves a definition (replacing one of the same name), keeping the 12 newest. */
export function saveDef(d: CustomDef) {
    const list = savedDefs().filter(x => x.name !== d.name)
    list.unshift(d)
    try { localStorage.setItem(SAVES, JSON.stringify(list.slice(0, 12).map(encodeDef))) } catch { /* storage blocked */ }
}

export function deleteDef(name: string) {
    try { localStorage.setItem(SAVES, JSON.stringify(savedDefs().filter(x => x.name !== name).map(encodeDef))) } catch { /* storage blocked */ }
}
