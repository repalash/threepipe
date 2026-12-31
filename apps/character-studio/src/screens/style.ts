import {HAIR_COLORS, type FaceRecipe} from '@threepipe/plugin-character-creator'
import {IRIS_COLORS} from '@threepipe/plugin-human'
import {type LookName, type Shot, SHOTS} from '../stage'
import {type Control, h, ruler, segments, swatches, toggle} from '../ui/controls'
import type {App, Screen} from '../main'
import {trio} from './trio'

const HAIR = {black: '#0e0c0b', darkBrown: '#2a1a12', brown: '#4d2f1d', lightBrown: '#8a623f', auburn: '#6e2a17', ginger: '#b4561f', blond: '#d3ab6d', platinum: '#e9dcc0'} satisfies Record<keyof typeof HAIR_COLORS, string>
const iris = (o: {color: string, ring: string}) => `radial-gradient(circle, #050403 0 26%, ${o.ring} 30%, ${o.color} 52%, ${o.color} 74%, #15100d 88% 100%)`
/** Haircuts from the settings of the recipe */
const CUTS: Record<string, FaceRecipe['hair']> = {
    'Buzz cut': {amount: 1, length: 4, sides: 3, coils: 0, curls: 0.1, comb: 'none', volume: 0.4},
    'Crop of coils': {amount: 2, length: 27, sides: 21, coils: 6.5, curls: 0, comb: 'back', volume: 0.5},
    'Soft coils': {amount: 2.4, length: 95, sides: 80, coils: 9, curls: 0, comb: 'none', volume: 0.7},
    'Side part': {amount: 1, length: 55, sides: 24, coils: 0, curls: 0.12, comb: 'left', volume: 0.6},
    'Swept back': {amount: 1, length: 48, sides: 20, coils: 0, curls: 0.2, comb: 'back', volume: 0.45},
    'Long, parted': {amount: 1, length: 260, sides: 260, coils: 0, curls: 0.05, comb: 'parted', volume: 0.35},
    'Long waves': {amount: 1, length: 230, sides: 230, coils: 0, curls: 0.5, comb: 'left', volume: 0.65},
}
const pick = (o: any, ...path: string[]) => path.reduce((v, k) => v?.[k], o)

interface Part {shot: Shot, look: LookName, right?: number, controls: (app: App) => Control[]}
const PARTS: Record<string, Part> = {
    Iris: {shot: SHOTS.Eye, look: 'Golden', controls: ({desk}) => [
        swatches(Object.entries(IRIS_COLORS).map(([value, o]) => ({value, name: value, paint: iris(o)})), () => desk.recipe.eyes?.color as string ?? 'brown', v => desk.change({eyes: {color: v as any}}), 'iris'),
        ruler({label: 'Pupil', min: 0.9, max: 4, step: 0.1, get: () => desk.recipe.eyes?.pupil ?? 1.7, set: (v, q) => desk.change({eyes: {pupil: v}}, q), show: v => (2 * v).toFixed(1) + ' mm'}),
        ruler({label: 'Eyes open', min: 0.4, max: 1.5, get: () => desk.recipe.eyes?.open ?? 1, set: (v, q) => desk.change({eyes: {open: v}}, q), show: v => Math.round(100 * v) + '%'}),
        ruler({label: 'Lashes', min: 0, max: 3, get: () => pick(desk.recipe, 'eyes', 'lashes', 'amount') ?? 1, set: (v, q) => desk.change({eyes: {lashes: {amount: v}}}, q), show: v => Math.round(100 * v) + '%'}),
    ]},
    Hair: {shot: SHOTS.Hair, look: 'Beauty', controls: ({desk}) => [
        options(Object.keys(CUTS), () => Object.entries(CUTS).find(([, c]) => Object.entries(c!).every(([k, v]) => pick(desk.recipe, 'hair', k) === v))?.[0], n => desk.change({hair: structuredClone(CUTS[n])})),
        swatches(Object.entries(HAIR).map(([value, paint]) => ({value, name: value, paint})), () => desk.recipe.hair?.color as string ?? 'brown', v => desk.change({hair: {color: v as any}}), 'hair'),
        ruler({label: 'Length', min: 2, max: 300, step: 1, get: () => desk.recipe.hair?.length ?? 12, set: (v, q) => desk.change({hair: {length: v, sides: Math.round(v * ((desk.recipe.hair?.sides ?? 12) / (desk.recipe.hair?.length || 12)))}}, q), show: v => Math.round(v) + ' mm'}),
        ruler({label: 'White hair', min: 0, max: 1, get: () => desk.recipe.hair?.grey ?? 0, set: (v, q) => desk.change({hair: {grey: v}}, q), show: v => Math.round(100 * v) + '%'}),
        ruler({label: 'Beard', min: 0, max: 1, get: () => desk.recipe.beard?.amount ?? 0, set: (v, q) => desk.change({beard: {amount: v}}, q), show: v => Math.round(100 * v) + '%'}),
    ]},
    Skin: {shot: SHOTS.Face, look: 'Window', controls: ({desk}) => [
        ruler({label: 'Tone', min: -0.4, max: 1.8, get: () => desk.recipe.skin?.melanin ?? 0, set: (v, q) => desk.change({skin: {melanin: v}}, q)}),
        ruler({label: 'Redness', min: 0, max: 1, get: () => desk.recipe.skin?.blood ?? 0.2, set: (v, q) => desk.change({skin: {blood: v}}, q)}),
        ruler({label: 'Freckles', min: 0, max: 1, get: () => desk.recipe.skin?.freckles ?? 0, set: (v, q) => desk.change({skin: {freckles: v}}, q)}),
        ruler({label: 'Lips', min: 0, max: 1, get: () => desk.recipe.skin?.lips ?? 0.2, set: (v, q) => desk.change({skin: {lips: v}}, q)}),
        ruler({label: 'Shine', min: 0.2, max: 2, get: () => desk.recipe.skin?.shine ?? 1, set: (v, q) => desk.change({skin: {shine: v}}, q)}),
    ]},
    Top: {shot: {...SHOTS.Bust, at: [0, -0.085, 0.02]}, look: 'Night', controls: ({desk}) => [
        segments(['crew', 'funnel'] as const, () => desk.recipe.top?.style ?? 'crew', v => desk.change({top: {style: v}}), 'Neck'),
        segments(['cotton', 'leather'] as const, () => desk.recipe.top?.material ?? 'cotton', v => desk.change({top: {material: v}}), 'Material'),
        swatches([['#0b0b0c', 'Black'], ['#6d1418', 'Oxblood'], ['#3a2219', 'Brown'], ['#c9bba4', 'Sand'], ['#2f3a2c', 'Olive'], ['#1d2a3c', 'Navy']].map(([value, name]) => ({value, name, paint: value})), () => desk.recipe.top?.color ?? '#101014', v => desk.change({top: {color: v}}), 'cloth'),
    ]},
    'Ear cuff': {shot: SHOTS.Ear, look: 'Golden', controls: ({desk}) => [
        segments(['none', 'left', 'right', 'both'] as const, () => desk.recipe.jewelry?.cuff ?? 'none', v => desk.change({jewelry: {cuff: v}}), 'Ear'),
        swatches([['silver', '#dcdad5'], ['gold', '#e8b45c'], ['rose', '#dfa58c'], ['black', '#2a2a2c']].map(([value, c]) => ({value, name: value, paint: `radial-gradient(circle at 35% 30%, #fff8, transparent 45%), ${c}`})), () => desk.recipe.jewelry?.metal ?? 'silver', v => desk.change({jewelry: {metal: v}}), 'metal'),
    ]},
    Brows: {shot: SHOTS.Eye, look: 'Beauty', controls: ({desk}) => [
        ruler({label: 'Amount', min: 0, max: 2.5, get: () => desk.recipe.brows?.amount ?? 1, set: (v, q) => desk.change({brows: {amount: v}}, q), show: v => Math.round(100 * v) + '%'}),
        ruler({label: 'Width', min: 0.5, max: 1.8, get: () => desk.recipe.brows?.width ?? 1, set: (v, q) => desk.change({brows: {width: v}}, q), show: v => Math.round(100 * v) + '%'}),
        toggle('Same colour as the hair', () => !desk.recipe.brows?.color, v => {
            const brows = {...desk.recipe.brows}
            if (v) delete brows.color
            else brows.color = 'black'
            desk.become({...desk.recipe, brows})
        }),
    ]},
}
function options(names: string[], get: () => string | undefined, set: (n: string) => void): Control {
    const buttons = names.map(n => h('button', {type: 'button', onclick: () => {
            set(n)
            refresh()
        }}, n)), refresh = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(names[i] === get())))
    refresh()
    return {element: h('.options', {}, ...buttons), refresh}
}
let part = 'Hair'

export function styleScreen(app: App): Screen {
    const {studio} = app, title = h('h1'), compare = h('button.quiet', {type: 'button', onclick: () => {
            comparing = trio(app, CUTS, () => {
                comparing = undefined
                if (!left) draw()
            })
        }}, 'Compare three'), body = h('.controls'), tabs = h('.parts', {role: 'tablist'})
    let controls: Control[] = [], comparing: {close(): void} | undefined, left = false
    const draw = () => {
        const p = PARTS[part]
        title.textContent = part
        compare.hidden = part !== 'Hair'
        tabs.replaceChildren(...Object.keys(PARTS).map(n => h('button', {type: 'button', role: 'tab', 'aria-selected': String(n === part), onclick: () => {
            part = n
            draw()
        }}, n)))
        controls = p.controls(app)
        body.replaceChildren(...controls.map(c => c.element))
        studio.light(p.look, 0)
        studio.shoot(p.shot, innerWidth > 760 ? 0.15 : 0)
    }
    draw()
    return {
        refresh: () => controls.forEach(c => c.refresh()),
        // the haircuts to compare are on the person until then
        leave: () => {
            left = true
            comparing?.close()
        },
        element: h('section.panel', {}, h('.step', {}, h('b', {}, '03'), ' / Style'), h('.title-row', {}, title, compare), tabs, body, h('.foot', {}, h('button.primary', {type: 'button', onclick: () => app.save()}, 'Apply look'))),
    }
}
