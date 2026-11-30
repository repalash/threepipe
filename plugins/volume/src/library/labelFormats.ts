import {Color, SRGBColorSpace} from 'threepipe'
import type {VolumeLabelInput} from '../LabelTable'

/**
 * A label table read from a file: the look of each id.
 */
export interface ParsedLabelTable {
    labels: [number, VolumeLabelInput][]
    format: LabelTableFormat
}

/**
 * - `niivue`: NiiVue label colour maps, JSON `{R, G, B, A?, I?, labels?}` (channels 0..255, `I` the ids).
 * - `itksnap`: ITK-SNAP label descriptions, `IDX R G B A VIS MSH "LABEL"` (A 0..1).
 * - `slicer`: 3D Slicer colour tables (`.ctbl`, `.txt`), `id name R G B A` (A 0..255).
 * - `freesurfer`: FreeSurfer colour tables (`FreeSurferColorLUT.txt`), `id name R G B T`, where T is the
 *   transparency (0 is opaque).
 */
export type LabelTableFormat = 'niivue' | 'itksnap' | 'slicer' | 'freesurfer'

const rgb = (r: number, g: number, b: number) => `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`

/**
 * Read a label table file: a NiiVue label colour map (JSON), an ITK-SNAP label description, a 3D Slicer colour table
 * or a FreeSurfer colour table. The format is found from the content unless given. The Slicer and FreeSurfer text
 * tables have the same columns; the last is the alpha in Slicer and the transparency in FreeSurfer, so a table whose
 * header names FreeSurfer, or whose last column is 0 everywhere, is read as FreeSurfer.
 */
export function parseLabelTable(text: string, format?: LabelTableFormat): ParsedLabelTable {
    const trimmed = text.trim()
    if (format === 'niivue' || !format && trimmed.startsWith('{')) return {labels: parseNiiVueLabels(JSON.parse(trimmed)), format: 'niivue'}
    const lines = text.split(/\r?\n/)
    const rows = lines.map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    // ITK-SNAP: 7 numbers and the name in quotes
    const isSnap = (l: string) => /^\d+\s+\d+\s+\d+\s+\d+\s+[\d.]+\s+\d+\s+\d+\s+"/.test(l)
    if (format === 'itksnap' || !format && rows.length && rows.every(isSnap)) return {labels: parseItkSnapLabels(rows), format: 'itksnap'}
    const table = rows.map(l => l.split(/\s+/)).filter(p => p.length >= 6 && /^\d+$/.test(p[0]))
    if (!table.length) throw new Error('parseLabelTable: no label found')
    let fmt = format
    if (!fmt) {
        const header = lines.filter(l => l.trim().startsWith('#')).join('\n')
        fmt = /freesurfer|No\.\s+Label Name/i.test(header) || table.every(p => Number(p[p.length - 1]) === 0) ? 'freesurfer' : 'slicer'
    }
    const labels: [number, VolumeLabelInput][] = table.map(p => {
        const n = p.length
        // the name may hold spaces: everything between the id and the four numbers
        const [r, g, b, a] = p.slice(n - 4).map(Number)
        const alpha = fmt === 'freesurfer' ? (255 - a) / 255 : a / 255
        const id = parseInt(p[0])
        return [id, {name: p.slice(1, n - 4).join(' '), color: rgb(r, g, b), opacity: alpha, visible: id !== 0 && alpha > 0}]
    })
    return {labels, format: fmt}
}

/**
 * NiiVue label colour map: ids `I` (default 0, 1, 2, ...), alpha `A` (default 255, and 0 for id 0), names `labels`.
 * As NiiVue colortables.ts (makeLabelLut), BSD-2-Clause.
 */
export function parseNiiVueLabels(cm: {R: number[], G: number[], B: number[], A?: number[], I?: number[], labels?: string[]}): [number, VolumeLabelInput][] {
    const n = cm.R?.length ?? 0
    if (!n || cm.G?.length !== n || cm.B?.length !== n) throw new Error('parseNiiVueLabels: R, G and B need the same length')
    const ids = cm.I && cm.I.length === n ? cm.I : Array.from({length: n}, (_, i) => i)
    // names per input entry, or per id over the dense range from the smallest id
    const min = Math.min(...ids)
    const dense = Math.max(...ids) - min + 1
    const name = (i: number) => cm.labels?.length === n ? cm.labels[i] : cm.labels?.length === dense ? cm.labels[ids[i] - min] : undefined
    return ids.map((id, i) => {
        const a = cm.A && cm.A.length === n ? cm.A[i] : id === 0 ? 0 : 255
        return [id, {name: name(i), color: rgb(cm.R[i], cm.G[i], cm.B[i]), opacity: a / 255, visible: a > 0}]
    })
}

/**
 * ITK-SNAP label description rows: `IDX -R- -G- -B- -A-- VIS MSH "LABEL"`, alpha 0..1, VIS 0 or 1.
 */
export function parseItkSnapLabels(rows: string[]): [number, VolumeLabelInput][] {
    const out: [number, VolumeLabelInput][] = []
    for (const row of rows) {
        const m = row.match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(\d+)\s+"(.*)"\s*$/)
        if (!m) continue
        const id = parseInt(m[1])
        out.push([id, {name: m[8], color: rgb(+m[2], +m[3], +m[4]), opacity: Math.min(1, +m[5]), visible: m[6] !== '0' && id !== 0}])
    }
    return out
}

/**
 * Write a label table as a 3D Slicer colour table (`id name R G B A`, names without spaces).
 */
export function toSlicerColorTable(labels: [number, {name: string, color: Color, opacity: number, visible: boolean}][]) {
    const b = (c: number) => Math.round(Math.min(1, Math.max(0, c)) * 255)
    const lines = ['# Color table file written by @threepipe/plugin-volume', `# ${labels.length} values`]
    const c = {r: 0, g: 0, b: 0}
    for (const [id, l] of labels) {
        l.color.getRGB(c, SRGBColorSpace)
        lines.push(`${id} ${l.name.replace(/\s+/g, '_') || 'label' + id} ${b(c.r)} ${b(c.g)} ${b(c.b)} ${l.visible ? b(l.opacity) : 0}`)
    }
    return lines.join('\n') + '\n'
}
