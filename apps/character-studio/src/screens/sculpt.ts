import {type Shot, SHOTS} from '../stage'
import {dial, h, icon} from '../ui/controls'
import type {App, Screen} from '../main'

const AREAS: Record<string, {shot: Shot, parts: Record<string, string>}> = {
    Face: {shot: SHOTS.Front, parts: {faceWidth: 'Face width', faceLength: 'Face length', foreheadHeight: 'Forehead'}},
    Cheeks: {shot: SHOTS.Bust, parts: {cheekbones: 'Cheekbones', cheeks: 'Cheeks'}},
    Eyes: {shot: {from: [0.05, 0.03, 0.72], at: [0, 0.016, 0.06]}, parts: {eyeSpacing: 'Eye distance', browHeight: 'Brow height', browForward: 'Brow ridge'}},
    Nose: {shot: {from: [0.34, -0.01, 0.6], at: [0, -0.012, 0.07]}, parts: {noseWidth: 'Nose width', noseLength: 'Nose length', noseBridge: 'Bridge', noseForward: 'How far out', noseTip: 'Tip'}},
    Mouth: {shot: SHOTS.Mouth, parts: {lips: 'Lips', mouthWidth: 'Mouth width', mouthForward: 'How far out'}},
    Jaw: {shot: {from: [0.6, -0.06, 0.85], at: [0, -0.055, 0.03]}, parts: {jawWidth: 'Jaw width', chinWidth: 'Chin width', chinLength: 'Chin length', chinForward: 'Chin forward'}},
    Ears: {shot: SHOTS.Ear, parts: {earSize: 'Ear size', earsOut: 'Ears out'}},
}
let area = 'Face', part = 'faceWidth'

export function sculptScreen(app: App): Screen {
    const {desk, studio} = app, list = h('ul.areas'), chips = h('.chips', {role: 'group', 'aria-label': 'Measure'}), side = h('.side')
    let round: ReturnType<typeof dial> | undefined
    const value = (name: string) => (desk.recipe.shape as Record<string, number> | undefined)?.[name] ?? 0
    const draw = (shoot = true) => {
        list.replaceChildren(...Object.keys(AREAS).map(a => h('li', {}, h('button', {type: 'button', 'aria-pressed': String(a === area), onclick: () => {
            area = a
            part = Object.keys(AREAS[a].parts)[0]
            draw()
        }}, a))))
        const {parts, shot} = AREAS[area]
        chips.replaceChildren(...Object.entries(parts).map(([k, name]) => h('button', {type: 'button', 'aria-pressed': String(k === part), onclick: () => {
            part = k
            draw(false)
        }}, name)))
        round = dial({label: parts[part], min: -3, max: 3, step: 0.05, get: () => value(part), set: (v, quick) => desk.change({shape: {[part]: v}} as any, quick), show: v => (v > 0.02 ? '+' : v < -0.02 ? '−' : '') + Math.abs(v).toFixed(1)})
        side.replaceChildren(round.element, h('button.quiet', {type: 'button', onclick: () => desk.change({shape: {[part]: 0}} as any)}, icon('reset') as any, 'Reset'), h('p.hint', {}, '1 is how much people differ in it. Double-click the dial for 0.'))
        if (shoot) studio.shoot(shot, 0)
    }
    studio.light('Night', 0)
    draw()
    return {
        refresh: () => round?.refresh(),
        element: h('section.sculpt', {}, h('.panel.open', {}, h('.step', {}, h('b', {}, '02'), ' / Sculpt'), h('h1', {}, 'Proportions'), list), side, h('.bottom', {}, chips)),
    }
}
