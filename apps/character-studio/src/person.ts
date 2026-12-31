import type {FaceRecipe} from '@threepipe/plugin-character-creator'

/** A character as it is saved: a name and a recipe. Plain data */
export interface Character {
    format: 'threepipe-character'
    version: 1
    /** Goes up each time that a version is saved */
    revision: number
    name: string
    recipe: FaceRecipe
}

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** `into` with the values of `from`, deep. Lists are taken as a whole */
export function merged<T extends object>(into: T, from: object): T {
    const out: any = {...into}
    for (const [k, v] of Object.entries(from)) out[k] = plain(out[k]) && plain(v) ? merged(out[k], v) : structuredClone(v)
    return out
}

/**
 * Several people in one, each with a share. What is a number (and a list of numbers of the same length) is their mean, what is a
 * name, like a colour, comes from the one with the largest share. So does a haircut, what they wear and jewelry: half of each is neither. `modes`: the shape of each, which mix as numbers too
 */
export function mix(people: FaceRecipe[], shares: number[], modes?: ArrayLike<number>[]): FaceRecipe {
    const sum = shares.reduce((a, b) => a + b, 0) || 1, w = shares.map(s => s / sum), first = w.indexOf(Math.max(...w))
    const blend = (values: any[]): any => {
        const own = values[first]
        if (values.every(v => typeof v === 'number')) return values.reduce((s, v, i) => s + v * w[i], 0)
        if (values.every(v => Array.isArray(v) && v.length === own?.length && v.every((x: unknown) => typeof x === 'number'))) return own.map((_: number, k: number) => values.reduce((s, v, i) => s + v[k] * w[i], 0))
        if (plain(own)) return Object.fromEntries(Object.keys(own).map(k => [k, blend(values.map(v => plain(v) && k in v ? v[k] : own[k]))]))
        return structuredClone(own)
    }
    const out = blend(people) as FaceRecipe
    for (const whole of ['hair', 'top', 'jewelry'] as const) {
        const own = people[first][whole]
        if (own) out[whole] = structuredClone(own) as any
        else delete out[whole]
    }
    // the shape is in the numbers of the model: sliders on top of a mix would count twice
    if (modes) {
        out.modes = Array.from({length: modes[0].length}, (_, k) => modes.reduce((s, m, i) => s + m[k] * w[i], 0))
        out.shape = {}
    }
    return out
}

/** The character on the desk: what it is now, what it was, and who wants to know */
export class Desk {
    private _past: string[] = []
    private _future: string[] = []
    private _saved = ''
    private _listeners = new Set<(quick: boolean) => void>()
    /** The state before a drag, which counts as one step */
    private _held?: string

    constructor(public character: Character) { this._saved = this._text() }

    private _text() { return JSON.stringify(this.character) }
    get recipe() { return this.character.recipe }
    get canUndo() { return this._past.length > 0 }
    get canRedo() { return this._future.length > 0 }
    /** Whether something changed since the last version was saved */
    get changed() { return this._text() !== this._saved }

    onChange(fn: (quick: boolean) => void) {
        this._listeners.add(fn)
        return () => this._listeners.delete(fn)
    }

    private _tell(quick: boolean) { for (const fn of this._listeners) fn(quick) }

    /** Changes the recipe. `quick`: while something is dragged. The step to undo is the whole drag, which ends with a change without it */
    change(part: Partial<FaceRecipe>, quick = false) { this.become(merged(this.recipe, part), quick) }

    become(recipe: FaceRecipe, quick = false) {
        const before = this._held ?? this._text()
        this.character = {...this.character, recipe}
        if (quick) this._held = before
        else {
            this._held = undefined
            if (before !== this._text()) {
                this._past.push(before)
                if (this._past.length > 200) this._past.shift()
                this._future = []
            }
        }
        this._tell(quick)
    }

    rename(name: string) {
        this.character = {...this.character, name: name.trim().slice(0, 60) || this.character.name}
        this._tell(false)
    }

    private _step(from: string[], to: string[]) {
        const next = from.pop()
        if (!next) return
        to.push(this._text())
        this.character = JSON.parse(next)
        this._tell(false)
    }

    undo() { this._step(this._past, this._future) }
    redo() { this._step(this._future, this._past) }

    save() {
        this.character = {...this.character, revision: this.character.revision + 1}
        this._saved = this._text()
        this._tell(false)
        return this.character
    }

    open(character: Character) {
        this.character = character
        this._past = []
        this._future = []
        this._saved = this._text()
        this._tell(false)
    }
}

/** A character from a file or a store: anything can be in there */
export function readCharacter(data: any): Character {
    if (data?.format !== 'threepipe-character') throw new Error('This is not a character of Character Studio.')
    if (data.version !== 1) throw new Error('This character was made with a newer version. Reload the page to update.')
    if (!plain(data.recipe)) throw new Error('This character has no recipe.')
    return {format: 'threepipe-character', version: 1, revision: Number.isInteger(data.revision) ? data.revision : 1, name: typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 60) : 'Untitled', recipe: data.recipe as FaceRecipe}
}
