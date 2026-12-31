# Character Studio

Makes people for films and games in the browser, in four stages: **Cast** (blend faces), **Sculpt** (shape them), **Style** (eyes, hair, skin, clothes) and **Direct** (light, expression, pictures). Built on `@threepipe/plugin-character-creator`, `plugin-human` and `webgi-plugins`, from the sources in this checkout.

```bash
npm install && npm run dev
npm run typecheck && npm run build   # dist/
```

- `src/person.ts`: the character as plain data (`Character`: a name and a `FaceRecipe`), and `Desk`: undo, redo, versions. A drag is one step. Tests: `tests/unit/character-studio.test.ts`
- `src/stage.ts`: the viewer, four looks of light, the shots of the camera
- `src/studio.ts`: the person on the stage. It follows the desk: at once while something is dragged, in full a moment later
- `src/ui/controls.ts`: ruler, dial, triangle, swatches. All of them work with the keyboard
- `src/screens/`: one file for each screen. `src/cast.ts`: the people to start from
- `VITE_CAST=<url>` puts a list of other people first in the cast: `[{name, recipe, picture?}]`

The plan: [character-studio-queue.md](../../plugins/human/plans/character-studio-queue.md).
