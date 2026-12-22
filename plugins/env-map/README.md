# @threepipe/plugin-env-map

Environment map plugins for [threepipe](https://threepipe.org/): small downloads of 2k HDRIs, and more accurate reflections.

[Github](https://github.com/repalash/threepipe/tree/master/plugins/env-map) &mdash;
[Example](https://threepipe.org/examples/#env-map-plugins/) &mdash;
[API Reference](https://threepipe.org/plugins/env-map/docs/)

[![NPM Package](https://img.shields.io/npm/v/@threepipe/plugin-env-map.svg)](https://www.npmjs.com/package/@threepipe/plugin-env-map)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-green.svg)](https://opensource.org/license/apache-2-0/)

**Documentation and Guides**: [threepipe.org/package/plugin-env-map](https://threepipe.org/package/plugin-env-map.html)

```bash
npm install @threepipe/plugin-env-map
```

## CompactEnvMapLoadPlugin

A 2k HDRI is 3 to 10 MB as an EXR. Some files have a compact copy of the map in their header (two small AVIF images), and a URL that ends in `?ijhdr=<bytes>`. With this plugin the viewer requests only those first bytes: 25 to 500 kB for nine of ten of Poly Haven's 2k maps, the least for a plain studio, the most for a landscape with foliage.

```typescript
import {ThreeViewer} from 'threepipe'
import {CompactEnvMapLoadPlugin} from '@threepipe/plugin-env-map'

const viewer = new ThreeViewer({canvas, plugins: [CompactEnvMapLoadPlugin]})

// 69 kB are downloaded, of 4.7 MB
await viewer.setEnvironmentMap('https://files.threepipe.org/a/b49753c06fcb1d02/blocky_photo_studio_2k.exr?ijhdr=69555')
```

- The texture is a normal one: 2048x1024, linear, half floats. The copy is lossy: the luminance of a pixel differs by 2.5% on average (0.8 to 6.7% for the first 199 maps of Poly Haven).
- Every other EXR loads as before. A map whose copy can't be used (a browser that alters canvas pixels, no AVIF) loads whole; `plugin.onFallback = (url, error) => {}` tells why.
- Without the plugin the same URL works too, and the whole file is downloaded.

## GGXEnvMapPlugin

Reflections and diffuse light of the physical materials from a cube map that is filtered with the GGX lobe, the one the materials have for lights. The three.js of threepipe (r168) blurs the map with approximate Gaussians instead, which is most visible on satin and brushed surfaces.

```typescript
import {GGXEnvMapPlugin} from '@threepipe/plugin-env-map'

const ggx = viewer.addPluginSync(new GGXEnvMapPlugin())

ggx.enabled = false // three.js's own filtering again
ggx.samples = 1024 // default 256: closer at low roughness for maps with small bright lights, 4x the time to filter a map
```

Average error against an exact integral of the lobe over every pixel of the map (240 directions, 2k maps `blocky_photo_studio` and `studio_small_08`):

| Roughness | Photo studio, three.js | with the plugin | Softbox studio, three.js | with the plugin |
|---|---|---|---|---|
| 0.2 | 4.5% | 1.7% | 20.2% | 6.9% |
| 0.3 | 6.8% | 1.2% | 22.4% | 3.2% |
| 0.45 | 7.2% | 1.0% | 13.3% | 1.6% |
| 0.6 | 7.5% | 0.9% | 10.7% | 0.7% |
| 1 (and diffuse) | 9.0% | 1.0% | 13.1% | 0.5% |

At roughness 0.1 the two are about the same.

- It works with any equirectangular or cube environment map, of the scene or of one material, and with clearcoat, sheen, anisotropy and transmission. Materials that are not `MeshStandardMaterial` or `MeshPhysicalMaterial` are not changed.
- A map is filtered once, when it is first used. The filtered 2k map takes about 17 MB of GPU memory, in addition to three.js's own.
- A reflection is one texture lookup in place of two.
- The filter is a port of three.js r188's `PMREMGenerator` (MIT). three.js has it as a cube map since r187: when threepipe has r187 or later, `GGXEnvMapPlugin` is not needed.
