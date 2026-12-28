// Immutable threepipe cloud folders of the homepage and the guides: models, lighting, previews and screenshots.
// Every page imports its URLs from here (ASSETS.md says what each file is). The studio examples (examples/studio-*) are
// deployed without the website sources, so they keep their own copies of these URLs; tests/unit/site-assets.test.ts
// checks that they name the same files. The examples gallery takes its pictures from the catalog's example rows.
const files = 'https://files.threepipe.org/a/'

/** The studio HDR (the logo in this folder is the old mark: the site's is website/public/logo.svg) */
export const studio = files + 'db7d18dc4fac0e5a/'
/** WebGI captures shown while a model loads (and the wide courtyard behind the copy) */
export const renderPosters = files + 'ad4bb57a77909813/'
/** WebGI captures of the models on their own, without their sets: the guides, and the source of the thumbnails */
export const modelPosters = files + '938e90205b60a7c4/'
/** The hero's model buttons: each loading preview trimmed to a 128 px square (`npm run home:thumbnails`) */
export const thumbnails = files + '7bd2491cc5671267/'
/** Screenshots of the Tweakpane Editor, the Catalog and docs pages */
export const shots = files + '0a1a6ff82d6c2a98/'
/** The standalone Editor with the studio lamp */
export const editorShot = files + 'f9f398a3386c8910/editor.webp'
/** The six homepage models, compressed with EXT_meshopt_compression (`npm run assets -- meshopt`) */
export const models = files + '18e9c5361d2bc3ea/'
export const environmentUrl = studio + 'studio.hdr'
/** The 3D sets around the five subjects, each in its subject's coordinates and without it, compressed as the models */
export const sets = files + '722a6aae7aa487c6/'

export function setUrl(name) {
    return sets + name + '.glb'
}

export function modelUrl(name) {
    return models + name + '.glb'
}

/** The uncompressed exports, for snippets with a plain ThreeViewer (no GLTFMeshOptDecodePlugin) */
export function sourceModelUrl(name) {
    return files + (name === 'courtyard' ? 'f513896ff66bb167/' : '91c98bcdd5ad51e0/') + name + '.glb'
}

/** wide: the whole page's width, for wide screens; else a phone's */
export function posterUrl(name, wide = false) {
    return renderPosters + name + (wide ? '-wide' : '') + '.webp'
}

export function modelPosterUrl(name) {
    return modelPosters + name + '.webp'
}

/** The Tweakpane Editor example with a homepage model in the studio lighting */
export function tweakpaneEditorUrl(name, base = '/examples/') {
    return base + 'tweakpane-editor/?m=' + modelUrl(name) + '&env=' + environmentUrl
}

/** The standalone threepipe Editor with a homepage model */
export function editorUrl(name) {
    return 'https://editor.threepipe.org/?m=' + encodeURIComponent(modelUrl(name))
}
