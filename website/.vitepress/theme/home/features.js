// "Under the hood" on the homepage: what threepipe adds to three.js, one line each. Static: Home.vue renders it in the
// server HTML. All of it: website/guide/features.md, linked under the list.
export const features = [
    {title: 'Plugins', text: 'Add an effect, a control or a file format with one line, or write your own.', link: '/guide/plugin-system.html'},
    {title: 'Files in and out', text: 'Load glTF, FBX, OBJ, USDZ, STL, PLY and more. Export GLB with your settings.', link: '/guide/features.html#file-formats'},
    {title: 'Render pipeline', text: 'HDR rendering in passes you can add to, reorder or replace.', link: '/guide/render-pipeline.html'},
    {title: 'Realistic light', text: 'Global illumination, reflections, ambient occlusion, bloom and path tracing.', link: '/package/webgi-plugins.html'},
    {title: 'Materials', text: 'Extend any material with your own shader code, from several plugins at once.', link: '/guide/material-extension.html'},
    {title: 'Saved scenes', text: 'Viewer, plugin and material settings saved in the GLB or as JSON, and loaded back.', link: '/guide/serialization.html'},
    {title: 'Settings panels', text: 'A panel for every plugin, material and object, made for you.', link: '/guide/ui-config.html'},
    {title: 'Your stack', text: 'TypeScript throughout. Works with React, Vue, Svelte, Angular or none of them.', link: '/guide/getting-started.html'},
]
