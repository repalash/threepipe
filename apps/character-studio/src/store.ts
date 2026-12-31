import {type Character, readCharacter} from './person'
import type {SavedAs} from './cloud'

const KEY = 'threepipe-character-studio'
export interface Draft {character: Character, saved?: SavedAs}

/** What was on the desk the last time, on this device. Pages without storage (the previews on the files host) forget it */
export function readDraft(): Draft | undefined {
    try {
        const d = JSON.parse(localStorage.getItem(KEY) ?? 'null')
        return d ? {character: readCharacter(d.character ?? d), saved: d.saved} : undefined
    } catch (e) {
        console.warn('Character Studio: no character from the last visit', (e as Error).message)
        return undefined
    }
}

/** Whether it could be kept */
export function writeDraft(d: Draft): boolean {
    try {
        localStorage.setItem(KEY, JSON.stringify(d))
        return true
    } catch {
        return false
    }
}
