import {CloudAuth, type SignInProvider} from '@threepipe/plugin-cloud/auth/CloudAuth'

/** threepipe cloud, or the local one (npm run dev:cloud) for a page on *.localhost */
export const CLOUD = location.hostname.endsWith('localhost') ? 'http://localhost:8787' : 'https://cloud.threepipe.org'

/** The account, kept between visits. This address has nothing but the factory, so no other page can read the key. */
export const auth = new CloudAuth(() => CLOUD, {remember: true})

/** The one page threepipe cloud sends this site's key to (OWN_APPS in services/cloud) */
const SIGNED_IN = () => new URL('signed-in.html', document.baseURI).href
const BACK = 'factory-back'

export type Provider = SignInProvider | 'dev'
export const PROVIDERS: Record<Provider, string> = {google: 'Google', github: 'GitHub', dev: 'a local account'}
export const providers = (): Promise<Provider[]> => fetch(CLOUD + '/api/v1/sign-in-options').then(r => r.json())
    .then((o: {google?: boolean, dev?: boolean}): Provider[] => [...o.google ? ['google' as const] : [], 'github', ...o.dev ? ['dev' as const] : []]).catch(() => ['github'])

/** Signs in in a small window. Call it in the click itself. Without one (a browser that blocks it) the page itself goes, and comes back. */
export async function signIn(provider: Provider): Promise<boolean> {
    const o = {provider: provider as SignInProvider, returnUrl: SIGNED_IN()}
    const r = await auth.signInPopup(o)
    if (r !== 'blocked') return r === 'signed-in'
    sessionStorage.setItem(BACK, location.href)
    auth.signIn(o)
    return false
}

/**
 * Signed in or out of threepipe cloud anywhere is signed in or out here. Whether the account changed. Not on a local cloud: to a browser
 * factory.localhost and localhost are two sites, so the hidden frame has no session there and would always say "signed out".
 */
export const follow = async() => !location.hostname.endsWith('localhost') && auth.follow({returnUrl: SIGNED_IN()}).catch(() => false)

/** On the page the key comes to: hands it to the window that asked, or takes it here and goes back. */
export function finishSignIn() {
    const back = sessionStorage.getItem(BACK), answer = location.href
    if (back) {
        sessionStorage.removeItem(BACK)
        if (auth.handleRedirect()) return location.replace(back)
        history.replaceState(null, '', answer) // the answer of a window opened from that tab, not of the tab
    }
    CloudAuth.finishPopup()
}

export class ApiError extends Error {
    constructor(readonly status: number, message: string) { super(message) }
}

/** One request to threepipe cloud, with the person's key when there is one */
export async function api<T = any>(path: string, method = 'GET', body?: object): Promise<T> {
    const go = () => fetch(CLOUD + '/api/v1' + path, {method, headers: {...auth.key ? {authorization: 'Bearer ' + auth.key} : {},
        ...body instanceof Blob ? {'content-type': body.type} : body ? {'content-type': 'application/json'} : {}}, body: body instanceof Blob ? body : body && JSON.stringify(body)})
    let r = await go()
    if (r.status === 401 && auth.key) { // signed out somewhere else: as a visitor, one may still look
        auth.signOut()
        if (method === 'GET') r = await go()
    }
    const answer = await r.json().catch(() => ({}))
    if (!r.ok) throw new ApiError(r.status, answer.message ?? `threepipe cloud answered ${r.status}`)
    return answer
}
