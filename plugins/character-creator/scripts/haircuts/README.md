# Making haircuts

`haircut.py` makes strands for the face model from a mesh of hair in sheets (hair cards), as games use them. Its texture has to run along the hair, from top to bottom.

It needs Python with numpy and scipy, and the face model in `$FACE_WORK/base` ([how it is made](../face-model/README.md)). The meshes that we use are [here](https://files.threepipe.org/a/bfdd87ba8976c67b/), by the MakeHuman community, all CC0.

```bash
export FACE_WORK=../face-work
python3 haircut.py culturalibre_hair_05.obj crop 45000   # writes crop.cut
```

A `.cut` is one file of about 4 MB for 45,000 strands. `hair.cut` of a recipe is its URL, or a name from `HAIRCUTS` (`src/face/haircut.ts`): `Face` lays it on
the head of each person as a whole, keeps it out of the skin and grows short hair under it. The strands are in a random order, so the first half of them is
the same cut, for phones.
