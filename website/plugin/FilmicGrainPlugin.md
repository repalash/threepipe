---
prev: 
    text: 'ChromaticAberrationPlugin'
    link: './ChromaticAberrationPlugin'

next:
    text: 'ProgressivePlugin'
    link: './ProgressivePlugin'

---

# FilmicGrainPlugin

[//]: # (todo: image)

[Example](https://threepipe.org/examples/#filmic-grain-plugin/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/postprocessing/FilmicGrainPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/FilmicGrainPlugin.html)

FilmicGrainPlugin adds a post-processing material extension to the ScreenPass in render manager
that applies a filmic-grain effect to the final render. The parameters `intensity` (how strong the grain is) and `multiply` (multiply the grain into the image instead of adding it) customize the effect.

```typescript
import {ThreeViewer, FilmicGrainPlugin} from 'threepipe'

const viewer = new ThreeViewer({...})

const filmicGrainPlugin = viewer.addPluginSync(FilmicGrainPlugin)

// Change the grain
filmicGrainPlugin.intensity = 10
filmicGrainPlugin.multiply = false
```
