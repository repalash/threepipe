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

## How do I colour solid glass? {#coloured-glass}

Colour solid glass (a bottle, an ice cube, amber, a gem) with the volume: `attenuationColor` and `attenuationDistance` (glTF `KHR_materials_volume`) on a `PhysicalMaterial`, with a white `color`, `transmission` 1 and a `thickness`.

```js
material.color.set(0xffffff)
material.map = null
material.transmission = 1
material.thickness = 0.05 // the size of the object, in its own units
material.attenuationColor.setRGB(0.27, 0.11, 0.04) // the colour after light travels attenuationDistance inside
material.attenuationDistance = 0.08 // a typical path through the object, in world units
```

The colour then follows the path inside the glass: thick parts are deeper, thin parts lighter, and objects inside (a mosquito in amber, the stems in a vase) keep their contrast.

The base colour (`color`, `map`) also tints transmitted light, but at the surface, and renderers disagree on how often: three.js (and threepipe and webgi in real time) tint once, while the path tracer (`@threepipe/plugin-path-tracing`, three-gpu-pathtracer) tints at every surface the light crosses, twice through a solid. Glass coloured with the base colour looks lighter in one and much darker in the other, and the light from inside is tinted like the light from behind.

`attenuationDistance` is measured in world units, and three.js measures the path inside in world units too: scaling the model (`autoScale` when loading, or the object's scale) changes how deep the colour is. Set it after scaling, or scale it with the model.
