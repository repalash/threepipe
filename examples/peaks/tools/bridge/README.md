# The log bridge, rendered offline

`forest/bridge.ts` shows a stage made here: the scene is built in Blender from code, rendered in eight slices from the lens
to the far trees, and put back together in depth by `render/painted.ts`. The truck, its shadow, the moving water and the
light shafts are live.

```bash
python3.13 -m venv v && v/bin/pip install bpy OpenEXR numpy pillow scipy   # Blender 5.3 as a module
```

```bash
v/bin/python get.py                                    # the scans, about 800 MB, into a/
```

```bash
v/bin/python scene.py 1100 24 $PWD/still.exr && v/bin/python grade.py still.exr still.jpg   # a still from the game's camera
```

```bash
mkdir -p L && v/bin/python scene.py 1100 24 $PWD/L/s layers 1   # the slices; 1 is the quality (0.5: half the size)
```

```bash
v/bin/python pack.py L/s L/out                          # the pictures for the game
```

Upload `L/out` with `npm run cloud:upload -- <folder> a/ --folder` and put its address in `forest/bridge.ts`.

- **Metres** are the game's: x along the road, y away from the camera, z up. The road of `bridge.ts` (land and log) is
  written down from `land()` and `LOG`: change them together.
- **Each slice** is seen straight on (no perspective), at the angle the game's camera sees its middle from. `stage.json`
  has its place, its two depths and its angle.
- **`<name>.webp`** is light divided by 3, in sRGB, cut out. **`<name>_d.webp`**: red depth, green water, blue leaves.
- No renders or scans in git.

Scans: [Poly Haven](https://polyhaven.com) (CC0). Bracken: made with TreeGen Studio (MIT).
