---
prev:
    text: '@threepipe Packages'
    link: './threepipe-packages'

next:
    text: '3D Assets'
    link: './3d-assets'
---

# FAQ

## How do I install a prerelease? {#prereleases}

Versions that are not released yet are published under their own npm dist-tag: `next` for the upcoming release (`npm install threepipe@next`), `three-rNNN` for a three.js upgrade (`npm install threepipe@three-r172`). The `latest` version does not change.

npm does not count a prerelease (`0.7.0-next.0`) as matching a plugin's peer range on `threepipe` (`>=0.6.0`), so `npm install` with any `@threepipe/` plugin fails with `ERESOLVE`. Add an override to your `package.json`, so the plugins use the `threepipe` your project installs:

```json
{
  "dependencies": {
    "threepipe": "^0.7.0-next.0",
    "@threepipe/plugin-tweakpane": "^0.10.1"
  },
  "overrides": {
    "threepipe": "$threepipe"
  }
}
```

pnpm and yarn install a prerelease with the plugins without the override.

## My scene has thousands of objects and uses a lot of CPU. What can I do? {#many-objects}

A frame draws the scene in several passes (G-buffer, main render, and those of plugins), and three.js updates the world matrices of all objects in each of them. Do it once, before the first pass:

```typescript
const scene = viewer.scene
viewer.renderManager.addEventListener('preRender', () => {
  scene.updateMatrixWorld()
  scene.matrixWorldAutoUpdate = false // for the passes of this render
})
viewer.renderManager.addEventListener('postRender', () => { scene.matrixWorldAutoUpdate = true })
```

This saved 21% of the CPU time of a render with 20,000 meshes, most of them out of view, and 4% with 3,000 in view (GBufferPlugin and SSAOPlugin on, Chrome on a Mac). A small scene does not need it.

Move objects as usual, before the render. After moving one between two passes of the same render (in the `onBeforeRender` of a mesh, or in a custom pass), call `object.updateMatrixWorld()`.
