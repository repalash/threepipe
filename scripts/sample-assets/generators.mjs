// Generator modules of procedural assets (threepipe GeneratorPlugin, issues/open/catalog-generators-plan-2026-12-05.md):
// a row keeps its baked GLB as `url` (any app opens it) and gets its generator as `metadata.generator` and an entry in
// `metadata.files` (format js, load_as tpgen), which a threepipe app with GeneratorPlugin loads live:
// `viewer.load(generator.url, {fileExtension: 'tpgen', params, seed})`.
// Used by build-catalog.mjs (a list entry's `generators: {base, prefix}`) and patch-generators.mjs (rows in the tables).

/** The generator of an asset: `{url, load_as, seed}`; `base` ends with '/', the module is `<base><prefix><name>.js` */
export function generatorOf({base, prefix = ''}, name, seed) {
    return {url: `${base}${prefix}${name}.js`, load_as: 'tpgen', ...seed !== undefined ? {seed} : {}}
}

/** The metadata.files entry for it */
export function generatorFile(generator) {
    return {format: 'js', load_as: 'tpgen', url: generator.url, label: 'Generator: live, with its parameters (threepipe GeneratorPlugin)'}
}
