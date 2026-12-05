// ambientCG's single files: its downloads are zips, but its asset pages' viewers (pbr.one) load single preview files,
// which the API lists in previewLinks (include=previewData), with open CORS:
// - a material's maps (1024 x 2048 JPEG): colour, normal (DirectX), roughness, displacement, and for some ambient
//   occlusion, metalness, opacity;
// - an HDRI's EXRs: LQ (1536 x 768) and HQ (6144 x 3072).
// Used by build-catalog.mjs (the rows' metadata.files) and patch-ambientcg-files.mjs (rows already in the tables).

const strip = u => u.replace(/\?\d+$/, '') // the viewers' cache-busting query

/** The query of a viewer link (after #) as entries */
function fragment(url) {
    const i = url.indexOf('#')
    return i < 0 ? [] : [...new URLSearchParams(url.slice(i + 1))]
}

/**
 * metadata.files entries for an asset of the API (with previewLinks): a material's map set (one entry, format `maps`)
 * or an HDRI's EXRs (one entry each). [] when it has none.
 */
export function ambientcgPreviewFiles(a) {
    const out = []
    for (const link of a.previewLinks ?? []) {
        const q = Object.fromEntries(fragment(link.url))
        if (/material-shading/.test(link.url)) {
            const urls = Object.fromEntries(Object.entries(q).filter(([k]) => k.endsWith('_url')).map(([k, v]) => [k.slice(0, -4).replace('ambientocclusion', 'ao'), strip(v)]))
            if (urls.color) out.push({format: 'maps', resolution: '1k', width: 1024, height: 2048, map_urls: urls, normal_convention: q.normal_type === 'opengl' ? 'opengl' : 'directx',
                label: "ambientCG's preview maps (single JPEG files, the maps of its asset page's viewer)"})
        } else if (/hdri-shading/.test(link.url) && q.environment_url) {
            const urls = q.environment_url.split(',').map(strip), names = (q.environment_name ?? '').split(',')
            urls.forEach((url, i) => {
                const hq = names[i] === 'HQ'
                out.push({format: 'exr', resolution: hq ? '6k' : '1.5k', width: hq ? 6144 : 1536, height: hq ? 3072 : 768, url,
                    label: `ambientCG's ${hq ? 'HQ' : 'LQ'} preview EXR (a single file)`})
            })
        }
    }
    return out
}
