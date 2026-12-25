// Immutable set of homepage models, lighting and previews. See ASSETS.md.
export const studio = 'https://files.threepipe.org/a/db7d18dc4fac0e5a/'

const repaired = 'https://files.threepipe.org/a/6bb39cd659e3062c/'
export function modelUrl(name) {
    return (['courtyard', 'coupe', 'pagoda'].includes(name) ? repaired : studio) + name + '.glb'
}
