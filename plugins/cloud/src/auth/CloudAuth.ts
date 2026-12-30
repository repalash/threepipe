/** What /api/v1/connect hands back in the URL fragment (services/cloud/src/connect.ts). */
interface Session {key: string, user: string, folder: string, api: string, exp: number}

const STORAGE_KEY = 'threepipeCloudSession'
/** The `state` of the sign-in that left this tab (sessionStorage), see {@link CloudAuth.handleRedirect} */
const STATE_KEY = 'threepipeCloudState'
/** The BroadcastChannel the popup's page answers on ({@link CloudAuth.finishPopup}): pages of one origin only */
const POPUP_CHANNEL = 'threepipeCloudSignIn'

export type SignInProvider = 'github' | 'google'

export interface CloudAuthOptions {
    /**
     * Keep the key in localStorage, for the next visit and other tabs, not only for this tab. Only for an app with an origin of
     * its own: on files.threepipe.org every page could read it.
     */
    remember?: boolean
}

export interface SignInOptions {
    /** `drive` asks for the whole drive instead of the app's own folder. */
    access?: 'app' | 'drive'
    /** Show the approval again. */
    prompt?: boolean
    /** Straight to GitHub or Google, for an app with its own buttons, without threepipe cloud's sign-in page. */
    provider?: SignInProvider
}

/**
 * `cloud.auth`: Sign in with threepipe. The app sends the person to threepipe cloud (`signIn()`), they approve it once,
 * and come back to the same page with a key in the URL fragment, which `handleRedirect()` (called when the plugin is
 * added) reads and removes from the address bar.
 *
 * The key works for 24 hours, on the person's drive only, inside the folder the app was given (`Apps/<app>`, made on
 * the first approval; `folder` is its id), or the whole drive with `access: 'drive'` (`folder` is `*`). It is kept in sessionStorage when
 * the page has it; pages on files.threepipe.org run sandboxed without storage, so call `signIn()` on load there: once
 * approved it comes straight back.
 *
 * `signIn()` keeps a random `state` in sessionStorage and the cloud sends it back with the key; `handleRedirect()` takes
 * only a key that brings it back, so a link with someone else's key in its fragment does not sign the page in. A page
 * without storage (sandboxed) cannot keep the state, so it asks the person before it takes a key
 * ({@link confirmUnverified}), naming the account the key belongs to.
 */
export class CloudAuth {
    private _s: Session | null = null

    /**
     * Asked when a page without storage (sandboxed) gets a key in its URL: such a page cannot tell a sign-in it started
     * from a link with someone else's key, which would put the person's saves, shares and reports in that account.
     * `account` is the email the key was issued to, read from the key itself (a link can change `tp_cloud_user`, not
     * that), or `''` when the key names none. Return `true` to sign in. Default: the browser's `confirm()`; `false`
     * where it is not available (a sandbox without `allow-modals`). Set it to show the app's own dialog.
     */
    confirmUnverified: (account: string) => boolean = account => {
        try {
            return typeof confirm === 'function' && confirm(`Sign in to threepipe cloud as ${account || 'an account this page cannot name'}?\n\n` +
                'This page cannot check that you started this sign-in. Press Cancel unless you just signed in.')
        } catch {
            return false
        }
    }

    /** With `remember`: the person signed in or out in another tab, and this one followed. */
    onChange?: () => void

    constructor(private _endpoint: () => string, private _options: CloudAuthOptions = {}) {
        this._read()
        if (_options.remember && typeof addEventListener === 'function') addEventListener('storage', e => {
            if (e.key !== STORAGE_KEY && e.key !== null) return // null: all of it was cleared
            const was = this.email
            this._read()
            if (this.email !== was) this.onChange?.() // not for a new key of the same account
        })
    }

    private _read() {
        this._s = null
        try {
            const s = JSON.parse(this._storage().getItem(STORAGE_KEY) || 'null') as Session | null
            if (s && s.exp * 1000 > Date.now() && s.api === this._endpoint().replace(/\/+$/, '')) this._s = s
        } catch { /* no storage on this page (sandboxed) */ }
    }

    private _storage() {
        return this._options.remember ? localStorage : sessionStorage
    }

    /** The key to send as `Authorization: Bearer <key>`, while it is valid. */
    get key(): string | undefined {
        return this._s && this._s.exp * 1000 > Date.now() ? this._s.key : undefined
    }

    get signedIn(): boolean {
        return !!this.key
    }

    /** The signed-in person's username. */
    get user(): string | undefined {
        return this.key ? this._s!.user : undefined
    }

    /** The signed-in person's email. */
    get email(): string | undefined {
        return this.key ? accountOf(this.key) || undefined : undefined
    }

    /** The id of the drive folder the key may use (and below), or `*` for the whole drive. */
    get folder(): string | undefined {
        return this.key ? this._s!.folder : undefined
    }

    /**
     * Goes to threepipe cloud to sign in and approve this app, and comes back to `returnUrl` (default: this page).
     */
    signIn(o: SignInOptions & {returnUrl?: string} = {}): void {
        const ret = o.returnUrl ?? location.href.replace(/#.*$/, '')
        let state: string | undefined
        try {
            state = randomState()
            sessionStorage.setItem(STATE_KEY, state)
        } catch {
            state = undefined // no storage on this page (sandboxed): nothing to check the answer against
        }
        location.assign(this._connectUrl(ret, o, state))
    }

    private _connectUrl(ret: string, o: Omit<SignInOptions, 'prompt'> & {prompt?: boolean | 'none'}, state?: string) {
        const q = new URLSearchParams({
            return: ret, ...o.access === 'drive' ? {access: 'drive'} : {}, ...o.prompt ? {prompt: o.prompt === true ? 'consent' : o.prompt} : {},
            ...o.provider ? {provider: o.provider} : {}, ...state ? {state} : {},
        })
        return `${this._endpoint().replace(/\/+$/, '')}/api/v1/connect?${q}`
    }

    /**
     * Signs in in a small window, so this page stays as it is. Call it in the click itself, or the browser blocks the window.
     * `returnUrl` is a page of the app on this origin that only calls {@link CloudAuth.finishPopup}. Resolves with `blocked`
     * when there is no window (then use {@link signIn}), and never when the person closes it: the button works again, and a
     * new call replaces the one before.
     */
    signInPopup(o: SignInOptions & {returnUrl: string}): Promise<'signed-in' | 'denied' | 'blocked'> {
        const state = randomState()
        const [w, h] = [500, 680]
        const at = `left=${Math.max(0, screenX + (outerWidth - w) / 2)},top=${Math.max(0, screenY + (outerHeight - h) / 2)}`
        // the same name: a second click uses the window that is open
        const popup = window.open(this._connectUrl(o.returnUrl, o, state), 'threepipeCloudSignIn', `popup,width=${w},height=${h},${at}`)
        if (!popup) return Promise.resolve('blocked')
        this._popup?.close()
        const channel = this._popup = new BroadcastChannel(POPUP_CHANNEL)
        return new Promise(resolve => {
            channel.onmessage = e => {
                const p = new URLSearchParams(String(e.data))
                if (p.get('tp_cloud_state') !== state) return // another tab's sign-in
                const result = this._take(p)
                if (!result) return
                channel.close()
                resolve(result)
            }
        })
    }
    private _popup?: BroadcastChannel

    /**
     * Follows threepipe cloud, where one sign-in counts for every app: signs in here when the person is signed in there, and
     * out when they are not. Nothing is shown: a hidden frame asks. `returnUrl` as for {@link signInPopup}. Call it when the app
     * opens or is looked at again. Resolves with whether the account changed; without an answer all stays as it is.
     */
    async follow(o: Omit<SignInOptions, 'prompt' | 'provider'> & {returnUrl: string}): Promise<boolean> {
        const state = randomState(), key = this.key, account = this.email
        const channel = new BroadcastChannel(POPUP_CHANNEL), frame = document.createElement('iframe')
        const answer = await new Promise<URLSearchParams | null>(resolve => {
            setTimeout(resolve, 15000, null)
            channel.onmessage = e => {
                const p = new URLSearchParams(String(e.data))
                if (p.get('tp_cloud_state') === state) resolve(p)
            }
            frame.hidden = true
            frame.src = this._connectUrl(o.returnUrl, {access: o.access, prompt: 'none'}, state)
            document.body.append(frame)
        })
        channel.close()
        frame.remove()
        if (!answer || this.key !== key) return false // the person signed in or out meanwhile
        if (this._take(answer) === 'denied') this.signOut()
        return this.email !== account
    }

    /** For the page `signInPopup()` and `follow()` come back to: hands the answer in its URL to the app's page, and closes the window. */
    static finishPopup(): void {
        const channel = new BroadcastChannel(POPUP_CHANNEL)
        channel.postMessage(location.hash.slice(1))
        history.replaceState(null, '', location.pathname)
        setTimeout(() => window.close(), 50) // the message is on its way
    }

    /** Forgets the key on this page. To remove the app's access for good, revoke it in Apps & keys (<endpoint>/account). */
    signOut(): void {
        this._s = null
        try { this._storage().removeItem(STORAGE_KEY) } catch { /* no storage */ }
    }

    /**
     * Signs out here and of threepipe cloud, so {@link follow} signs every other app out too. For threepipe's own apps: the cloud
     * takes it from no other. Rejects when the cloud cannot be reached.
     */
    async signOutEverywhere(): Promise<void> {
        this.signOut()
        await fetch(this._endpoint().replace(/\/+$/, '') + '/api/v1/sign-out', {method: 'POST', mode: 'no-cors', credentials: 'include'})
    }

    /**
     * Reads the key from the URL fragment after `signIn()` and removes it from the address bar. Returns 'signed-in',
     * 'denied' (the person pressed Cancel) or null (nothing in the fragment, or a key this page did not ask for: no
     * matching `state`, or from another endpoint).
     */
    handleRedirect(): 'signed-in' | 'denied' | null {
        if (typeof location === 'undefined' || !location.hash) return null
        const p = new URLSearchParams(location.hash.slice(1))
        const key = p.get('tp_cloud_key'), denied = p.get('tp_cloud_error')
        if (!key && !denied) return null
        history.replaceState(history.state, '', location.pathname + location.search)
        let expected: string | null | undefined // undefined: this page has no storage, so no state to check
        try {
            expected = sessionStorage.getItem(STATE_KEY)
            sessionStorage.removeItem(STATE_KEY)
        } catch { /* sandboxed page */ }
        if (expected !== undefined && (!expected || p.get('tp_cloud_state') !== expected)) {
            console.warn('CloudAuth: ignored a sign-in this page did not start (its state does not match)')
            return null
        }
        return this._take(p, expected === undefined)
    }

    /** Takes the key of an answer, if it is from this endpoint. `ask`: its state could not be checked, so the person is asked. */
    private _take(p: URLSearchParams, ask = false): 'signed-in' | 'denied' | null {
        const key = p.get('tp_cloud_key')
        if (!key) return p.get('tp_cloud_error') ? 'denied' : null
        const api = this._endpoint().replace(/\/+$/, '')
        const from = (p.get('tp_cloud_api') || api).replace(/\/+$/, '')
        if (from !== api) {
            console.warn('CloudAuth: ignored a key from another endpoint', from)
            return null
        }
        if (ask && !this.confirmUnverified(accountOf(key))) {
            console.warn('CloudAuth: ignored a sign-in this page could not check, which was not confirmed')
            return null
        }
        this._s = {key, user: p.get('tp_cloud_user') || '', folder: p.get('tp_cloud_folder') || '', api, exp: expiry(key)}
        try { this._storage().setItem(STORAGE_KEY, JSON.stringify(this._s)) } catch { /* no storage */ }
        return 'signed-in'
    }
}

const randomState = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')

/** The claims of a JWT (not verified: the cloud checks the signature of every request), or `{}`. */
function claims(jwt: string): Record<string, unknown> {
    try {
        const c = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
        return c && typeof c === 'object' ? c : {}
    } catch {
        return {} // not a JWT
    }
}

/** The `exp` of a JWT, in seconds; now + 1 h when it cannot be read. */
function expiry(jwt: string): number {
    const exp = claims(jwt).exp
    return typeof exp === 'number' ? exp : Math.floor(Date.now() / 1000) + 3600
}

/**
 * The account a key was issued to: its `sub`, the account's email (services/cloud mintKey). A changed claim breaks the
 * signature, so the key would not work for it.
 */
function accountOf(jwt: string): string {
    const sub = claims(jwt).sub
    return typeof sub === 'string' ? sub : ''
}
