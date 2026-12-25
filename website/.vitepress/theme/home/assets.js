// Immutable set of homepage models, lighting and previews. See ASSETS.md.
export const studio = 'https://files.threepipe.org/a/db7d18dc4fac0e5a/'

export const renderPosters = 'https://files.threepipe.org/a/938e90205b60a7c4/'
const subjects = 'https://files.threepipe.org/a/91c98bcdd5ad51e0/'
export function modelUrl(name) {
    if (name === 'courtyard') return 'https://files.threepipe.org/a/f513896ff66bb167/courtyard.glb'
    return subjects + name + '.glb'
}

export function posterUrl(name) {
    return renderPosters + name + '.webp'
}
