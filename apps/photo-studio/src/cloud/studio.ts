import type {StudioState} from './project'

/** A model in the studio's list (app.js `models`). */
export interface StudioModel {
    id: string
    title: string
    /** The person's own file, its catalog key, its item in their drive. */
    files?: File[]
    catalog?: string
    drive?: string
    cover?: string
}

/** What app.js gives to projects, the drive and the catalog (its `studio` object). */
export interface Studio {
    toast(text: string): void
    busy(): boolean
    subject(): StudioModel
    /** Everything a project keeps, as it is now; null while a model loads. */
    state(): StudioState | null
    lighting(): any
    /** The photo, as a small JPEG. */
    picture(size?: number): Promise<Blob | null>
    addModel(spec: Partial<StudioModel> & {title: string, url?: string, byline?: string, source?: string}): number
    sample(id: string): number
    show(i: number): void
    open(i: number, state: StudioState): Promise<boolean>
    fresh(i: number): Promise<boolean>
    addPreset(lighting: any, info: {key: string, from: 'mine' | 'catalog', item?: string}): number
    removePreset(i: number): void
    usePreset(i: number): void
    rigInfo(i: number): {key: string, from: string, item?: string} | undefined
    addRoom(id: string, name: string, thumb: string | null): void
    setRoom(id: string): Promise<void>
    onExport(fn: (blob: Blob, file: string) => void): void
}
