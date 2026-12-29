import {CLOUD} from '../endpoint'
import {APP_NAME} from '../name.js'
import {auth} from './session'

/** A CloudFeedback of the plugin. Untyped: its types need all of threepipe's (tsconfig.json). */
let feedback: Promise<any> | undefined

/** Loads the feedback dialog of threepipe cloud, which keeps the page's warnings and errors from then on. */
export function loadFeedback(): Promise<any> {
    return feedback ??= import('@threepipe/plugin-cloud/feedback/CloudFeedback').then((m: any) => {
        const f = new m.CloudFeedback(() => ({url: CLOUD + '/api/v1/projects/threepipe/reports', key: auth.key}), () => undefined)
        f.surface = 'studio'
        f.theme = 'dark'
        // threepipe cloud's Turnstile widget, for people who are not signed in; on other hosts Cloudflare's test key
        f.turnstileSiteKey = /(^|\.)threepipe\.org$/.test(location.hostname) ? '0x4AAAAAAFuUZfUeibtFpAEr' : '1x00000000000000000000AA'
        // what a report can bring along: the page's warnings and errors, without tokens and file paths. Only a report sends them
        f.toasts = false
        f.log.install()
        window.addEventListener('error', e => f.reportError(e.error ?? e.message, {kind: 'error'}))
        window.addEventListener('unhandledrejection', e => f.reportError(e.reason, {kind: 'unhandled-rejection'}))
        return f
    })
}

/**
 * Opens the feedback dialog. `context` is what the studio shows, `picture` the photo:
 * the person ticks that one, it can be of a model of theirs.
 */
export async function openFeedback(context: () => unknown, picture: () => Promise<Blob | null>) {
    const f = await loadFeedback()
    f.addContext('studio', {label: 'The sample, lighting and layout in use', collect: context})
    f.addContext('photo', {label: 'A picture of the photo', checked: false, file: async() => {
        const blob = await picture()
        return blob && {name: 'photo.jpg', blob}
    }})
    await f.open({title: APP_NAME + ' feedback', type: 'idea'})
}
