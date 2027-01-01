import {escapeHtml} from 'ts-browser-helpers'
import spinner1 from './spinner1.css?inline'
import progressBar from './progressBar.css?inline'
import progressRing from './progressRing.css?inline'
import raceTrack from './raceTrack.css?inline'
import handwriting from './handwriting.css?inline'
import logo from './logo.css?inline'
import {logoSvg} from './logo'
import {Logo3D} from './logo3d'
import type {LoadingScreenPlugin} from '../LoadingScreenPlugin'

export {logoPresets, type LogoPreset} from './logo'

/**
 * A loader of the {@link LoadingScreenPlugin}: what it shows over the text while files load.
 *
 * The css has the progress in `--loading-progress`, 0 to 1, already smoothed. That is enough for most loaders:
 * `width: calc(var(--loading-progress) * 100%)`.
 */
export interface LoadingScreenLoader {
    /** Shown in the Loader dropdown, and the value of {@link LoadingScreenPlugin.loader} */
    name: string
    /** The html, or a function that makes it from the text of the loading screen (its result can change with the text) */
    html: string | ((text: string, plugin: LoadingScreenPlugin) => string)
    /** Only on the page while this loader is the selected one, so it can also change other parts of the loading screen */
    styles?: string
    /** Called on every change with the element that has the html and the progress, 0 to 1, for what css cannot do */
    update?: (element: HTMLElement, progress: number) => void
    /** Called with the element when the loader comes on the screen, to run something of its own, like a canvas. Returns the function that stops it. */
    start?: (element: HTMLElement, plugin: LoadingScreenPlugin) => () => void
}

// One 3D logo at a time on a page. A browser has only a few WebGL contexts (16 in Chrome) and drops the oldest one for a
// new one, which can be a viewer: a page with many viewers that load together has the svg in the others
let current: Logo3D | undefined

const track = 'M60 100 H170 C215 100 215 55 180 55 C150 55 160 20 125 20 H60 C5 20 5 100 60 100 Z'

/** The loaders that every {@link LoadingScreenPlugin} starts with. The first one is the default. */
export const loadingScreenLoaders: LoadingScreenLoader[] = [{
    name: 'Logo',
    styles: logo,
    // the loader starts again when its html changes: with all of the look, so also for one with the same colors
    html: (_, {look, is3D, instance}) => `<div class="loadingScreenLogo" data-look="${escapeHtml(JSON.stringify([is3D, look.shape, look.material]))}">${logoSvg(look.colors, instance)}</div>`,
    start: (element, plugin) => {
        // (small, it is the svg: see minimize)
        if (!plugin.is3D || plugin.isMinimized) return () => { return }
        // The svg is there at once. The 3D logo takes some time to start: only a load that goes on gets it, and while the
        // page has nothing else to do, so it does not make a load longer
        let logo3d: Logo3D | undefined, stopped = false
        const idle = globalThis.requestIdleCallback ?? setTimeout
        const timer = setTimeout(() => idle(() => {
            if (stopped || plugin.progress >= 1 || current && !current.disposed) return
            try {
                logo3d = current = new Logo3D(element.firstElementChild as HTMLElement, () => plugin.progress, plugin.look)
                logo3d.start().catch(e => console.warn('LoadingScreenPlugin: no 3D logo', e))
            } catch (e) {
                console.warn('LoadingScreenPlugin: no 3D logo', e) // no WebGL: the svg stays
            }
        }), 400)
        return () => {
            stopped = true
            clearTimeout(timer)
            logo3d?.dispose()
        }
    },
}, {
    name: 'Progress bar',
    styles: progressBar,
    html: '<span class="loadingScreenBar"></span>',
}, {
    name: 'Spinner 1',
    styles: spinner1,
    html: '<span class="loader"></span>',
}, {
    name: 'Progress ring',
    styles: progressRing,
    html: '<svg class="loadingScreenRing" viewBox="0 0 72 72"><circle cx="36" cy="36" r="32"></circle><circle class="loadingScreenRingLine" cx="36" cy="36" r="32" pathLength="1"></circle><text x="36" y="36"></text></svg>',
    update: (element, progress) => element.querySelector('text')!.textContent = Math.floor(progress * 100) + '%',
}, {
    name: 'Race track',
    styles: raceTrack,
    html: `<svg class="loadingScreenTrack" viewBox="2 0 220 120"><path class="loadingScreenTrackRoad" d="${track}"></path><path class="loadingScreenTrackLine" d="${track}" pathLength="1"></path><path class="loadingScreenTrackStart" d="M60 92 V108"></path>` +
        `<g class="loadingScreenTrackCar" style="offset-path: path('${track}')"><g><rect x="-9" y="-5.5" width="5" height="11" rx="1"></rect><rect x="3" y="-5.5" width="4" height="11" rx="1"></rect><rect x="-10" y="-3.5" width="20" height="7" rx="3" fill="#e5383b"></rect><circle cx="-1" r="2" fill="#fff"></circle></g></g></svg>`,
}, {
    name: 'Handwriting',
    styles: handwriting,
    html: text => {
        const letters = [...text], width = Math.max(letters.length * 22, 120)
        const spans = letters.map((l, i) => `<tspan style="--i: ${i}">${escapeHtml(l)}</tspan>`).join('')
        return `<svg class="loadingScreenHandwriting" viewBox="0 0 ${width} 80" style="--n: ${letters.length}"><text class="loadingScreenHandwritingGuide" x="${width / 2}" y="52">${escapeHtml(text)}</text><text x="${width / 2}" y="52">${spans}</text></svg>`
    },
}]
