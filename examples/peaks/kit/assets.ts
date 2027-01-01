// The game's own copies of Poly Haven files (CC0) on threepipe cloud, as the Poly Haven API terms ask of applications
const POLY_HAVEN = 'https://dl.polyhaven.org/file/ph-assets/'
const COPY = 'https://files.threepipe.org/p/ssgi-worlds/ph/'

/** Where a file is loaded from: our copy for a Poly Haven one. */
export const asset = (url: string) => url.startsWith(POLY_HAVEN) ? COPY + url.slice(url.lastIndexOf('/') + 1) : url

/** Poly Haven scans, decimated and converted, hosted on threepipe cloud. */
export const worldAsset = (id: string) => `https://files.threepipe.org/p/ssgi-worlds/v1/${id}.glb`

/** Poly Haven HDRI, 1k. */
export const polyHavenHdri = (id: string) => asset(`${POLY_HAVEN}HDRIs/hdr/1k/${id}_1k.hdr`)
