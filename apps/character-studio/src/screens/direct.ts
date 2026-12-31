import {LOOKS, type LookName, type ShotName, SHOTS} from '../stage'
import {type Expression, EXPRESSIONS} from '../studio'
import {h, icon, ruler, segments, toggle} from '../ui/controls'
import type {App, Screen} from '../main'

const VIEWS = ['Face', 'Bust', 'Front', 'Profile'] as const
let look: LookName = 'Night', shot: typeof VIEWS[number] = 'Bust', turn = 0

export function directScreen(app: App): Screen {
    const {studio} = app, right = innerWidth > 760 ? 0.15 : 0, light = () => studio.light(look, turn), shoot = () => studio.shoot(SHOTS[shot as ShotName], right)
    const faces = (Object.keys(EXPRESSIONS) as Expression[]).map(k => ruler({label: EXPRESSIONS[k], min: 0, max: 1, get: () => studio.mood[k] ?? 0, set: v => studio.express({[k]: v}), show: v => Math.round(100 * v) + '%'}))
    const shots = h('.shots')
    const take = async() => {
        const blob = await studio.picture('image/jpeg')
        if (!blob) return
        const url = URL.createObjectURL(blob)
        shots.prepend(h('a', {href: url, download: `${app.desk.character.name.toLowerCase()}-${shots.childElementCount + 1}.jpg`, title: 'Download', style: {backgroundImage: `url("${url}")`}}))
    }
    light()
    shoot()
    return {
        element: h('section.direct', {}, h('.panel', {}, h('.step', {}, h('b', {}, '04'), ' / Direct'), h('h1', {}, 'Portrait'),
            h('.controls', {},
                segments(Object.keys(LOOKS) as LookName[], () => look, v => {
                    look = v
                    light()
                }, 'Light').element,
                ruler({label: 'Turn the light', min: -180, max: 180, step: 1, get: () => turn, set: v => {
                    turn = v
                    light()
                }, show: v => Math.round(v) + '°'}).element,
                segments(VIEWS, () => shot, v => {
                    shot = v
                    shoot()
                }, 'View').element,
                ...faces.map(f => f.element),
                toggle('Eyes follow the pointer', () => studio.follows, v => { studio.follows = v }).element)),
        h('.bottom', {}, shots, h('button.primary', {type: 'button', onclick: take}, icon('camera') as any, 'Take a picture'))),
        leave: () => studio.express(Object.fromEntries(Object.keys(EXPRESSIONS).map(k => [k, 0]))),
    }
}
