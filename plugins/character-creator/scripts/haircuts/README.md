# Making haircuts

`haircut.py` makes strands for the face model from a mesh of hair in sheets (hair cards), as games use them. Its texture has to run along the hair, from top to bottom.

It needs Python with numpy and scipy, and the face model in `$FACE_WORK/base` ([how it is made](../face-model/README.md)). The meshes that we use are [here](https://files.threepipe.org/a/bfdd87ba8976c67b/), by the MakeHuman community, all CC0.

```bash
export FACE_WORK=../face-work
python3 haircut.py culturalibre_hair_05.obj crop 45000   # writes crop.f32 and crop.tri
```

- `.f32`: x, y, z of 14 points for each strand, from its root, in metres, in the space of the head at rest
- `.tri`: the triangle of the head that it grows on (`HairStrands.triangles`)

Nothing loads these files yet. [The plan](../../../human/plans/character-studio.md) says what is next.
