// The models already in the samples bucket (its folders demos, minimal, tests: copies the examples use), and who made
// each: build-catalog.mjs's `bucket` group links to them where they are, and migrate-schema.mjs gives their rows of
// before 2026-12-14 the same source, licence and credit. Written by hand: the bucket has no listing here.
//
// An entry: `file` (its path in the bucket) and, when it isn't threepipe's own, `source` (who made it), `license`,
// `authors`, `source_url`. A copy of an asset the catalog has from its source already is `hidden` (the reason) with
// `variant_of` that asset's key: the examples keep their URL, the lists show the source's row. `name`: when the name
// from the path is taken in its source.

/** The bucket's own folders: a model in one has the tag of its folder (threepipe's demos, minimal examples, tests) */
export const BUCKET_FOLDER_TAGS = {demos: 'demo', minimal: 'minimal', tests: 'test'}

// Provenance: tmp/cloud-catalog-review (2026-12-14), from the files' own data (node names, Sketchfab download extras,
// byte-identical copies) and their sources' credits. A source is where the maker publishes the asset under its licence
// (khronos, threejs, sketchfab), as for the other sources; the makers are the authors. Entries without a source are
// threepipe's own: temple-lines, lights-only-env and the bump map test MIT (Palash's works, 2026-12-25; CC-BY-4.0 before); the makers of
// webgi-classic-watch, car-scene and engine-ssr-compressed are not traced, and they stay listed with no licence, as the
// doubtful licences (DamagedHelmet, Sponza, SpecGlossVsMetalRough, kira) stay as their sources state them, listed, not
// hidden; only the byte copies are hidden.
const KHRONOS = 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models'
const HANSALEX = {source: 'sketchfab', license: 'CC-BY-4.0', source_url: 'https://sketchfab.com/3d-models/s2wt-kamdo-industrial-divinities-f503b70ac05e49a38c81100d71599a1b',
    authors: [{name: 'Hansalex', role: 'author', kind: 'person', url: 'https://sketchfab.com/Hansalex'},
        {name: 'Poimandres', role: 'co-author', kind: 'organisation', url: 'https://github.com/pmndrs', credit: 'gltfjsx --transform (pmndrs/examples gltfjsx-400kb-drone)'}]}

export const BUCKET_MODELS = [
    // the same binary as demos/webgi/classic-watch.glb; its leather normal map's old URL answers 423
    {file: 'demos/classic-watch.glb', hidden: 'a copy of webgi-classic-watch (the same binary; one texture URL differs and no longer answers)', variant_of: 'threepipe/webgi-classic-watch'},
    // three.js examples/webgl_animation_skinning_ik.html: "Character model by Aki, furnitures from poly.pizza, scene by abernier. CC0."
    {file: 'demos/kira.glb', source: 'threejs', license: 'CC0-1.0', source_url: 'https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/kira.glb',
        authors: [{name: 'Antoine Bernier', role: 'author', kind: 'person', url: 'https://abernier.name', credit: 'scene'},
            {name: 'Aki', role: 'original', kind: 'person', url: 'https://assetstore.unity.com/packages/3d/characters/humanoids/humans/kira-lowpoly-character-100303', credit: 'character'},
            {name: 'poly.pizza', role: 'original', kind: 'organisation', url: 'https://poly.pizza', credit: 'furniture'}]},
    // pmndrs' flat-shaded re-export of HanSoloSnipe's Sketchfab diamond (the same node names and bounds as its download)
    {file: 'demos/r3f/dflat.glb', source: 'sketchfab', license: 'CC-BY-4.0', source_url: 'https://sketchfab.com/3d-models/diamond-low-poly-405cc8175019452daa01999fd1466731',
        authors: [{name: 'HanSoloSnipe', role: 'author', kind: 'person', url: 'https://sketchfab.com/HanSoloSnipe'},
            {name: 'Poimandres', role: 'co-author', kind: 'organisation', url: 'https://github.com/pmndrs', credit: 'flat-shaded re-export'}]},
    // Khronos' Sponza (its texture URLs, meshes and materials) with threepipe's lights and SSGI/SSR settings
    {file: 'demos/sponza-ssgi-ssr.glb', source: 'khronos', license: 'LicenseRef-CRYENGINE-Agreement', source_url: `${KHRONOS}/Sponza`, variant_of: 'khronos/Sponza',
        authors: [{name: 'Crytek', role: 'author', kind: 'organisation', credit: '2016'}, {name: 'Frank Meinl', role: 'original', kind: 'person'},
            {name: 'Marko Dabrovic', role: 'original', kind: 'person'}, {name: 'threepipe', role: 'co-author', kind: 'organisation', credit: 'lights, SSGI and SSR scene'}]},
    {file: 'demos/temple-lines.glb.zip', license: 'MIT', authors: [{name: 'threepipe', role: 'author', kind: 'organisation', url: 'https://threepipe.org'}], metadata: {license_check: {state: 'checked', candidates: ['MIT'], evidence: [], note: "owner's decision 2026-12-25: MIT for all his works; was CC-BY-4.0"}}},
    {file: 'demos/webgi/car-scene.glb'},
    {file: 'demos/webgi/classic-watch.glb'},
    {file: 'demos/webgi/engine-ssr-compressed.glb'},
    // its own file says it: Sketchfab's download extras (gltfAsset: license, author, source)
    {file: 'demos/webgi/gi-city-2.glb', source: 'sketchfab'},
    {file: 'demos/webgi/lights-only-env.glb', license: 'MIT', authors: [{name: 'threepipe', role: 'author', kind: 'organisation', url: 'https://threepipe.org'}], metadata: {license_check: {state: 'checked', candidates: ['MIT'], evidence: [], note: "owner's decision 2026-12-25: MIT for all his works; was CC-BY-4.0"}}},
    {file: 'demos/webgi/robot-2.glb', ...HANSALEX, variant_of: 'sketchfab/webgi-robot'},
    {file: 'demos/webgi/robot.glb', ...HANSALEX},
    // byte-identical to Khronos' DamagedHelmet glTF (khronos/DamagedHelmet has it as a file)
    {file: 'minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', source: 'khronos', name: 'DamagedHelmet-minimal', license: 'CC-BY-4.0 AND CC-BY-NC-4.0', source_url: `${KHRONOS}/DamagedHelmet`,
        authors: [{name: 'ctxwing', role: 'author', kind: 'person', credit: '2018'}, {name: 'theblueturtle_', role: 'author', kind: 'person', credit: '2016'}],
        hidden: 'a copy of khronos/DamagedHelmet (its glTF, byte for byte)', variant_of: 'khronos/DamagedHelmet'},
    // three.js examples/webgl_morphtargets_horse.html: "model by mirada from rome" (ro.me, 3 Dreams of Black: Apache-2.0)
    {file: 'minimal/Horse.glb', source: 'threejs', license: 'Apache-2.0', source_url: 'https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/Horse.glb',
        license_note: 'the licence of the ROME project\'s repository (github.com/dataarts/3-dreams-of-black), where the horse comes from',
        authors: [{name: 'Mirada', role: 'author', kind: 'organisation', url: 'https://mirada.com'}]},
    // the version of Khronos' old glTF-Sample-Models (byte for byte); khronos/SpecGlossVsMetalRough is the current one
    {file: 'tests/SpecGlossVsMetalRough.glb', source: 'khronos', name: 'SpecGlossVsMetalRough-tests', license: 'CC-BY-4.0', source_url: 'https://github.com/KhronosGroup/glTF-Sample-Models/tree/master/2.0/SpecGlossVsMetalRough',
        authors: [{name: 'Microsoft', role: 'author', kind: 'organisation', credit: '2017'}],
        hidden: 'an older version of khronos/SpecGlossVsMetalRough (glTF-Sample-Models), kept for threepipe\'s tests', variant_of: 'khronos/SpecGlossVsMetalRough'},
    {file: 'tests/bumpmap_normalize_migrate.glb', license: 'MIT', authors: [{name: 'threepipe', role: 'author', kind: 'organisation', url: 'https://threepipe.org'}], metadata: {license_check: {state: 'checked', candidates: ['MIT'], evidence: [], note: "owner's decision 2026-12-25: MIT for all his works; was CC-BY-4.0"}}},
]

/** The name of a bucket model from its path: `demos/webgi/robot-2.glb` → webgi-robot-2, `minimal/DamagedHelmet/glTF/…` → DamagedHelmet */
export const bucketName = file => file.replace(/^(demos|minimal|tests)\//, '').replace(/\/glTF\/.*$/, '').replace(/(\.glb)?\.[^.]+$/, '').replaceAll('/', '-')

/** The key a bucket model had before 2026-12-10, `<folder>/<name>` (the set was the folder) */
export const bucketOldKey = file => `${file.split('/')[0]}/${bucketName(file)}`
