import {APP_NAME} from '../name.js'
import {rigs} from '../recipes.js'
import {cleanName, parseSetup, readLighting} from '../setup.js'

/** Where a project's model comes from. A file of the person: the drive item with it (`Models/`), once it is saved there. */
export type ModelRef =
    | {type: 'sample', id: string}
    | {type: 'catalog', key: string, title: string}
    | {type: 'file', title: string, item?: string}

/** What the studio keeps of a project (app.js `studio.state()`): the photo as it is, the shots, and the film. */
export interface StudioState {
    size: number
    stage: string
    current: any
    shots: any[]
    selectedShot: number
    motion: any | null
}

/** `project.json` in the drive, and the draft on this device. One file for the whole project. */
export interface Project extends StudioState {
    format: 'threepipe-photo-studio'
    version: 1
    /** New with each save to the drive: another tab's or device's save is seen, never overwritten. */
    revision?: string
    name: string
    model: ModelRef
}

const STAGES = ['auto', 'Light box', 'Tabletop', 'Studio', 'Soundstage']

export function writeProject(state: StudioState, model: ModelRef, name: string): Project {
    return {format: 'threepipe-photo-studio', version: 1, name: cleanName(name), model, ...state}
}

/**
 * A project from a file. Every value the scene gets is checked (setup.js), whoever wrote the file: an unknown one is an
 * error, never passed on. `motion` is checked when Motion Studio opens it, against the model.
 */
export function readProject(data: any): Project {
    if (data?.format !== 'threepipe-photo-studio') throw new Error('This is not a project of ' + APP_NAME + '.')
    if (data.version !== 1) throw new Error('This project was made with a newer version. Reload the page to update.')
    const c = data.current
    const parsed = parseSetup({longAxisMeters: data.size, camera: c?.c, rig: c?.lighting, rotationRadians: c?.rot, finish: c?.variant, shots: data.shots}, rigs) as any
    const {shots, ...current} = parsed
    const m = data.model, text = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200
    let model: ModelRef
    if (m?.type === 'sample' && text(m.id)) model = {type: 'sample', id: m.id}
    else if (m?.type === 'catalog' && text(m.key)) model = {type: 'catalog', key: m.key, title: cleanName(m.title, 'Model')}
    else if (m?.type === 'file') model = {type: 'file', title: cleanName(m.title, 'Model'), ...text(m.item) ? {item: m.item} : {}}
    else throw new Error('This project does not say which model it uses.')
    return {
        format: 'threepipe-photo-studio', version: 1, name: cleanName(data.name), model,
        ...text(data.revision) ? {revision: data.revision} : {},
        size: data.size, stage: STAGES.includes(data.stage) ? data.stage : 'auto', current, shots,
        selectedShot: Number.isInteger(data.selectedShot) && data.selectedShot >= 0 && data.selectedShot < shots.length ? data.selectedShot : 0,
        motion: data.motion && typeof data.motion === 'object' ? data.motion : null,
    }
}

/** A lighting preset as a file: in the drive (`Presets/`) and in the catalog (kind `preset`). */
export interface LightingPreset {format: 'threepipe-photo-studio-preset', version: 1, type: 'lighting', title: string, lighting: any}

export function writePreset(title: string, lighting: any): LightingPreset {
    const name = cleanName(title)
    return {format: 'threepipe-photo-studio-preset', version: 1, type: 'lighting', title: name, lighting: {...lighting, title: name, solo: -1}}
}

export function readPreset(data: any): LightingPreset {
    if (data?.format !== 'threepipe-photo-studio-preset' || data.version !== 1 || data.type !== 'lighting') throw new Error('This is not a lighting preset.')
    const title = cleanName(data.title)
    return {format: 'threepipe-photo-studio-preset', version: 1, type: 'lighting', title, lighting: readLighting({...data.lighting, title})}
}
