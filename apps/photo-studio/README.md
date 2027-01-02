# threepipe Light Studio (beta)

Light a 3D model like a photographer, and make photos, turntables and films of it. For [studio.threepipe.org](https://studio.threepipe.org).

The name is not final: people see the one in `src/name.js`. Folders, file formats and storage say `photo-studio` whatever it is.

The address opens the first page: pick what you are making, or continue the last project. Then:

- **Quick edit** (`?quick=1`): change the style, save the photo.
- **Full studio** (`?quick=0`): a rig of up to 8 lights in a 3D set, cameras and shots, real-time and path-traced renders, an EXR of the lighting.
- **Motion Studio:** a storyboard of preset moves, exported as MP4 or WebM.

Everything that is in it, its pictures, the decisions, the plan and the open questions: [Light Studio in Threepipe factory](https://files.threepipe.org/p/game-graph/index.html?game=light-studio).
Work starts there ([how](https://files.threepipe.org/p/game-graph/agents.md)).

## Run

```bash
npm ci                                 # at the repository's root, once
cd apps/photo-studio && npm install
npm run dev                            # with the live cloud: sign-in, drive, catalog
VITE_CLOUD=http://localhost:8787 npm run dev   # with a local one (`npm run dev:cloud` at the root; any username signs in)
npm test                               # unit tests: the project file, presets, glTF files
npm run test:e2e [-- save film]        # in a browser, against the local cloud
npm run typecheck
```

threepipe cloud's Worker serves it, and deploys it with itself: `git push origin master:cloud`, then the approval (services/cloud/README.md). The *Beta* badge
opens threepipe cloud's feedback dialog; the reports are the project `threepipe`'s, with the surface `studio`.

threepipe and the cloud plugin are built from this checkout (`vite.config.js`), not from npm.

## Where things are

| | |
|---|---|
| `src/main.js`, `page.js` | the start; what every part of the page uses |
| `src/inventory.js`, `scripts/objects.mjs` | the objects of the sets are also models in the [shared inventory](https://files.threepipe.org/p/asset-inventory/board.html), and a better version there shows here; `npm run objects` exports them. Look there before making a new one |
| `src/smooth.js` | a photo for a file: the average of pictures a part of a pixel apart, and the cut-out with a clear backdrop |
| `src/app.js` | the studio: the scene, the camera, shots, undo, the panels. `studio` in it is all that `src/cloud` sees |
| `src/video.js` | films of a canvas, encoded or recorded, for all three exports |
| `src/render-dialog.js`, `finder.js`, `model-file.js`, `equipment.js` | the Render dialog, the search, reading a glTF, modifiers and lights to add |
| `src/optics.js`, `profiles.js`, `materials.js`, `crystal.js` | the photo: lights, soft shadows, beams, the sweep, reflections, caustics |
| `src/set.js`, `gear.js`, `rooms.js`, `workshop.js`, `stages.js` | the 3D set with its equipment |
| `src/sources.js`, `locations.js` | motivated lighting: ten objects that give the light (a window, blinds, a lamp, neon), and the set of each |
| `src/recipes.js`, `setup.js` | the built-in lighting rigs; reading a rig or a setup from a file |
| `src/workspace.js`, `mobile.js`, `quick.js`, `goal-picker.js` | the desk, phone and Quick edit layouts of the same controls |
| `src/motion/` | Motion Studio: the film (`sequence.js`), its renderer and editor |
| `src/trace.js`, `src/path-tracer.js` | path tracing: `plugins/path-tracing` with the studio's lights and a few changes to its shader |
| `src/cloud/` | `projects.ts` keeps and saves, `drive.ts` and `draft.ts` store, `session.ts` signs in; the account and catalog dialogs; `connect.ts` ties them to the studio |
| `src/catalog.ts` | reads the asset catalog |

Models, textures and pictures are in a sealed folder on the files host (`src/assets.js`), not in git.

## Projects

One project is one file, `project.json` (`src/cloud/project.ts`): the photo, the shots, the film, and which model. The model is a
sample of the studio, a catalog asset, or the person's own file.

- **On the device:** every change is kept in IndexedDB within seconds, signed in or not. The last project opens again on the next visit.
- **In the drive:** signed in, Save puts the project in `Apps/studio.threepipe.org/Projects/`, and changes after
  that save themselves. Models go to `Models/`, exports to `Renders/`, lighting presets to `Presets/`. Everything is private.
- **Two tabs or devices:** each save has a new `revision`. A save checks the one in the drive first: when someone else saved, nothing
  is overwritten and the person chooses.
- **Another model is another project**, so its shots never replace a saved one's.
- **Checks:** every value of a file is checked when it is read (`setup.js`), whoever wrote it. Names cannot hold HTML. Add a field to
  the reader when you add it to the state, or it is lost on opening (`tests/project.test.ts`).

## Sign in

*Continue with Google* or *GitHub* opens the provider in a small window and the studio stays as it is (`src/cloud/session.ts`). The
window comes back to `signed-in.html`, which hands the key over and closes. Where a browser blocks the window, the page itself goes,
and `signed-in.html` leads back to the project. threepipe cloud asks nothing more of a person here, because that page is in its
`OWN_APPS`; it gives the key to no other page of the site
(services/cloud/README.md). Someone who is signed in to threepipe cloud already is signed in here without a button, and signing out in
one signs out of the other (`follow()`). On another host (a preview, your own port) it shows its page to allow the app.

## Studios and sets

The Studio panel has nine walk-in studios, four studios for the equipment (the subject's size picks one) and ten sets with a light of their own. The reference
sheets they were made from, the first mock-ups and the ideas not built yet are in the catalog, tag
[`light-studio`](https://cloud.threepipe.org/catalog?kind=image&tag=light-studio&tag=concept-art), with a
[design log](https://cloud.threepipe.org/catalog?a=threepipe/light-studio-design-log).

### Walk-in studios

The Daylight Loft, the White Cyclorama, the Black Stage, the Mediterranean Villa, the Automotive Studio, the
Luxury Apartment, the Creative Warehouse, the Rooftop and the
Jewellery Atelier. A walk-in studio (`src/places.js`, a lighting's `place`) is a whole room around the product: in the photo, the set view, films and traced
pictures. `src/studios/` has the renderer and the rooms of the [set kit](https://files.threepipe.org/p/photo-studio-lab/kit/index.html);
their textures and light data are in a sealed folder on the files host. The product is drawn into the room's own picture, before its film.
Lamp 1 is the sun, or the softbox above the product. On the Rooftop its height is the time
of day, and below the horizon it is night. The other lamps light the product and the room, with soft shadows by their
size. The camera of the photo stays in the room, and equipment between it and the product is left out of the picture. A product stands on the plinth at its
real size, a larger one on the floor, and one too large for the room is made smaller.

A room has to be the same as in the kit: with the original film (`AS_MADE`), one sample and the same camera, no pixel differs. The last
five have the simpler renderer (`src/studios/hall.js`), whose film comes after the picture, and one mesh per material in place of up to
4000 pieces: there a pixel can differ by 1 of 255, and a few at edges by more.

## Presets in the catalog

`npm run build && npm run presets` writes the 42 built-in rigs as assets of the catalog's kind `preset`, each with a still;
`-- --publish` uploads and adds them. *More presets* shows in the Lighting panel once the catalog has some.

## Known limits

- `app.js` is still one large function: its panels and gestures share the scene's state. The next cut is that state in an object of its own.
- The path tracer's fixes for coated metal and smooth glass (`path-tracer.js`) belong in `plugins/path-tracing`.
- `mp4-muxer` and `webm-muxer` are superseded by Mediabunny.
