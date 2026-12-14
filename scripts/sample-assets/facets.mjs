// Catalog facets: prefixed tags (`facet:value`) next to the plain tags, so assets that share a look can be fetched
// together to build scenes (Palash, 2026-12-06: "All catalog items that share a similar look or other features like
// size or something, style, they can have similar tags/matching tags so we can fetch them and build scenes"; format
// "Prefixed: style:gothic"). Query: json_contains(tags, 'style:cycladic') & json_contains(tags, 'size:large').
//
// The values are a controlled list: a new value is added here first (and to the guide), so the same thing has one
// word. Procedural models get theirs from their code (style per preset, materials from slots, size from bounds);
// downloaded models, HDRIs and materials follow later (Palash: "Procedural models now, others after").

export const FACETS = {
    category: ['tree', 'plant', 'rock', 'building', 'structure', 'furniture', 'decoration', 'light', 'street', 'vehicle',
        'machine', 'animal', 'figure', 'terrain-object'],
    style: ['cycladic', 'mediterranean', 'moroccan', 'classical-greek', 'gothic', 'japanese', 'americana-1950s', 'new-york',
        'old-town', 'alpine', 'farmhouse', 'desert-western', 'industrial', 'lunar', 'tropical', 'nordic'],
    setting: ['coastal', 'harbour', 'desert', 'alpine', 'forest', 'urban', 'rural', 'interior', 'garden', 'bayou', 'savanna',
        'volcanic', 'polar', 'lunar', 'underground'],
    era: ['ancient', 'medieval', '19th-century', '1950s', 'modern', 'sci-fi'],
    size: ['tiny', 'small', 'medium', 'large', 'huge'],
    material: ['stone', 'marble', 'wood', 'metal', 'plaster', 'brick', 'glass', 'fabric', 'ceramic', 'foliage', 'concrete'],
    palette: ['warm', 'cool', 'neutral', 'white', 'dark', 'saturated'],
    // the skeleton an avatar has and an animation is made for: a clip plays on every model with its rig tag (Palash,
    // 2026-12-14: a rig tag on both, and one preview_on link from a clip to the avatar its preview plays it on)
    rig: ['rocketbox-female', 'rocketbox-male'],
}

/**
 * The size class from the largest dimension of the bounds (m): tiny < 0.3 (a cup), small < 1.2 (a chair, a barrel),
 * medium < 4 (a person, a car), large < 20 (a house, a tree), huge >= 20 (a temple, a tower).
 */
export function sizeFacet(dims) {
    const d = Math.max(...dims.map(Math.abs))
    if (!Number.isFinite(d) || d <= 0) return undefined
    return 'size:' + (d < 0.3 ? 'tiny' : d < 1.2 ? 'small' : d < 4 ? 'medium' : d < 20 ? 'large' : 'huge')
}

/** `facet:value` for a known facet and value, else throws: values are added to FACETS first */
export function facet(name, value) {
    if (!FACETS[name]?.includes(value)) throw new Error(`unknown facet ${name}:${value}: add it to FACETS (scripts/sample-assets/facets.mjs) first`)
    return `${name}:${value}`
}

/** The facet tags of a list that are not in the vocabulary (to check a manifest or a row) */
export function unknownFacets(tags) {
    return tags.filter(t => t.includes(':')).filter(t => { const [n, v] = t.split(':'); return !FACETS[n]?.includes(v) })
}
