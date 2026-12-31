# Making the face model

These scripts make the data that `FaceModel` and `Face` load. They run offline, only when the model changes. The result is
in one folder of about 64 MB; a page loads about 45 MB of it for a first face, and more ages when they are needed.

It needs Python with numpy, scipy and Pillow (with AVIF), Node.js 22, and:

- a clone of [nobody](https://github.com/EddizEge/nobody) (MIT): the detailed mesh, its skin, strands and shirt
- a clone of [GNM](https://github.com/google/gnm) (Apache 2.0) and its head model v4 as `gnm_head.npz`: how heads and expressions differ

```bash
export NOBODY=../nobody GNM=../gnm FACE_WORK=../face-work

# the head at three ages: mesh, places, strands
for age in 24 58 90; do node --js-float16array --experimental-strip-types export-head.ts $FACE_WORK/data$age $age; done

python3 register.py   # lays GNM's average head on this one, for expressions
python3 basis.py      # what GNM's identity numbers do here, and how real faces vary
python3 fit.py        # the person of this mesh as GNM numbers: 0.73 mm from his face
python3 sliders.py    # named sliders: the most likely change of a face for a measure like the width of the nose
python3 model.py      # writes $FACE_WORK/model

# the same on GNM's own mesh, subdivided twice: what the Face Maker uses. OLD: the model from above, with its skin
python3 lay.py        # lays GNM's coarse mesh on the detailed head, so that its subdivided surface is that head: 0.05 mm off. 8 minutes
OLD=$FACE_WORK/model python3 base.py            # writes $FACE_WORK/base
OLD=$FACE_WORK/model python3 baseskin.py places # where each texel is on the detailed head
for age in 24 58 90; do OLD=$FACE_WORK/model python3 baseskin.py $age; done
python3 mouth.py      # teeth, gums and tongue
OLD=$FACE_WORK/model python3 allmodes.py        # all 170 numbers of GNM for a head, in place of the first 100
# the same maps at half the size, for phones
for age in 24 58 90; do python3 halfskin.py $FACE_WORK/base/skin$age $FACE_WORK/base/skin$age/half; done
```

`cage.py` packs GNM's own head for `HeadCage` and `SculptHead` (5 MB, in `$FACE_WORK/cage`). It has nothing of nobody in it but the place and the size of the head.

The skin is baked on a GPU, once for each age: apply `nobody-bake.patch` to the clone of nobody, build and serve it, then

```bash
BAKE_URL=http://localhost:8130/index.html node bake-skin.mjs 24 $FACE_WORK/bake24
for map in color normal rest; do python3 skinmaps.py bake24 model/skin24 $map; done
```

The base has flaws that belong to one portrait, and all faces would get them. They are repaired here, not in the plugin:

- `repair()` in `expr.py`, for the mesh at all three ages: lumps between the lids and the brows, folds on
  one side of the neck and where it meets the shoulders, a ridge along the right jaw.
- `evenskin.py <model> <out>`, for the skin maps of all three ages: patches of colour on one side (a brown one on the left
  temple), a seam down the back of the head, relief on the forehead that is stronger than on the cheeks and glitters.

## The mesh of GNM as the base

The surface of a young face is GNM's own, smooth, moved by the numbers of the person. Nothing of the man is on others but
what 58 and 90 years change. GNM has a larger eyeball with a flat front (14.9 mm): ours, of 11.6 mm, sits at the same place, and the lids are
laid on it. So `Face` with the numbers of a fit is the head of that fit
(0.05 mm). Before, 1 to 2 mm of his folds, eye bags and lips were on everyone. `base.py` carries the rest over:

- All wrinkles of age stay as uneven as they are.
- Where lips and lids touch, the nearest point can be on the wrong one. `sides()` in `surface.py` tells them apart by the way along the skin.
- Linings, the corners of the mouth, and places whose neighbours move apart follow the skin around them (a harmonic fill).
- Expressions are GNM's own, with the lips kept together by the least bent change. Lids close until their edges meet, over the cornea, and the skin of a closed lid is the smoothest one between them and the brow: its fold unfolds.
- The numbers of a person move the coarse mesh; each fine point is a fixed mix of 16 coarse ones. So any shape stays smooth.

`LOOK=<folder>` writes the shapes for a look in clay. Look at closed eyes, a smile, and 90 years, close up.

## How a face is made

1. `fit.py` finds the numbers of the man that the mesh shows. What is left after that (0.7 mm: folds, lids, lips) is detail
   that all faces keep.
   In the mesh of GNM as the base nobody keeps it.
2. A person is that mesh, moved by the difference between their numbers and his. Each vertex goes with the 16
   nearest points of the coarse head, by a bell as wide as the space between them, so the movement is smooth by itself. Never
   smooth it with the plain average of the neighbours in the mesh: these are not evenly spread, and that leaves scratches.
   Look at new faces in clay, with light from several sides: skin and one light hide such flaws.
3. Near the eyes the skin only slides along the eyeball, so lids fit every face and close.
4. The numbers are changed to independent ones that each vary by 1 between people (`modes`), so the size of a set of them
   says how unusual a face is.
5. A slider is not a bone: it asks for one measure to change by one standard deviation and takes the most likely face that
   has it, with the other measures held softly.

`mouth.py`, after `base.py`, adds GNM's teeth, gums and tongue, and two expressions that part the lips.

`templates.py` makes pictures of the skin, and a guide with the names of the parts, to paint on or to give to an image model. `Face.setPicture()` takes the results.

`fit()` in `fit.py` is also where a scan of a real person would start: it finds the numbers of a head from its surface.
