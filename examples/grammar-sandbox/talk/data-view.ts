import {MOVES} from '../folk/body.js'
import {changed, data, type Data, type Job, type Section} from '../folk/data.js'

// The lists of data.json on the screen. What is written there is in the list at once; it is kept in this browser until it is put back.

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
const KEPT = 'grammar-sandbox-data'
type Id = Exclude<keyof Data, 'sections'>
type Kept = Partial<Record<Id, {from: string, to: unknown}>>
/** (a page without an address of its own may keep nothing) */
const kept = (): Kept => { try { return JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Kept } catch { return {} } }
const keep = (k: Kept) => { try { if (Object.keys(k).length) localStorage.setItem(KEPT, JSON.stringify(k)); else localStorage.removeItem(KEPT); return true } catch { return false } }
/** as they are in data.json */
const first = new Map<Id, string>()

/** `file`, and in it each list that was changed here; all else as the file has it now */
function merged(from: any, to: any, file: any): any {
    // (jobs, by their names: the file's, and those that were added here)
    if ([from, to, file].some(l => Array.isArray(l) && l.some(o => o?.name !== undefined))) {
        const at = (l: any, n: string) => (l as Job[] | undefined)?.find(o => o.name === n)
        return [...(file as Job[]).filter(o => !at(from, o.name) || at(to, o.name)).map(o => at(to, o.name) ? merged(at(from, o.name), at(to, o.name), o) : o),
            ...(to as Job[]).filter(o => !at(file, o.name) && JSON.stringify(o) !== JSON.stringify(at(from, o.name)))]
    }
    if (file !== null && typeof file === 'object' && !(Array.isArray(file) && typeof (file[0] ?? '') !== 'object')) {
        const out: any = Array.isArray(file) ? [] : {}
        for (const k of Object.keys(file)) out[k] = merged(from?.[k], to?.[k], file[k])
        return out
    }
    return to === undefined || JSON.stringify(to) === JSON.stringify(from) ? file : to
}
/** the file's lists, with what was changed in this browser */
export function withChanges(d: Data): Data {
    const k = kept(), out = {...d} as any
    for (const {id} of d.sections as {id: Id}[]) { first.set(id, JSON.stringify(d[id])); const o = k[id]; if (o) out[id] = merged(JSON.parse(o.from), o.to, d[id]) }
    return out as Data
}
export const anyChanged = () => Object.keys(kept()).length > 0
export const putAllBack = () => keep({})

/** lists of whole sentences: one in each line. Lists of words: with commas between */
const LINES = new Set<string>(['characters', 'hints'])

/** how many entries are written in it */
const count = (v: unknown, key = ''): number => key === 'jobs' ? (v as Job[]).length : Array.isArray(v) ? v.reduce((s: number, o) => s + count(o), 0) : v !== null && typeof v === 'object' ? Object.entries(v).reduce((s, [k, o]) => s + count(o, k), 0) : ['about', 'what', 'item', 'key'].includes(key) || v === '' ? 0 : 1

export class DataView {
    readonly root = make('div', 'f-data')
    private _parts = new Map<string, HTMLDetailsElement>()
    constructor() {
        this.root.append(make('p', '', 'Everything it knows. The code only reads these lists (data.json). Change one, and it counts from the next thing you say.'))
        for (const s of data.sections) { const e = make('details'); this._parts.set(s.id, e); this._fill(s, e); this.root.append(e) }
    }
    /** this list, open */
    open(id: string) { const e = this._parts.get(id); if (!e) return; for (const o of this._parts.values()) o.open = o === e; e.scrollIntoView({block: 'start'}) }

    private _fill(s: Section, e: HTMLDetailsElement) {
        const id = s.id as Id, value = data[id], says = make('small'), undo = make('div', 'f-back'), back = make('button', '', 'Put back'), anew = make('button', '', 'Load the page anew')
        back.type = anew.type = 'button'
        back.onclick = () => { (data as any)[id] = JSON.parse(first.get(id)!); this._keep(id); this._fill(s, e) }
        anew.onclick = () => location.reload()
        e.replaceChildren(make('summary', '', make('b', '', s.title), says),
            make('p', '', s.says), make('code', '', 'Read by ' + s.read), ...s.reload ? [make('p', '', 'Counts once the page is loaded anew.')] : [], undo,
            id === 'jobs' ? this._jobs(s, () => { this._keep(id); mark() }, () => { this._keep(id); this._fill(s, e) }) : this._edit(s, value, v => { (data as any)[id] = v }, () => { this._keep(id); mark() }, s.title))
        undo.append(back, ...s.reload ? [anew] : [])
        // (only this is drawn anew when something was written: what one writes in stays where it is)
        const mark = () => { const other = JSON.stringify(data[id]) !== first.get(id), many = count(data[id], id); says.className = other ? 'other' : ''; says.textContent = other ? 'changed' : many ? String(many) : 'empty'; undo.hidden = !other }
        mark()
    }
    private _keep(id: Id) {
        const k = kept()
        if (JSON.stringify(data[id]) === first.get(id)) delete k[id]; else k[id] = {from: first.get(id)!, to: data[id]}
        keep(k)
        changed()
    }
    /** the jobs: any number of them, each with its words, sentences and steps; and the moves a step can be */
    private _jobs(s: Section, done: () => void, anew: () => void): HTMLElement {
        const button = (text: string, does: () => void) => { const b = make('button', '', text); b.type = 'button'; b.onclick = does; return b }
        const field = (j: Job, key: keyof Job, title: string, like: string) => { const e = this._edit(s, j[key], v => { (j as any)[key] = v }, done, `${title} of ${j.name}`, key !== 'words') as HTMLTextAreaElement; e.placeholder = like; return make('div', 'f-row', make('span', '', title), e) }
        return make('div', 'f-jobs',
            ...data.jobs.map((j, k) => make('div', 'f-job', field(j, 'name', 'Name', 'dance'), field(j, 'words', 'Words', 'dance, party'), field(j, 'examples', 'Sentences', 'move to the music'), field(j, 'steps', 'Steps', 'play dance 6'), button('Remove this job', () => { data.jobs.splice(k, 1); anew() }))),
            button('Add a job', () => { let n = data.jobs.length + 1; while (data.jobs.some(j => j.name === `job ${n}`)) n++; data.jobs.push({name: `job ${n}`, words: [], examples: [], steps: []}); anew(); const all = this._parts.get('jobs')!.querySelectorAll<HTMLInputElement>('.f-job input'); all[all.length - 1]?.select() }),
            make('h4', '', 'What a step can be'), make('p', '', 'These moves are code. All a job does is made of them, one in each line.'), ...MOVES.map(([how, says]) => make('div', 'f-move', make('code', '', how), make('p', '', says))))
    }
    /** something to write in, for whatever this is */
    private _edit(s: Section, v: unknown, set: (v: any) => void, done: () => void, name: string, lines = LINES.has(s.id)): HTMLElement {
        if (Array.isArray(v) && v.every(o => typeof o === 'string')) {
            const t = make('textarea'), shown = (l: string[]) => l.join(lines ? '\n' : ', ')
            t.value = shown(v)
            t.rows = lines ? Math.max(1, v.length) : 1
            t.spellcheck = false
            t.readOnly = !!s.fixed
            t.setAttribute('aria-label', name)
            t.onchange = () => { const l = t.value.split(lines ? '\n' : /[,\n]/).map(o => o.trim()).filter(Boolean); t.value = shown(l); set(l); done() }
            return t
        }
        if (v !== null && typeof v === 'object') {
            const o = v as Record<string, any>, list = Array.isArray(v)
            return make('div', 'f-list', ...Object.entries(o).map(([k, one]) => {
                // (a row of a list is called what it is about, and has one thing to write in)
                const [title, key] = !list ? [k, null] : 'about' in one ? [one.about, 'words'] : [one.what, 'value']
                const at = key ? one : o, slot = key ?? k
                return make('div', 'f-row', make('span', '', title), this._edit(s, at[slot], n => { at[slot] = n }, done, `${name}: ${title}`))
            }))
        }
        const i = make('input'), number = typeof v === 'number'
        i.type = number ? 'number' : 'text'
        i.step = 'any'
        i.value = String(v)
        i.readOnly = !!s.fixed
        i.spellcheck = false
        i.setAttribute('aria-label', name)
        i.onchange = () => { if (number && !Number.isFinite(i.valueAsNumber)) { i.value = String(v); return } set(number ? i.valueAsNumber : i.value.trim()); done() }
        return i
    }
}
