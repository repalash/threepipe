import type {ThreeViewer} from 'threepipe'

// The last picture over the new one, fading: a thing built anew does not jump. Ported from the Meadow house editor
// (motion.js, MIT, Palash Bansal). Nothing of it for those who asked for less motion.

export class Blend {
    private _still = document.createElement('canvas')
    private _fade: Animation | null = null
    private _token = 0
    private _less = matchMedia('(prefers-reduced-motion: reduce)')
    constructor(private _viewer: ThreeViewer) {
        const s = this._still
        s.className = 'last-frame'
        s.hidden = true
        s.setAttribute('aria-hidden', 'true')
        _viewer.canvas.after(s)
        _viewer.canvas.addEventListener('pointerdown', () => this.stop(), true)
        _viewer.canvas.addEventListener('wheel', () => this.stop(), {passive: true})
        addEventListener('resize', () => this.stop())
    }
    get still() { return this._less.matches || document.hidden || document.body.classList.contains('clean') }
    stop() { this._token++; this._fade?.cancel(); this._fade = null; this._still.hidden = true }
    /** keeps the picture as it is now */
    async before() {
        this.stop()
        const v = this._viewer, c = v.canvas, s = this._still
        if (this.still || !c.width) return
        await new Promise<void>(done => {
            const finish = () => { clearTimeout(late); v.removeEventListener('postFrame', read); done() }
            const read = () => {
                const k = Math.min(1, 1600 / c.width)
                s.width = Math.round(c.width * k)
                s.height = Math.round(c.height * k)
                try { s.getContext('2d')!.drawImage(c, 0, 0, s.width, s.height); s.hidden = false } catch { s.hidden = true }
                finish()
            }
            const late = setTimeout(finish, 125)
            v.addEventListener('postFrame', read)
            v.setDirty()
        })
    }
    /** and lets it go once the new one is drawn */
    after(ms: number) {
        if (this._still.hidden) return
        const id = this._token, v = this._viewer
        const shown = () => {
            v.removeEventListener('postFrame', shown)
            if (id !== this._token || this._still.hidden) return
            this._fade = this._still.animate([{opacity: 1}, {opacity: 0}], {duration: ms, easing: 'ease-in-out', fill: 'forwards'})
            this._fade.onfinish = () => { if (id === this._token) this.stop() }
        }
        v.addEventListener('postFrame', shown)
        v.setDirty()
    }
}
