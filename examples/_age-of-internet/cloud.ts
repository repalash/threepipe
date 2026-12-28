/** Saved games in a database, so that one can go on with another device. Whoever has the code of a game can go on with it. Without a connection the game stays in this browser */
const AT = 'https://age-of-internet.app.teenyapp.com/api/saves/', LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export interface Kept {label: string, /** when it was saved (ms) */ at: number, data: string}
/** Twelve letters and digits that nobody can guess, without those that look alike */
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => LETTERS[b % LETTERS.length]).join('')
/** In groups of four, to read it to somebody or type it */
export const spelled = (code: string) => code.match(/.{1,4}/g)?.join('-') ?? ''
/** What somebody typed, without what does not belong to it. Nothing, if that is no code */
export function codeFrom(text: string): string | undefined {
    const code = text.toUpperCase().replace(/[^A-Z0-9]/g, '')
    return code.length === 12 && [...code].every(c => LETTERS.includes(c)) ? code : undefined
}
const ask = (what: 'store' | 'load', body: object) => fetch(AT + what, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body), signal: AbortSignal.timeout(8000)})

/** True when it is there */
export async function store(code: string, game: Kept): Promise<boolean> {
    try {
        return (await ask('store', {code, ...game})).ok
    } catch {
        return false
    }
}
/** The game with this code. `undefined`: there is none, `null`: no connection */
export async function fetchGame(code: string): Promise<Kept | undefined | null> {
    try {
        const r = await ask('load', {code})
        return r.ok ? await r.json() : r.status === 404 ? undefined : null
    } catch {
        return null
    }
}
