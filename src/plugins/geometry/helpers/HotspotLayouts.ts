import {type HotspotLayout, type HotspotRect, mulberry32} from './HotspotUV'

export interface HotspotLayoutGeneratorOptions {
    /** Cells per side of the grid the rectangles snap to (a power of two). Default 16. */
    grid?: number
    /** Seed of the random cuts: the same seed gives the same layout. Default 1. */
    seed?: number
    /** Longest side of a rectangle, in cells. Default grid / 2. */
    largest?: number
    /** Highest aspect ratio of a rectangle (a power of two). Default 8. */
    maxAspect?: number
    /**
     * Heights in cells of full-width rows at the top (strips for long edges, trims). The rest of the texture is cut
     * into rectangles. Default none.
     */
    trimRows?: number[]
    /**
     * Heights in cells of rows at the bottom cut into strips of `maxAspect`:1 (for bevels and thin sides, which the
     * cuts alone rarely make). Default none.
     */
    stripRows?: number[]
    /** Shortest side of a rectangle, in cells. Default 1. */
    minSize?: number
    /** How often a rectangle that could be kept is cut again, 0–1: higher gives more, smaller rectangles. Default 0.5. */
    detail?: number
    /** {@link HotspotLayout.worldSize} of the layout. Default 4. */
    worldSize?: number
    /** {@link HotspotLayout.padding} of the layout. Default 2 / 1024. */
    padding?: number
}

/**
 * Generates a hotspot layout: the texture is cut, again and again, into rectangles on a grid, until each has a
 * power-of-two aspect ratio (1:1, 2:1, 4:1 … up to `maxAspect`) and is no longer than `largest`. Rows across the whole
 * width can be kept at the top for trims. The same options and seed give the same layout.
 */
export function generateHotspotLayout(options: HotspotLayoutGeneratorOptions = {}): HotspotLayout {
    const grid = options.grid ?? 16
    const largest = options.largest ?? grid / 2
    const maxAspect = options.maxAspect ?? 8
    const detail = Math.min(1, Math.max(0, options.detail ?? 0.5))
    const random = mulberry32(options.seed ?? 1)
    const cells: [number, number, number, number][] = []

    let top = 0
    for (const h of options.trimRows ?? []) {
        if (h <= 0 || top + h > grid) continue
        cells.push([0, top, grid, h])
        top += h
    }

    const unit = Math.max(1, options.minSize ?? 1)
    const isPow2 = (n: number) => Number.isInteger(n) && n > 0 && (n & n - 1) === 0
    const keep = (w: number, h: number) => {
        const ratio = Math.max(w, h) / Math.min(w, h)
        return isPow2(ratio) && ratio <= maxAspect && Math.max(w, h) <= largest
    }
    const split = (x: number, y: number, w: number, h: number) => {
        // big rectangles are cut more often than small ones, so the sizes mix
        const size = Math.min(1, w * h / (largest * largest))
        if (keep(w, h) && random() >= detail * Math.sqrt(size)) {
            cells.push([x, y, w, h])
            return
        }
        const vertical = w > h || w === h && random() < 0.5 // across the long side
        const length = (vertical ? w : h) / unit
        let cut: number // in units
        if (isPow2(length)) {
            // a half, or a quarter at either end (the other part is cut again into a half and a quarter)
            if (length >= 4 && random() < 0.35) cut = random() < 0.5 ? length / 4 : length * 3 / 4
            else cut = length / 2
        } else cut = 2 ** Math.floor(Math.log2(length)) // the largest power of two that fits
        if (length < 2 || cut < 1 || cut >= length) { // nothing to cut
            cells.push([x, y, w, h])
            return
        }
        cut *= unit
        if (vertical) {
            split(x, y, cut, h)
            split(x + cut, y, w - cut, h)
        } else {
            split(x, y, w, cut)
            split(x, y + cut, w, h - cut)
        }
    }
    let bottom = grid
    for (const h of options.stripRows ?? []) {
        if (h <= 0 || bottom - h < top) continue
        bottom -= h
        // strips of maxAspect:1, the rest of the row as the largest power of two lengths that fit
        for (let x = 0; x < grid;) {
            const length = Math.min(h * maxAspect, 2 ** Math.floor(Math.log2(grid - x)))
            cells.push([x, bottom, length, h])
            x += length
        }
    }
    if (top < bottom) split(0, top, grid, bottom - top)

    cells.sort((p, q) => p[1] - q[1] || p[0] - q[0]) // named in reading order
    const rects: HotspotRect[] = cells.map(([x, y, w, h], i) => ({name: rectName(i), x: x / grid, y: y / grid, w: w / grid, h: h / grid}))
    return {worldSize: options.worldSize ?? 4, padding: options.padding ?? 2 / 1024, rects}
}

/** A, B … Z, AA, AB … */
function rectName(i: number) {
    let name = ''
    for (let n = i; n >= 0; n = Math.floor(n / 26) - 1) name = String.fromCharCode(65 + n % 26) + name
    return name
}

/** A hand made layout on a 16 x 16 grid: 2 x 2 m panels down to 8:1 strips for bevels (the texture covers 4 x 4 m) */
const basicLayout: HotspotLayout = {
    worldSize: 4,
    padding: 2 / 1024,
    rects: ([
        [0, 0, 8, 8], [8, 0, 8, 4], [8, 4, 4, 4], [12, 4, 4, 2], [12, 6, 4, 2],
        [0, 8, 4, 8], [4, 8, 4, 4], [4, 12, 4, 2], [4, 14, 2, 2], [6, 14, 2, 2],
        [8, 8, 8, 1], [8, 9, 8, 1], [8, 10, 8, 2], [8, 12, 4, 4], [12, 12, 4, 2], [12, 14, 4, 1], [12, 15, 4, 1],
    ] as const).map(([x, y, w, h], i) => ({name: rectName(i), x: x / 16, y: y / 16, w: w / 16, h: h / 16})),
}

/**
 * Ready made hotspot layouts, to draw a guide image from ({@link hotspotGuideSVG}) or to use with a texture made
 * for them. Each returns a new copy.
 * - `basic`: 17 rectangles, 2 x 2 m panels down to 8:1 strips (16 x 16 grid, the texture covers 4 x 4 m)
 * - `large-panels`: big panels for walls and floors, and a row of strips (8 x 8 grid, the texture covers 8 x 8 m)
 * - `fine`: smaller panels and three rows of strips, for detailed props (32 x 32 grid, 4 x 4 m)
 * - `trims-and-panels`: three full-width rows at the top for long edges, panels and a row of strips below (16 x 16 grid, 4 x 4 m)
 */
export const hotspotLayoutPresets: Record<string, () => HotspotLayout> = {
    'basic': () => JSON.parse(JSON.stringify(basicLayout)),
    'large-panels': () => generateHotspotLayout({grid: 8, largest: 4, seed: 3, detail: 0.6, stripRows: [1], worldSize: 8}),
    'fine': () => generateHotspotLayout({grid: 32, largest: 16, minSize: 2, seed: 5, detail: 0.8, stripRows: [1, 1, 2]}),
    'trims-and-panels': () => generateHotspotLayout({grid: 16, largest: 8, seed: 2, detail: 0.5, trimRows: [1, 1, 2], stripRows: [1]}),
}

export interface HotspotGuideOptions {
    /** Width and height of the image in pixels. Default 1024. */
    size?: number
    /** Width of the lines between the rectangles, in pixels. Default 3. */
    lineWidth?: number
    /** Fill of the rectangles: a color, or a function of the rectangle and its index. Default white. */
    fill?: string | ((rect: HotspotRect, index: number) => string)
    /** Color of the lines. Default black. */
    line?: string
    /**
     * Write the name of each rectangle and an arrow to its top. For people and for checking the mapping (as a texture),
     * not for an image model, which would paint the letters. Default false.
     */
    labels?: boolean
}

/**
 * A guide image of a layout, as an SVG string: the rectangles with lines between them. Give it to an image model with
 * a prompt (for example "a concrete hotspot texture, one panel with worn edges in each rectangle") to get a texture
 * that fits the layout, or paint over it. Works in Node.js too.
 */
export function hotspotGuideSVG(layout: HotspotLayout, options: HotspotGuideOptions = {}): string {
    const size = options.size ?? 1024
    const lineWidth = options.lineWidth ?? 3
    const line = options.line ?? '#000'
    const fill = options.fill ?? '#fff'
    const round = (n: number) => Math.round(n * 1000) / 1000
    const parts: string[] = []
    layout.rects.forEach((r, i) => {
        const x = round(r.x * size), y = round(r.y * size), w = round(r.w * size), h = round(r.h * size)
        const color = typeof fill === 'function' ? fill(r, i) : fill
        parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${escapeXml(color)}" stroke="${escapeXml(line)}" stroke-width="${lineWidth}"/>`)
        if (options.labels) {
            const font = round(Math.min(w, h) * 0.45)
            const label = (r.name ?? String(i)) + '↑'
            parts.push(`<text x="${round(x + w / 2)}" y="${round(y + h / 2)}" font-family="sans-serif" font-weight="bold" font-size="${font}" fill="${escapeXml(line)}" text-anchor="middle" dominant-baseline="central">${escapeXml(label)}</text>`)
        }
    })
    // the outer border as wide as the inner lines (a rect's stroke is half outside the image)
    parts.push(`<rect x="0" y="0" width="${size}" height="${size}" fill="none" stroke="${escapeXml(line)}" stroke-width="${lineWidth * 2}"/>`)
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
        `<rect width="${size}" height="${size}" fill="${escapeXml(typeof fill === 'string' ? fill : '#fff')}"/>${parts.join('')}</svg>`
}

function escapeXml(s: string) {
    return s.replace(/[<>&"']/g, c => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', '\'': '&apos;'})[c]!)
}
