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

/**
 * Signs in in a small window next to the studio. Call it in the click itself. `leave` is asked before the page itself has to go
 * to the provider instead (a browser that blocks the window, a sandboxed preview): it keeps the work, or says no.
 */
export async function signIn(provider: Provider, leave: () => Promise<boolean>): Promise<'signed-in' | 'denied' | 'left'> {
    const o = {provider: provider as SignInProvider}
    const result = self.origin === 'null' ? 'blocked' : await auth.signInPopup({...o, returnUrl: new URL('signed-in.html', document.baseURI).href})
    if (result !== 'blocked') return result
    if (await leave()) auth.signIn(o)
    return 'left'
}

/** What to open: the project the person was on when they left to sign in, or the last one, when the link asks for nothing else. */
export async function arrive(params: URLSearchParams): Promise<{draft: Draft | null, returned: boolean}> {
    const returned = auth.handleRedirect() !== null
    const asks = ['goal', 'model', 'rig', 'surface', 'view', 'compare', 'start', 'preset'].some(k => params.has(k))
    const draft = returned || !asks ? (await listDrafts()).find(d => returned || !d.pristine) ?? null : null
    return {draft, returned}
}
