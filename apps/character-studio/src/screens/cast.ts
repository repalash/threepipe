import {randomFace} from '@threepipe/plugin-character-creator'
import type {Actor} from '../cast'
import {mix} from '../person'
import {SHOTS} from '../stage'
import {h, icon, ruler, triangle} from '../ui/controls'
import type {App, Screen} from '../main'

/** Who stands at the corners, and where between them. They stay when one comes back */
let corners: Actor[] | undefined, shares: number[] = [1, 0, 0]

export function castScreen(app: App): Screen {
    const {desk, studio, cast} = app
    corners ??= [{name: desk.character.name, recipe: structuredClone(desk.recipe), picture: cast.find(a => a.name === desk.character.name)?.picture}, ...cast.filter(a => a.name !== desk.character.name).slice(0, 2)]
    const blend = (quick: boolean) => {
        const people = corners!.map(c => c.recipe), age = desk.recipe.age
        desk.become({...mix(people, shares, people.map(p => studio.shapeOf(p))), age}, quick)
    }
    const field = triangle({
        faces: () => corners!, get: () => shares, set: (w, quick) => {
            shares = w
            blend(quick)
        },
        choose: i => {
            // the next one of the cast who is at no corner
            const at = cast.findIndex(a => a.name === corners![i].name), free = cast.map((_, k) => cast[(at + 1 + k) % cast.length]).find(a => !corners!.some(c => c.name === a.name))
            if (free) corners![i] = free
            blend(false)
            field.refresh()
        },
    })
    const age = ruler({label: 'Age', min: 24, max: 90, step: 1, get: () => desk.recipe.age ?? 30, set: (v, quick) => desk.change({age: v}, quick), show: v => String(Math.round(v))})
    const remix = () => {
        corners = corners!.map((c, i) => i ? {name: 'New ' + (i + 1), recipe: randomFace(undefined, {age: Math.round(desk.recipe.age ?? 30)})} : c)
        const a = 0.25 + 0.4 * Math.random(), b = Math.random() * (1 - a)
        shares = [a, b, 1 - a - b]
        blend(false)
        field.refresh()
    }
    studio.light('Beauty', 0)
    studio.shoot(SHOTS.Front, innerWidth > 760 ? 0.17 : 0)
    return {
        refresh: () => age.refresh(),
        element: h('section.panel', {}, h('.step', {}, h('b', {}, '01'), ' / Cast'), h('h1', {}, 'Blend faces'), field.element, age.element,
            h('.foot', {}, h('button.quiet', {type: 'button', onclick: remix}, icon('shuffle') as any, 'Remix'), h('button.primary', {type: 'button', onclick: () => app.save()}, 'Save identity'))),
    }
}
