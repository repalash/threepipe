// The preview files of a catalog row (render-catalog.mjs writes them, hevc-batch.mjs adds the Safari videos) and the
// row's URLs from them: a rebuilt catalog.json, or one whose previews changed after the render, gets its thumbnails,
// videos and counts back from the folder.
import fs from 'node:fs'
import path from 'node:path'

const FILES = 'https://files.threepipe.org'
/** The marker a finished render writes last in the folder (a dotfile: cloud:upload leaves it out) */
export const DONE = '.rendered'
/** render-hdris.mjs' marker of an environment's stills */
export const DONE_HDRI = '.rendered-hdri'
export const CODECS = {mp4: 'h264', webm: 'vp9', mov: 'hevc'}
/** the solid backgrounds of the turntables without alpha: the name in the file name, and the colour */
export const BACKGROUNDS = [['dark', '000000'], ['light', 'ffffff']]

/** The URLs of a row from the files in its folder, so a rebuilt catalog.json keeps what is rendered. */
export function setUrls(row, dir) {
    const url = name => `${FILES}/${row.previews}/${name}`
    const names = fs.existsSync(dir) ? fs.readdirSync(dir) : []
    // a finished render's marker: the counts of what the page loaded, the videos' aspect (render-examples: 16:9 pages)
    const done = names.includes(DONE) ? JSON.parse(fs.readFileSync(path.join(dir, DONE), 'utf8')) : {}
    const videos = names.flatMap(name => {
        const m = /^video-(\d+)(?:-(dark|light|alpha))?\.(mp4|webm|mov)$/.exec(name)
        if (!m) return []
        const width = parseInt(m[1])
        return [{url: url(name), width, height: done.video_aspect ? Math.round(width * done.video_aspect / 2) * 2 : width, size: fs.statSync(path.join(dir, name)).size, codec: CODECS[m[3]], alpha: m[2] === 'alpha', ...m[2] && m[2] !== 'alpha' ? {background: m[2], color: '#' + Object.fromEntries(BACKGROUNDS)[m[2]]} : {}}]
    })
    // thumb-<size>.webp (square) and thumb-<width>x<height>.webp (render-hdris' 4:3, layout polyhaven)
    const thumbnails = names.flatMap(name => {
        const m = /^thumb-(\d+)(?:x(\d+))?\.webp$/.exec(name)
        if (!m) return []
        const width = parseInt(m[1]), height = m[2] ? parseInt(m[2]) : width
        return [{url: url(name), width, height, size: fs.statSync(path.join(dir, name)).size, ...m[2] && row.kind === 'environment' ? {layout: 'polyhaven'} : {}}]
    })
    const metadata = JSON.parse(row.metadata ?? '{}')
    // render-hdris' stills of an environment, with the light it measured (its own marker)
    const hdri = names.includes(DONE_HDRI) ? JSON.parse(fs.readFileSync(path.join(dir, DONE_HDRI), 'utf8')) : {}
    const stats = row.measure ? done.stats : undefined
    // its materials need lights besides the environment map (Phong, Lambert): the render added them, an app should too
    if (done.needsLights) row.tags = JSON.stringify([...new Set([...JSON.parse(row.tags), 'needs-lights'])].sort())
    if (stats) {
        row.triangles = stats.triangles
        row.poly = stats.triangles < 50_000 ? 'low' : stats.triangles < 500_000 ? 'mid' : 'high' // as build-catalog's polyClass
        for (const key of ['vertices', 'points', 'meshes', 'materials', 'textures']) if (stats[key]) metadata[key] = stats[key]
        if (stats.animations?.length) metadata.animations = stats.animations
        const tags = new Set(JSON.parse(row.tags))
        if (stats.animations?.length) tags.add('animated')
        if (stats.textures) tags.add('textured')
        if (stats.points && !stats.triangles) tags.add('pointcloud')
        row.tags = JSON.stringify([...tags].sort())
    }
    // the exposure its preview was rendered with (auto for environments a source doesn't normalise), for apps to start from
    if (row.kind === 'environment') metadata.exposure = done.exposure ?? hdri.exposure ?? 1
    // and its light, measured by render-hdris (its marker keeps it; an older render-hdris wrote it in `.rendered`): a
    // rebuilt row gets it back
    if (row.kind === 'environment' && (hdri.light ?? done.light)) metadata.light = hdri.light ?? done.light
    if (videos.length) metadata.videos = videos
    if (thumbnails.length) metadata.thumbnails = thumbnails
    row.metadata = JSON.stringify(metadata)
    const named = list => list.find(n => names.includes(n))
    // thumb.webp and preview.mp4: an older render, until this model is rendered again
    const thumb = named(['thumb-512.webp', 'thumb.webp']), video = named(['video-512-dark.mp4', 'video-512.mp4', 'preview.mp4'])
    // our render replaces what the row had (a source's preview for linked HDRIs and materials); none yet: the row keeps it
    row.thumb_url = thumb ? url(thumb) : row.thumb_url ?? null
    row.video_url = video ? url(video) : row.video_url ?? null
    // every file of the last render is there: it wrote the marker last (a dotfile: cloud:upload leaves it out)
    return names.includes(DONE)
}

