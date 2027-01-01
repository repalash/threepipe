# @threepipe/plugin-packs

Kits, things and looks made once and used in any [threepipe](https://threepipe.org) game: loaded by the URL of their folder, made at the size of the game's world, and dressed in its look by the roles of their materials.

```typescript
const packs = viewer.addPluginSync(PackPlugin)
await packs.add('https://files.threepipe.org/a/<id>/', {trust: true}) // its generators are code
const log = await packs.make('forest-wood/fallen-log', {params: {length: 4}, seed: 2})
await packs.setLook('https://files.threepipe.org/a/<id of a look>/')
```

Documentation: https://threepipe.org/package/plugin-packs.html
