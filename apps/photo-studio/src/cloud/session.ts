import {CloudAuth, type SignInProvider} from '@threepipe/plugin-cloud/auth/CloudAuth'
import {CLOUD} from '../endpoint'
import {type Draft, listDrafts} from './draft'

/** The account. Kept between visits on the studio's own site; on the files host (previews) every page shares the storage. */
export const auth = new CloudAuth(() => CLOUD, {remember: location.host !== 'files.threepipe.org'})

export type Provider = SignInProvider | 'dev'
export const PROVIDER_NAMES: Record<Provider, string> = {google: 'Google', github: 'GitHub', dev: 'a local account'}

/** The providers that are set up, Google first: most people have it. */
let options: Promise<Provider[]> | undefined
export const providers = () => options ??= fetch(CLOUD + '/api/v1/sign-in-options').then(r => r.json())
    .then((o: {google?: boolean, dev?: boolean}): Provider[] => [...o.google ? ['google' as const] : [], 'github', ...o.dev ? ['dev' as const] : []])
    .catch(() => {
        options = undefined // asked again next time
        return ['github']
    })

/** The one page threepipe cloud sends this site's key to (OWN_APPS in services/cloud). */
const SIGNED_IN = 'signed-in.html'
/** Where that page goes on to, when there was no window: kept in this tab only. */
const BACK = 'studio-back', RETURNED = 'studio-returned'

/**
 * Signs in in a small window next to the studio. Call it in the click itself. `leave` is asked before the page itself has to go
 * to the provider instead (a browser that blocks the window, a sandboxed preview): it keeps the work, or says no.
 */
export async function signIn(provider: Provider, leave: () => Promise<boolean>): Promise<'signed-in' | 'denied' | 'left'> {
    const o = {provider: provider as SignInProvider}
    const sandboxed = self.origin === 'null' // a preview on the files host: no window to talk to, no storage
    const returnUrl = new URL(SIGNED_IN, document.baseURI).href
    const result = sandboxed ? 'blocked' : await auth.signInPopup({...o, returnUrl})
    if (result !== 'blocked') return result
    if (!await leave()) return 'left'
    if (sandboxed) auth.signIn(o)
    else {
        sessionStorage.setItem(BACK, location.href)
        auth.signIn({...o, returnUrl})
    }
    return 'left'
}

/** Follows the person's threepipe account: signed in or out anywhere is signed in or out here. Whether the account changed. */
export async function follow(): Promise<boolean> {
    return self.origin !== 'null' && auth.follow({returnUrl: new URL(SIGNED_IN, document.baseURI).href})
}

/** On the page the key comes to: hands it to the studio's window, or takes it here and goes back to the studio. */
export function finishSignIn() {
    const back = sessionStorage.getItem(BACK), answer = location.href
    if (back) {
        sessionStorage.removeItem(BACK)
        if (auth.handleRedirect()) {
            sessionStorage.setItem(RETURNED, '1')
            location.replace(back)
            return
        }
        history.replaceState(null, '', answer) // the answer of a window opened from that tab, not of the tab
    }
    CloudAuth.finishPopup()
}

/** Whether the person comes back from {@link finishSignIn} without a window; once. */
function cameBack() {
    try {
        const yes = sessionStorage.getItem(RETURNED) !== null
        sessionStorage.removeItem(RETURNED)
        return yes
    } catch {
        return false // sandboxed: the key comes to the page itself
    }
}

/** What to open: the project the person was on when they left to sign in, or the last one, when the link asks for nothing else. */
export async function arrive(params: URLSearchParams): Promise<{draft: Draft | null, returned: boolean}> {
    const returned = auth.handleRedirect() !== null || cameBack()
    const asks = ['goal', 'model', 'rig', 'surface', 'view', 'compare', 'start', 'preset', 'trace'].some(k => params.has(k))
    const draft = returned || !asks ? (await listDrafts()).find(d => returned || !d.pristine) ?? null : null
    return {draft, returned}
}
