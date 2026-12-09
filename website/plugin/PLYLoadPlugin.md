---
prev: 
    text: 'Rhino3dmLoadPlugin'
    link: './Rhino3dmLoadPlugin'

next:
    text: 'STLLoadPlugin'
    link: './STLLoadPlugin'

---

# PLYLoadPlugin

[Example](https://threepipe.org/examples/#ply-load/) &mdash;
[Source Code](https://github.com/repalash/threepipe/blob/master/src/plugins/import/PLYLoadPlugin.ts) &mdash;
[API Reference](https://threepipe.org/docs/classes/PLYLoadPlugin.html)

Adds support for loading .ply ([Polygon file format](https://en.wikipedia.org/wiki/PLY_(file_format))) files.

```typescript
import {PLYLoadPlugin} from 'threepipe'
viewer.addPluginSync(new PLYLoadPlugin())

const mesh = await viewer.load('file.ply')
```

A file with faces loads as a mesh. A file with only vertices, like most scans, loads as a point cloud (`Points`), with
its colours. The points are sized so that neighbouring points about touch (`estimatePointSize`, from the spacing of the
points); `pointSize` sets the size in world units instead:

```typescript
const cloud = await viewer.load('scan.ply', {pointSize: 0.002})
```
