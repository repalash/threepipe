import {logoSvg, type LogoPreset} from './logo.js'
import {showLogo3D} from './logo3d.js'

// What one sees while the game loads: threepipe's logo in the colours of the village, over a morning sky and hills. The page has it as
// a flat picture from its first moment (index.html: its own few lines, `window.whileLoading`); this makes it one in 3D as soon as threepipe is there.

/** roof, thatch and pine, glossy as painted wood */
export const VILLAGE: LogoPreset = {colors: ['#d63f27', '#f3aa2b', '#2c8a52'], background: '#cfe8f7', text: '#1d382e', material: {roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.12}}

/** the page's own few lines (index.html) */
interface Early {/** how far it is, 0 to 1, as it is shown */ now: number, /** so far it is done */ to(k: number): void, /** it is there */ done(): void, /** something else is loaded now */ again(): void, on: boolean, changed?: () => void}
const page = () => (window as unknown as {whileLoading?: Early}).whileLoading

const at = document.getElementById('loading-logo')
let stop: (() => void) | null = null
function follow() {
    const l = page()
    if (!l || !at) return
    if (l.on && !stop) stop = showLogo3D(at, () => l.now, VILLAGE, 120)
    // (it goes once the page's own has faded: its place on the graphics card with it)
    if (!l.on && stop) { const end = stop; stop = null; setTimeout(end, 700) }
}
if (at && !at.childElementCount) at.innerHTML = logoSvg(VILLAGE.colors)
const early = page()
if (early) { early.changed = follow; follow() }

/** for the game: so far it is; there; the next thing is loaded */
export const loading = {to: (k: number) => page()?.to(k), done: () => page()?.done(), again: () => page()?.again()}
