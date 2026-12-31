# Making haircuts

`haircut.py` makes strands for the face model from a mesh of hair in sheets (hair cards), as games use them. Its texture has to run along the hair, from top to bottom.

It needs Python with numpy and scipy, and the face model in `$FACE_WORK/base` ([how it is made](../face-model/README.md)). Meshes by the MakeHuman community are [here](https://files.threepipe.org/a/bfdd87ba8976c67b/). Look at the licence of each one, also in the header of the mesh: some say AGPL3 there, and [we do not ship those](../../../human/plans/character-studio.md).

```bash
export FACE_WORK=../face-work
python3 haircut.py toigo_inverted_bob.obj bob 45000 6   # writes bob.cut, 6 mm lower than it was found
```

A `.cut` is one file of about 4 MB for 45,000 strands. `hair.cut` of a recipe is its URL, or a name from `HAIRCUTS` (`src/face/haircut.ts`): `Face` lays it on
the head of each person as a whole, keeps it out of the skin and grows short hair under it. The strands are in a random order, so the first half of them is
the same cut, for phones.
