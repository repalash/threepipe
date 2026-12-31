import {CloudAuth, type SignInProvider} from '@threepipe/plugin-cloud/auth/CloudAuth'
import {CloudDrive, CloudDriveError, type DriveItem} from '@threepipe/plugin-cloud/drive/CloudDrive'
import {CLOUD} from './endpoint'
import {type Character, readCharacter} from './person'

/** The account. Kept between visits on the studio's own site; on the files host (previews) every page shares the storage */
export const auth = new CloudAuth(() => CLOUD, {remember: location.host !== 'files.threepipe.org'})
const drive = new CloudDrive(() => CLOUD, auth)

/** The one page that threepipe cloud sends this site's key to (OWN_APPS in services/cloud) */
const SIGNED_IN = 'signed-in.html', BACK = 'character-studio-back'
const page = () => new URL(SIGNED_IN, document.baseURI).href
/** A preview on the files host has no window to talk to, and no storage */
const sandboxed = () => self.origin === 'null'

let options: Promise<SignInProvider[]> | undefined
/** The providers that are set up, Google first */
export const providers = () => options ??= fetch(CLOUD + '/api/v1/sign-in-options').then(async r => r.json())
    .then((o: {google?: boolean}): SignInProvider[] => [...o.google ? ['google' as const] : [], 'github'])
    .catch(() => {
        options = undefined // asked again next time
        return ['github']
    })

/** Signs in in a small window. Call it in the click itself. Where no window can open the page goes there itself: the draft is kept on the device */
export async function signIn(provider: SignInProvider): Promise<'signed-in' | 'denied' | 'left'> {
    const result = sandboxed() ? 'blocked' : await auth.signInPopup({provider, returnUrl: page()})
    if (result !== 'blocked') return result
    if (sandboxed()) auth.signIn({provider})
    else {
        sessionStorage.setItem(BACK, location.href)
        auth.signIn({provider, returnUrl: page()})
    }
    return 'left'
}

/** On the page that the key comes to: hands it to the window of the studio, or takes it here and goes back */
export function finishSignIn() {
    const back = sessionStorage.getItem(BACK), answer = location.href
    if (back) {
        sessionStorage.removeItem(BACK)
        if (auth.handleRedirect()) {
            location.replace(back)
            return
        }
        history.replaceState(null, '', answer) // the answer of a window opened from that tab, not of the tab
    }
    CloudAuth.finishPopup()
}

/** When the page opens: takes a key that came with it, and follows the threepipe account. Whether something changed */
export async function arrive(): Promise<boolean> {
    if (auth.handleRedirect()) return true
    return !sandboxed() && auth.follow({returnUrl: page()})
}

export async function signOut() {
    folders = undefined
    if (sandboxed()) auth.signOut()
    else await auth.signOutEverywhere()
}

// ---- characters in the drive: Apps/<this site>/Characters/, an item each: character.json and its picture

const FILE = 'character.json', COVER = 'cover.jpg', FOLDER = 'Characters'
/** The character in the drive is not the one that was read here: another tab or device saved it */
export class ChangedElsewhere extends Error {}
/** Where a character is saved, and the version that is there */
export interface SavedAs {item: string, stamp: string, /** Whose drive it is in */ account?: string}

let folders: Promise<string> | undefined, of: string | undefined
async function folder(): Promise<string> {
    if (of !== auth.email) folders = undefined
    of = auth.email
    const find = async() => (await drive.list()).folders.find(f => f.name === FOLDER)?.id
    folders ??= find().then(async id => {
        if (id) return id
        try {
            return (await drive.newFolder(FOLDER)).id
        } catch (e) {
            // another tab made it meanwhile
            const there = e instanceof CloudDriveError && e.status === 409 ? await find() : undefined
            if (!there) throw e
            return there
        }
    })
    return folders.catch(e => {
        folders = undefined
        throw e
    })
}
const json = (data: unknown) => new Blob([JSON.stringify(data)], {type: 'application/json'})

export async function listCharacters(): Promise<DriveItem[]> {
    return (await drive.list(await folder())).items.sort((a, b) => b.updated.localeCompare(a.updated))
}

/** Saves over `saved`, unless it is in the drive of someone else, or was deleted: then as a new one */
export async function saveCharacter(c: Character, cover: Blob | null, saved: SavedAs | undefined): Promise<SavedAs> {
    if (saved && saved.account !== auth.email) saved = undefined
    const stamp = crypto.randomUUID(), file = json({...c, stamp})
    if (!saved) return {item: (await drive.saveFolder(c.name, [{path: FILE, blob: file}, ...cover ? [{path: COVER, blob: cover}] : []], {folder: await folder(), entry: FILE})).id, stamp, account: auth.email}
    const changed = () => new ChangedElsewhere('This character was changed in another tab or on another device.')
    const found = await drive.readTagged(saved.item, FILE).catch(e => {
        if (e instanceof CloudDriveError && e.status === 404) return undefined
        throw e
    })
    if (!found) return saveCharacter(c, cover, undefined)
    const {blob, etag} = found, there = JSON.parse(await blob.text())
    if (there.stamp !== saved.stamp) throw changed()
    try {
        await drive.write(saved.item, FILE, file, {ifMatch: etag})
    } catch (e) {
        throw e instanceof CloudDriveError && e.status === 412 ? changed() : e
    }
    // the character is saved now: its picture and its name in the list may come with the next one
    if (cover) await drive.write(saved.item, COVER, cover).catch(e => console.warn('Character Studio: no picture saved', e))
    if (there.name !== c.name) await drive.rename(saved.item, c.name).catch(e => console.warn('Character Studio: not renamed', e))
    return {item: saved.item, stamp, account: auth.email}
}

export async function openCharacter(item: string): Promise<{character: Character, saved: SavedAs}> {
    const data = JSON.parse(await (await drive.read(item, FILE)).text())
    return {character: readCharacter(data), saved: {item, stamp: String(data.stamp ?? ''), account: auth.email}}
}
export const coverOf = async(item: string) => URL.createObjectURL(await drive.read(item, COVER))
export const removeCharacter = async(item: string) => drive.remove(item)

/** What to tell a person about an error of the drive */
export function messageOf(e: unknown): string {
    if (e instanceof CloudDriveError) {
        if (e.status === 413) return 'Your storage is full.'
        if (e.status === 401) return 'Sign in again to save.'
        if (e.status === 429 || e.status === 503) return 'The server is busy. Try again in a moment.'
        return e.message.replace(/^cloud\.drive: /, '')
    }
    if (e instanceof TypeError) return 'No connection. Check the internet.'
    return e instanceof Error ? e.message : String(e)
}

/** A CloudFeedback of the plugin, loaded when it is asked for */
let feedback: Promise<any> | undefined
export async function openFeedback(context: () => unknown) {
    const f = await (feedback ??= import('@threepipe/plugin-cloud/feedback/CloudFeedback').then((m: any) => {
        const made = new m.CloudFeedback(() => ({url: CLOUD + '/api/v1/projects/threepipe/reports', key: auth.key}), () => undefined)
        made.surface = 'character-studio'
        made.theme = 'dark'
        // threepipe cloud's Turnstile widget, for people who are not signed in; on other hosts Cloudflare's test key
        made.turnstileSiteKey = /(^|\.)threepipe\.org$/.test(location.hostname) ? '0x4AAAAAAFuUZfUeibtFpAEr' : '1x00000000000000000000AA'
        made.toasts = false
        made.log.install()
        return made
    }))
    f.addContext('character', {label: 'The settings of the character', collect: context})
    await f.open({title: 'Character Studio feedback', type: 'idea'})
}
