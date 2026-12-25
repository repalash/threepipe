// Immutable set of homepage models, lighting and previews. See ASSETS.md.
export const studio = 'https://files.threepipe.org/a/db7d18dc4fac0e5a/'

export const renderPosters = 'https://files.threepipe.org/a/0fee07e669c8c81a/'
const subjects = 'https://files.threepipe.org/a/fcdc9b057332fd39/'
export function modelUrl(name) {
    if (name === 'courtyard') return 'https://files.threepipe.org/a/f513896ff66bb167/courtyard.glb'
    return subjects + name + '.glb'
}

export function posterUrl(name) {
    const folder = name === 'courtyard' ? renderPosters : 'https://files.threepipe.org/a/1bcb36813386477e/'
    return folder + name + '.webp'
}
