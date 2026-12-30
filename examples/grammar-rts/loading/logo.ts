// threepipe's logo as a loader, from its pull request 440 (src/plugins/interaction/loaders), here until a release of threepipe has it: then
// `showLogo3D` and `logoPresets` come from 'threepipe' and this folder goes.
type MeshPhysicalMaterialParameters = Record<string, unknown>
const escapeHtml = (s: string) => s.replace(/[^#\w(),.% -]/g, '')

/**
 * A look of the logo in the {@link LoadingScreenPlugin}, see {@link logoPresets}.
 */
export interface LogoPreset {
    /** The colours of its three bands. One or two are repeated. */
    colors: string[]
    /** The background it is made for. Without a preset, the one with the closest background is used. */
    background: string
    /** The colour of the text on that background */
    text: string
    /** What it is made of in 3D: solid pipes (the default), or a flat sheet of this kind */
    shape?: 'paper' | 'cardboard' | 'sticker' | 'pin'
    /** Changes to the 3D material */
    material?: MeshPhysicalMaterialParameters
}

const warm = ['#e00f22', '#ff5a08', '#ffab00']
const metal = {metalness: 1, clearcoat: 0}

/** The looks to choose from with `LoadingScreenPlugin.preset`. Add yours here. */
export const logoPresets: Record<string, LogoPreset> = {
    'Car paint': {colors: warm, background: '#ffffff', text: '#222222'},
    'Blue': {colors: ['#0b3dff', '#2f7bff', '#0a2bb8'], background: '#dfe8ff', text: '#07174d'},
    'XYZ': {colors: ['#e8132b', '#12a548', '#1450ff'], background: '#17181c', text: '#f3f4f6'},
    'Chrome': {colors: ['#dfe4ea'], background: '#c3ccd4', text: '#10161f', material: {...metal, roughness: 0.05}},
    'Gold': {colors: ['#ffb93b'], background: '#1d1408', text: '#ffeab5', material: {...metal, roughness: 0.2}},
    'Black glass': {colors: ['#262a33'], background: '#8d939c', text: '#14161b', material: {roughness: 0.08}},
    'Pearl': {colors: ['#f3eefc'], background: '#cbbfe0', text: '#2b1d44', material: {metalness: 0.35, roughness: 0.22, iridescence: 1, iridescenceIOR: 1.9}},
    'Clay': {colors: ['#d2694c', '#dd7d5f', '#c55a3f'], background: '#f3d3c4', text: '#5a2114', material: {roughness: 0.95, clearcoat: 0}},
    'Paper': {colors: warm, background: '#fff1dc', text: '#4a1206', shape: 'paper'},
    'White paper': {colors: ['#e9e6dd'], background: '#c4bfb2', text: '#2f2c25', shape: 'paper'},
    'Cardboard': {colors: ['#c4935c'], background: '#efe0cb', text: '#4a3018', shape: 'cardboard'},
    'Sticker': {colors: warm, background: '#e6ece9', text: '#1d2b26', shape: 'sticker'},
    'Holographic': {colors: warm, background: '#23202e', text: '#f1ecff', shape: 'sticker', material: {metalness: 0.7, roughness: 0.22, iridescence: 1, iridescenceIOR: 1.75}},
    'Enamel pin': {colors: warm, background: '#1e2a38', text: '#ffeec9', shape: 'pin'},
}

/** The name of the preset with the background that is closest to a hex colour */
export function closestLogoPreset(color: string) {
    const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), own = rgb(color)
    const distance = ({background}: LogoPreset) => rgb(background).reduce((s, v, i) => s + (v - own[i]) ** 2, 0)
    return Object.keys(logoPresets).reduce((a, b) => distance(logoPresets[b]) < distance(logoPresets[a]) ? b : a)
}

/** The part of the logo that its paths are drawn in: x, y and size */
export const logoBox = [605, -20, 672]
/** The outline of the logo and its hole. It is the two bands at the back: {@link logoBack} is the part of the first one */
export const logoOutline = 'M782 193C818 127 830 70 909 70C989 70 1021 137 1080 218C1136 294 1205 378 1205 451C1205 508 1153 551 1084 551L780 546C688 544 649 470 699 371ZM860 391Q854 407 872 408C892 410 963 411 1001 402Q1016 399 1016 388C1016 370 973 306 949 284C936 273 927 272 919 282C900 303 869 362 860 391Z'
export const logoBack = 'M925 0V262C880 320 838 385 836 432C848 486 905 518 965 530C1045 541 1150 532 1300 500V0Z'
const under = 'Q1016 399 1016 388C1016 370 973 306 949 284C936 273 927 272 919 282L915 250Q840 225 780 275L722 322Z'
/** The bands over it, from back to front: the path, its colour and how bright it is. They go on under the next one, as sheets of paper do */
export const logoBands: [path: string, color: number, light: number][] = [
    ['M782 193C818 127 830 70 909 70C989 70 1021 137 1080 218C1174 369 1115 457 894 438Q864 435 859 405Q862 410 872 408C892 410 963 411 1001 402' + under, 0, 1],
    ['M782 193C845 79 952 121 1006 210C1071 318 1086 393 988 404L1001 402' + under, 0, 0.55],
    ['M849 547C635 538 777 222 918 263C956 274 999 340 1015 380Q1021 398 1000 403Q1045 397 1042 375Q1031 348 988 281C913 161 820 167 729 308L699 371C649 470 688 544 780 546Z', 1, 1],
    ['M858 398C840 513 1126 521 1189 378C1199 403 1205 428 1205 451C1205 508 1153 551 1084 551L996 548C696 532 811 343 902 260Q922 255 941 275Q926 271 919 282C900 303 869 362 860 391Z', 2, 1],
]

/** The logo in 2D, as an svg. It fills around its hole with the `--loading-progress` of the loading screen (see logo.css). */
export function logoSvg(colors: string[]) {
    const fill = (i: number, light: number) => `fill="color-mix(in srgb-linear, ${escapeHtml(colors[i % colors.length])} ${light * 100}%, #000)"`
    const id = 'loadingScreenLogoBack'
    const logo = `<path d="${logoOutline}" ${fill(1, 0.5)}></path><clipPath id="${id}"><path d="${logoBack}"></path></clipPath><path d="${logoOutline}" clip-path="url(#${id})" ${fill(2, 0.5)}></path>` +
        logoBands.map(([d, i, light]) => `<path d="${d}" ${fill(i, light)}></path>`).join('')
    const svg = (name: string, content: string) => `<svg class="${name}" viewBox="${logoBox.join(' ')} ${logoBox[2]}">${content}</svg>`
    return svg('loadingScreenLogoTrack', `<path d="${logoOutline}"></path>`) + svg('loadingScreenLogoFill', logo)
}
