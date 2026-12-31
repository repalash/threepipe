import {PICTURES} from '../cast'
import {SHOTS} from '../stage'
import {h, icon} from '../ui/controls'
import type {App, Screen} from '../main'

const CARDS = [['cast', 'Cast', 'Blend faces, choose an age'], ['sculpt', 'Sculpt', 'Shape each part of the face'], ['style', 'Style', 'Eyes, hair, skin, clothes'], ['direct', 'Direct', 'Light, expression, pictures']] as const
const VIEWS = ['Face', 'Bust', 'Profile'] as const
let view: typeof VIEWS[number] = 'Bust'

export function homeScreen(app: App): Screen {
    const {desk, studio} = app, name = h('input.name', {value: desk.character.name, 'aria-label': 'Name of the character', maxLength: 60, spellcheck: false})
    name.onchange = () => desk.rename(name.value)
    name.onkeydown = e => { if (e.key === 'Enter') name.blur() }
    const state = h('span'), revision = h('span')
    const buttons = VIEWS.map(v => h('button', {type: 'button', onclick: () => {
        view = v
        shoot()
        refresh()
    }}, icon('camera') as any, v))
    const wide = () => innerWidth > 760, shoot = () => studio.shoot(SHOTS[view], wide() ? 0.17 : 0)
    const refresh = () => {
        if (document.activeElement !== name) name.value = desk.character.name
        name.size = Math.max(3, name.value.length)
        state.textContent = desk.changed ? 'Not saved' : 'Saved'
        state.className = desk.changed ? 'state' : 'state saved'
        revision.textContent = 'Version ' + String(desk.character.revision).padStart(2, '0')
        buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(VIEWS[i] === view)))
    }
    studio.light('Night', 0)
    shoot()
    refresh()
    return {
        refresh,
        element: h('section.home', {},
            h('.home-head', {}, h('.name-row', {}, name, h('button.round', {type: 'button', title: 'Rename', 'aria-label': 'Rename', onclick: () => name.select()}, icon('edit') as any)),
                h('.meta', {}, state, h('em', {}, '|'), revision),
                h('.row', {}, h('button.primary', {type: 'button', onclick: () => app.go('sculpt')}, 'Continue sculpting', icon('next') as any), h('button.quiet', {type: 'button', onclick: () => app.save()}, 'Save version')),
                h('.views', {role: 'group', 'aria-label': 'View'}, ...buttons)),
            h('.cards', {}, ...CARDS.map(([to, title, what], i) => h('a.card', {href: '#' + to, style: {backgroundImage: `url("${PICTURES}card-${to}.jpg")`}}, h('small', {}, '0' + (i + 1)), h('strong', {}, title), h('span', {}, what), icon('out') as any)))),
    }
}
