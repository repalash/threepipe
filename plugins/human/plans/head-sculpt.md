# A head to sculpt: GNM as the base

Faces of `Face` are made on the mesh of one man, so all of them have some of his folds. This is the way out: a neutral mesh, with
detail that is made and not inherited.

```
1. Person    numbers of GNM move 10,820 points
2. Fine      subdivided twice: 171,000 points, each a fixed mix of the coarse ones
3. Rules     lines of age, from the regions of the head
4. Hand      clay, in the axes of the skin under it
```

Each layer only knows the one below it. Clay stays on the skin when the person or the age changes.

## What was tried

- Subdivided twice, GNM's head has as many triangles as nobody's (about 340,000). It is only smoother: detail has to come from the layers.
- The folds of nobody's man can be taken off as a layer and put on another person. They fit, but they are still his, lumps and all.
- **Smart pull** works as the main tool. The nose pulled out by 12 mm comes 11.2 mm, and the forehead moves 0.4 mm. The face stays a likely one, because only the numbers of the person change. They stop where people stop.
- One full update takes about 25 to 30 ms (M1 Pro in a virtual machine), a dab of clay about 7 ms. No worker or GPU is needed for that.

## GNM became the base of Face (done)

`Face` runs on the same mesh now: `scripts/face-model/base.py` carries skin, folds, lids, lashes and ages over, and the Face Maker loads the result.
Compared side by side in the same light: as detailed as before, and cleaner at lids, lips, jaw and scalp. Next is to join the two: `SculptHead` moves the
coarse mesh of GNM, and `Face` takes the same coarse points, so Smart pull and clay can work on the finished face.

`examples/face-from-scan` stays on the old mesh until its scan is measured again on the new one.

## What is missing, in this order

1. **Own skin maps.** The ones of nobody are there now. For more kinds of skin: pores and colour from rules (melanin, blood, regions), and scans with a free licence.
2. **Eyes, lids and teeth.** The balls of GNM are larger than real ones. Its teeth and the inside of the mouth are not packed yet; without them it cannot smile.
3. **Hair** on this mesh: `growHair()` needs a painted scalp, brows and beard here.
4. **Better rules.** The lines should follow the muscles: GNM's expressions say where skin is pushed together. Sagging, weight, sun.
5. **Smart brushes** for freckles, oil and redness, on the same masks.
6. Then `Face` can move onto it, and the old mesh goes.

Decide after 1 to 3 whether it is the new base: side by side with `Face`, same light, close up.
