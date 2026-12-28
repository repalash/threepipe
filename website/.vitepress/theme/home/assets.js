// Immutable threepipe cloud folders of the homepage and the guides: models, lighting, previews and screenshots.
// Every page imports its URLs from here (ASSETS.md says what each file is). The studio examples (examples/studio-*) are
// deployed without the website sources, so they keep their own copies of these URLs; tests/unit/site-assets.test.ts
// checks that they name the same files. The examples gallery takes its pictures from the catalog's example rows.
const files = 'https://files.threepipe.org/a/'

/** The studio HDR (the logo in this folder is the old mark: the site's is website/public/logo.svg) */
export const studio = files + 'db7d18dc4fac0e5a/'
/** WebGI captures shown while a model loads (and the wide courtyard behind the copy) */
export const renderPosters = files + '938e90205b60a7c4/'
/** The hero's model buttons: each loading preview trimmed to a 128 px square (`npm run home:thumbnails`) */
export const thumbnails = files + '7bd2491cc5671267/'
/** Screenshots of the Tweakpane Editor, the Catalog and docs pages */
export const shots = files + '0a1a6ff82d6c2a98/'
/** The standalone Editor with the studio lamp */
export const editorShot = files + 'f9f398a3386c8910/editor.webp'
/** The six homepage models, compressed with EXT_meshopt_compression (`npm run assets -- meshopt`) */
export const models = files + '18e9c5361d2bc3ea/'
export const environmentUrl = studio + 'studio.hdr'
/** The AI-generated backdrops behind the studio subjects (home.css reads them as --backdrop) */
export const backdrops = {
    lamp: files + '463c7eb105e0bb4f/set2.webp',
    coupe: files + '463c7eb105e0bb4f/set0.webp',
    copper: files + '463c7eb105e0bb4f/set1.webp',
    olive: files + '3049714fc40af2f0/olive.webp',
    pagoda: files + '3049714fc40af2f0/pagoda.webp',
}

/**
 * The 3D set around a subject: scene name -> GLB, in the subject's own coordinates and without the subject. A scene
 * with a set has a plain gradient behind it; one without still shows its flat backdrop above.
 */
export const sets = {}

export function modelUrl(name) {
    return models + name + '.glb'
}

/** The uncompressed exports, for snippets with a plain ThreeViewer (no GLTFMeshOptDecodePlugin) */
export function sourceModelUrl(name) {
    return files + (name === 'courtyard' ? 'f513896ff66bb167/' : '91c98bcdd5ad51e0/') + name + '.glb'
}

export function posterUrl(name) {
    return renderPosters + name + '.webp'
}

/** The Tweakpane Editor example with a homepage model in the studio lighting */
export function tweakpaneEditorUrl(name, base = '/examples/') {
    return base + 'tweakpane-editor/?m=' + modelUrl(name) + '&env=' + environmentUrl
}

/** The standalone threepipe Editor with a homepage model */
export function editorUrl(name) {
    return 'https://editor.threepipe.org/?m=' + encodeURIComponent(modelUrl(name))
}
