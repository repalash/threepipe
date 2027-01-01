---
prev:
    text: 'Shape Grammars'
    link: './grammars'

next:
    text: 'Materials Guide'
    link: './materials'

---

# Assets for Any Game

An asset made for one game often does not fit the next: it is a hundred times too large, looks the other way, or its
materials have names nobody else knows. These few rules make a model, a kit or a generator that any threepipe game can use.

They are conventions: a file that follows them is a plain glTF that opens anywhere. [@threepipe/plugin-packs](../package/plugin-packs)
puts such assets into packs, checks them, and dresses them in the look of a game.

## The rules

| | Rule |
|---|---|
| **Size** | Real size: one unit is one metre |
| **Direction** | `Y` is up, the front faces `+Z` |
| **Pivot** | The middle of the base, on the ground |
| **Materials** | Each has a role that says what it is for: `wall`, `bark` |
| **Settings** | A generator's numbers have a default, a minimum and a maximum |
| **Detail** | Its triangles are counted, and what stands around many times has a simpler version for far away |
| **Look** | It says which look it was made for |
| **Rights** | It names its licence and who made it |

## Size

Make things at their real size in metres: a door is 2 m high, a mug 10 cm. It is the unit of
[glTF](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#coordinate-system-and-units) and of the physics plugins.

A game with a world of its own size, like a toy car on a forest floor, scales everything by one number when it loads it.
The files stay at real size, so the next game can use them too.

`autoScale` and `autoCenter` change a model's size and place to suit a viewer. Leave them off for a game's assets.

## Direction and pivot

The front of a thing faces `+Z`: the door of a house, the face of a person, the bonnet of a car. This is glTF's rule, and
`object.lookAt(target)` turns this side to the target. In Blender it is the side seen in the front view (`-Y` there), and
the glTF export turns it.

The pivot is at the middle of the base, so a thing stands on the ground where it is put. What hangs or turns has it where
it is held: a lamp at its hook, a door at its hinge.

## Material roles

A game changes how things look: the same wall is scanned plaster in one game and a painted colour in another. For that it
has to know which material is the wall. A name does not tell, since everyone writes another one, so a material carries a
role:

```typescript
material.userData.role = 'wall'
```

| Role | For |
|---|---|
| `wall` | The surface of walls: plaster, render, panels |
| `roof` | What covers a roof: tiles, thatch, slate |
| `frame` | What holds or edges: beams, window frames, trims |
| `stone` | Stone and brick, cut or natural |
| `wood` | Worked wood: planks, furniture |
| `bark` | The outside of trunks, branches and roots |
| `leaf` | Leaves, grass and moss |
| `ground` | Soil, sand, paths |
| `metal` | Bare metal |
| `glass` | What one looks through |
| `cloth` | Cloth, leather, rope |
| `paint` | A painted surface in a colour of its own: a car, a door, a sign |
| `team` | What takes a player's colour: flags, stripes |

- Pick the role by what the surface is for, not by what it is made of. A wall built of logs is a `wall`, a log on the
  ground is `bark`.
- Two surfaces that should be able to look different need two materials.
- Keep to the list. When nothing fits, leave the role out: the material then keeps its own look.

The role is saved with the material. In a GLB it is in the `extras` of the glTF material, so other software sees it, and
tools that merge equal materials keep two roles apart. In Blender, add a custom property `role` to the material and turn on
*Custom Properties* in the glTF export. In a [shape grammar](./grammars#how-the-pieces-look), a material of the registry has
a `role`.

### Dressing a model by its roles

```typescript
const look: Record<string, IMaterial> = {
    wall: new PhysicalMaterial({color: '#f3e6cc', roughness: 0.9}),
    bark: new PhysicalMaterial({color: '#6b5138', roughness: 1}),
}

model.traverse((object: IObject3D) => {
    const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : []
    for (const material of materials) {
        const dress = look[material.userData.role], name = material.name
        if (!dress) continue
        material.setValues(dress, undefined, false)
        material.name = name
    }
})
```

The `false` keeps the material's own `userData`, and the role with it. `material.copy(dress)` and
`material.setValues(dress)` replace it: the model looks right, but it can't be dressed a second time. The name is copied in
each of them, so it is put back.

[PackPlugin](../package/plugin-packs) does this for you, and gives the own materials back.

Roles change the surface, not the shape. A house with every brick modelled stays a realistic house in a cartoon game.

## Settings

The parameters of a [generator](../plugin/RuntimeGeneratorPlugin) have a `default`, and numbers a `min` and a `max`, so
that an app can show a slider and a script can try values. Every value in the range has to give a good result: try each
setting at both ends. The same settings and seed always give the same thing.

## Detail

Say how many triangles a thing has, and count it from the game's camera: detail nobody sees still costs. What a game shows
many times, like trees, rocks and houses, needs a simpler version for far away.

## Look and rights

Say in the description which look a thing was made for, its shapes (true to life, stylized, low poly) and its surfaces
(scanned, clean, hand-painted). It saves the next person from trying a scanned rock in a cartoon.

Name the licence and the makers, also of the textures inside. An entry in the [asset catalog](./asset-catalog) has fields
for both.

## Before you hand it over

- It has its real size, next to a person of 1.7 m.
- It stands on the ground at 0, 0, 0 and looks toward `+Z`.
- No part floats, and none is missing from behind.
- Every material that a game may want to change has a role from the list.
- A generator works at both ends of each setting, with more than one seed.
- Its triangles, its look, its licence and its makers are written down.
