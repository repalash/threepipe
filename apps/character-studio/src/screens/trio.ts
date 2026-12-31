import type {FaceRecipe} from '@threepipe/plugin-character-creator'
import {merged} from '../person'
import {SHOTS} from '../stage'
import {h, icon} from '../ui/controls'
import type {App} from '../main'

/** Three haircuts beside each other on the person, to choose one. `cuts`: all there are. `closed` is called when the person is as on the desk again */
export function trio(app: App, cuts: Record<string, FaceRecipe['hair']>, closed: () => void) {
    const {desk, studio} = app, names = Object.keys(cuts), from = desk.recipe
    let shown: string[] = [], chosen = 0, run = 0
    const columns = [0, 1, 2].map(i => h('button.option', {type: 'button', onclick: () => {
            chosen = i
            mark()
        }}, h('i', {}, 'ABC'[i]), h('span'))), apply = h('button.primary', {type: 'button', onclick: () => close(true)}, 'Apply look'), again = h('button.quiet', {type: 'button', onclick: () => fill()}, icon('shuffle') as any, 'New trio')
    const element = h('.trio', {role: 'dialog', 'aria-label': 'Compare three haircuts'}, h('.columns', {}, ...columns), h('.trio-foot', {}, h('strong', {}, 'Hair'), again, h('button.quiet', {type: 'button', onclick: () => close(false)}, 'Back'), apply))
    const mark = () => columns.forEach((c, i) => c.setAttribute('aria-pressed', String(i === chosen)))
    const fill = async() => {
        const own = ++run, start = shown.length ? names.indexOf(shown[2]) + 1 : 0
        shown = [0, 1, 2].map(i => names[(start + i) % names.length])
        chosen = 0
        mark()
        columns.forEach((c, i) => {
            c.lastElementChild!.textContent = shown[i]
            c.style.backgroundImage = ''
            c.classList.add('making')
        })
        for (const [i, name] of shown.entries()) {
            const url = await studio.pictureOf(merged(from, {hair: cuts[name]!}), {...SHOTS.Front, from: [0.18, 0.02, 1.62]}, 0.72)
            if (own !== run) return
            columns[i].style.backgroundImage = `url("${url}")`
            columns[i].classList.remove('making')
        }
    }
    const close = (take: boolean) => {
        if (!element.isConnected) return
        run++
        element.remove()
        if (take) desk.change({hair: structuredClone(cuts[shown[chosen]])})
        studio.showAgain()
        closed()
    }
    document.body.append(element)
    fill().catch(e => {
        app.toast(e.message)
        close(false)
    })
    return {close: () => close(false)}
}
