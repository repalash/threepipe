/* The catalog page (/catalog, src/catalogPage.ts): the public catalog through its API (src/catalog.ts, /api/v1/catalog/..., no
   sign-in), the counts from its summary. Everything about the view is in the URL (?kind, q, source, license, order, tag,
   a), so a search or an asset can be shared and the back button works. Each kind of asset has its viewer (VIEWERS): its
   card, its live view in the asset panel (threepipe loads on demand for the 3D ones), its controls and its code. Catalog
   strings go through esc(); events are bound by data attributes. Shared parts: ui.client.js. */
'use strict'
const {el, esc, icon, toast} = UI

const API = '/api/v1/catalog/'
// threepipe, its plugins, the material studio and the decoders come by the page's import map: built with the Worker from
// its commit and served by it (src/catalogPage.ts, scripts/build-samples.mjs). Nothing else runs here: this origin has the session
const STUDIO = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/brown_photostudio_02_1k.hdr' // CC0, the previews' light too
const EDITOR = 'https://editor.threepipe.org/?m='
const PAGE = 48
// a source's label: the summary (and an asset) has them (src/catalogSources.ts); its slug until the summary
// lands, then every [data-source] label is drawn again
const sourceLabel = s => S.summary?.source_info?.[s]?.label || S.labels[s] || s
const sourceSpan = s => '<span data-source="' + esc(s) + '">' + esc(sourceLabel(s)) + '</span>'
// the formats each viewer opens here (the file's extension or load_as), with the bundle and its plugins
/**
 * The model formats the loaders of @threepipe/plugins-extra-importers register (extraImportPlugins; LDraw: .mpd only),
 * loaded with it when an asset needs one. A
 * zip (a model and its files, a zipped STL, DAE, WRL, VTK, XYZ or LDraw file) gets them too: what is inside is only known
 * once it is open. Splats, 3D tiles and .blend need plugins this page doesn't load: their still and files show.
 */
const EXTRA_MODEL_FORMATS = ['3mf', 'amf', 'dae', 'wrl', 'vtk', 'vtp', 'xyz', 'pcd', 'mpd', '3ds', 'vox', 'gcode']
const MODEL_FORMATS = new Set(['glb', 'gltf', 'fbx', 'obj', 'ply', 'stl', 'usdz', 'drc', 'zip', ...EXTRA_MODEL_FORMATS])
// threepipe's own material files (a material's toJSON: pmat, the PhysicalMaterial's, and the other mesh materials'
// types), which threepipe opens by their extension, and the materials plugins open: Poly Haven's glTFs and ambientCG's
// zips. Not the line materials (lmat, blmat): they draw nothing on the shader ball's mesh (LineSegmentsGeometry only)
const MATERIAL_FORMATS = new Set(['pmat', 'bmat', 'phongmat', 'shmat', 'phmatgltf', 'acgzip'])
const ENVIRONMENT_FORMATS = new Set(['hdr', 'exr', 'jpg', 'jpeg', 'png', 'webp', 'avif'])
const IMAGE_FORMATS = new Set(['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'svg'])
/**
 * How a browser shows a file of the `file` kind, by its format (scripts/sample-assets/kind-files.mjs FILE_VIEWS, the same
 * lists; the Worker writes it as metadata.view); any other format is a download. Text, markdown and code are shown as
 * text (an html or svg file too: never run or rendered), a pdf in a frame from the files host, video and audio natively.
 */
const FILE_VIEWS = {
    text: ['txt', 'log', 'csv', 'tsv', 'json', 'jsonl', 'xml', 'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env',
        'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'html', 'htm', 'css', 'scss', 'svg', 'py', 'sh', 'bash', 'zsh', 'ps1', 'bat',
        'glsl', 'vert', 'frag', 'wgsl', 'hlsl', 'c', 'h', 'cpp', 'hpp', 'cc', 'cs', 'rs', 'go', 'java', 'kt', 'swift', 'rb',
        'php', 'lua', 'sql', 'gd', 'gdshader', 'tscn', 'tres', 'osl', 'mtl', 'gltf'],
    markdown: ['md', 'markdown'],
    pdf: ['pdf'],
    video: ['mp4', 'm4v', 'webm', 'ogv'],
    audio: ['mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'flac', 'weba'],
}
const fileView = f => Object.keys(FILE_VIEWS).find(v => FILE_VIEWS[v].includes(f)) || 'download'
// a text file is shown up to this many characters (the rest: Download): its first TEXT_READ bytes are read, whatever its size
const TEXT_SHOWN = 200000, TEXT_READ = 1e6
// a file downloads through the page (its own name) up to this size; a larger one opens at its link
const DOWNLOAD_MAX = 200e6
// a material's stage: the shapes to show it on, and the lights (Poly Haven HDRIs, CC0)
// the studio of the catalog's material stills (material-studio: examples/_render-model/studio.ts of the catalog scripts),
// on Jesus Sandoval's shader ball (CC0) with its parts named: the sphere (Surface) wears the material
const BALL = 'https://samples.threepipe.org/blender/shaderball-jesus-sandoval-studio-draco.glb'
const STAGE_COLOR = '#8f8f8f'
// the shapes other than the ball, in metres like the ball's file (its sphere is 44 cm across), resting on its floor
const SHAPES = [['ball', 'Shader ball'], ['cloth', 'Cloth'], ['sphere', 'Sphere'], ['cube', 'Cube'], ['plane', 'Plane'], ['knot', 'Knot']]
const LIGHTS = [['studio', 'Studio', STUDIO], ['outdoor', 'Outdoor', 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr'],
    ['sunset', 'Sunset', 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/qwantani_sunset_puresky_1k.hdr']]
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'displacementMap', 'bumpMap', 'alphaMap', 'emissiveMap']
const {phone} = UI // the page itself scrolls there, not #scroll (ui.client.js)
/** What the list scrolls in, for an IntersectionObserver: null is the window */
const listRoot = () => phone.matches ? null : el('scroll')
/** The bytes an asset's live view opens by itself (a phone less); a larger one opens on a press */
const AUTO_MAX = () => phone.matches ? 12e6 : 30e6
const safari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent)

/* ---------- small helpers ---------- */
/** The files host's origin (meta files-a: its a/ prefix); locally the files are on this origin */
const FILES_ORIGIN = (() => { try { return new URL(document.querySelector('meta[name="files-a"]')?.content || '/', location.href).origin } catch (e) { return location.origin } })()
const lit = JSON.stringify // a string in a line of code
/** The threepipe code that loads a generator with these parameters */
function genCall(url, params, seed, moves) {
    const p = Object.keys(params).length ? ', params: ' + JSON.stringify(params) : ''
    // a module from an a/ folder runs only when its folder is trusted (RuntimeGeneratorPlugin.trustedUrls: anyone can upload to a/)
    return 'const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)\ngenerators.trustedUrls.push(' + lit(new URL('./', url).href) + ')\nawait viewer.load(' + lit(url) + ", {fileExtension: 'tpgen'" + p + (seed !== undefined ? ', seed: ' + seed : '') + '})'
        // what moves in it follows the viewer timeline, which does not run by default
        + (moves ? '\nviewer.timeline.endTime = 0 // no end: it moves until stopped\nviewer.timeline.start()' : '')
}
/**
 * Generator modules run on this page only pinned by hash: the
 * module and the chunks it imports are files on the files host's a/ (immutable: content-addressed, never written over),
 * each with its sha256 in the catalog (metadata.generator {url, sha256, chunks: [{url, sha256}]}). Each file is read and
 * hashed here before the module is imported from the same URL; the page's policy allows scripts from that a/ prefix only
 * (src/catalogPage.ts). Its prefix comes with the page (meta files-a).
 */
const FILES_A = (m => m ? new URL(m, location.href).href : '')(document.querySelector('meta[name="files-a"]')?.content)
const pinnedGenerator = g => g && typeof g.url === 'string' && /^[0-9a-f]{64}$/.test(g.sha256 || '') && !!FILES_A && g.url.startsWith(FILES_A)
    && (g.chunks || []).every(c => c && typeof c.url === 'string' && c.url.startsWith(FILES_A) && /^[0-9a-f]{64}$/.test(c.sha256 || '')) ? g : null
async function verifyGenerator(g) {
    const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
    await Promise.all([{url: g.url, sha256: g.sha256}, ...g.chunks || []].map(async f => {
        const r = await fetch(f.url)
        if (!r.ok) throw new Error('generator file ' + f.url.split('/').pop() + ': HTTP ' + r.status)
        if (hex(await crypto.subtle.digest('SHA-256', await r.arrayBuffer())) !== f.sha256) throw new Error('generator file ' + f.url.split('/').pop() + ' is not the one pinned in the catalog')
    }))
}
/**
 * The asset's links, both ways, by relation (the chain: a variant to its preset, a generator to the library it ports or
 * the paper it follows, a game to the assets it uses): each one opens that asset. preview_on is the viewer's own.
 */
const RELATION_LABELS = {
    uses: ['Uses', 'Used by'], variant_of: ['Variant of', 'Variants'], generated_by: ['Generated by', 'Generates'],
    derived_from: ['Derived from', 'Derived into'], based_on: ['Based on', 'Basis of'], optimized_from: ['Optimized from', 'Optimized copies'],
}
function linksSection(r) {
    const groups = []
    for (const [dir, side] of [['uses', 0], ['used_by', 1]]) {
        const by = {}
        for (const l of r.links?.[dir] || []) if (RELATION_LABELS[l.relation]) (by[l.relation] ||= []).push(l.asset)
        for (const [rel, keys] of Object.entries(by)) groups.push([RELATION_LABELS[rel][side], keys])
    }
    if (!groups.length) return ''
    const item = k => '<a href="?a=' + esc(encodeURIComponent(k)) + '" data-a="' + esc(k) + '">' + esc(k) + '</a>'
    return '<div class="sec"><div class="sh">Linked assets</div><div class="sb">'
        + groups.map(([label, keys]) => '<div class="kv"><b>' + esc(label) + '</b><span>' + keys.slice(0, 40).map(item).join(', ')
            + (keys.length > 40 ? ' and ' + (keys.length - 40) + ' more' : '') + '</span></div>').join('') + '</div></div>'
}
/** A link target from the catalog: an http(s) URL, else nothing (the API checks them on write; the page does not rely on it) */
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? String(u) : ''
/**
 * The authors of a row: {name, role, kind, url?, credit?} objects (the catalog since 2026-12-05) or plain names (before).
 * A link where the author has a page; the role in brackets when it isn't plain authorship ("mrdoob (original)",
 * "Daniel Greenheck (tool: EZ-Tree)"), an ai author marked.
 */
function authorsHtml(authors) {
    const ROLE = {'co-author': 'co-author', original: 'original', tool: 'tool'}
    return authors.map(a => {
        if (typeof a === 'string') return esc(a)
        const name = safeUrl(a.url) ? '<a href="' + esc(safeUrl(a.url)) + '" target="_blank" rel="noopener">' + esc(a.name) + '</a>' : esc(a.name)
        const notes = [ROLE[a.role] && (a.role === 'tool' && a.credit ? 'tool: ' + a.credit : ROLE[a.role]), a.kind === 'ai' && 'AI'].filter(Boolean)
        return name + (notes.length ? ' <span class="muted">(' + esc(notes.join(', ')) + ')</span>' : '')
    }).join(', ')
}
const size = n => n == null ? '' : n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : (n / 1e6).toFixed(n < 1e7 ? 1 : 0) + ' MB'
const count = n => n == null ? '' : n < 1e3 ? String(n) : n < 1e6 ? (n / 1e3).toFixed(n < 1e4 ? 1 : 0) + 'k' : (n / 1e6).toFixed(1) + 'M'
const ext = u => (String(u || '').split(/[?#]/)[0].split('/').pop().split('.').slice(1).pop() || '').toLowerCase()
/** '1k' → 1024, '2048' → 2048; anything else after them */
const pixels = r => { const m = /^(\d+(?:\.\d+)?)(k?)$/i.exec(String(r ?? '')); return m ? Number(m[1]) * (m[2] ? 1024 : 1) : Infinity }
const assetId = r => r.source + '/' + r.name
const validId = s => /^[\w.-]{1,80}\/[\w.()-]{1,160}$/.test(String(s || '')) ? String(s) : ''
/** A GET of the catalog API; params: an object, an array value repeats the parameter (tag, key) */
async function api(path, params) {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(params || {})) for (const x of [v].flat()) if (x !== '' && x !== undefined && x !== null) q.append(k, x)
    // without the session: an answer for everyone comes from the edge cache, one for a signed-in visitor is read from the database
    // each time. With it only their likes, and what is not there for everyone (staff open an asset that waits for approval)
    const get = credentials => fetch(API + path + (q.toString() ? '?' + q : ''), {credentials})
    let r = await get(params?.liked ? 'same-origin' : 'omit')
    if (r.status === 404 && UI.user()) r = await get('same-origin')
    if (!r.ok) throw new Error('HTTP ' + r.status)
    return r.json()
}
/* ---------- what is used, for the catalog's ranking (src/catalogEvents.ts) ---------- */
// what the page reports of an asset: {type, asset, place, list, position} (src/catalogStats.ts EVENT_COLUMNS), sent a few
// seconds later in one request, or when the page is left. No cookie or id; nothing with Global Privacy Control
const reports = []
let reportTimer = 0
function sendReports() {
    clearTimeout(reportTimer); reportTimer = 0
    while (reports.length) navigator.sendBeacon(API + 'events', JSON.stringify({events: reports.splice(0, 100)}))
}
function report(type, asset, where) {
    if (!asset || navigator.globalPrivacyControl) return
    reports.push({type, asset, ...where})
    if (reports.length >= 100) sendReports(); else reportTimer ||= setTimeout(sendReports, 5000)
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') sendReports() })
window.addEventListener('pagehide', sendReports)
// a button or a link says what its press is of the open asset: data-report="download"
for (const type of ['click', 'auxclick']) document.addEventListener(type, e => {
    const t = e.button < 2 && e.target.closest('[data-report]')
    // a middle press opens a link and does nothing on a button
    if (t && (type === 'click' || t.tagName === 'A')) report(t.dataset.report, S.a)
}, true)

const assetPath = id => id.split('/').map(encodeURIComponent).join('/')
/** The loader of a file: its load_as, else its format (the loader's extension), else its url's extension */
const fileExt = f => f.load_as || f.format || ext(f.url)
/** fileExtension to load a file with, when its url's own extension doesn't pick the loader */
const extOption = f => fileExt(f) !== ext(f.url) ? fileExt(f) : undefined
const loadCall = (fn, f) => fn + '(' + lit(f.url) + (extOption(f) ? ', {fileExtension: ' + lit(extOption(f)) + '}' : '') + ')'
/** The line that adds the loaders of @threepipe/plugins-extra-importers, when a file is in one of their formats (zipped: all) */
const extraCall = (...files) => files.some(f => f && (fileExt(f) === 'zip' || EXTRA_MODEL_FORMATS.includes(fileExt(f))))
    ? 'viewer.addPluginsSync(extraImportPlugins) // from @threepipe/plugins-extra-importers\n' : ''

/* ---------- the viewers: one per kind (src/catalog.ts CATALOG_KINDS) ----------
   A kind is a viewer; the format of an asset's file only picks the loader in it. Each viewer: its names (one, many), its
   card's line (meta), which formats open live here (live), whether the live view is the 3D viewer (threepipe), how it
   starts in the stage (start; open: the button, auto: whether it starts by itself), its controls under the stage (bar)
   and reset, its buttons and panel sections (acts, sections), and the code that uses the asset (code, codeTitle). */
const ORBIT = '<span class="muted orbit">Drag to orbit, scroll or pinch to zoom</span><span class="grow"></span>'
const RESET = () => '<button data-reset>' + icon('refresh') + 'Reset view</button>'
// the apps that open a preset, and the page that does (the asset's key follows)
const PRESET_APPS = {'photo-studio': ['Light Studio', 'https://studio.threepipe.org/?preset=']}
// For an environment: how bright its lamps and sun are shows only when the picture is darkened.
// The slider shows the current exposure each time the bar is drawn (a light or a shape change draws it again). Reset
// goes back to the exposure the asset opened with (a saved scene's own), taken at the first draw after it loaded:
// a later draw must not make the visitor's setting the one Reset returns to.
function exposureControl(a) {
    const tonemap = viewer.getPlugin(tp.TonemapPlugin)
    if (!tonemap) return ''
    a.exposure ??= tonemap.exposure
    const ev = Math.log2(tonemap.exposure || 1).toFixed(1)
    return '<label class="exposure">Exposure <input type="range" min="-4" max="4" step="0.1" value="' + ev + '" data-exposure aria-label="Exposure in stops">'
        + '<output>' + ev + ' EV</output></label>'
}
const VIEWERS = {
    // a 3D view of anything with geometry: meshes, whole worlds, point clouds; a generator's parameters when it has one
    model: {
        one: 'Model', many: 'Models', threepipe: true, open: 'View in 3D',
        meta: r => [r.triangles ? count(r.triangles) + ' tris' : '', size(r.size)],
        live: (f, a) => MODEL_FORMATS.has(f) || !!a.gen,
        start: startModel,
        bar: () => ORBIT + RESET(),
        reset: () => modelHome ? modelHome() : frameLikeStill(tp, 'model'),
        acts: (r, main) => ['glb', 'gltf'].includes(fileExt(main)) ? '<a class="btn primary" target="_blank" rel="noopener" data-report="live" href="' + esc(EDITOR + encodeURIComponent(main.url)) + '">' + icon('open') + 'Open in editor</a>' : '',
        // a generator's parameters, filled once its live view built it (drawGenParams); its code then replaces the GLB's
        sections: (r, gen) => gen ? '<div class="sec gen" id="gensec" hidden><div class="sh">Parameters <span class="muted">built live from its generator</span></div><div class="sb" id="genparams"></div></div>' : '',
        code: (r, main) => extraCall(main) + loadCall('await viewer.load', main),
    },
    // a material on the shader ball of the catalog's stills, its shapes and lights
    material: {
        one: 'Material', many: 'Materials', threepipe: true, open: 'View in 3D',
        meta: r => [size(r.size)],
        live: f => MATERIAL_FORMATS.has(f),
        start: startMaterial,
        bar: materialBar,
        reset: () => frameShape(),
        code: (r, main) => 'const material = ' + loadCall('await viewer.load', main),
    },
    // what lights a scene and stands behind it: an HDR or EXR, or an image, around a chrome and a matte ball
    environment: {
        one: 'Environment', many: 'Environments', threepipe: true, open: 'View in 3D',
        meta: r => [size(r.size)],
        live: f => ENVIRONMENT_FORMATS.has(f),
        // the live view loads a 1k file when there is one (enough for the balls and the background, a third of the 2k): of
        // the default's own kind when it opens here, else of a format that does (an EXR next to an ambientCG zip)
        file: (files, main) => {
            const like = f => fileExt(f) === fileExt(main) && (f.variant || '') === (main.variant || '')
            const opens = files.filter(f => f.url && ENVIRONMENT_FORMATS.has(fileExt(f)))
            const pool = ENVIRONMENT_FORMATS.has(fileExt(main)) ? opens.filter(like) : opens
            return pool.find(f => /^1k$/i.test(f.resolution || '')) || (pool.includes(main) ? main : pool.sort((x, y) => pixels(x.resolution) - pixels(y.resolution))[0])
        },
        start: startEnvironment,
        bar: a => ORBIT + exposureControl(a) + RESET(),
        reset: () => frameLikeStill(tp, 'environment'),
        code: (r, main) => loadCall('await viewer.setEnvironmentMap', main),
    },
    // an image, at its own size in the stage
    texture: {
        one: 'Texture', many: 'Textures', open: 'View image', auto: true,
        meta: r => [size(r.size)],
        live: f => IMAGE_FORMATS.has(f),
        start: startImage,
        bar: a => '<span class="muted">' + esc(a.dims || '') + '</span><span class="grow"></span><a class="btn ghost" href="' + esc(safeUrl(a.url)) + '" target="_blank" rel="noopener">' + icon('open') + 'Full size</a>',
        code: (r, main) => 'const texture = ' + loadCall('await viewer.load', main),
    },
    // a skeletal clip, played on a model with its skeleton: the clip and its models share a `rig:` tag; its preview_on link
    // names the one its preview uses, shown first. A clip that travels on the ground (root_motion xy: walks, runs) plays in
    // place, like its video
    animation: {
        one: 'Animation', many: 'Animations', threepipe: true, open: 'Play in 3D',
        meta: r => [size(r.size)], // a card has no metadata: the duration is in the panel
        live: (f, a) => MODEL_FORMATS.has(f) && !!(a.previewOn || a.rig),
        start: startAnimation,
        bar: animationBar,
        reset: () => frameAnimation(),
        code: (r, main) => animationCode(r, main),
    },
    // an html or md page in a frame (files.threepipe.org renders a .md file for a frame), with a link to open it
    page: {
        one: 'Page', many: 'Pages', open: 'Open the page here', auto: false,
        meta: r => [hostOf(r.url)],
        // a site that refuses to be framed (metadata.frame false, found by the importer) shows its still and video
        live: (f, a) => /^https:\/\//.test(a.url) && a.m?.frame !== false,
        start: startPage,
        bar: a => '<span class="muted">' + esc(hostOf(a.url)) + '</span><span class="grow"></span><a class="btn ghost" href="' + esc(safeUrl(a.url)) + '" target="_blank" rel="noopener">' + icon('open') + 'Open in a new tab</a>',
        acts: (r, main) => '<a class="btn primary" target="_blank" rel="noopener" data-report="live" href="' + esc(safeUrl(main.url)) + '">' + icon('open') + 'Open the page</a>',
        codeTitle: 'Embed it',
        code: (r, main) => '<iframe src=' + lit(main.url) + ' style="width: 100%; aspect-ratio: 16 / 9; border: 0" allow="fullscreen; xr-spatial-tracking"></iframe>',
    },
    // something you read or watch that isn't shown here (a book, a paper, a tutorial, a video, a repo): its cover, what it
    // is (metadata.resource, in the details) and a link to it
    // a picture (concept art, a UI concept, a reference sheet, a render), large and zoomable; a sequence (metadata.frames)
    // plays and scrubs
    image: {
        // by itself up to the size rule's bytes (AUTO_MAX), a sequence by all of its frames; larger on a press
        one: 'Image', many: 'Images', open: 'View image', auto: a => pictureBytes(a) < AUTO_MAX(),
        meta: r => [formatOf(r), size(r.size)],
        live: f => IMAGE_FORMATS.has(f),
        start: startPicture,
        bar: pictureBar,
        reset: () => pic?.fit(),
        // a sequence's Download is its first frame (every frame is in its Files)
        acts: (r, main) => downloadButton(main, r, r.metadata?.frames ? 'Download frame 1' : ''),
        code: (r, main) => r.metadata?.frames ? sequenceCode(r) : 'const texture = ' + loadCall('await viewer.load', main),
    },
    // anything else, to download: code, docs, data, zips, video, audio. Shown here when a browser can (fileView), with
    // its Download button and its stable link
    file: {
        one: 'File', many: 'Files', open: 'Show it here', auto: true,
        meta: r => [formatOf(r), size(r.size)],
        live: (f, a) => fileView(f) !== 'download' && (fileView(f) !== 'pdf' || pdfFramed(a.url)),
        start: startFile,
        bar: fileBar,
        acts: (r, main) => downloadButton(main, r),
        codeTitle: 'Stable link',
        code: r => stableLink(assetId(r)),
    },
    // settings an app applies (metadata.preset {app, type}): opened in the app when it has a page for it, else a download
    preset: {
        one: 'Preset', many: 'Presets', open: 'Open', auto: false,
        meta: r => [size(r.size)],
        live: () => false,
        acts: (r, main) => (PRESET_APPS[r.metadata?.preset?.app] ? '<a class="btn primary" target="_blank" rel="noopener" data-report="live" href="'
            + esc(PRESET_APPS[r.metadata.preset.app][1] + encodeURIComponent(assetId(r))) + '">' + icon('open') + 'Open in ' + esc(PRESET_APPS[r.metadata.preset.app][0]) + '</a>' : '') + downloadButton(main, r),
        codeTitle: 'Stable link',
        code: r => stableLink(assetId(r)),
    },
    link: {
        one: 'Link', many: 'Links', open: 'Open', auto: false,
        meta: r => [hostOf(r.url)],
        live: () => false,
        acts: (r, main) => '<a class="btn primary" target="_blank" rel="noopener" data-report="live" href="' + esc(safeUrl(main.url)) + '">' + icon('open') + 'Open ' + esc(hostOf(main.url) || 'the link') + '</a>',
        codeTitle: 'Link',
        code: (r, main) => '<a href=' + lit(main.url) + '>' + esc(r.label) + '</a>',
    },
}
const KIND_ORDER = ['model', 'material', 'environment', 'preset', 'animation', 'texture', 'image', 'page', 'file', 'link']
const KINDS = [['', 'All'], ...KIND_ORDER.map(k => [k, VIEWERS[k].many])]
/** The viewer of a kind; a kind this page doesn't know yet shows as a model (its card and the 3D view) */
const viewerOf = kind => VIEWERS[kind] || VIEWERS.model
const hostOf = u => { try { return new URL(u).host } catch (e) { return '' } }
/** The bytes an image's live view reads: its file, or a sequence's frames (the row's size, else its first frame's times their count) */
const pictureBytes = a => a.m?.frames ? a.r.size ?? (a.size || 0) * (a.m.frames.count || a.r.files?.length || 1) : a.size || 0
/** A card's format (its default file's, upper case): JPG, ZIP, MD */
const formatOf = r => (r.files_main?.[0]?.format || ext(r.url) || '').toUpperCase()
/** The stable link of an asset (it redirects to its file, wherever that is) */
const stableLink = id => location.origin + '/api/v1/assets/' + assetPath(id)
/** A pdf is framed only from the files host, another origin than this page's (the browser's PDF viewer needs an unsandboxed frame) */
const pdfFramed = u => { try { const o = new URL(u).origin; return o === FILES_ORIGIN && o !== location.origin } catch (e) { return false } }
/** A card's or a stage's tile for a file without a picture: its format, large, with an icon of how it shows */
const formatTile = (r, cls) => {
    const f = formatOf(r), view = fileView(f.toLowerCase())
    return '<span class="ftile ' + (cls || '') + ' v-' + esc(view) + '">' + icon(view === 'video' ? 'play' : view === 'download' ? 'download' : 'file')
        + '<b>' + esc(f || 'FILE') + '</b>' + (view === 'download' ? '' : '<small>' + esc(view) + '</small>') + '</span>'
}
/** The Download button of a file: through the page with its own name (downloadFile), or at its link when large */
const downloadButton = (f, r, label) => f?.url ? '<a class="btn primary" href="' + esc(safeUrl(f.url)) + '" target="_blank" rel="noopener" data-report="download" data-download="' + esc(f.url)
    + '" data-name="' + esc(fileName(f.url, r)) + '" data-size="' + esc(String(f.size ?? r.size ?? '')) + '">' + icon('download') + esc(label || 'Download') + (size(f.size ?? r.size) ? ' <span class="dz">' + esc(size(f.size ?? r.size)) + '</span>' : '') + '</a>' : ''
/** A download's name: the asset's label when it is a file name of the url's extension (README.md), else the url's own, else the asset's name with its format */
const fileName = (u, r) => {
    if (ext(u) && String(r.label || '').toLowerCase().endsWith('.' + ext(u)) && !/[\\/:*?"<>|]/.test(r.label) && ![...r.label].some(c => c < ' ')) return r.label
    try { const n = decodeURIComponent(new URL(u).pathname.split('/').pop() || ''); if (n) return n } catch (e) { /* the name below */ } return r.name + (ext(u) ? '.' + ext(u) : '') }

/* ---------- the view, in the URL ---------- */
// tag: the tags chosen, all of them apply
// labels: the sources' labels the assets opened so far gave (before the summary has them all)
const S = {kind: '', q: '', source: '', license: '', order: '', tag: [], likes: '', a: '', summary: null, labels: {}}
const FILTERS = ['kind', 'q', 'source', 'license', 'order', 'tag', 'likes'] // likes: '1', only what this person likes
function readUrl() {
    const p = new URLSearchParams(location.search)
    for (const k of FILTERS) S[k] = k === 'tag' ? [...new Set(p.getAll('tag').map(t => t.slice(0, 100)).filter(Boolean))].slice(0, 8) : (p.get(k) || '').slice(0, 100)
    if (!LICENCES[S.license]) S.license = ''
    if (S.order === 'best') S.order = '' // the default now: links from before
    if (!KINDS.some(([k]) => k === S.kind)) S.kind = ''
    S.a = validId(p.get('a'))
}
function writeUrl(push) {
    const p = new URLSearchParams()
    for (const k of [...FILTERS, 'a']) for (const v of [S[k]].flat()) if (v) p.append(k, v)
    const url = location.pathname + (p.toString() ? '?' + p : '')
    if (url !== location.pathname + location.search) history[push ? 'pushState' : 'replaceState'](null, '', url)
}
const browsing = () => !!(S.kind || S.q || S.source || S.license || S.tag.length || S.order || S.likes)
// the licence filter: the columns the catalog derives from each licence (commercial, attribution)
const LICENCES = {free: {label: 'No conditions', params: {commercial: 1, attribution: 0}}, commercial: {label: 'Commercial use', params: {commercial: 1}}}
/** The list's parameters for the view (status ok: the catalog's default) */
function query() {
    return {kind: S.kind, source: S.source, tag: S.tag, q: S.q, order: S.order || 'best', ...LICENCES[S.license]?.params, ...S.likes ? likedQuery() : {}}
}

/* ---------- likes: with an account in it (src/likes.ts), else in this browser until the next sign-in ---------- */
const LIKES_KEY = 'tp-catalog-likes', LOCAL_LIKES = 100 // a list by keys asks for up to 100
const localLikes = () => { try { const l = JSON.parse(localStorage.getItem(LIKES_KEY) || '[]'); return Array.isArray(l) ? l.map(validId).filter(Boolean) : [] } catch (e) { return [] } }
const keepLikes = list => { try { localStorage.setItem(LIKES_KEY, JSON.stringify(list)) } catch (e) { /* no storage */ } }
let likes = new Set(localLikes()), account = false // whether they are the account's
const likedQuery = () => account ? {liked: 1} : {key: likes.size ? [...likes] : 'none/none'}
const likesCall = (path, method, body) => fetch(API + 'likes' + path, {method, credentials: 'same-origin', ...body ? {headers: {'content-type': 'application/json'}, body: JSON.stringify(body)} : {}})
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'HTTP ' + r.status); return j })
const heart = (id, cls) => '<span class="' + cls + (likes.has(id) ? ' liked' : '') + '" role="button" tabindex="0" data-like="' + esc(id) + '" aria-pressed="' + likes.has(id) + '" aria-label="Like" title="Like">' + icon('heart') + '</span>'
function drawHearts() {
    document.querySelectorAll('[data-like]').forEach(x => { const on = likes.has(x.dataset.like); x.classList.toggle('liked', on); x.setAttribute('aria-pressed', on) })
}
let likesReady = Promise.resolve() // done once the account's likes are read
// what the account has, and its saves, one after the other
let accountLikes = new Set(), saving = Promise.resolve()
const setLike = (id, on) => { if (on) likes.add(id); else likes.delete(id); drawHearts() }
/** Makes the account as the heart is now, however often it was pressed; when that fails, the heart as the account is */
async function saveLike(id) {
    const on = likes.has(id)
    if (on === accountLikes.has(id)) return
    try {
        await likesCall('/' + assetPath(id), on ? 'PUT' : 'DELETE')
        if (on) accountLikes.add(id); else accountLikes.delete(id)
    } catch (e) {
        // pressed again meanwhile: that press has its own save
        if (likes.has(id) !== on) return
        setLike(id, !on); toast(e.message, true)
    }
}
async function toggleLike(id) {
    // what the press meant, by the heart as it was: the account's likes may still be on their way
    const on = !likes.has(id)
    await likesReady
    if (likes.has(id) === on) return
    if (on && !account && likes.size >= LOCAL_LIKES) { toast('Sign in to like more than ' + LOCAL_LIKES + ' assets', true); return }
    setLike(id, on)
    if (on) report('like', id)
    if (!account) { keepLikes([...likes]); return }
    saving = saving.then(() => saveLike(id))
}
/** The account's likes, with those this browser kept before the sign-in */
async function readLikes() {
    if (!UI.user()) return
    const kept = localLikes()
    const full = kept.length ? (await likesCall('', 'POST', {assets: kept})).full : false
    const {items} = await likesCall('', 'GET')
    likes = new Set(items); accountLikes = new Set(items); account = true
    // those a full account did not take stay in the browser
    const left = full ? kept.filter(k => !likes.has(k)) : []
    keepLikes(left)
    if (left.length) toast('Your list of likes is full: ' + left.length + ' from this browser are not in it', true)
    drawHearts()
    if (S.likes) draw()
}
// before the card's own click, which opens the asset
document.addEventListener('click', e => {
    const t = e.target.closest('[data-like]')
    if (t) { e.preventDefault(); e.stopPropagation(); toggleLike(t.dataset.like) }
}, true)
document.addEventListener('keydown', e => {
    const t = (e.key === 'Enter' || e.key === ' ') && e.target.closest?.('[data-like]')
    if (t) { e.preventDefault(); e.stopPropagation(); toggleLike(t.dataset.like) }
}, true)

/* ---------- toolbar ---------- */
el('show-filters').addEventListener('click', e => {
    const button = e.currentTarget
    button.setAttribute('aria-expanded', button.getAttribute('aria-expanded') === 'false' ? 'true' : 'false')
})
/** Which side of the tabs has more than fits */
function fadeTabs() {
    const t = el('kinds'), rest = t.scrollWidth - t.clientWidth - t.scrollLeft
    t.classList.toggle('before', t.scrollLeft > 4); t.classList.toggle('after', rest > 4)
}
el('kinds').addEventListener('scroll', fadeTabs, {passive: true})
new ResizeObserver(fadeTabs).observe(el('kinds'))
function drawToolbar() {
    el('show-filters').classList.toggle('on', !!(S.license || S.source || S.order))
    const k = S.summary?.kinds || {}
    // Textures always: what is inside the models is in it (the parts), whether or not there are texture assets yet
    el('kinds').innerHTML = KINDS.filter(([key]) => !key || !S.summary || k[key] || key === 'texture').map(([key, label]) =>
        '<button type="button" role="tab" data-kind="' + key + '" aria-selected="' + (S.kind === key) + '" class="' + (S.kind === key ? 'on' : '') + '">'
        + esc(label) + (S.summary ? '<span class="n">' + esc(count(key ? k[key] : S.summary.total)) + '</span>' : '') + '</button>').join('')
    el('likes').classList.toggle('on', !!S.likes); el('likes').setAttribute('aria-pressed', !!S.likes)
    const tabs = el('kinds'), selected = tabs.querySelector('.on')
    if (selected) tabs.scrollLeft = selected.offsetLeft - tabs.clientWidth / 2 + selected.offsetWidth / 2
    fadeTabs()
    const sources = S.summary ? Object.entries(S.summary.sources).sort((a, b) => b[1] - a[1]) : []
    el('source').innerHTML = '<option value="">All sources</option>' + sources.map(([s, n]) =>
        '<option value="' + esc(s) + '"' + (S.source === s ? ' selected' : '') + '>' + esc(sourceLabel(s)) + ' (' + esc(count(n)) + ')</option>').join('')
    if (S.source && !sources.some(([s]) => s === S.source)) el('source').insertAdjacentHTML('beforeend', '<option selected value="' + esc(S.source) + '">' + esc(sourceLabel(S.source)) + '</option>')
    el('license').value = S.license; el('order').value = S.order
    if (el('q') !== document.activeElement) el('q').value = S.q
    loadFacets()
    drawFilters()
}

/* ---------- the filters, in the side bar under the nav (UI.sideSection); a phone keeps the toolbar's selects ---------- */
const filtersNode = document.createElement('div')
filtersNode.className = 'side-filters'
filtersNode.setAttribute('role', 'group')
filtersNode.setAttribute('aria-label', 'Filters')
UI.sideSection(filtersNode)
const ORDERS = [['', 'Best'], ['name', 'Name'], ['-created', 'Newest'], ['size', 'Smallest file'], ['-triangles', 'Most triangles']]
/** the facets shown (scripts/sample-assets/facets.mjs), in this order; the open ones (rig:, kit:) are too many to list */
const FACET_ORDER = ['category', 'style', 'setting', 'era', 'size', 'material', 'palette']
const SHOWN = 8
// the facets' values with their counts for the open kind and source (what a click on one can find): {facet: [[tag, n]]},
// one /tags request per facet (prefix), so no value falls off a shared limit; kept per kind and source
let facetValues = null
const facetCache = new Map()
const closed = new Set(), expanded = new Set()
function loadFacets() {
    // the Textures tab also lists the textures inside models and materials, narrowed by their models' and materials' tags:
    // its facets are every kind's (a source can have textured models and no texture assets)
    const kind = S.kind === 'texture' ? '' : S.kind
    const key = kind + '\u0001' + S.source
    const got = facetCache.get(key)
    if (got) { if (got !== facetValues) { facetValues = got; drawFilters() } return }
    const values = {}
    facetCache.set(key, values)
    let failed = false
    Promise.all(FACET_ORDER.map(f => api('tags', {prefix: f + ':', kind, source: S.source, limit: 1000})
        .then(({items}) => { values[f] = items.map(t => [t.tag, t.n]) }, () => { failed = true })))
        .then(() => {
            // a request that failed (a network error) is asked again the next time the lists are drawn: the facets
            // that came are shown meanwhile
            if (failed && facetCache.get(key) === values) facetCache.delete(key)
            if (key === (S.kind === 'texture' ? '' : S.kind) + '\u0001' + S.source) { facetValues = values; drawFilters() }
        })
}
function drawFilters() {
    const opt = (attr, value, label, n, on) => '<button type="button" class="fopt' + (on ? ' on' : '') + (value ? '' : ' any') + '" ' + attr + '="' + esc(value) + '" aria-pressed="' + !!on + '"><span>' + label + '</span>'
        + (n != null ? '<span class="n">' + esc(count(n)) + '</span>' : '') + '</button>'
    // a long list shows its first SHOWN (and the chosen one), then Show all
    const list = (key, opts) => {
        const all = expanded.has(key), shown = all ? opts : opts.filter((o, i) => i < SHOWN || o.on)
        return shown.map(o => opt(o.attr, o.value, o.label, o.n, o.on)).join('')
            + (opts.length > SHOWN ? '<button type="button" class="fmore" data-fmore="' + key + '">' + (all ? 'Show fewer' : 'Show all ' + opts.length) + '</button>' : '')
    }
    const sec = (key, title, body) => body ? '<details class="fsec" data-fsec="' + key + '"' + (closed.has(key) ? '' : ' open') + '><summary>' + esc(title) + '</summary><div class="fopts">' + body + '</div></details>' : ''
    const sources = S.summary ? Object.entries(S.summary.sources).sort((a, b) => b[1] - a[1]) : []
    const facetSecs = FACET_ORDER.filter(f => facetValues?.[f]?.length).map(f => sec(f, f[0].toUpperCase() + f.slice(1).replace('-', ' '),
        list(f, facetValues[f].map(([tag, n]) => ({attr: 'data-ftag', value: tag, label: esc(tag.slice(f.length + 1).replace(/-/g, ' ')), n, on: S.tag.includes(tag)})))))
    filtersNode.innerHTML = '<div class="nav-h">Filters' + (browsing() ? ' <a class="fclear" data-clear>Clear</a>' : '') + '</div>'
        + sec('source', 'Source', list('source', [{attr: 'data-fsource', value: '', label: 'All sources', n: S.summary?.total, on: !S.source},
            ...sources.map(([s, n]) => ({attr: 'data-fsource', value: s, label: sourceSpan(s), n, on: S.source === s}))]))
        + sec('license', 'Licence', [['', 'Any licence'], ['free', 'No conditions (CC0)'], ['commercial', 'Commercial use allowed']]
            .map(([v, label]) => opt('data-flicense', v, esc(label), null, S.license === v)).join(''))
        + sec('order', 'Sort', ORDERS.map(([v, label]) => opt('data-forder', v, esc(label), null, S.order === v)).join(''))
        + facetSecs.join('')
}
filtersNode.addEventListener('click', e => {
    const t = e.target.closest('[data-fsource],[data-flicense],[data-forder],[data-ftag],[data-fmore]')
    if (!t) return
    if (t.dataset.fmore) { expanded.has(t.dataset.fmore) ? expanded.delete(t.dataset.fmore) : expanded.add(t.dataset.fmore); drawFilters() }
    else if (t.dataset.fsource !== undefined) go({source: t.dataset.fsource}, true)
    else if (t.dataset.flicense !== undefined) go({license: t.dataset.flicense}, true)
    else if (t.dataset.forder !== undefined) go({order: t.dataset.forder}, true)
    // a facet value adds to the chosen tags (all of them apply), or comes off again; the kind stays
    else if (t.dataset.ftag) go({tag: S.tag.includes(t.dataset.ftag) ? S.tag.filter(x => x !== t.dataset.ftag) : [...S.tag, t.dataset.ftag].slice(-8)}, true)
})
// a section opened or closed stays so while the filters are drawn again
filtersNode.addEventListener('toggle', e => {
    const d = e.target.closest?.('[data-fsec]'); if (!d) return
    if (d.open) closed.delete(d.dataset.fsec); else closed.add(d.dataset.fsec)
}, true)

/* ---------- cards ---------- */
/** A turntable on a plain ground in the page's theme (every one has it), for a browser its version with alpha is missing for */
function solidVideo(url) {
    const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
    return dark ? url : url.replace('-dark.mp4', '-light.mp4')
}
function alphaVideo(url) { // the turntable with alpha: it sits on the card in either theme
    return url && url.endsWith('-dark.mp4') ? url.replace('-dark.mp4', safari ? '-alpha.mov' : '-alpha.webm') : url
}
/** A licence on a card, short: a logo's own terms as a word (the title and the panel have it whole) */
const licence = l => {
    const all = (l || 'licence unknown').split(' AND '), own = all.filter(x => !x.startsWith('LicenseRef-LegalMark-'))
    return esc((own.join(' AND ') || 'own terms').replaceAll('LicenseRef-', '') + (own.length && own.length < all.length ? ' + logo' : ''))
}
/** Our own files can be read by the page (CORS), so their size in the picture can be measured */
const measured = r => (r.kind === 'model' || r.kind === 'animation') && r.thumb_url?.startsWith('https://files.threepipe.org/')
const probe = Object.assign(document.createElement('canvas'), {width: 64, height: 64}).getContext('2d', {willReadFrequently: true})
/** Shows a model on a transparent ground about as large as the card, whatever margin its picture has. One with a background stays */
function fitPicture(img) {
    probe.clearRect(0, 0, 64, 64); probe.drawImage(img, 0, 0, 64, 64)
    const {data} = probe.getImageData(0, 0, 64, 64), solid = (x, y) => data[(y * 64 + x) * 4 + 3] > 20
    if (solid(0, 0) || solid(63, 0) || solid(0, 63) || solid(63, 63)) return
    // how far from the middle it reaches: it is scaled around the middle, as its turntable is
    let reach = 0
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (solid(x, y)) reach = Math.max(reach, Math.abs(x - 31.5) + 0.5, Math.abs(y - 31.5) + 0.5)
    if (reach) img.parentElement.style.setProperty('--fit', Math.min(1.7, 0.43 * 64 / reach).toFixed(3))
}
el('content').addEventListener('load', e => { if (e.target.matches?.('img[crossorigin]')) fitPicture(e.target) }, true)
function card(r, big) {
    const id = assetId(r), V = viewerOf(r.kind), sub = V.meta(r)
    const thumb = r.thumb_url
    return '<a class="sample k-' + esc(r.kind) + (S.a === id ? ' on' : '') + '" href="?a=' + esc(encodeURIComponent(id)) + '" data-a="' + esc(id) + '">'
        + '<span class="img">' + (thumb ? '<img src="' + esc(thumb) + '"' + (measured(r) ? ' crossorigin="anonymous"' : '') + (/thumb-512\./.test(thumb) ? ' srcset="' + esc(thumb) + ' 512w, ' + esc(thumb.replace('thumb-512', 'thumb-1024')) + ' 1024w" sizes="' + (big ? '(max-width: 760px) 100vw, 50vw' : '(max-width: 760px) 50vw, 280px') + '"' : '') + ' alt="" loading="lazy" decoding="async">'
            // no previews yet: an image is its own picture (an <img> runs no script, an SVG's neither), a file its format
            : r.kind === 'image' && IMAGE_FORMATS.has(fileExt({url: r.url, format: r.files_main?.[0]?.format})) && safeUrl(r.url) ? '<img src="' + esc(r.url) + '" alt="" loading="lazy" decoding="async">'
            : r.kind === 'file' ? formatTile(r) : '<span class="none">No preview</span>')
        + (r.video_url ? '<video muted loop playsinline preload="none" data-src="' + esc(alphaVideo(r.video_url)) + '"' + (r.video_url.endsWith('-dark.mp4') ? ' data-solid="' + esc(r.video_url) + '"' : '') + '></video>' : '')
        + (S.kind || !browsing() ? '' : '<span class="badge">' + esc(V.one) + '</span>') + heart(id, 'heart') + '</span>'
        + '<span class="t" title="' + esc(r.label) + '">' + esc(r.label) + '</span>'
        + '<span class="s"><span class="meta">' + esc(sub.filter(Boolean).join(' · ')) + '</span><span class="lic" title="' + esc(r.license || '') + '">' + licence(r.license) + '</span></span></a>'
}
const skeletons = n => '<div class="grid">' + '<div class="sample skeleton"><span class="img"></span><span class="t"></span><span class="s"></span></div>'.repeat(n) + '</div>'

/** The cards in view for a second, each once in the list it is in */
let listId = ''
const cardsSeen = new Set(), inView = new Map()
function cardSeen(node) {
    // under the open panel (a phone, a small window) it waits until the panel is closed: timeCards()
    const box = node.getBoundingClientRect()
    if (!node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) { inView.set(node, 0); return }
    cardObserver.unobserve(node); inView.delete(node)
    const asset = node.dataset.a
    if (cardsSeen.has(asset)) return
    cardsSeen.add(asset)
    report('seen', asset, {place: listPlace(), list: listId, position: (+node.parentElement.dataset.start || 0) + [...node.parentElement.children].indexOf(node)})
}
/** Starts a card's second; in a hidden tab it only waits */
function timeCard(node) {
    clearTimeout(inView.get(node))
    inView.set(node, document.hidden ? 0 : setTimeout(cardSeen, 1000, node))
}
const cardObserver = new IntersectionObserver(entries => {
    for (const {target, intersectionRatio} of entries) {
        // the ratio: isIntersecting may be true for any part of it, whatever the threshold
        if (intersectionRatio >= 0.5) timeCard(target)
        else { clearTimeout(inView.get(target)); inView.delete(target) }
    }
}, {threshold: 0.5})
/** Starts the seconds of the cards in view again: the tab is back, or the panel over them closed (a tab left stops them) */
const timeCards = () => { for (const node of [...inView.keys()]) timeCard(node) }
document.addEventListener('visibilitychange', timeCards)
const listPlace = () => S.q ? 'search' : browsing() ? 'list' : 'home'
/** Starts a new list: its cards can be seen again */
function newList() {
    cardObserver.disconnect(); inView.forEach(clearTimeout); inView.clear(); cardsSeen.clear()
    listId = Math.random().toString(36).slice(2, 10)
}
// every card drawn, wherever it is (a texture inside a model is a part, not an asset's card)
new MutationObserver(records => {
    for (const node of records.flatMap(r => [...r.addedNodes])) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue
        for (const x of [node, ...node.querySelectorAll('.sample')]) if (x.matches('.sample[data-a]:not(.part)')) cardObserver.observe(x)
        if (touchOnly) for (const v of node.querySelectorAll('.sample video')) middle.observe(v)
    }
    // a list that was replaced: its videos are not watched any more
    for (const node of records.flatMap(r => [...r.removedNodes])) if (node.nodeType === Node.ELEMENT_NODE) for (const v of node.querySelectorAll('.sample video')) { middle.unobserve(v); clearTimeout(waits.get(v)); waits.delete(v) }
}).observe(el('content'), {childList: true, subtree: true})

/* ---------- the front page ---------- */
// each row: its list's query, and the view of See all. The best first (src/votes.ts)
const ROWS = [
    {title: 'Procedural worlds', text: 'Dioramas and places built in code with threepipe, as GLB', query: {kind: 'model', tag: 'world'}, see: {kind: 'model', tag: ['world']}, wide: true},
    {title: 'Models', text: 'The best of all, by votes', query: {kind: 'model'}, see: {kind: 'model'}},
    {title: 'Environments', text: 'HDRIs and skies, to light a scene', query: {kind: 'environment'}, see: {kind: 'environment'}, wide: true},
    {title: 'Materials', text: 'PBR materials, each on a shader ball', query: {kind: 'material'}, see: {kind: 'material'}},
    {title: 'Animations', text: 'Skeletal clips, each played on the model it is made for', query: {kind: 'animation'}, see: {kind: 'animation'}},
    {title: 'Procedural models', text: 'Trees, houses, bridges and more, built live with their parameters', query: {source: 'threepipe', tag: 'generator'}, see: {source: 'threepipe', tag: ['generator']}},
]
let homeToken = 0
let rowObserver, watchRows = () => undefined
// each loaded shelf's ResizeObserver: draw() disconnects them with rowObserver, when it replaces the shelves
const shelfObservers = []
function drawHome() {
    const token = homeToken
    el('content').innerHTML = '<div class="home"><div class="intro"><h1>Free 3D models, materials and environments.</h1> Each with its licence. Open one to see it live, then load it in threepipe or three.js with one line.</div>'
        + '<div class="featured" id="featured">' + '<div class="sample skeleton"><span class="img"></span></div>'.repeat(5) + '</div>'
        + ROWS.map((r, i) => '<section class="row"><div class="row-h"><h2>' + esc(r.title) + '</h2><p>' + esc(r.text) + '</p><button class="see" data-see="' + i + '">See all</button>'
            + '<span class="steps"><button disabled aria-label="Previous ' + esc(r.title) + '">‹</button><button disabled aria-label="Next ' + esc(r.title) + '">›</button></span></div>'
            + '<div class="strip" id="row' + i + '">' + '<div class="sample skeleton"><span class="img"></span><span class="t"></span><span class="s"></span></div>'.repeat(8) + '</div></section>').join('')
        + '</div>'
    // five of the best looking by votes, others each day (src/featured.ts)
    api('featured').then(({items}) => {
        if (token !== homeToken || !el('featured')) return
        if (items.length) el('featured').innerHTML = items.map((r, i) => card(r, i === 0)).join('')
        else el('featured').remove()
    }).catch(() => { if (token === homeToken) el('featured')?.remove() })

    // Keep the initial requests for the featured assets and the first visible shelves.
    const loadRow = async strip => {
        const row = strip.closest('.row')
        const see = row.querySelector('[data-see]')
        const r = ROWS[see.dataset.see]
        try {
            const {items, total} = await api('assets', {...r.query, order: 'best', limit: 16, count: 1})
            if (token !== homeToken || !strip.isConnected) return
            if (!items.length) return row.remove()
            see.textContent = 'See all ' + total.toLocaleString()
            const [prev, next] = row.querySelectorAll('.steps button')
            let start = 0, pageSize = 0
            // Only create cards and video elements that fit. Phones use a native swipe strip.
            const render = () => {
                start = Math.max(0, Math.min(start, items.length - pageSize))
                strip.dataset.start = start // a card's position in the list goes on from the shelf's pages before (cardSeen)
                strip.innerHTML = items.slice(start, start + pageSize).map(x => card(x)).join('')
                prev.disabled = !start
                next.disabled = start + pageSize >= items.length
            }
            prev.onclick = () => { start -= pageSize; render() }
            next.onclick = () => { start += pageSize; render() }
            const resize = () => {
                const columns = getComputedStyle(strip).gridTemplateColumns.split(' ').length
                const visibleCount = matchMedia('(max-width: 760px)').matches ? items.length : columns
                if (visibleCount === pageSize) return
                pageSize = visibleCount
                render()
            }
            resize()
            const resizes = new ResizeObserver(resize)
            resizes.observe(strip)
            shelfObservers.push(resizes)
        } catch { row.remove() }
    }
    watchRows = () => {
        rowObserver?.disconnect()
        rowObserver = new IntersectionObserver((entries, observer) => {
            for (const entry of entries) {
                if (!entry.isIntersecting || token !== homeToken) continue
                observer.unobserve(entry.target)
                asked.add(entry.target)
                loadRow(entry.target)
            }
        }, {root: listRoot(), rootMargin: '280px 0px'})
        for (const strip of el('content').querySelectorAll('.strip')) if (!asked.has(strip)) rowObserver.observe(strip)
    }
    const asked = new Set() // the shelves read already, when a turned phone watches again
    watchRows()
}

/* ---------- the results ---------- */
// a page of results continues after the last one (the API's cursor); `started`: the first page asked for
let grid = {next: null, started: false, total: 0, shown: 0, loading: false, token: 0}
async function drawResults() {
    const token = ++grid.token
    grid = {next: null, started: false, total: 0, shown: 0, loading: false, token}
    // what narrows the list, each removable on its own (a tag on its own: data-untag)
    const chips = [S.q && ['data-unset="q"', esc('“' + S.q + '”')], ...S.tag.map(t => ['data-untag="' + esc(t) + '"', esc('#' + t)]),
        S.likes && ['data-unset="likes"', 'My likes'], S.source && ['data-unset="source"', sourceSpan(S.source)], S.license && ['data-unset="license"', esc(LICENCES[S.license].label)]].filter(Boolean)
    el('content').innerHTML = '<div class="results-h"><b>' + esc(KINDS.find(([k]) => k === S.kind)[1]) + '</b><span id="found"></span>'
        + chips.map(([attr, label]) => '<button type="button" class="chip" ' + attr + ' title="Remove this filter">' + label + icon('x') + '</button>').join('')
        + '<a class="clear" data-clear>' + (chips.length > 1 ? 'Clear all' : browsing() ? 'Back to the front page' : '') + '</a></div>'
        + '<div class="source-line" id="sourceline"></div><div class="grid" id="grid"></div><div id="more"></div>'
        // the Textures tab: the texture assets, then the textures inside the models (the catalog's parts), searched with q
        // (not in My likes: a like is of an asset, not of what is in its file)
        + (S.kind === 'texture' && !S.likes ? '<section class="parts-sec"><div class="results-h"><b>Inside models and materials</b><span id="pfound"></span></div>'
            + '<div class="grid" id="pgrid"></div><div id="pmore"></div></section>' : '')
        + '<div class="sentinel" id="sentinel"></div>'
    drawSourceLine()
    UI.listTop()
    if (S.kind === 'texture' && !S.likes) moreParts(token)
    await more()
    watchEnd()
}
/** Every source's name on the page again, once they are known or one changed */
const relabel = () => document.querySelectorAll('[data-source]').forEach(x => { x.textContent = sourceLabel(x.dataset.source) })
/** Under the title of a source's list: what staff say of it, its home page, and for them Edit */
function drawSourceLine() {
    const line = el('sourceline'), info = S.summary?.source_info?.[S.source]
    if (!line || !S.source) return
    const url = safeUrl(info?.url), staff = ['staff', 'admin'].includes(UI.user()?.role)
    line.innerHTML = (info?.note ? '<span>' + esc(info.note) + '</span>' : '')
        + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(new URL(url).host.replace(/^www\./, '')) + '</a>' : '')
        + (staff ? '<button type="button" data-edit-source>Edit source</button>' : '')
}
/** Staff name a source: a row (POST /api/v1/catalog/sources), no code */
async function editSource() {
    const source = S.source, info = S.summary?.source_info?.[source] || {}
    const field = (name, label, value, attrs = '') => '<label class="field"><span>' + label + '</span><input name="' + name + '" value="' + esc(value || '') + '" autocomplete="off" ' + attrs + '></label>'
    const saved = await UI.dialog({title: 'Edit ' + source, ok: 'Save', body: field('label', 'Name', info.label, 'required maxlength="120"') + field('url', 'Home page', info.url, 'type="url" placeholder="https://"')
        + field('note', 'Note, shown above its assets', info.note, 'maxlength="1000"') + '<p class="err" data-err hidden></p>',
    result: (d, finish) => {
        const v = Object.fromEntries([...new FormData(d.querySelector('form'))].map(([k, x]) => [k, x.trim() || null])), ok = d.querySelector('button.primary')
        ok.disabled = true
        fetch(API + 'sources', {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: JSON.stringify({sources: [{source, ...v}]})})
            .then(async r => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'HTTP ' + r.status); finish(v) })
            .catch(e => { ok.disabled = false; const err = d.querySelector('[data-err]'); err.textContent = e.message; err.hidden = false })
    }})
    if (!saved) return
    if (S.summary?.source_info) S.summary.source_info[source] = saved
    S.labels[source] = saved.label
    UI.toast('Saved')
    drawToolbar(); relabel(); drawSourceLine()
}
document.addEventListener('click', e => { if (e.target.closest('[data-edit-source]')) editSource() })
async function more() {
    if (grid.loading || grid.started && !grid.next) return
    const token = grid.token
    let landed = false
    grid.loading = true
    // placeholders only while a page loads
    if (el('more')) el('more').innerHTML = skeletons(grid.started ? (phone.matches ? 2 : 5) : (phone.matches ? 4 : 10))
    try {
        // the first page also counts the matches
        const first = !grid.started
        const {items, next, total} = await api('assets', {...query(), limit: PAGE, cursor: grid.next, ...first ? {count: 1} : {}})
        if (token !== grid.token) return
        if (first) grid.total = total
        grid.started = true; grid.next = next; grid.shown += items.length
        el('grid').insertAdjacentHTML('beforeend', items.map(x => card(x)).join(''))
        el('found').textContent = grid.total.toLocaleString() + (grid.total === 1 ? ' asset' : ' assets')
        // the Textures tab: more texture assets on a button, so the textures inside models and materials below stay in reach
        el('more').innerHTML = S.kind === 'texture' && next ? '<div class="empty"><button data-amore>Show more textures</button></div>' : ''
        landed = true
        // the Textures tab goes on with the textures inside models: no empty state for its assets
        if (!grid.shown && S.likes) el('more').innerHTML = '<div class="empty"><span class="big">' + icon('heart') + '</span><b>Nothing here yet</b><span>Press the heart on an asset to keep it here.</span><button data-clear>Back to the catalog</button></div>'
        else if (!grid.shown && S.kind !== 'texture') el('more').innerHTML = '<div class="empty"><span class="big">' + icon('search') + '</span><b>Nothing matches</b><span>Try fewer words, or another kind or licence.</span><button data-clear>Clear the filters</button></div>'
    } catch (e) {
        if (token === grid.token) el('more').innerHTML = '<div class="empty"><p class="err">Could not read the catalog (' + esc(e.message) + ').</p><button data-retry>Try again</button></div>'
    } finally { if (token === grid.token) grid.loading = false }
    // the end marker may still be in reach after a page lands (the observer only reports changes): load the next one now.
    // Not after a failure: that waits for Try again
    if (landed && token === grid.token && grid.next && S.kind !== 'texture' && nearEnd()) requestAnimationFrame(() => more())
}
/* a card's still at 1024 px that is not there (a thumbnail made from the source's own image has only thumb-512): the
   browser shows a broken image for a missing srcset candidate, so the card falls back to the 512 still */
el('content').addEventListener('error', e => {
    const img = e.target
    if (img.tagName === 'IMG' && img.srcset) { img.removeAttribute('srcset'); img.removeAttribute('sizes') }
}, true)

/* ---------- the textures inside models (the Textures tab): the catalog's parts, a page at a time ---------- */
let partsPage = {next: null, started: false, token: 0}
function partCard(p) {
    const dims = p.width && p.height ? p.width + '×' + p.height : ''
    return '<a class="sample k-texture part" href="?a=' + esc(encodeURIComponent(p.asset)) + '" data-a="' + esc(p.asset) + '" title="' + esc(p.name + ' in ' + (p.asset_label || p.asset)) + '">'
        + '<span class="img">' + (p.thumb_url ? '<img src="' + esc(p.thumb_url) + '" alt="" loading="lazy" decoding="async">' : '<span class="none">No preview</span>')
        + (p.role ? '<span class="badge">' + esc(p.role) + '</span>' : '') + '</span>'
        + '<span class="t">' + esc(p.name) + '</span>'
        + '<span class="s"><span class="meta">' + esc([dims, p.asset_label || p.asset].filter(Boolean).join(' · ')) + '</span><span class="lic">' + esc(p.license || '') + '</span></span></a>'
}
async function moreParts(token) {
    if (token !== grid.token) return
    if (!partsPage.started || partsPage.token !== token) partsPage = {next: null, started: false, token}
    el('pmore').innerHTML = skeletons(phone.matches ? 2 : 5)
    try {
        const first = !partsPage.started
        // the page's filters, on each texture's model: its source, licence and tags
        const {items, next, total} = await api('parts', {kind: 'texture', q: S.q, source: S.source, tag: S.tag, ...LICENCES[S.license]?.params, limit: PAGE, cursor: partsPage.next, ...first ? {count: 1} : {}})
        if (token !== grid.token || !el('pgrid')) return
        partsPage.started = true; partsPage.next = next
        el('pgrid').insertAdjacentHTML('beforeend', items.map(partCard).join(''))
        if (first) el('pfound').textContent = total.toLocaleString() + (total === 1 ? ' texture' : ' textures')
        el('pmore').innerHTML = next ? '<div class="empty"><button data-pmore>Show more</button></div>' : ''
        if (first && !items.length) el('pmore').innerHTML = '<div class="empty"><b>No texture inside a model or material matches</b></div>'
    } catch (e) {
        if (token === grid.token && el('pmore')) el('pmore').innerHTML = '<div class="empty"><p class="err">Could not read the textures (' + esc(e.message) + ').</p><button data-pmore>Try again</button></div>'
    }
}
document.addEventListener('click', e => { if (e.target.closest('[data-pmore]')) moreParts(grid.token) })
// under an open panel a phone's list has no boxes (0 for every side): not its end
const nearEnd = () => { const s = el('sentinel'); return !!s?.getClientRects().length && s.getBoundingClientRect().top < (phone.matches ? innerHeight : el('scroll').getBoundingClientRect().bottom) + 1200 }
let endObserver
/** Loads the next page well before the end of the list is in sight */
function watchEnd() {
    endObserver?.disconnect()
    endObserver = new IntersectionObserver(entries => { if (S.kind !== 'texture' && entries.some(e => e.isIntersecting)) more() }, {root: listRoot(), rootMargin: '0px 0px 1200px 0px'})
    if (el('sentinel')) endObserver.observe(el('sentinel'))
}
// a turned phone or a resized window: what scrolls has changed
phone.addEventListener('change', () => { if (browsing()) { if (grid.started) watchEnd() } else watchRows(); panelLayout() })
document.addEventListener('click', e => { if (e.target.closest('[data-amore]')) more(); else if (e.target.closest('[data-likes]')) go({likes: S.likes ? '' : '1', kind: '', tag: []}, true) })

function draw() {
    rowObserver?.disconnect()
    for (const o of shelfObservers.splice(0)) o.disconnect()
    homeToken++
    newList()
    drawToolbar()
    if (browsing()) drawResults(); else drawHome()
}

/* ---------- the asset panel ---------- */
/** A file's name in the list: its own label, its level of detail, or its format and resolution */
const fileLabel = (f, several) => f.label || (several && f.lod != null ? 'LOD ' + f.lod + ' · ' : '') + [f.format || ext(f.url), f.variant, f.resolution, f.version].filter(Boolean).join(' ')
let open = '' // the asset in the panel
let openedFrom = '' // how the next asset to open was reached (src/catalogStats.ts EVENT_PLACES)
/** The page's own title (the server's, before an asset is opened) */
const CATALOG_TITLE = 'threepipe catalog: free 3D models, materials, HDRIs and textures'
// The panel opens docked beside the list, which stays usable; Expand turns it into the inspector over the grid, Dock
// back. Below 1200 px (phones, tablets) it is always the inspector: docked, the list beside it was a sliver of one cut
// card. The same canvas stays mounted when changing layout.
const panel = el('panel')
const roomy = matchMedia('(min-width: 1200px)')
let docked = true, returnTo = null
function panelLayout() {
    const inspect = !docked || !roomy.matches, covered = panel.classList.contains('inspect')
    panel.classList.toggle('inspect', inspect)
    el('side').inert = inspect && !!S.a && !phone.matches // a phone keeps the bar over an open asset
    document.querySelector('main').inert = inspect && !!S.a
    const toggle = panel.querySelector('[data-dock]')
    if (toggle) {
        toggle.textContent = inspect ? 'Dock' : 'Expand'
        toggle.hidden = !roomy.matches // no room to dock
    }
    if (covered && !inspect) timeCards() // docked again: the cards under the inspector are in view
}
roomy.addEventListener('change', panelLayout)
function focusPanel() {
    panel.scrollTop = 0
    if (phone.matches) scrollTo(0, 0)
    if (panel.classList.contains('inspect')) panel.querySelector('[data-close]').focus({preventScroll: true})
}
async function drawPanel() {
    if (open === S.a) return
    if (!open || el('content').contains(document.activeElement)) returnTo = document.activeElement
    panelLayout()
    if (!S.a) {
        closeStage()
        closeViewerOnly() // no asset open: free the GPU
        panel.replaceChildren()
        timeCards() // the cards the panel covered are in view again
        open = ''
        document.title = CATALOG_TITLE
        document.querySelectorAll('.sample.on').forEach(c => c.classList.remove('on'))
        if (returnTo?.isConnected) returnTo.focus({preventScroll: true})
        returnTo = null
        return
    }
    open = S.a
    document.querySelectorAll('.sample.on').forEach(c => c.classList.toggle('on', c.dataset.a === S.a))
    document.querySelectorAll('.sample[data-a="' + CSS.escape(S.a) + '"]').forEach(c => c.classList.add('on'))
    closeStage()
    // the asset this call shows: a later call (another asset, or the panel closed) changes `open`, and this one stops
    const id = S.a
    el('panel').innerHTML = '<div class="ph"><h2>…</h2><button class="icon" data-close title="Close" aria-label="Close">' + icon('x') + '</button></div><div class="stage"></div>'
    focusPanel()
    let r
    try { r = await api('assets/' + assetPath(id)) } catch (e) { r = null }
    if (open !== id) return
    if (!r) {
        panel.innerHTML = '<div class="ph"><h2>Not found</h2><button class="icon" data-close title="Close" aria-label="Close">' + icon('x') + '</button></div><div class="empty"><span>This asset is not in the catalog.</span></div>'
        focusPanel()
        return
    }
    report('open', id, {place: openedFrom || 'direct', list: ['home', 'list', 'search'].includes(openedFrom) ? listId : ''})
    if (openedFrom === 'share') report('arrive', id)
    openedFrom = ''
    const m = r.metadata || {}, tags = r.tags || [], authors = r.authors || [], V = viewerOf(r.kind)
    // the tab's title, as the server writes it for a link to this asset (src/catalogSeo.ts)
    document.title = r.label + ' · threepipe catalog'
    // its files, the default first; an asset without files is its url alone
    const files = r.files && r.files.length ? r.files : [{url: r.url, size: r.size, format: ext(r.url), is_default: true}]
    const main = files[0]
    // the file the live view opens: the default, or the one its viewer picks (an environment's 1k file)
    const shown = V.file?.(files, main) || main
    const format = fileExt(shown)
    // an animation: the model its preview plays on (its preview_on link) and its skeleton (its rig: tag)
    const previewOn = (r.links?.uses || []).find(l => l.relation === 'preview_on')?.asset || ''
    const rig = tags.find(t => t.startsWith('rig:')) || ''
    // a procedural model with its generator module pinned by hash: the model viewer builds it live, with its parameters
    // a variant (another recipe of a generator: variant_of) is built with its recipe's parameters
    const pinned = r.kind === 'model' ? pinnedGenerator(m.generator) : null
    const recipeParams = m.recipe?.params && typeof m.recipe.params === 'object' && !Array.isArray(m.recipe.params) ? m.recipe.params : undefined
    const gen = pinned && {...pinned, params: recipeParams}
    const a = {r, m, V, url: shown.url, loadAs: extOption(shown), format, size: shown.size, videos: videosOf(r), previewOn, rig, gen}
    const live = V.live(format, a)
    if (r.source_label) S.labels[r.source] = r.source_label
    // a CC licence without a version (LicenseRef-CC-BY...) links Creative Commons' page of the licences
    // one with terms of its own has them in the catalog's table (license_info)
    const spdx = !r.license ? '' : safeUrl(r.license_info?.url) || (/^LicenseRef-CC-/.test(r.license) ? 'https://creativecommons.org/share-your-work/cclicenses/'
        : !/^LicenseRef/.test(r.license) ? 'https://spdx.org/licenses/' + encodeURIComponent(r.license.split(' ')[0]) + '.html' : '')
    // the code loads the default file; an environment whose default doesn't open here (an ambientCG zip) the one shown
    const codeFile = V.live(fileExt(main), a) ? main : shown
    const plugin = {phmatgltf: 'PolyhavenMaterialLoadPlugin', acgzip: 'AmbientCGLoadPlugin'}[fileExt(codeFile)]
    const code = V.code(r, codeFile)
    const details = [
        main.format && ['Format', main.format.toUpperCase()], main.size && ['File size', size(main.size)],
        r.triangles && ['Triangles', r.triangles.toLocaleString()], m.vertices && ['Vertices', m.vertices.toLocaleString()],
        m.meshes && ['Meshes', m.meshes], m.materials && ['Materials', m.materials], m.textures && ['Textures', m.textures],
        m.width && m.height && ['Size', m.width + ' × ' + m.height + ' px'],
        r.kind !== 'animation' && m.animations && m.animations.length && ['Animations', m.animations.map(x => x.name || 'clip').join(', ')],
        m.views && m.views.length && ['Views', m.views.map(v => v.label || v.name || 'camera').join(', ')],
        m.extensions && m.extensions.length && ['Extensions', m.extensions.join(', ')],
        m.exposure && m.exposure !== 1 && ['Preview exposure', String(m.exposure)],
        // an animation: what it is made for and how it moves
        r.kind === 'animation' && m.duration && ['Duration', (+m.duration).toFixed(1) + ' s' + (m.frames ? ' (' + m.frames + ' frames at ' + (m.fps || 30) + ' fps)' : '')],
        r.kind === 'animation' && (rig || previewOn) && ['Rig', [rig.slice(4), previewOn && 'previewed on ' + previewOn.split('/').pop()].filter(Boolean).join(', ')],
        r.kind === 'animation' && m.root_motion && ['Root motion', {none: 'none (in place)', xy: 'on the ground (xy)', xyz: 'on the ground and in height (xyz)'}[m.root_motion] || m.root_motion],
        r.kind === 'animation' && m.loop !== undefined && ['Loops', m.loop ? 'yes' : 'no'],
        r.kind === 'animation' && m.speed && ['Speed', m.speed + ' m/s'],
        r.kind === 'animation' && m.turn_deg && ['Turns', m.turn_deg + '°'],
        // a link: what it is
        r.kind === 'preset' && m.preset?.type && ['Sets', m.preset.type],
        r.kind === 'link' && m.resource?.type && ['Type', m.resource.type],
        r.kind === 'link' && m.resource?.year && ['Year', String(m.resource.year)],
        r.kind === 'link' && m.resource?.publisher && ['Publisher', m.resource.publisher],
        r.kind === 'link' && m.resource?.isbn && ['ISBN', m.resource.isbn],
        r.kind === 'link' && m.resource?.doi && ['DOI', m.resource.doi],
        r.kind === 'link' && m.resource?.cost && ['Cost', m.resource.cost === 'free' ? 'free' : 'paid'],
        r.kind === 'page' && m.frame === false && ['Shown here', 'its still and video: the site does not allow a frame'],
        // an image sequence: its frames and how fast they play
        r.kind === 'image' && m.frames?.count && ['Frames', m.frames.count + ' at ' + (m.frames.fps || 24) + ' fps (' + (m.frames.count / (m.frames.fps || 24)).toFixed(1) + ' s)'],
        // a file: its format, and whether a browser shows it
        r.kind === 'file' && ['Format', (format || '').toUpperCase()],
        r.kind === 'file' && ['Shown here', live ? fileView(format) : fileView(format) === 'download' ? 'no: a browser can\'t show a ' + format + ' file, download it' : 'no: download it'],
    ].filter(Boolean)
    const pageLink = location.origin + '/catalog?a=' + encodeURIComponent(S.a) + '&ref=share' // ref: counted when it is opened
    const about = typeof m.doc === 'string' ? m.doc : typeof m.description === 'string' ? m.description : ''
    const thumb = r.thumb_url?.replace('thumb-512', 'thumb-1024')
    panel.innerHTML = '<div class="asset-view">'
        + '<div class="stage k-' + esc(r.kind) + (r.kind === 'model' && !m.views?.length ? ' framed' : '') + '" id="stage">'
        + (thumb ? '<img src="' + esc(thumb) + '" alt="">' : r.kind === 'file' ? formatTile(r, 'big') : '')
        + '<div class="progress" id="progress"></div>'
        + (live ? '<div class="over" id="over"><button class="primary" data-live data-report="live">' + icon(V.threepipe ? 'cube' : 'open') + esc(V.open) + '</button><span class="note">'
            // a sequence: all of its frames
            + esc(r.kind === 'image' && m.frames ? size(pictureBytes(a)) + ' · ' + (m.frames.count || files.length) + ' frames' : size(shown.size)) + (format ? ' ' + format.toUpperCase() : '') + '</span></div>' : '')
        // a file a browser can't show here: what it is, and its download
        + (!live && r.kind === 'file' ? '<div class="over"><span class="note">' + esc(fileView(format) === 'download' ? 'A browser can\'t show a ' + (format || 'this').toUpperCase() + ' file: download it.'
            : 'Open the PDF in a new tab, or download it.') + '</span></div>' : '')
        + '</div>'
        + (document.fullscreenEnabled ? '<button class="enlarge" data-full aria-label="Toggle fullscreen" title="Toggle fullscreen"><svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4m4 0h4v4M2 10v4h4m4 0h4v-4"/></svg></button>' : '')
        + '<div class="stage-bar" id="stagebar" hidden></div></div>'
        + '<div class="asset-info"><div class="ph"><h2>' + esc(r.label) + '<span class="sub">' + esc(V.one) + ' · ' + sourceSpan(r.source) + esc((V.meta?.(r) || []).filter(Boolean).map(x => ' · ' + x).join('')) + '</span></h2>'
        + '<button class="ghost" data-dock title="Switch between the full inspector and the side panel"></button>'
        + '<button class="icon" data-close title="Close" aria-label="Close">' + icon('x') + '</button></div>'
        + '<div class="acts-bar">'
        + (V.acts?.(r, main) || '')
        + heart(id, 'btn heart-btn')
        // the stable link (it redirects to the file wherever it is)
        + '<button data-copy="' + esc(main.url) + '" data-report="copy" title="' + esc(main.url) + '">' + icon('copy') + 'Copy file URL</button>'
        + (r.kind === 'image' ? '<button data-copy="' + esc(stableLink(id)) + '" data-report="copy" title="' + esc(stableLink(id)) + '">' + icon('link') + 'Copy stable link</button>' : '')
        + '<button data-share="' + esc(pageLink) + '" data-title="' + esc(r.label) + '" data-report="share" title="A link to this page">' + icon('share') + 'Share</button>'
        + (safeUrl(r.source_url) ? '<a class="btn ghost" target="_blank" rel="noopener" href="' + esc(safeUrl(r.source_url)) + '">' + icon('globe') + 'Source</a>' : '')
        + '</div>'
        + (V.sections?.(r, gen) || '')
        + (about ? '<div class="sec"><div class="sb pad about">' + esc(about) + '</div></div>' : '')
        + '<div class="sec"><div class="sh">Licence and credit</div><div class="sb credit">'
        + (r.license ? '<div><span class="lic">' + (spdx ? '<a href="' + esc(spdx) + '" target="_blank" rel="noopener">' + esc(r.license_info?.label || r.license) + '</a>' : esc(r.license_info?.label || r.license)) + '</span>'
            + (r.license_info?.note && !m.license_note ? ' · ' + esc(r.license_info.note) : '')
            + (/CC0/.test(r.license) && !/AND|OR/.test(r.license) ? ' · free to use for anything, no credit needed' : /NC/.test(r.license) ? ' · <span class="warn">not for commercial use</span>'
                : /BY-ND/.test(r.license) ? ' · credit the authors; share it only unchanged (converting the format is fine)'
                : /BY-SA/.test(r.license) ? ' · credit the authors; what you make from it is shared under the same licence'
                : /BY/.test(r.license) ? ' · credit the authors where you use it' : '')
            + (/^LicenseRef-CC-/.test(r.license) ? '<div class="muted">The source gives no licence version (its words are below).</div>' : '') + '</div>'
            : '<div class="warn">Licence not known yet: do not use it in public work.</div>')
        + (authors.length ? '<div>By ' + authorsHtml(authors) + '</div>' : '')
        + (m.license_note ? '<div class="muted">' + esc(m.license_note) + '</div>' : '') + '</div></div>'
        + '<div class="sec"><div class="sh">' + esc(V.codeTitle || 'Use in threepipe') + '</div><div class="sb"><div class="code"><pre id="usecode">' + esc(code) + '</pre>'
        + '<button class="icon" data-copy="' + esc(code) + '" data-report="copy" id="usecopy" title="Copy" aria-label="Copy">' + icon('copy') + '</button></div>'
        + (plugin ? '<div class="muted">Needs ' + esc(plugin) + ' from @threepipe/plugins-extra-importers.</div>' : '') + '</div></div>'
        + partsHtml(r.parts || [])
        + '<div class="sec"><div class="sh">Files <span class="muted">' + files.length + '</span></div><div class="sb">'
        + files.slice(0, 16).map(f => f.url ? fileRow(f.url, fileLabel(f, files.length > 1), [f.triangles ? count(f.triangles) + ' tris' : '', size(f.size)], f.is_default)
            // a map set has no file of its own: a row for each map (color, normal, ...)
            : f.map_urls ? Object.entries(f.map_urls).map(([map, u]) => fileRow(u, fileLabel(f, files.length > 1) + ' · ' + map, [f.normal_convention && map === 'normal' ? f.normal_convention : ''])).join('') : '').join('')
        + (files.length > 16 ? '<div class="muted">' + (files.length - 16) + ' more: <a href="' + esc(API + 'assets/' + assetPath(id) + '/files') + '" target="_blank" rel="noopener">all files</a></div>' : '') + '</div></div>'
        + (details.length ? '<div class="sec"><div class="sh">Details</div><div class="sb">' + details.map(([k, v]) => '<div class="kv"><b>' + esc(k) + '</b><span>' + esc(v) + '</span></div>').join('') + '</div></div>' : '')
        + linksSection(r)
        + (tags.length ? '<div class="sec"><div class="sh">Tags</div><div class="sb tags">' + tags.slice(0, 40).map(t => '<a data-tag="' + esc(t) + '">' + esc(t) + '</a>').join('') + '</div></div>' : '')
        + '</div>'
    panelLayout()
    focusPanel()
    // small files open live at once; large ones (a world of 60 MB) and pages on a click
    const auto = live && (typeof V.auto === 'function' ? V.auto(a) : V.auto ?? (shown.size || 0) < AUTO_MAX())
    stageFor = a
    a.main = main
    // an animation: the models it plays on, read now for its code (the model's format), and again by its live view
    if (r.kind === 'animation' && live) (a.models = modelsForRig(a)).then(list => { if (stageFor === a && !anim && list[0]) showCode(animationCode(r, main, list[0])) }).catch(() => undefined)
    if (a.videos.length && !auto) { el('stagebar').hidden = false; el('stagebar').innerHTML = previewBar(a, 'still') }
    if (auto) startStage()
    if (r.kind === 'model') relatedModels(a)
}

// Let a direct link browse nearby assets, even before the underlying gallery has loaded.
async function relatedModels(a) {
    const world = a.r.tags?.includes('world')
    try {
        const {items} = await api('assets', {kind: 'model', ...(world ? {tag: 'world'} : {source: a.r.source}), limit: 5})
        if (stageFor !== a) return
        const links = items.filter(x => assetId(x) !== open && x.thumb_url).slice(0, 3).map(x =>
            '<a data-a="' + esc(assetId(x)) + '" href="?a=' + encodeURIComponent(assetId(x)) + '" title="' + esc(x.label) + '">'
            + '<img src="' + esc(x.thumb_url) + '" alt="' + esc(x.label) + '" loading="lazy"></a>')
        if (links.length) panel.querySelector('.asset-info').insertAdjacentHTML('beforeend', '<div class="sec"><div class="sh">'
            + (world ? 'More worlds' : 'More models') + '</div><div class="sb related">' + links.join('') + '</div></div>')
    } catch (e) { /* suggestions are optional */ }
}

/** The panel's code and its copy button, changed after the panel is drawn (an animation's model, once known) */
function showCode(code) {
    if (el('usecode')) el('usecode').textContent = code
    if (el('usecopy')) el('usecopy').dataset.copy = code
}
/** A file in the Files list: its name, its counts, copy (its URL) and download */
const fileRow = (url, label, info, isDefault) => '<div class="file"><span class="f" title="' + esc(url) + '">' + esc(label) + (isDefault ? '<small>default</small>' : '') + '</span>'
    + '<span class="z">' + esc(info.filter(Boolean).join(' · ')) + '</span>'
    + '<button class="icon ghost" data-copy="' + esc(url) + '" data-report="copy" title="Copy URL" aria-label="Copy URL">' + icon('copy') + '</button>'
    + '<a class="btn icon ghost" href="' + esc(safeUrl(url)) + '" target="_blank" rel="noopener" data-report="download" title="Download" aria-label="Download">' + icon('download') + '</a></div>'

/**
 * The preview turntables of an asset to play in the stage before its live view: [key, label, url] for the transparent one
 * (WebM, HEVC in Safari), the dark and the light one (models, metadata.videos), or its one video (a material's turning
 * light): the largest up to 1024 px.
 */
function videosOf(r) {
    const list = (r.metadata?.videos || []).filter(v => v && safeUrl(v.url) && (v.width || 0) <= 1024)
    const best = vs => vs.sort((x, y) => (y.width || 0) - (x.width || 0))[0]
    const out = []
    const alpha = best(list.filter(v => v.alpha && (safari ? v.codec === 'hevc' : v.codec !== 'hevc')))
    if (alpha) out.push(['alpha', 'Transparent', alpha.url])
    for (const [bg, label] of [['dark', 'Dark'], ['light', 'Light']]) { const v = best(list.filter(x => !x.alpha && x.background === bg)); if (v) out.push([bg, label, v.url]) }
    if (!out.length) { const v = best(list.filter(x => !x.alpha)) || (safeUrl(r.video_url) ? {url: r.video_url} : null); if (v) out.push(['video', 'Video', v.url]) }
    return out
}
/** The stage's bar before the live view: the still or one of its preview videos */
const previewBar = (a, on) => '<span class="seg">' + [['still', 'Still'], ...a.videos].map(([k, label]) =>
    '<button type="button" data-preview="' + esc(k) + '" class="' + (k === on ? 'on' : '') + '">' + esc(label) + '</button>').join('') + '</span><span class="grow"></span>'
function showPreview(k) {
    const stage = el('stage'), a = stageFor
    if (!stage || !a || liveViewer()) return
    stage.querySelector(':scope > video.pv')?.remove()
    const v = a.videos.find(([key]) => key === k)
    if (v) {
        const video = document.createElement('video')
        video.className = 'pv'; video.muted = true; video.loop = true; video.playsInline = true; video.src = v[2]
        stage.insertBefore(video, el('progress'))
        video.play().catch(() => undefined)
    }
    el('stagebar').innerHTML = previewBar(a, k)
}

/** What is inside the asset's file (its parts): a tile per texture with its slots, the first PARTS_SHOWN */
const PARTS_SHOWN = 48
function partsHtml(parts) {
    const textures = new Map() // a texture in two slots (an ORM map) is a row each: one tile
    for (const p of parts.filter(x => x.kind === 'texture')) {
        const k = p.metadata?.hash || p.name + '|' + (p.thumb_url || '')
        const t = textures.get(k) || textures.set(k, {...p, roles: []}).get(k)
        if (p.role && !t.roles.includes(p.role)) t.roles.push(p.role)
    }
    if (!textures.size) return ''
    const list = [...textures.values()]
    return '<div class="sec"><div class="sh">Contains <span class="muted">' + list.length + (list.length === 1 ? ' texture' : ' textures') + '</span></div><div class="sb"><div class="parts">'
        + list.slice(0, PARTS_SHOWN).map(t => '<div class="part" title="' + esc(t.name + (t.roles.length ? ' (' + t.roles.join(', ') + ')' : '')) + '">'
            + (t.thumb_url ? '<img src="' + esc(t.thumb_url) + '" alt="" loading="lazy" decoding="async">' : '<span class="none"></span>')
            + '<b>' + esc(t.name) + '</b><span>' + esc([t.roles.join(', '), t.width && t.height ? t.width + '×' + t.height : ''].filter(Boolean).join(' · ')) + '</span></div>').join('')
        + '</div>' + (list.length > PARTS_SHOWN ? '<div class="muted">' + (list.length - PARTS_SHOWN) + ' more</div>' : '') + '</div></div>'
}

/* ---------- the live 3D view (threepipe by the import map, loaded when an asset opens) ---------- */
let tp = null, extra = null, studio = null, viewer = null, stageFor = null, stageToken = 0
/** the generated object of the open asset: {plugin, root, info, url, defaults} */
let genState = null
// Reset view of the open model: back to the camera it opened with
let modelHome = null
// the material on its stage: the loaded material, the shader ball (loaded once), the shape shown, its maps' first tiling
let mat = null
async function startStage() {
    const token = ++stageToken, a = stageFor
    const stage = el('stage'); if (!stage || !a) return
    const over = el('over'), progress = el('progress')
    try {
        if (a.V.threepipe) {
            if (over) over.innerHTML = '<span class="note">Loading threepipe…</span>'
            if (!await makeViewer(a, token, stage)) return
            if (over) over.innerHTML = '<span class="note">Loading ' + esc(size(a.size ?? a.r.size)) + '…</span>'
        } else if (over) over.innerHTML = '<span class="note">Loading…</span>'
        await a.V.start(a, token, stage)
        if (token !== stageToken) return
        stage.querySelectorAll(':scope > img:not(.live), :scope > video.pv, :scope > .ftile:not(.keep)').forEach(x => x.remove())
        if (over) over.remove()
        if (progress) progress.remove()
        drawStageBar(a)
    } catch (e) {
        if (token !== stageToken) return
        console.error(e)
        if (over) over.innerHTML = '<span class="note err">Could not open it here (' + esc(String(e.message || e).slice(0, 120)) + ').</span>'
        closeViewerOnly()
    }
}
/**
 * The 3D viewer of the model, material and environment viewers, with the effects of the catalog's stills; false when
 * another asset opened meanwhile. One viewer serves every asset the panel shows: a switch of asset clears it
 * (parkViewer, resetViewer) and its canvas moves into the new stage, so no second WebGL context is made. It is disposed
 * when the panel closes, or when a view fails.
 */
async function makeViewer(a, token, stage) {
    tp = tp || await import('threepipe')
    // the effects and the material studio of the catalog's stills, so the live view looks like its still
    studio = studio || await import('material-studio')
    // a model, or a clip, in a format of the extra importers (or zipped)
    const extraModel = (a.V === VIEWERS.model || a.V === VIEWERS.animation) && (a.format === 'zip' || EXTRA_MODEL_FORMATS.includes(a.format))
    if (a.format === 'acgzip' || a.format === 'phmatgltf' || extraModel) extra = extra || await import('@threepipe/plugins-extra-importers')
    if (token !== stageToken) return false
    const T = tp
    // made once, and shared: a switch of asset while it is being made waits for it (parkViewer, resetViewer)
    viewerReady ??= createViewer(T)
    const v = await viewerReady
    if (!v || v !== viewer) return false // disposed meanwhile (the panel closed)
    await viewerReset
    if (token !== stageToken || v !== viewer) return false
    viewer.canvas.setAttribute('aria-label', '3D view of ' + a.r.label)
    stage.appendChild(viewer.canvas)
    viewer.enabled = true
    screenEffects(viewer, !phone.matches || a.V === VIEWERS.material)
    // the material loaders (AmbientCGLoadPlugin for ambientCG zips, PolyhavenMaterialLoadPlugin for Poly Haven glTFs)
    // a model in a format of the extra importers, or zipped: all of them (the loaders the zip's files need)
    if (extraModel) viewer.addPluginsSync(extra.extraImportPlugins.filter(p => !viewer.getPlugin(p)))
    if (extra && (a.format === 'acgzip' || a.format === 'phmatgltf')) {
        const loader = a.format === 'acgzip' ? extra.AmbientCGLoadPlugin : extra.PolyhavenMaterialLoadPlugin
        if (!loader) throw new Error('this build of @threepipe/plugins-extra-importers has no loader for ' + a.format)
        if (!viewer.getPlugin(loader)) viewer.addPluginSync(loader)
    }
    // a model's clips play and loop, like its turntable: all of them, or the ones its still plays (metadata.play: the
    // catalog leaves out clips that move the same parts; startModel plays those once loaded)
    const clips = viewer.getPlugin(T.GLTFAnimationPlugin)
    if (clips) { clips.autoplayOnLoadForce = !playList(a).length; clips.loopAnimations = true }
    return true
}
/**
 * The screen-space effects (reflections, ambient occlusion, their temporal smoothing, bloom). They settle over many frames
 * of a still camera: turned by a finger on a phone they are dots and patches, and slow. Off there, as in 3dviewer.dev, for
 * all but the materials, whose studio is made with them
 */
const SCREEN_EFFECTS = ['SSReflectionPlugin', 'SSAOPlugin', 'TemporalAAPlugin', 'VelocityBufferPlugin', 'BloomPlugin']
function screenEffects(v, on) {
    for (const type of SCREEN_EFFECTS) {
        const plugin = v.getPlugin(type)
        if (on) plugin?.enable('phone'); else plugin?.disable('phone')
    }
}
let viewerBase = null, viewerReset = null, viewerReady = null
/** The viewer with the catalog's plugins and effects, and its baseline (baselineOf); null when disposed while made */
async function createViewer(T) {
    const canvas = document.createElement('canvas')
    // rgbm off: RGBM uses the alpha channel, and the stage is transparent over the page's colour
    const v = viewer = new T.ThreeViewer({canvas, msaa: true, rgbm: false, renderScale: Math.min(2, devicePixelRatio)})
    // the decoders from this Worker (the import map), not their CDN defaults
    T.DRACOLoader2.DRACO_LIBRARY_PATH = import.meta.resolve('@samples/draco/')
    T.KTX2LoadPlugin.TRANSCODER_LIBRARY_PATH = import.meta.resolve('@samples/basis/')
    T.GLTFMeshOptDecodePlugin.DECODER_URL = import.meta.resolve('@samples/meshopt-decoder')
    v.addPluginsSync([T.GLTFAnimationPlugin, T.KTX2LoadPlugin, T.PLYLoadPlugin, T.STLLoadPlugin, T.USDZLoadPlugin])
    v.scene.backgroundColor = null
    studio.setupCatalogEffects(v)
    // GLTFMeshOptDecodePlugin loads its decoder with an inline script, which this page's policy blocks
    // (issues/open/meshopt-decoder-inline-script-csp.md): the page imports the decoder, and the plugin uses it. Always,
    // not only when the catalog says a file is meshopt-compressed: a file can be without saying so (25 KB, kept a year)
    await meshoptDecoder()
    if (viewer !== v) return null
    v.addPluginSync(new T.GLTFMeshOptDecodePlugin(false))
    // the open asset's download, on its stage's bar
    v.assetManager.importer.addEventListener('importFile', e => {
        const bar = el('progress')
        if (bar && e.state === 'downloading' && e.progress != null) bar.style.width = Math.round(e.progress * 100) + '%'
    })
    // what every asset starts from: resetViewer puts it back
    viewerBase = baselineOf(v)
    return v
}
/** The scene's settings a saved file's config can change (RootScene's serialized ones, besides its maps and objects) */
const SCENE_SETTINGS = ['backgroundColor', 'backgroundIntensity', 'backgroundBlurriness', 'backgroundTonemap', 'environmentIntensity',
    'environmentRotation', 'backgroundRotation', 'fixedEnvMapDirection']
const copyOf = value => value?.clone ? value.clone() : value
/**
 * The viewer as made, before any asset: its plugins' settings (the material studio changes tonemapping, ambient
 * occlusion and contact shadows), the scene's settings, the objects at the scene's root, the shadow map and the camera
 * (serialized: with its controls mode and the controls' settings, which a saved file's camera sets)
 */
function baselineOf(v) {
    const cam = v.scene.mainCamera
    const plugins = [...new Set(Object.values(v.plugins))].filter(p => typeof p.toJSON === 'function' && typeof p.fromJSON === 'function')
    return {
        plugins: plugins.map(p => [p, p.toJSON()]),
        scene: Object.fromEntries(SCENE_SETTINGS.map(k => [k, copyOf(v.scene[k])])),
        children: new Set(v.scene.children),
        shadowMap: {enabled: v.renderManager.renderer.shadowMap.enabled, type: v.renderManager.renderer.shadowMap.type},
        cameraJson: cam.toJSON(),
        camera: {position: cam.position.clone(), target: cam.target.clone(), fov: cam.fov, zoom: cam.zoom, near: cam.near, far: cam.far,
            autoNearFar: cam.autoNearFar, minNearPlane: cam.minNearPlane, maxFarPlane: cam.maxFarPlane},
    }
}
/** Clears what an asset put in the viewer and on it, for the next asset */
async function resetViewer(v, base) {
    v.getPlugin(tp.GLTFAnimationPlugin)?.stopAnimation?.()
    v.scene.disposeSceneModels()
    // a saved scene's clips on the model root (RootScene.loadModelRoot): the root stays, its clips must not
    v.scene.modelRoot.animations = []
    // added at the root, beside the model root: the material studio's key light target
    for (const o of [...v.scene.children]) if (!base.children.has(o)) o.removeFromParent()
    Object.assign(v.scene, {environment: null, background: null})
    // a saved file's scene config (rotated or dimmed light, a blurred background) does not stay for the next asset
    for (const [k, value] of Object.entries(base.scene)) {
        if (v.scene[k]?.copy && value?.isEuler) v.scene[k].copy(value)
        else v.scene[k] = copyOf(value)
    }
    Object.assign(v.renderManager.renderer.shadowMap, base.shadowMap)
    for (const [plugin, json] of base.plugins) await plugin.fromJSON(json)
    const cam = v.scene.mainCamera, c = base.camera
    // its controls mode and their settings (rotation, zoom, limits) as made, then the rest of its view
    cam.fromJSON(base.cameraJson)
    cam.position.copy(c.position); cam.target.copy(c.target)
    Object.assign(cam, {fov: c.fov, zoom: c.zoom, near: c.near, far: c.far, autoNearFar: c.autoNearFar, minNearPlane: c.minNearPlane, maxFarPlane: c.maxFarPlane})
    cam.setDirty()
    v.setDirty()
}
/**
 * viewer.load for the open asset (token): imported first, added to the scene only while it is still the open one. The
 * viewer is reused, so a download of an asset closed meanwhile must not add its model to the next one's scene
 */
const loading = new Map() // url → loads of it in flight
async function loadFor(token, url, options) {
    // every result, as viewer.load (AssetManager.addAsset): a zip can hold several models, and all of them are added
    const v = viewer
    loading.set(url, (loading.get(url) || 0) + 1)
    let imported
    try { imported = await v.assetManager.importer.import(url, options) } finally { loading.set(url, loading.get(url) - 1) }
    if (token !== stageToken || v !== viewer || !imported) {
        // never added, so no scene clear frees it: dispose it (which also drops the importer's cached copy), unless
        // the asset was opened again and a load of the same file shares these results
        if (!loading.get(url)) for (const r of [imported].flat()) if (r && !r.isTexture && r.parent == null) r.dispose?.()
        return undefined
    }
    return (await v.assetManager.loadImported(imported, options))?.[0]
}
/** viewer.setEnvironmentMap for the open asset: the map is set only while it is still the open one (see loadFor) */
async function environmentFor(token, url, {setBackground = false, ...options} = {}) {
    const v = viewer, map = await v.import(url, options)
    if (token !== stageToken || v !== viewer) return null
    v.scene.environment = map || null
    if (setBackground) v.scene.background = v.scene.environment
    return v.scene.environment
}
/** The viewer when it shows the open asset (its canvas in the stage), not while it is parked for the next one */
function liveViewer() {
    return viewer && el('stage')?.contains(viewer.canvas) ? viewer : null
}
/** Takes the viewer off the closed stage, cleared and paused, for the next asset */
function parkViewer() {
    if (!viewer) return
    const v = viewer
    v.enabled = false
    v.canvas.remove()
    // still being made: reset once it is (it has its baseline then)
    viewerReset = Promise.resolve(viewerReady).then(made => made === v && resetViewer(v, viewerBase))
        .catch(e => { console.error(e); if (viewer === v) closeViewerOnly() })
}
/** The meshopt decoder, imported once (from the import map) and ready: GLTFMeshOptDecodePlugin uses window.MeshoptDecoder */
async function meshoptDecoder() {
    window.MeshoptDecoder = window.MeshoptDecoder || (await import('@samples/meshopt-decoder')).MeshoptDecoder
    await window.MeshoptDecoder.ready
}
/**
 * The model viewer: the file in the studio light, from its own first view or the still's. A procedural model with its
 * generator pinned by hash is built by RuntimeGeneratorPlugin (when this threepipe has it), its parameters in the panel; else its GLB.
 */
async function startModel(a, token) {
    const T = tp
    // a model with its own environment (metadata.environment {file, intensity, background}: a research scene's HDR, a
    // file next to the model in its folder) is lit by it and shown in front of it; the others in the studio
    const env = a.m?.environment
    if (env && /^[\w.-]+\.(hdr|exr)$/i.test(env.file || '') && /^https:\/\//.test(a.url)) {
        const background = env.background !== false
        await environmentFor(token, new URL(env.file, a.url).href, {setBackground: background})
        // another asset opened while the HDR loaded: \`viewer\` is its viewer now, leave its light alone
        if (token !== stageToken) return
        // the intensity scales the light; the background is the image as captured (scaled too, a sky turns white)
        viewer.scene.environmentIntensity = +env.intensity > 0 ? +env.intensity : 1
        const tonemap = background && viewer.getPlugin(T.TonemapPlugin)
        if (tonemap) tonemap.tonemapBackground = true
    } else await environmentFor(token, STUDIO)
    if (token !== stageToken) return
    if (a.gen && T.RuntimeGeneratorPlugin) {
        // only the files pinned in the catalog run: each one hashed before the module is imported
        await verifyGenerator(a.gen)
        if (token !== stageToken) return
        // the viewer of this stage; a switch of asset meanwhile changes stageToken (checked after each step)
        const v = viewer
        const webgi = await import('@threepipe/webgi-plugins')
        if (token !== stageToken) return
        // the viewer is reused: the plugin and its listener are added once
        let plugin = v.getPlugin(T.RuntimeGeneratorPlugin)
        if (!plugin) {
            plugin = v.addPluginSync(T.RuntimeGeneratorPlugin)
            // a change of parameters can make it move or stop moving (a new result, the plugin's `generate`)
            plugin.addEventListener('generate', e => { if (genState?.root === e.object) { genMotion(genState); genCode() } })
        }
        // only the folder of this module, whose files were just checked against their hashes
        plugin.trustedUrls = [new URL('./', a.gen.url).href]
        plugin.provided['@threepipe/webgi-plugins'] = webgi
        const root = await loadFor(token, a.gen.url, {fileExtension: 'tpgen', seed: a.gen.seed, ...a.gen.params ? {params: a.gen.params} : {}})
        if (token !== stageToken) return
        if (!root) throw new Error('the generator did not load')
        const module = await plugin.module(a.gen.url)
        if (token !== stageToken) return
        // the module's own defaults: the code shows what this asset (a variant's recipe) or a tweak changes from them
        const defaults = Object.fromEntries(Object.entries(module.generator.params || {}).map(([k, p]) => [k, p.default]))
        // `start`: the asset's own parameters (a variant's recipe), where Reset goes back to
        genState = {plugin, root, info: module.generator, url: a.gen.url, defaults, start: {...root.userData.generator.params}}
        genMotion(genState)
        modelLights(T, !!env)
        await frameLikeStill(T, 'model', root)
        modelHome = homeOf(viewer.scene.mainCamera)
        drawGenParams()
        return
    }
    // the still's view (scripts/sample-assets render page): a saved file loads as it was saved, its camera set by the
    // file; any other view is in the file's coordinates, after centering and scaling
    const view = a.m.views && a.m.views[0] || null, saved = !!view?.saved
    const model = await loadFor(token, a.url, {...saved ? {} : {autoCenter: true, autoScale: true}, fileExtension: a.loadAs})
    if (token !== stageToken) return
    if (!model) throw new Error('the file did not load')
    if (token !== stageToken) return
    // not awaited: the promise ends with the clips, and they loop
    if (playList(a).length) viewer.getPlugin(T.GLTFAnimationPlugin)?.playClips(playList(a)).catch(e => console.error(e))
    modelLights(T, !!env || saved)
    const cam = viewer.scene.mainCamera
    if (saved) {
        // the file's camera, set on load
    } else if (view && view.position && view.target) {
        viewer.scene.updateMatrixWorld(true)
        const root = Array.isArray(model) ? model[0] : model
        cam.position.fromArray(view.position).applyMatrix4(root.matrixWorld)
        cam.target.fromArray(view.target).applyMatrix4(root.matrixWorld)
        if (view.yfov) cam.fov = 2 * Math.atan(Math.tan(view.yfov / 2) * (view.aspect || 1)) * 180 / Math.PI
        // as the render page: a view can stand inside a room, where the automatic near plane (at least 0.1, the model
        // scaled to a small radius) cuts away what is close; the near plane follows the size and the distance looked at
        const radius = new T.Box3B().expandByObject(root, true, true).getSize(new T.Vector3()).length() / 2 || 1
        cam.autoNearFar = false
        cam.minNearPlane = cam.near = Math.min(radius * 0.001, cam.position.distanceTo(cam.target) * 0.005)
        cam.maxFarPlane = cam.far = radius * 50
        cam.setDirty()
    } else await frameLikeStill(T, 'model')
    modelHome = homeOf(cam)
}
/**
 * The lights of a model, on top of the studio's map (alone it leaves most of a model in the dark): a hemisphere light and a
 * directional light from above the front, as in 3dviewer.dev. `own`: a model lit by its own environment or saved with its
 * view keeps its light, and so does one with lights in its file. Except for Phong, Lambert and toon materials (OBJ, 3MF,
 * Collada, VRML): they don't use the map and would be black, so those get the lights always, stronger
 */
function modelLights(T, own) {
    let mapless = false
    viewer.scene.modelRoot.traverse(o => {
        if (o.isLight) own = true
        for (const m of [o.material ?? []].flat()) if (m.isMeshPhongMaterial || m.isMeshLambertMaterial || m.isMeshToonMaterial) mapless = true
    })
    if (own && !mapless) return
    viewer.scene.addObject(new T.HemisphereLight2(0xffffff, 0x505050, mapless ? 2 : 1.5))
    const sun = new T.DirectionalLight2(0xffffff, mapless ? 2.5 : 2)
    sun.position.set(1, 2, 1.5)
    viewer.scene.addObject(sun)
    if (!own) viewer.scene.environmentIntensity = 1.3
}
/** The clips a model's still plays (metadata.play), none when it plays them all */
function playList(a) {
    return Array.isArray(a.m?.play) ? a.m.play.filter(n => typeof n === 'string') : []
}
/** Puts the camera back where the model opened (its saved camera, its still's view): Reset view */
function homeOf(cam) {
    const position = cam.position.clone(), target = cam.target.clone(), fov = cam.fov
    return () => { cam.position.copy(position); cam.target.copy(target); cam.fov = fov; cam.setDirty() }
}
/** The material viewer: the material on the shader ball, in the studio of the stills */
async function startMaterial(a, token) {
    await environmentFor(token, STUDIO)
    if (token !== stageToken) return
    const loaded = await loadFor(token, a.url, {fileExtension: a.loadAs})
    if (token !== stageToken) return
    const material = Array.isArray(loaded) ? loaded.find(x => x?.isMaterial) : loaded
    if (!material?.isMaterial) throw new Error('the material did not load')
    if (token !== stageToken) return
    // its real size (Poly Haven's dimensions), for the tiling on the ball and on the mat under it
    mat = {material, ball: null, shown: null, shape: '', light: 'studio', tiling: 1, displace: material.displacementScale ?? 0,
        realSize: studio.realSizeOf(a.m), tilingMesh: null}
    await showShape('ball', token)
}
/** The environment viewer: the map lights two balls and stands behind them, as in the still */
async function startEnvironment(a, token) {
    const T = tp
    const env = await environmentFor(token, a.url, {setBackground: true, fileExtension: a.loadAs})
    if (token !== stageToken) return
    if (!env) throw new Error('the environment did not load')
    const tonemap = viewer.getPlugin(T.TonemapPlugin)
    if (tonemap) { tonemap.tonemapBackground = true; tonemap.exposure = a.m.exposure || 1 }
    // the same balls and camera as the still (scripts/sample-assets render page), so the view does not jump
    const chrome = new T.Mesh(new T.SphereGeometry(0.5, 128, 64), new T.PhysicalMaterial({color: 0xffffff, metalness: 1, roughness: 0}))
    const matte = new T.Mesh(new T.SphereGeometry(0.5, 128, 64), new T.PhysicalMaterial({color: 0xcccccc, metalness: 0, roughness: 1}))
    chrome.position.x = -0.55; matte.position.x = 0.55
    viewer.scene.addObject(chrome); viewer.scene.addObject(matte)
    await frameLikeStill(T, 'environment')
}
/**
 * The animation viewer: the clip on a model with its skeleton, played by GLTFAnimationPlugin: the clip goes on the model
 * before it is added, so the plugin's mixer finds the model's bones by their names. The models are those with the clip's
 * `rig:` tag, the one of its preview_on link first; the bar switches between them. A clip that travels on the ground plays
 * in place (inPlace); the view frames the whole motion, from the still's direction.
 */
let anim = null
async function startAnimation(a, token) {
    await environmentFor(token, STUDIO)
    if (token !== stageToken) return
    const [models, loaded] = await Promise.all([a.models ??= modelsForRig(a), viewer.import(a.url, {fileExtension: a.loadAs})])
    if (token !== stageToken) return
    const clip = (Array.isArray(loaded) ? loaded[0] : loaded)?.animations?.[0]
    if (!clip) throw new Error('no clip in the file')
    if (!models.length) throw new Error('no model with its skeleton (' + (a.rig || a.previewOn) + ')')
    if (a.m.root_motion === 'xy') inPlace(clip)
    anim = {clip, models, model: null, on: '', token}
    await playOn(assetId(models[0]))
}
/** The loaders of @threepipe/plugins-extra-importers on the open viewer, for a file in one of their formats (zipped: all) */
async function extraImporters(format) {
    if (format !== 'zip' && !EXTRA_MODEL_FORMATS.includes(format)) return
    extra = extra || await import('@threepipe/plugins-extra-importers')
    if (viewer) viewer.addPluginsSync(extra.extraImportPlugins.filter(p => !viewer.getPlugin(p)))
}
/** The models a clip plays on: the one of its preview_on link first, then the others with its rig: tag (cards) */
async function modelsForRig(a) {
    const [byRig, preview] = await Promise.all([a.rig ? api('assets', {kind: 'model', tag: a.rig, limit: 100}).then(x => x.items) : [],
        a.previewOn ? api('assets', {key: a.previewOn}).then(x => x.items) : []])
    return [...preview, ...byRig.filter(x => !preview.some(p => assetId(p) === assetId(x)))]
}
/** Plays the clip on one of its models (its key), in place of the one shown; a later choice wins over one still loading */
async function playOn(key) {
    const T = tp, state = anim
    const row = state?.models.find(x => assetId(x) === key)
    if (!row || !viewer) return
    const request = state.request = (state.request || 0) + 1
    // a model in a format of the extra importers (a Collada with the same skeleton): their loaders first
    await extraImporters(fileExt(cardFile(row)))
    if (anim !== state || state.token !== stageToken || state.request !== request || !viewer) return
    const model = await viewer.import(row.url, {fileExtension: extOption(cardFile(row))})
    if (anim !== state || state.token !== stageToken || state.request !== request) { model?.dispose?.(); return }
    if (!model) throw new Error('the model it plays on did not load')
    if (state.model) state.model.dispose?.(true)
    state.model = model; state.on = key
    state.box = motionBounds(T, model, state.clip)
    model.animations = [state.clip]
    viewer.scene.addObject(model)
    await frameAnimation()
    if (stageFor) drawStageBar(stageFor)
    showCode(animationCode(stageFor.r, stageFor.main, row))
}
/** A card's default file, as fileExt reads it: its format and load_as from files_main (the url may have no extension) */
const cardFile = row => {
    const f = (row.files_main || []).find(x => x.url === row.url) || {}
    return {url: row.url, format: f.format, load_as: f.load_as}
}
/** A clip held in place: its root's travel on the ground (the first position track, from its first key to its last) taken out of x and z */
function inPlace(clip) {
    const track = clip.tracks.find(t => t.name.endsWith('.position'))
    // a key per time (linear or step); a cubic spline's values also hold its tangents: left as it is
    if (!track || track.values.length !== track.times.length * 3) return
    const v = track.values, n = v.length / 3, t = track.times, span = (t[n - 1] - t[0]) || 1
    const dx = v[(n - 1) * 3] - v[0], dz = v[(n - 1) * 3 + 2] - v[2]
    for (let i = 0; i < n; i++) { const f = (t[i] - t[0]) / span; v[i * 3] -= dx * f; v[i * 3 + 2] -= dz * f }
}
/** The bounds of the posed model at moments of the clip (a mixer of its own, then the rest pose again) */
function motionBounds(T, model, clip) {
    const mixer = new T.AnimationMixer(model), box = new T.Box3()
    mixer.clipAction(clip).play()
    for (let i = 0; i <= 12; i++) {
        mixer.setTime(clip.duration * i / 12)
        model.updateMatrixWorld(true)
        box.union(new T.Box3().setFromObject(model, true))
    }
    mixer.stopAllAction(); mixer.uncacheRoot(model)
    model.traverse(o => o.isSkinnedMesh && o.skeleton.pose())
    return box
}
/** The still's view of an animation (the render page's): from the model direction, the whole motion in the frame */
async function frameAnimation() {
    if (!anim) return
    const T = tp, cam = viewer.scene.mainCamera
    if (!anim?.box) return
    const center = anim.box.getCenter(new T.Vector3()), radius = anim.box.getSize(new T.Vector3()).length() / 2 || 1
    cam.fov = 30
    const distance = radius / Math.sin(cam.fov * Math.PI / 360) * 1.02
    cam.position.fromArray(STILL_DIRECTIONS.model).normalize().multiplyScalar(distance).add(center)
    cam.target.copy(center)
    // near and far around the whole motion, and as far as one can zoom out: the scene's automatic planes measure a skinned
    // mesh in its rest pose, so a clip that moves the body towards the camera would be cut by the near plane
    cam.autoNearFar = false
    cam.minNearPlane = cam.near = 0.01
    cam.maxFarPlane = cam.far = distance * 20 + radius * 4
    cam.setDirty()
}
/** The animation viewer's controls: the model it plays on (those with its rig), play and pause */
function animationBar() {
    const clips = viewer?.getPlugin(tp.GLTFAnimationPlugin)
    const playing = !clips || clips.animationState === 'playing'
    const models = anim?.models || []
    return (models.length > 1 ? '<label class="muted exposure">On <select data-animon aria-label="The model it plays on">'
        + models.map(x => '<option value="' + esc(assetId(x)) + '"' + (assetId(x) === anim.on ? ' selected' : '') + '>' + esc(x.label) + '</option>').join('') + '</select></label>' : '')
        + ORBIT + '<button data-animplay>' + icon(playing ? 'pause' : 'play') + (playing ? 'Pause' : 'Play') + '</button>' + RESET()
}
/**
 * The code that plays it: the clip, the model its preview uses (any model with the clip's rig tag
 * plays it), the plugin that plays the clips of what is added
 */
function animationCode(r, main, row) {
    const on = row ? assetId(row) : (r.links?.uses || []).find(l => l.relation === 'preview_on')?.asset
    // its file's own URL, so the files next to it load too; its stable link until its row is read
    const model = row ? cardFile(row) : {url: on ? stableLink(on) : 'model.glb'}
    const importCall = f => 'await viewer.import(' + lit(f.url) + (extOption(f) ? ', {fileExtension: ' + lit(extOption(f)) + '}' : '') + ')'
    // the meshopt decoder when the clip or the model needs it (the model: by its row's tags; until its row is read, kept)
    const meshopt = (r.tags || []).includes('meshopt') || !row || (row.tags || []).includes('meshopt')
    // the extra importers' loaders when the clip or the model is in one of their formats (a Collada with the same skeleton)
    return (meshopt ? 'await viewer.addPluginSync(GLTFMeshOptDecodePlugin).initialize()\n' : '')
        + extraCall(main, row && cardFile(row))
        + 'viewer.addPluginSync(GLTFAnimationPlugin)\n'
        + '// the clip binds by bone names: any model with the same skeleton (the same rig: tag) plays it\n'
        + 'const clip = (' + importCall(main) + ').animations[0]\n'
        + 'const model = ' + importCall(model) + '\n'
        + 'model.animations = [clip]\n'
        + 'viewer.scene.addObject(model)\n'
        + 'viewer.getPlugin(GLTFAnimationPlugin).playAnimation()'
}
/** The texture viewer: the image itself, whole in the stage */
async function startImage(a, token, stage) {
    const img = document.createElement('img')
    img.className = 'live'; img.alt = a.r.label; img.src = a.url
    await img.decode()
    if (token !== stageToken) return
    a.dims = img.naturalWidth + ' × ' + img.naturalHeight + ' px'
    stage.appendChild(img)
}
/* ---------- the image viewer: one picture, large and zoomable; a sequence plays and scrubs ---------- */
/**
 * The zoom and pan of the open picture: {node, w, h, s, x, y, fit()}: `node` (an <img>, or a sequence's <canvas>) is drawn at
 * its natural size w × h, scaled by s and moved by x, y in its box. A wheel or a pinch zooms around the pointer, a drag
 * pans, a double click goes between the whole picture and its pixels at 1:1.
 */
let pic = null
/** A sequence playing: {frames: [Image], fps, i, playing, loaded, timer} */
let seq = null
function pictureView(box, node, w, h) {
    const v = {node, w, h, s: 1, x: 0, y: 0, fitted: true}
    const fitScale = () => Math.min(box.clientWidth / w, box.clientHeight / h) || 1
    const apply = () => { node.style.transform = 'translate(' + v.x + 'px, ' + v.y + 'px) scale(' + v.s + ')' }
    v.fit = () => { v.s = fitScale(); v.x = (box.clientWidth - w * v.s) / 2; v.y = (box.clientHeight - h * v.s) / 2; v.fitted = true; apply(); drawZoom() }
    // zoom by `k` around the point (px, py) of the box
    v.zoom = (k, px = box.clientWidth / 2, py = box.clientHeight / 2) => {
        const s = Math.max(fitScale() / 2, Math.min(32, v.s * k))
        v.x = px - (px - v.x) * s / v.s; v.y = py - (py - v.y) * s / v.s; v.s = s; v.fitted = false; apply(); drawZoom()
    }
    box.addEventListener('wheel', e => {
        e.preventDefault()
        const r = box.getBoundingClientRect()
        v.zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.002)), e.clientX - r.left, e.clientY - r.top)
    }, {passive: false})
    const pointers = new Map()
    let last = null
    box.addEventListener('pointerdown', e => { box.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); last = null; box.classList.add('drag') })
    box.addEventListener('pointermove', e => {
        if (!pointers.has(e.pointerId)) return
        const before = [...pointers.values()]
        pointers.set(e.pointerId, [e.clientX, e.clientY])
        const now = [...pointers.values()]
        const r = box.getBoundingClientRect()
        if (now.length === 1) { v.x += now[0][0] - before[0][0]; v.y += now[0][1] - before[0][1]; v.fitted = false; apply() } else if (now.length === 2) {
            // a pinch: the distance between two fingers scales, around their middle
            const d = p => Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])
            if (last) v.zoom(d(now) / last, (now[0][0] + now[1][0]) / 2 - r.left, (now[0][1] + now[1][1]) / 2 - r.top)
            last = d(now)
        }
    })
    const up = e => { pointers.delete(e.pointerId); last = null; if (!pointers.size) box.classList.remove('drag') }
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up)
    box.addEventListener('dblclick', e => {
        const r = box.getBoundingClientRect()
        if (v.fitted) v.zoom(1 / v.s, e.clientX - r.left, e.clientY - r.top); else v.fit()
    })
    // the panel resized (its handle, a phone turned, full screen): the whole picture again
    v.observer = new ResizeObserver(() => { if (pic === v && v.fitted) v.fit() })
    v.observer.observe(box)
    return v
}
/** The zoom shown in the bar (1:1 is 100%) */
function drawZoom() { const z = el('zoomv'); if (z && pic) z.textContent = Math.round(pic.s * 100) + '%' }
/** The picture of an image (its default file), or a sequence's frames in a canvas */
async function startPicture(a, token, stage) {
    const box = document.createElement('div')
    box.className = 'pic live'
    box.setAttribute('aria-label', a.r.label)
    const frames = a.m.frames && a.r.files?.length > 1 ? a.r.files.filter(f => f.url) : null
    if (!frames) {
        const img = document.createElement('img')
        img.alt = a.r.label; img.src = a.url; img.draggable = false
        await img.decode()
        if (token !== stageToken) return
        // an SVG without a size of its own: drawn at the stage's size
        const w = img.naturalWidth || stage.clientWidth, h = img.naturalHeight || stage.clientHeight
        a.dims = w + ' × ' + h + ' px'
        img.style.width = w + 'px'; img.style.height = h + 'px'
        box.appendChild(img); stage.appendChild(box)
        pic = pictureView(box, img, w, h)
        pic.fit()
        return
    }
    // a sequence: its frames decoded in a window around the playhead (frameWindow), the first one first; it plays as
    // they arrive, and each frame that leaves the window is released
    const fps = +a.m.frames.fps > 0 ? Math.min(240, +a.m.frames.fps) : 24
    const first = await decodeFrame(frames[0].url)
    if (token !== stageToken) { first.close(); return }
    const canvas = document.createElement('canvas')
    canvas.width = first.width; canvas.height = first.height
    canvas.style.width = canvas.width + 'px'; canvas.style.height = canvas.height + 'px'
    a.dims = canvas.width + ' × ' + canvas.height + ' px'
    box.appendChild(canvas); stage.appendChild(box)
    pic = pictureView(box, canvas, canvas.width, canvas.height)
    pic.fit()
    const s = seq = {urls: frames.map(f => f.url), n: frames.length, fps, i: 0, playing: true, ctx: canvas.getContext('2d'), canvas,
        frames: new Map([[0, first]]), loading: new Set(), failed: new Set(), ...frameWindow(frames.length, canvas.width * canvas.height * 4)}
    showFrame(0)
    playSequence(s)
}
/**
 * How many decoded frames a sequence keeps (RGBA, width × height × 4 bytes each): what fits in FRAME_BUDGET, 8 to 120, a
 * quarter of them behind the playhead and the rest ahead; all of them when the sequence is shorter
 */
const FRAME_BUDGET = () => phone.matches ? 96e6 : 320e6
function frameWindow(n, frameBytes) {
    const kept = Math.min(n, Math.max(8, Math.min(120, Math.floor(FRAME_BUDGET() / frameBytes))))
    const behind = kept >= n ? n : Math.floor(kept / 4)
    return {behind, ahead: kept >= n ? n : kept - behind - 1}
}
/** Whether frame j is in the window around the playhead of s (ahead of it, looping, or a little behind) */
function inWindow(s, j) {
    const d = (j - s.i + s.n) % s.n
    return d <= s.ahead || s.n - d <= s.behind
}
/**
 * A frame decoded to an ImageBitmap, which close() releases: read as bytes (the files host allows any origin) and decoded
 * off the main thread; a host without CORS: through an <img>, released once the bitmap is made
 */
async function decodeFrame(url) {
    try {
        const r = await fetch(url)
        if (!r.ok) throw new Error('HTTP ' + r.status)
        return await createImageBitmap(await r.blob())
    } catch (e) {
        const img = new Image()
        img.src = url
        await img.decode()
        try { return await createImageBitmap(img) } finally { img.src = '' }
    }
}
/** The frames of the window that are not decoded yet, the nearest ahead first, then those behind; four at a time */
function pumpFrames(s) {
    if (seq !== s) return
    for (const [j, bitmap] of s.frames) if (!inWindow(s, j)) { bitmap.close(); s.frames.delete(j) }
    const order = [...Array(s.ahead + 1).keys()].map(d => (s.i + d) % s.n).concat([...Array(s.behind).keys()].map(d => (s.i - d - 1 + s.n) % s.n))
    for (const j of order) {
        if (s.loading.size >= 4) break
        if (!s.frames.has(j) && !s.loading.has(j) && !s.failed.has(j)) loadFrame(s, j)
    }
}
/** Decodes frame j of s into its window (released at once when the sequence closed or the playhead moved away meanwhile) */
function loadFrame(s, j) {
    s.loading.add(j)
    decodeFrame(s.urls[j]).then(bitmap => {
        if (seq !== s || !inWindow(s, j)) { bitmap.close(); return }
        s.frames.set(j, bitmap)
        // the frame shown (scrubbed to before it loaded) is drawn now; else the counter only
        if (s.i === j) showFrame(j); else drawFrameInfo()
    }, () => { s.failed.add(j) }).finally(() => { s.loading.delete(j); pumpFrames(s) })
}
/** Releases every decoded frame of a sequence */
function closeSequence(s) {
    if (!s) return
    for (const bitmap of s.frames.values()) bitmap.close()
    s.frames.clear()
}
/** Draws frame i of the open sequence (a frame not decoded yet: the last one drawn stays), and moves its window there */
function showFrame(i) {
    const s = seq; if (!s) return
    s.i = i
    const bitmap = s.frames.get(i)
    if (bitmap) { s.ctx.clearRect(0, 0, s.canvas.width, s.canvas.height); s.ctx.drawImage(bitmap, 0, 0, s.canvas.width, s.canvas.height) }
    drawFrameInfo()
    pumpFrames(s)
}
function drawFrameInfo() {
    const s = seq; if (!s) return
    const scrub = el('scrub'); if (scrub && document.activeElement !== scrub) scrub.value = String(s.i)
    // loading: the frame shown, or the next one, is still being read
    const next = (s.i + 1) % s.n, waiting = [s.i, next].some(j => !s.frames.has(j) && !s.failed.has(j))
    const info = el('framev'); if (info) info.textContent = (s.i + 1) + ' / ' + s.n + (waiting ? ' · loading' : '')
}
/** Plays the sequence at its fps, frame by frame by the clock; a frame that is still loading is waited for (a broken one skipped) */
function playSequence(s) {
    let start = null, from = s.i
    // one clock at a time: a Pause and Play within a frame starts a new one, and this one stops
    const run = s.run = (s.run || 0) + 1
    const tick = t => {
        if (seq !== s || !s.playing || s.run !== run) return
        if (start === null) start = t
        const want = (from + Math.floor((t - start) * s.fps / 1000)) % s.n
        if (want !== s.i) {
            if (s.frames.has(want) || s.failed.has(want)) showFrame(want)
            else {
                // the clock is ahead of what is decoded (it can be past the window: a high fps, slow callbacks): the
                // furthest frame decoded on the way, frames dropped as a video does, else wait here; the clock goes on
                // from there, and the window with it
                const dist = (want - s.i + s.n) % s.n
                for (let d = dist - 1; d >= 1; d--) if (s.frames.has((s.i + d) % s.n)) { showFrame((s.i + d) % s.n); break }
                start = null; from = s.i; pumpFrames(s)
            }
        }
        requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
}
/** The image viewer's controls: zoom, its size, a sequence's play and scrub, full screen and the full size */
const playButton = () => '<button class="icon" id="seqplay" data-seqplay title="' + (seq.playing ? 'Pause' : 'Play') + '" aria-label="' + (seq.playing ? 'Pause' : 'Play') + '">' + icon(seq.playing ? 'pause' : 'play') + '</button>'
function pictureBar(a) {
    return (seq ? playButton() + '<input type="range" id="scrub" min="0" max="' + Math.max(0, seq.n - 1) + '" step="1" value="' + seq.i + '" aria-label="Frame" data-scrub>'
            + '<span class="muted" id="framev"></span>' : '')
        + '<span class="seg"><button type="button" data-zoom="out" title="Zoom out" aria-label="Zoom out">−</button><button type="button" data-zoom="fit" title="The whole picture">Fit</button>'
        + '<button type="button" data-zoom="1" title="Its pixels at 1:1">1:1</button><button type="button" data-zoom="in" title="Zoom in" aria-label="Zoom in">+</button></span>'
        + '<span class="muted" id="zoomv">' + (pic ? Math.round(pic.s * 100) + '%' : '') + '</span><span class="muted">' + esc(a.dims || '') + '</span><span class="grow"></span>'
        + '<button class="ghost" data-fullscreen title="Full screen">' + icon('open') + 'Full screen</button>'
        + '<a class="btn ghost" href="' + esc(safeUrl(a.url)) + '" target="_blank" rel="noopener">' + icon('open') + 'Full size</a>'
}
/** The threepipe code of a sequence: its frames from the catalog, in order, as textures */
function sequenceCode(r) {
    return '// ' + (r.metadata.frames.count || r.files?.length) + ' frames at ' + (r.metadata.frames.fps || 24) + ' fps, in order\n'
        + 'const {files} = await (await fetch(' + lit(location.origin + API + 'assets/' + assetPath(assetId(r)) + '/files') + ')).json()\n'
        + 'const frames = await Promise.all(files.map(f => viewer.load(f.url)))'
}

/* ---------- the file viewer: what a browser shows (text, markdown, pdf, video, audio), never run ---------- */
/** Shows a file in the stage by its view: text as text, a pdf framed from the files host, video and audio natively */
async function startFile(a, token, stage) {
    const view = fileView(a.format)
    let node
    if (view === 'text' || view === 'markdown') {
        const r = await fetch(a.url)
        if (!r.ok) throw new Error('HTTP ' + r.status)
        // its first TEXT_READ bytes, whatever size the catalog says (or doesn't): the rest is never downloaded here
        const reader = r.body.getReader(), decoder = new TextDecoder()
        let text = '', read = 0, cut = false
        for (;;) {
            const {done, value} = await reader.read()
            if (done) break
            read += value.byteLength
            text += decoder.decode(value, {stream: true})
            if (read >= TEXT_READ) { cut = true; reader.cancel().catch(() => undefined); break }
        }
        if (!cut) text += decoder.decode()
        if (token !== stageToken) return
        node = document.createElement('pre')
        node.className = 'live text' + (view === 'markdown' ? ' wrap' : '')
        // textContent: shown as text, never parsed as HTML
        node.textContent = cut || text.length > TEXT_SHOWN ? text.slice(0, TEXT_SHOWN) + '\n\n… the first ' + Math.min(TEXT_SHOWN, text.length).toLocaleString() + ' characters: download it for the rest' : text
        a.dims = cut ? '' : text.split('\n').length.toLocaleString() + ' lines'
    } else if (view === 'pdf') {
        // the browser's PDF viewer, in a frame of the files host (another origin; it serves a PDF as it is, anything
        // else under its sandbox): the viewer does not run in a sandboxed frame
        node = document.createElement('iframe')
        node.className = 'live'; node.title = a.r.label; node.src = a.url
        node.setAttribute('referrerpolicy', 'no-referrer')
    } else if (view === 'video' || view === 'audio') {
        node = document.createElement(view)
        node.className = 'live media ' + view; node.controls = true; node.preload = 'metadata'; node.src = a.url
        if (view === 'video') node.playsInline = true
        await new Promise((resolve, reject) => {
            node.addEventListener('loadedmetadata', resolve, {once: true})
            node.addEventListener('error', () => reject(new Error('the browser can\'t play it')), {once: true})
        })
        if (token !== stageToken) return
        // audio has no picture: its format tile stays above its controls
        if (view === 'audio') stage.insertAdjacentHTML('beforeend', formatTile(a.r, 'big keep'))
        a.dims = (view === 'video' && node.videoWidth ? node.videoWidth + ' × ' + node.videoHeight + ' px · ' : '') + (isFinite(node.duration) ? node.duration.toFixed(1) + ' s' : '')
    } else throw new Error('a browser can\'t show it')
    stage.appendChild(node)
}
/** The file viewer's bar: what is shown, and the file in a new tab */
function fileBar(a) {
    return '<span class="muted">' + esc([(a.format || '').toUpperCase(), size(a.size), a.dims].filter(Boolean).join(' · ')) + '</span><span class="grow"></span>'
        + '<a class="btn ghost" href="' + esc(safeUrl(a.url)) + '" target="_blank" rel="noopener">' + icon('open') + 'Open in a new tab</a>'
}
/** Downloads a file with its own name: read through the page (a link to another origin can't name its download) */
async function downloadFile(url, name) {
    toast('Downloading ' + name + '…')
    const r = await fetch(url)
    if (!r.ok) throw new Error('HTTP ' + r.status)
    // a size the catalog didn't know, over DOWNLOAD_MAX: its link instead (the caller opens it)
    if (+(r.headers.get('content-length') || 0) > DOWNLOAD_MAX) { r.body?.cancel().catch(() => undefined); throw new Error('too large to read here') }
    // as bytes, never as what its type says: a blob of this origin is never rendered here
    const blob = new Blob([await r.arrayBuffer()], {type: 'application/octet-stream'})
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

/** The page viewer: the page in a frame (its scripts run in the page's own origin) */
async function startPage(a, token, stage) {
    const frame = document.createElement('iframe')
    frame.className = 'live'; frame.title = a.r.label; frame.src = a.url
    frame.setAttribute('allow', 'fullscreen; xr-spatial-tracking')
    // its own origin for its scripts and storage, except a page on this page's origin: that one gets none (an opaque
    // origin), so it can't reach this page or its session
    const own = (() => { try { return new URL(a.url).origin === location.origin } catch (e) { return true } })()
    frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-forms allow-pointer-lock' + (own ? '' : ' allow-same-origin'))
    frame.setAttribute('referrerpolicy', 'no-referrer')
    stage.appendChild(frame)
    if ((a.r.tags || []).includes('game')) startPlay(a, frame)
}

/* ---------- playing a game in its frame: for how long, and whether again ---------- */
/**
 * The game being played: its seconds count while the tab is seen and the person is in the frame, or, for a game that says
 * so itself, between its `start` and `stop`. A game talks to the page with
 *   parent.postMessage({threepipe: 'game', type: 'start' | 'stop'}, '*')
 *   parent.postMessage({threepipe: 'game', type: 'choice', shown: ['<source>/<name>', …], picked: '<source>/<name>'}, '*')
 */
let play = null
// seconds; a game left open for longer than an hour says no more (however often the tab is left in between)
const PLAY_MIN = 60, ASK_AFTER = 30, PLAY_MAX = 3600
/** A play is a minute, or a round the game says has ended; less is leaving it: one or the other */
const played = p => p.seconds >= PLAY_MIN || p.seconds > 0 && p.rounds > 0
function startPlay(a, frame) {
    endPlay()
    play = {id: a.r.source + '/' + a.r.name, label: a.r.label, frame, seconds: 0, sent: 0, said: null, rounds: 0}
    play.timer = setInterval(() => { if (play.seconds < PLAY_MAX && !document.hidden && (play.said ?? document.activeElement === frame)) play.seconds++ }, 1000)
}
/** Reports the seconds played since the last time: when the tab is left (it may not come back) and at the end */
function reportPlay() {
    if (!play || !played(play) || play.seconds === play.sent) return
    report('play', play.id, {seconds: play.seconds - play.sent})
    play.sent = play.seconds
}
function endPlay() {
    if (!play) return
    const {id, label, seconds} = play, enough = played(play)
    clearInterval(play.timer); reportPlay(); play = null
    if (seconds > 0 && !enough) report('quit', id)
    if (enough || seconds >= ASK_AFTER) askAgain(id, label)
}
function askAgain(id, label) {
    el('again')?.remove()
    const box = document.createElement('div')
    box.id = 'again'; box.setAttribute('role', 'status')
    box.innerHTML = '<span>Would you play ' + esc(label) + ' again?</span><button type="button" data-again="again">Yes</button><button type="button" data-again="not_again">No</button>'
    box.addEventListener('click', e => { const t = e.target.closest('[data-again]'); if (t) { report(t.dataset.again, id); box.remove() } })
    document.body.appendChild(box)
    setTimeout(() => box.remove(), 15000)
}
window.addEventListener('message', e => {
    // only the game's own frame: its origin says nothing (a sandboxed page has none)
    if (!play || e.source !== play.frame.contentWindow || e.data?.threepipe !== 'game') return
    const {type, shown, picked} = e.data
    if (type === 'start' || type === 'stop') {
        // a round that ended stays one, whatever starts after it
        if (type === 'stop' && play.said) play.rounds++
        play.said = type === 'start'
    }
    else if (type === 'choice' && Array.isArray(shown) && !navigator.globalPrivacyControl)
        fetch(API + 'choices', {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: JSON.stringify({game: play.id, shown: shown.slice(0, 6).map(String), picked: String(picked)})}).catch(() => undefined)
})
// before the reports of the page are sent (sendReports)
document.addEventListener('visibilitychange', () => { if (document.hidden) reportPlay() }, true)
window.addEventListener('pagehide', () => { reportPlay(); if (play?.seconds > 0 && !played(play)) report('quit', play.id) }, true)
/** Shows the material on a shape in the studio of the stills: the shader ball, its cloth, or a generated shape on its floor */
async function showShape(shape, token) {
    if (!viewer || !mat) return
    const T = tp, m = mat.material
    if (!mat.ball) {
        // the ball centred and scaled alone: its studio sweep is set aside meanwhile, then put back under it
        const ball = await loadFor(token, BALL)
        if (token !== stageToken || !viewer) return
        if (!ball) throw new Error('the shader ball did not load')
        const sweep = studio.findSweep(ball), parent = sweep?.parent
        sweep?.removeFromParent()
        ball.autoCenter?.(); ball.autoScale?.(1)
        if (sweep && parent) parent.add(sweep)
        studio.setupMaterialStudio(viewer, ball, {stageColor: STAGE_COLOR, live: true})
        ball.traverse(o => { if (o.isMesh) o.userData.studioMaterial = o.material })
        mat.ball = ball
    }
    if (mat.shown && mat.shown !== mat.ball) { mat.shown.removeFromParent(); mat.shown.geometry?.dispose() }
    // only the sphere (Surface) or the cloth wears the material; the stand, the pipes and the chart keep the studio's, so
    // the material is seen next to them. The cloth sits apart from the stand in the file: it shows alone. For a generated
    // shape the ball's parts hide, and the studio (backdrop, light, mat) stays
    const generated = shape !== 'ball' && shape !== 'cloth'
    mat.ball.traverse(o => {
        if (!o.isMesh || !/^shader[ _]ball/i.test(o.name)) return
        const cloth = /cloth/i.test(o.name), sphere = o.userData.studioMaterial?.name === 'Surface'
        o.visible = !generated && (shape === 'cloth' ? cloth : !cloth)
        o.material = (shape === 'cloth' ? cloth : sphere) ? m : o.userData.studioMaterial
    })
    // the colour chart stands by the stand: not with the cloth, which sits apart from it (it would show cut at the edge)
    mat.ball.traverse(o => { if (o.isMesh && /colou?r[ _]?chart/i.test(o.name)) o.visible = shape !== 'cloth' })
    mat.shown = mat.ball
    if (generated) {
        // enough vertices for a displacement map to show its relief
        const geometry = shape === 'cube' ? new T.BoxGeometry(0.36, 0.36, 0.36, 96, 96, 96) : shape === 'plane' ? new T.PlaneGeometry(0.7, 0.7, 256, 256).rotateX(-Math.PI / 2)
            : shape === 'knot' ? new T.TorusKnotGeometry(0.14, 0.05, 512, 96) : new T.SphereGeometry(0.22, 256, 128)
        geometry.computeBoundingBox()
        const mesh = new T.Mesh(geometry, m)
        mesh.name = shape
        mesh.castShadow = mesh.receiveShadow = true
        // on the floor under the ball, at the ball's scale
        viewer.scene.updateMatrixWorld(true)
        // the stand's place (its parts are hidden now): it stands on the floor
        const parts = studio.boundsOf(studio.ballParts(mat.ball, false, true))
        const k = mat.ball.getWorldScale(new T.Vector3()).x, center = parts.getCenter(new T.Vector3())
        mesh.scale.setScalar(k)
        // turned, so a cube shows two faces from the ball's view, not one flat square
        if (shape === 'cube') mesh.rotation.y = Math.PI / 4
        mesh.position.set(center.x, parts.min.y - geometry.boundingBox.min.y * k + 0.002, center.z)
        viewer.scene.addObject(mesh)
        mat.shown = mesh
    }
    mat.shape = shape
    applyTiling()
    await frameShape()
}
/** The material at its real size (times the Tiling slider) on what wears it, and on the mat under the stand */
function applyTiling() {
    if (!mat?.shown) return
    const m = mat.material, t = mat.tiling
    const wearing = []
    mat.shown.traverse(o => { if (o.isMesh && o.material === m && o.visible) wearing.push(o) })
    const real = mat.realSize ? [mat.realSize[0] / t, mat.realSize[1] / t] : null
    studio.applyRealScale(m, wearing, real)
    // no real size: the file's own tiling, times the slider
    if (!real && t !== 1) MAPS.forEach(k => { const tex = m[k]; if (tex) { tex.repeat.multiplyScalar(t); tex.needsUpdate = true } })
    // the mat: under the ball and the round shapes, not under the cloth (it sits apart) or the plane (flat itself)
    const view = mat.shape === 'cloth' || mat.shape === 'plane' ? 'none' : 'mat'
    mat.tilingMesh = studio.placeTilingView(viewer, mat.ball, m, real, view, mat.tilingMesh)
    viewer.setDirty()
}
/** Every shape from the view of the ball file's own camera, as the stills */
function frameShape() {
    if (!viewer || !mat?.shown) return
    if (mat.shape === 'ball' || mat.shape === 'cloth') return studio.frameBall(viewer, mat.ball, 0.9, mat.shape === 'cloth')
    // a flat plane fills the frame only from above: the ball's view, raised to 55 degrees
    return studio.frameBall(viewer, mat.ball, 0.8, false, [mat.shown], mat.shape === 'plane' ? 55 : undefined)
}
function setTiling(t) {
    if (!mat) return
    mat.tiling = t
    applyTiling()
}
/** The still's camera (the render page): from its direction around the middle of what is shown, at its distance */
const STILL_DIRECTIONS = {model: [1, 0.45, 1.5], environment: [0, 0.12, 1]}
/** How much room a model has around it: less in a phone's wide stage. Its still has 1.5 (catalog.css .framed makes up for it) */
const modelFrame = () => phone.matches ? 1.2 : 1.35
async function frameLikeStill(T, kind, root) {
    const cam = viewer.scene.mainCamera
    viewer.scene.updateMatrixWorld(true)
    // a generated model: its own bounds (the scene's may hold what the generator adds around it)
    const center = (root ? new T.Box3B().expandByObject(root, true, true) : viewer.scene.getBounds(true)).getCenter(new T.Vector3())
    cam.position.fromArray(STILL_DIRECTIONS[kind]).add(center)
    cam.target.copy(center)
    cam.setDirty()
    await viewer.fitToView(root, kind === 'model' ? modelFrame() : 1.5, 0)
}
function drawStageBar(a) {
    const bar = el('stagebar'); if (!bar || !a.V.bar) return
    bar.hidden = false
    bar.innerHTML = a.V.bar(a)
    drawFrameInfo()
}
/** The material viewer's controls: the shape it is on, the light, its tiling and relief */
function materialBar() {
    if (!mat) return ''
    const seg = (attr, items, on) => '<span class="seg">' + items.map(([k, label]) => '<button type="button" ' + attr + '="' + k + '" class="' + (k === on ? 'on' : '') + '">' + esc(label) + '</button>').join('') + '</span>'
    return seg('data-shape', SHAPES, mat.shape) + seg('data-light', LIGHTS, mat.light)
        + '<label class="muted exposure">Tiling <input type="range" min="0.25" max="4" step="0.25" value="' + mat.tiling + '" data-tiling aria-label="Tiling"></label>'
        + (mat.material.displacementMap ? '<label class="muted exposure">Relief <input type="range" min="0" max="' + Math.max(0.2, (mat.displace || 0.05) * 4).toFixed(3) + '" step="0.001" value="' + (mat.material.displacementScale || 0) + '" data-relief aria-label="Relief (displacement)"></label>' : '')
        + '<span class="grow"></span>' + RESET()
}
/** Disposes the viewer: a failed view, or the panel closed */
function closeViewerOnly() {
    if (viewer) { try { viewer.dispose() } catch (e) { /* a half-made viewer */ } viewer = null; viewerBase = viewerReset = viewerReady = null }
    el('stage')?.querySelectorAll(':scope > canvas, :scope > .live').forEach(x => x.remove())
}
/** Ends the open asset's view; the viewer stays for the next one (parkViewer) */
function closeStage() {
    endPlay()
    stageToken++; stageFor = null; mat = null; modelHome = null; genStill(genState); genState = null; anim = null; pic?.observer.disconnect(); pic = null; closeSequence(seq); seq = null
    parkViewer()
    el('stage')?.querySelectorAll(':scope > .live').forEach(x => x.remove())
}

/**
 * What moves in a generated model follows its viewer's timeline (RuntimeGeneratorPlugin: the result's `update`, and its clips
 * when GLTFAnimationPlugin plays them on the timeline). The timeline runs, with no end, only while the open result
 * moves; its own end and state are put back when the result stops moving or the stage closes. Each asset has its own
 * viewer, and a loaded model's clips (glTF, Rocketbox) are GLTFAnimationPlugin's, on its own time: never the timeline.
 */
function genMotion(s) {
    const tl = viewer?.timeline
    if (!tl || genState !== s) return
    const result = s.plugin.resultOf(s.root), clips = viewer.getPlugin(tp.GLTFAnimationPlugin)
    // its clips follow the timeline only when GLTFAnimationPlugin plays on it (here it plays them on its own time)
    const moves = typeof result?.update === 'function' || !!(result?.object?.animations?.length && clips && !clips.autoIncrementTime)
    if (moves && !s.timeline) {
        s.timeline = {tl, endTime: tl.endTime, running: tl.running}
        tl.endTime = 0
        tl.start()
    } else if (!moves) genStill(s)
}
function genStill(s) {
    const before = s?.timeline
    if (!before) return
    s.timeline = null
    if (!before.running) before.tl.stop()
    before.tl.endTime = before.endTime
}

/** The parameters of the open generator: a control per documented parameter, the seed, reset, download */
function drawGenParams() {
    const box = el('genparams'), sec = el('gensec')
    if (!box || !genState) return
    const {info, root} = genState, recipe = root.userData.generator
    const row = (k, spec) => {
        const v = recipe.params[k], tip = esc(spec.doc || ''), name = esc(spec.label || k)
        // options: a list of values, or labels to values (the panel shows the label, the parameter gets the value)
        const options = Array.isArray(spec.options) ? spec.options.map(o => [String(o), String(o)]) : Object.entries(spec.options || {})
        if (spec.type === 'boolean') return '<label class="gp" title="' + tip + '"><span>' + name + '</span><input type="checkbox" data-gp="' + esc(k) + '"' + (v ? ' checked' : '') + '></label>'
        if (spec.type === 'color') return '<label class="gp" title="' + tip + '"><span>' + name + '</span><input type="color" value="' + esc(String(v)) + '" data-gp="' + esc(k) + '"><output>' + esc(String(v)) + '</output></label>'
        if (spec.options) return '<label class="gp" title="' + tip + '"><span>' + name + '</span><select data-gp="' + esc(k) + '">' + options.map(([label, value]) => '<option value="' + esc(value) + '"' + (value === v ? ' selected' : '') + '>' + esc(label) + '</option>').join('') + '</select></label>'
        if (spec.type === 'number' && spec.min !== undefined && spec.max !== undefined) return '<label class="gp" title="' + tip + '"><span>' + name + '</span><input type="range" min="' + spec.min + '" max="' + spec.max + '" step="' + (spec.step || 'any') + '" value="' + v + '" data-gp="' + esc(k) + '"><output>' + esc(String(v)) + '</output></label>'
        return '<label class="gp" title="' + tip + '"><span>' + name + '</span><input type="' + (spec.type === 'number' ? 'number' : 'text') + '" value="' + esc(String(v)) + '" data-gp="' + esc(k) + '"></label>'
    }
    // style presets, then the parameters in their sections (shape, look, detail)
    const presets = info.presets && Object.keys(info.presets).length ? '<label class="gp"><span>preset</span><select data-gpreset><option value="">(custom)</option>'
        + Object.keys(info.presets).map(n => '<option>' + esc(n) + '</option>').join('') + '</select></label>' : ''
    const groups = {}
    for (const [k, spec] of Object.entries(info.params)) (groups[spec.group || 'shape'] = groups[spec.group || 'shape'] || []).push(row(k, spec))
    box.innerHTML = presets + Object.entries(groups).sort(([a], [b]) => (a === 'shape' ? -1 : b === 'shape' ? 1 : 0))
        .map(([g, rows]) => (g === 'shape' ? '' : '<div class="gp-group">' + esc(g[0].toUpperCase() + g.slice(1)) + '</div>') + rows.join('')).join('')
        + '<label class="gp"><span>seed</span><input type="number" step="1" value="' + recipe.seed + '" data-gseed><button type="button" data-gnewseed>New seed</button></label>'
        + '<div class="gp-acts"><button type="button" data-greset>' + icon('refresh') + 'Reset</button><button type="button" data-gglb data-report="download">' + icon('download') + 'Download GLB</button></div>'
    sec.hidden = false
    genCode()
}
/** The code line with the current values (only what differs from the defaults) */
function genCode() {
    if (!genState) return
    const recipe = genState.root.userData.generator, changed = {}
    for (const [k, v] of Object.entries(recipe.params)) if (v !== genState.defaults[k]) changed[k] = v
    const code = genCall(genState.url, changed, recipe.seed, !!genState.timeline)
    if (el('usecode')) el('usecode').textContent = code
    if (el('usecopy')) el('usecopy').dataset.copy = code
}
function genChange(changes) {
    if (!genState) return
    const s = genState
    s.plugin.regenerate(s.root, changes).then(() => { if (genState === s) genCode() }, err => toast(String(err.message || err), true))
}


/* ---------- events ---------- */
const filtersKey = () => FILTERS.map(k => S[k]).join('\u0001')
/** Applies a change to the view: the list is drawn again only when a filter changed, not when an asset opens or closes */
function go(changes, push) {
    const before = filtersKey()
    Object.assign(S, changes)
    writeUrl(push)
    if (filtersKey() !== before) draw()
    drawPanel()
}
document.addEventListener('click', e => {
    if (e.target.closest('[data-dock]')) {
        docked = !docked
        panelLayout()
        return
    }
    if (e.target.closest('[data-full]')) {
        const change = document.fullscreenElement ? document.exitFullscreen() : panel.querySelector('.asset-view').requestFullscreen()
        change.catch(() => toast('Fullscreen unavailable', true))
        return
    }
    const g = e.target.closest('[data-gnewseed],[data-greset],[data-gglb]')
    if (g && genState) {
        const s = genState
        if (g.hasAttribute('data-gnewseed')) { const seed = Math.floor(Math.random() * 1e6); s.plugin.regenerate(s.root, {seed}).then(() => genState === s && drawGenParams()) }
        else if (g.hasAttribute('data-greset')) s.plugin.regenerate(s.root, {params: {...s.start}, seed: stageFor?.gen?.seed ?? s.info.seed}).then(() => genState === s && drawGenParams())
        else if (g.hasAttribute('data-gglb')) {
            viewer.export(s.root, {exportExt: 'glb'}).then(blob => {
                if (!blob) throw new Error('nothing to export')
                const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (s.info.name || 'model') + '.glb'; a.click()
                setTimeout(() => URL.revokeObjectURL(a.href), 10000)
            }).catch(err => toast(String(err.message || err), true))
        }
        return
    }
    const t = e.target.closest('[data-kind],[data-a],[data-close],[data-copy],[data-share],[data-tag],[data-see],[data-clear],[data-retry],[data-live],[data-reset],[data-sign-in],[data-shape],[data-light],[data-unset],[data-untag],[data-preview],[data-animplay]')
    if (!t) return
    if (t.hasAttribute('data-sign-in')) {
        e.preventDefault(); el('app').hidden = true; el('login').hidden = false
        UI.login(el('login'), {title: 'Sign in to threepipe cloud', text: 'Your drive, your reports and the keys of your apps. The catalog stays open to everyone.', redirect: location.pathname + location.search})
        el('login').querySelector('.card')?.insertAdjacentHTML('beforeend', '<a class="btn ghost" href="' + esc(location.pathname + location.search) + '">Back to the catalog</a>')
    } else if (t.dataset.kind !== undefined) go({kind: t.dataset.kind, tag: []}, true) // a tag belongs to its kind's assets
    else if (t.dataset.unset) go({[t.dataset.unset]: ''}, true)
    else if (t.dataset.untag !== undefined) go({tag: S.tag.filter(x => x !== t.dataset.untag)}, true)
    else if (t.dataset.a) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return // a new tab
        e.preventDefault()
        openedFrom = t.classList.contains('part') ? 'part' : t.classList.contains('sample') ? listPlace() : 'linked'
        go({a: t.dataset.a}, true)
    } else if (t.hasAttribute('data-close')) go({a: ''}, true)
    else if (t.dataset.share) UI.share(t.dataset.share, t.dataset.title)
    else if (t.dataset.copy) navigator.clipboard.writeText(t.dataset.copy).then(() => toast('Copied'), () => toast('Could not copy', true))
    // a tag adds to the chosen ones (all of them apply: style:cycladic and size:large)
    else if (t.dataset.tag) go({tag: S.tag.includes(t.dataset.tag) ? S.tag : [...S.tag, t.dataset.tag].slice(-8), kind: '', a: panel.classList.contains('inspect') ? '' : S.a}, true)
    else if (t.dataset.see !== undefined) go({kind: '', q: '', source: '', license: '', order: '', tag: [], likes: '', ...ROWS[+t.dataset.see].see}, true)
    else if (t.hasAttribute('data-clear')) go({kind: '', q: '', source: '', license: '', order: '', tag: [], likes: ''}, true)
    else if (t.hasAttribute('data-retry')) drawResults()
    else if (t.hasAttribute('data-live')) startStage()
    else if (t.dataset.preview) showPreview(t.dataset.preview)
    else if (t.dataset.shape && mat) showShape(t.dataset.shape, stageToken).then(() => stageFor && drawStageBar(stageFor), err => toast(String(err.message || err), true))
    else if (t.dataset.light && mat && liveViewer()) {
        const light = LIGHTS.find(([k]) => k === t.dataset.light)
        mat.light = light[0]
        // the lighting chosen last wins: an earlier choice still downloading is not applied when it arrives (load does not
        // set it: only the check below does)
        const v = viewer, request = ++lightRequest, token = stageToken
        v.import(light[2]).then(env => {
            // the viewer is reused: an asset opened meanwhile has its own light
            if (request !== lightRequest || token !== stageToken || v !== viewer || !env) return
            v.scene.environment = env
            if (stageFor) drawStageBar(stageFor)
        }, err => toast(String(err.message || err), true))
    }
    else if (t.hasAttribute('data-reset') && liveViewer() && stageFor) {
        if (stageFor.exposure !== undefined) {
            const tonemap = viewer.getPlugin(tp.TonemapPlugin)
            if (tonemap) tonemap.exposure = stageFor.exposure
            drawStageBar(stageFor)
        }
        stageFor.V.reset?.()
    }
    else if (t.hasAttribute('data-animplay') && liveViewer() && anim) {
        viewer.getPlugin(tp.GLTFAnimationPlugin)?.playPauseAnimation()
        if (stageFor) drawStageBar(stageFor)
    }
})
let lightRequest = 0
// the image viewer's controls (zoom, play, full screen) and a file's Download
document.addEventListener('click', e => {
    const t = e.target.closest('[data-zoom],[data-seqplay],[data-fullscreen],[data-download]')
    if (!t) return
    if (t.dataset.download) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return // the link itself, in a new tab
        // up to DOWNLOAD_MAX through the page, with its name; larger, or when the host refuses the read: its link
        if (+t.dataset.size > DOWNLOAD_MAX) return
        e.preventDefault()
        downloadFile(t.dataset.download, t.dataset.name).catch(() => window.open(t.dataset.download, '_blank', 'noopener'))
    } else if (t.dataset.zoom && pic) {
        const z = t.dataset.zoom
        if (z === 'fit') pic.fit(); else if (z === '1') pic.zoom(1 / pic.s); else pic.zoom(z === 'in' ? 1.5 : 1 / 1.5)
    } else if (t.hasAttribute('data-seqplay') && seq) {
        seq.playing = !seq.playing
        if (seq.playing) playSequence(seq)
        el('seqplay').outerHTML = playButton()
    } else if (t.hasAttribute('data-fullscreen')) {
        const stage = el('stage')
        if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
        else stage?.requestFullscreen?.().catch(err => toast(String(err.message || err), true))
    }
})
document.addEventListener('input', e => {
    // a sequence's scrubber: that frame, paused
    if (e.target.matches?.('[data-scrub]') && seq) {
        if (seq.playing) { seq.playing = false; if (el('seqplay')) el('seqplay').outerHTML = playButton() }
        showFrame(Math.max(0, Math.min(seq.n - 1, Math.round(Number(e.target.value)))))
        return
    }
    const gp = e.target.closest?.('[data-gp]')
    if (gp && genState) {
        const spec = genState.info.params[gp.dataset.gp]
        const v = gp.type === 'checkbox' ? gp.checked : spec?.type === 'number' ? Number(gp.value) : gp.value
        const out = gp.parentElement.querySelector('output'); if (out) out.textContent = String(v)
        genChange({params: {[gp.dataset.gp]: v}})
        return
    }
    if (e.target.matches?.('[data-gseed]') && genState && e.target.value !== '') { genChange({seed: Math.round(Number(e.target.value))}); return }
    if (e.target.matches?.('[data-gpreset]') && genState) {
        const p = genState.info.presets?.[e.target.value]
        if (p) { const s = genState; s.plugin.regenerate(s.root, {params: p}).then(() => genState === s && drawGenParams()) }
        return
    }
    if (e.target.matches?.('[data-animon]') && anim) { playOn(e.target.value).catch(err => toast(String(err.message || err), true)); return }
    if (e.target.matches?.('[data-exposure]') && liveViewer() && tp) {
        const tonemap = viewer.getPlugin(tp.TonemapPlugin)
        if (tonemap) tonemap.exposure = 2 ** Number(e.target.value)
        e.target.nextElementSibling.value = Number(e.target.value).toFixed(1) + ' EV'
    }
    if (e.target.matches?.('[data-tiling]')) setTiling(Number(e.target.value))
    if (e.target.matches?.('[data-relief]') && mat) { mat.material.displacementScale = Number(e.target.value); mat.material.setDirty?.() }
})
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.a && !document.fullscreenElement && !document.querySelector('dialog[open]')) go({a: ''}, true) })
let typing
el('q').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => go({q: el('q').value.trim()}, false), 250) })
for (const k of ['source', 'license', 'order']) el(k).addEventListener('change', () => go({[k]: el(k).value}, true))
window.addEventListener('popstate', () => { const before = filtersKey(); readUrl(); openedFrom = 'history'; if (filtersKey() !== before) draw(); drawPanel() })
/* ---------- the turntables on the cards ----------
   With a mouse one plays while the pointer is on its card. On a touch screen the cards that cross the middle of the screen
   play once they stay there a moment: at rest or in a slow scroll, not in a fast one. The still and the video swap in one
   step when the video presents its first frame (its frame 0 is the still's view), so there is no moment with neither, and no
   fade with both */
const swap = (v, on) => { v.classList.toggle('on', on); v.parentElement.classList.toggle('playing', on) }
function playCard(v) {
    if (v.dataset.want === '1') return
    v.dataset.want = '1'
    if (!v.src) v.src = v.dataset.src
    const shown = () => { if (v.dataset.want === '1') swap(v, true) }
    v.play().then(() => {
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(shown)
        else v.addEventListener('timeupdate', shown, {once: true})
    }).catch(e => {
        // no such file: many turntables have no -alpha.mov, Safari's (it is encoded on a Mac). Refused (a phone that saves
        // power) or cut off: the still stays
        if (e.name !== 'NotSupportedError' || !v.dataset.solid || v.classList.contains('solid')) return
        v.classList.add('solid') // catalog.css: its ground blends into the card's
        v.dataset.src = solidVideo(v.dataset.solid)
        if (v.dataset.want !== '1') { v.removeAttribute('src'); return }
        v.dataset.want = ''; v.src = v.dataset.src
        playCard(v)
    })
}
function stopCard(v) {
    v.dataset.want = ''
    swap(v, false); v.pause(); v.currentTime = 0 // the next time starts from the still's view
}
el('content').addEventListener('pointerover', e => {
    const v = e.target.closest('.sample')?.querySelector('video')
    if (v && e.pointerType !== 'touch') playCard(v)
})
el('content').addEventListener('pointerout', e => {
    const c = e.target.closest('.sample')
    if (!c || c.contains(e.relatedTarget) || e.pointerType === 'touch') return
    const v = c.querySelector('video'); if (v) stopCard(v)
})
/** How long a card stays in the middle before it plays, in ms: a fast scroll is past it by then */
const MIDDLE_STAY = 250
const waits = new Map() // the videos in the middle that have not started yet
const middle = new IntersectionObserver(entries => {
    for (const {target: v, isIntersecting} of entries) {
        clearTimeout(waits.get(v)); waits.delete(v)
        if (isIntersecting) waits.set(v, setTimeout(() => { waits.delete(v); playCard(v) }, MIDDLE_STAY))
        else if (v.dataset.want) {
            stopCard(v)
            // a long list would keep every video it has shown: a phone has memory for a few (the browser's cache has the file)
            v.removeAttribute('src'); v.load()
        }
    }
}, {rootMargin: '-45% 0px'}) // a band across the middle of the window, a tenth of it high
const touchOnly = matchMedia('(hover: none)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData

/* ---------- resizing the side bar and the panel (desktop): a handle on each edge, the width kept per browser ---------- */
function resizer(cls, prop, fromLeft, min, max) {
    const key = 'tp-samples' + prop // the stored widths' name from before the rename: kept, so they stay
    const set = w => { document.documentElement.style.setProperty(prop, Math.round(Math.max(min, Math.min(max(), w))) + 'px') }
    try { const saved = Number(localStorage.getItem(key)); if (saved) set(saved) } catch (e) { /* no storage */ }
    const h = document.createElement('div')
    h.className = 'resizer ' + cls
    h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', 'vertical'); h.title = 'Drag to resize, double-click to reset'
    h.addEventListener('pointerdown', e => {
        e.preventDefault(); h.setPointerCapture(e.pointerId); h.classList.add('on')
        const move = ev => set(fromLeft ? ev.clientX : innerWidth - ev.clientX)
        const up = () => {
            h.classList.remove('on'); h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up)
            try { localStorage.setItem(key, parseInt(getComputedStyle(document.documentElement).getPropertyValue(prop)) || '') } catch (err) { /* no storage */ }
        }
        h.addEventListener('pointermove', move); h.addEventListener('pointerup', up)
    })
    h.addEventListener('dblclick', () => { document.documentElement.style.removeProperty(prop); try { localStorage.removeItem(key) } catch (e) { /* no storage */ } })
    el('app').appendChild(h)
}
resizer('side', '--side-w', true, 180, () => 420)
resizer('panel', '--panel-w', false, 320, () => Math.max(320, innerWidth - 560))

/* ---------- start ---------- */
readUrl()
// a shared link (its ref=share) says so once: the address bar's own link doesn't
if (S.a && new URLSearchParams(location.search).get('ref') === 'share') { openedFrom = 'share'; writeUrl(false) }
likesReady = UI.side('catalog', '', false, true).then(() => { drawSourceLine(); return readLikes() }).catch(e => toast('Could not read your likes (' + e.message + ')', true))
draw(); drawPanel()
api('summary').then(s => {
    S.summary = s; drawToolbar(); relabel(); drawSourceLine()
}).catch(() => undefined)
