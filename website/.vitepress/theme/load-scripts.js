// Script loading for the live viewers (home page and package/webgi-plugins).
// Both pages use the same UMD builds of threepipe and @threepipe/webgi-plugins, as a pair.
// Each src is loaded once per session, so moving between the two pages does not load a second copy.

// Paired UMD builds of this branch (source.txt in the folder names the commit): the npm release (0.7.0) predates
// the SSGI denoiser and AdvancedGroundPlugin's edgeFade / reflectionDistortion, which the homepage uses.
// TODO: after the next release, load the released packages from jsdelivr instead, pinned to that version
// (issues/open/website-runtime-to-release-2026-12-26.md).
const runtime = 'https://files.threepipe.org/a/3e6e7624a3d5ac7b/'
const THREEPIPE_URL = runtime + 'core/index.js'
const WEBGI_PLUGINS_URL = runtime + 'webgi/index.js'

const loaded = {}

export function loadScript(src, type) {
    if (loaded[src]) return loaded[src]
    loaded[src] = new Promise((resolve, reject) => {
        const script = document.createElement('script')
        script.src = src
        if (type) script.type = type
        script.crossOrigin = 'anonymous'
        script.onload = () => resolve(script)
        script.onerror = () => {
            delete loaded[src]
            script.remove()
            reject(new Error(`Failed to load script: ${src}`))
        }
        document.head.appendChild(script)
    })
    return loaded[src]
}

// window.threepipe is set after this resolves.
export function loadThreepipe() {
    return loadScript(THREEPIPE_URL)
}

// window.threepipe and window['@threepipe/webgi-plugins'] are set after this resolves.
export async function loadThreepipeWebgi() {
    // Fetch the paired bundles in parallel, preserving their execution order.
    if (!loaded[THREEPIPE_URL]) {
        const preload = document.createElement('link')
        preload.rel = 'preload'
        preload.as = 'script'
        preload.crossOrigin = 'anonymous'
        preload.href = WEBGI_PLUGINS_URL
        document.head.appendChild(preload)
    }
    await loadScript(THREEPIPE_URL)
    await loadScript(WEBGI_PLUGINS_URL)
}
