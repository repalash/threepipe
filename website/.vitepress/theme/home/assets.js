// Immutable set of homepage models, lighting and previews. See ASSETS.md.
export const studio = 'https://files.threepipe.org/a/db7d18dc4fac0e5a/'

const repaired = 'https://files.threepipe.org/a/6bb39cd659e3062c/'
export function modelUrl(name) {
    if (name === 'courtyard') return 'https://files.threepipe.org/a/8c603d1b48d88b79/courtyard.glb'
    return (['coupe', 'pagoda'].includes(name) ? repaired : studio) + name + '.glb'
}

export function posterUrl(name) {
    if (name === 'courtyard') return 'https://files.threepipe.org/a/a5c86f4907694551/courtyard.svg'
    return studio + name + '.webp'
}
