/**
 * Where to look for a Blender Image's external file, relative to the `.blend`.
 *
 * - `//…`, Blender's relative path (`BLI_path_abs` with the `.blend`'s folder): the rest, `\` as `/`.
 * - A path absolute on the author's disk (`/Users/…`, `C:\…`, `\\server\share\…`): it can't be fetched from the web,
 *   and resolved against a URL it lands on the site root (`/Users/…`) or reads as a scheme (`C:`). Like Blender's
 *   Find Missing Files (`BKE_bpath_missing_files_find`, by file name), its file name is looked for next to the
 *   `.blend`.
 * - Anything else (a path relative to Blender's working directory): as it is, relative to the `.blend`.
 *
 * Tested in `tests/image-path.test.ts`.
 */
export function blenderImagePath(blenderPath: string): string {
    // `//` is checked on the path as written: a UNC path `\\server\…` would read as `//server/…` after the slashes turn
    if (blenderPath.startsWith('//')) return blenderPath.slice(2).replace(/\\/g, '/').replace(/^\.\//, '')
    const p = blenderPath.replace(/\\/g, '/')
    const absolute = p.startsWith('/') || /^[a-z]:\//i.test(p)
    if (absolute) return p.slice(p.lastIndexOf('/') + 1)
    return p.replace(/^\.\//, '')
}

/** How a missing image is named in the warning: where it was looked for, and the path as saved when that differs. */
export function blenderImageLabel(blenderPath: string, path = blenderImagePath(blenderPath)): string {
    return blenderPath.startsWith('//') || path === blenderPath ? path : `${path} (saved as ${blenderPath})`
}
