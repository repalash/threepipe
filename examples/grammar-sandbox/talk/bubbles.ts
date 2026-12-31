// Over their heads: their names, and what they are at; and what they say, one bubble each.

interface Bubble {root: HTMLElement, text: HTMLElement, until: number}
export class Bubbles {
    readonly root = document.createElement('div')
    private _all = new Map<number, Bubble>()
    private _tags = new Map<number, HTMLElement>()
    constructor() { this.root.className = 'f-bubbles' }
    put(id: number, name: string, text: string) {
        const now = performance.now()
        let b = this._all.get(id)
        if (!b) {
            const root = document.createElement('div'), who = document.createElement('b'), t = document.createElement('span')
            who.textContent = name
            root.append(who, t)
            this.root.append(root)
            this._all.set(id, b = {root, text: t, until: 0})
        }
        b.text.textContent = text
        b.until = now + 1700 + text.length * 65
        // (it springs up anew)
        b.root.style.animation = 'none'
        void b.root.offsetWidth
        b.root.style.animation = ''
    }
    /** `at`: where on the page somebody's head is (null: not to be seen) */
    step(at: (id: number) => [x: number, y: number] | null) {
        const now = performance.now()
        for (const [id, b] of this._all) {
            const p = b.until > now ? at(id) : null
            if (!p && b.until <= now) { b.root.remove(); this._all.delete(id); continue }
            b.root.hidden = !p
            if (p) b.root.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`
        }
    }
    /** who is there, and what each is at; `at`: where on the page somebody's head is */
    tags(all: {id: number, name: string, does: string, one: boolean}[], at: (id: number) => [x: number, y: number] | null) {
        for (const [id, e] of this._tags) if (!all.some(o => o.id === id)) { e.remove(); this._tags.delete(id) }
        for (const o of all) {
            let e = this._tags.get(o.id)
            if (!e) { this._tags.set(o.id, e = document.createElement('div')); e.append(document.createElement('b'), document.createElement('span')); e.children[0].textContent = o.name; this.root.prepend(e) }
            e.className = 'tag' + (o.one ? ' one' : '')
            if (e.children[1].textContent !== o.does) e.children[1].textContent = o.does
            // (who speaks has a bubble with the name on it)
            const p = this._all.has(o.id) ? null : at(o.id)
            e.hidden = !p
            if (p) e.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`
        }
    }
}
