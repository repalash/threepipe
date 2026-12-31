// What they say, over their heads: one bubble each.

interface Bubble {root: HTMLElement, text: HTMLElement, until: number}
export class Bubbles {
    readonly root = document.createElement('div')
    private _all = new Map<number, Bubble>()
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
}
