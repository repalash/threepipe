# A face from a scan: Abraham Lincoln

How the data of `examples/face-from-scan` was made. `scan.py` is general: `fit_scan()` takes the points of a scan, and
finds the numbers (`modes`) of that person in the face model. The rest is about these two casts and this photo.

Put into `$FACE_WORK/lincoln`:

- `volk.glb`, `mills.glb`: casts of his face from 1860 and 1865, scanned by the Smithsonian (CC0): NPG.71.24 and NPG.71.26 on https://3d.si.edu
- `photo.png`: the photo by Alexander Gardner, 1863 (public domain, Library of Congress cph.3a53289), cropped to 1627 x 2193
- `glr/`: the small landmark model of GNM Prediction (`google/glr-v4`, Apache 2.0). Also `pip install ai-edge-litert trimesh`

```bash
python3 landmarks.py  # 729 landmarks on the photo
python3 start.py      # fits the face model to each cast, from landmarks on a picture of it
python3 surface.py    # one person for both casts, then their real surface on the detailed mesh
python3 camera.py     # where the camera of the photo stood
python3 pack.py && python3 offsets.py
```

The casts are 0.6 and 0.8 mm from the numbers alone. The surface adds folds, and leaves out what plaster has wrong: eyes
(closed or hollow), brows and beard as lumps, the edges of the casts. The older face is used above the mouth, the bare
one of 1860 for cheeks and jaw.

## How alike it is

`likeness.py` asks a face recognition network (dlib) how far a picture is from the photo. Under 0.6 it says "the same person".

| | Distance |
|---|---|
| Two other prints of real photos from the same sitting | 0.26, 0.28 |
| The page, from the same camera | 0.50 |
| Without the surface of the casts, only the 100 numbers | 0.58 |
| The average head, with his hair, beard and skin | 0.68 |
| Other people of the face maker and the demo | 0.63 to 0.83 |

Landmarks alone can't tell: the average head is as near to those of the photo (1.9 mm) as he is (1.8 mm).
