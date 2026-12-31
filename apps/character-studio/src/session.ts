import {auth, ChangedElsewhere, saveCharacter, type SavedAs} from './cloud'
import {type Character, Desk} from './person'
import {type Draft, writeDraft} from './store'
import type {Studio} from './studio'
import {ask} from './ui/ask'

/** The character on the desk, and where it is saved: on this device always, in the drive when someone is signed in */
export class Session {
    readonly desk: Desk
    /** Where the character on the desk is saved. Another one gets another place: a save that is still running keeps its own */
    private _place: {saved?: SavedAs}
    private _saving: Promise<void> = Promise.resolve()

    constructor(draft: Draft, private _toast: (text: string) => void) {
        this.desk = new Desk(draft.character)
        this._place = {saved: draft.saved}
        // what is on the desk is never lost, saved as a version or not
        this.desk.onChange(quick => { if (!quick) this._keep() })
    }

    /** Where it is in the drive */
    get saved(): SavedAs | undefined { return this._place.saved }

    private _keep() { return writeDraft({character: this.desk.character, saved: this.saved}) }

    /** Puts another character on the desk. Asks first when this one has changes that no version has */
    async open(character: Character, saved?: SavedAs): Promise<boolean> {
        const {desk} = this
        if (desk.changed && !await ask(`${desk.character.name} has changes that are not saved.`, `Open ${character.name}`)) return false
        this._place = {saved}
        desk.open(character)
        return true
    }

    /** An item of the drive was deleted: the next save makes a new one */
    deleted(item: string) {
        if (this.saved?.item !== item) return
        this._place.saved = undefined
        this._keep()
    }

    /** Saves a version of what is on the desk now, also when another character is opened meanwhile. One after the other */
    async save(studio: Studio): Promise<void> {
        const c = this.desk.save(), place = this._place, cover = auth.signedIn ? this._cover(studio).catch(() => null) : null
        return this._saving = this._saving.catch(() => { /* it was told */ }).then(async() => this._save(c, place, await cover))
    }

    private async _save(c: Character, place: {saved?: SavedAs}, cover: Blob | null) {
        const version = `Version ${String(c.revision).padStart(2, '0')}`, here = () => place === this._place
        if (!auth.signedIn) return this._toast(this._keep() ? `Saved on this device. ${version}` : 'Sign in to keep your characters. This preview forgets them')
        this._toast('Saving')
        try {
            place.saved = await saveCharacter(c, cover, place.saved)
            this._toast(`Saved to your drive. ${version}`)
        } catch (e) {
            if (!(e instanceof ChangedElsewhere)) throw e
            // never over what was saved elsewhere: this one becomes a character of its own
            const name = c.name + ' (copy)'
            place.saved = await saveCharacter({...c, name}, cover, undefined)
            if (here()) this.desk.rename(name)
            this._toast(e.message + ' Yours was saved as a copy')
        }
        if (here()) this._keep()
    }

    /** A square of the picture around the person */
    private async _cover(studio: Studio): Promise<Blob | null> {
        const still = await studio.still(4, 2), size = 480, c = document.createElement('canvas'), side = Math.min(still.width, still.height), middle = still.width * (0.5 + studio.sideNow())
        c.width = c.height = size
        c.getContext('2d')!.drawImage(still, Math.min(still.width - side, Math.max(0, middle - side / 2)), (still.height - side) / 2, side, side, 0, 0, size, size)
        still.close()
        return new Promise(done => { c.toBlob(done, 'image/jpeg', 0.85) })
    }
}
