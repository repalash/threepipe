# Character Studio: the project

A studio in the browser to make people for pictures, film and games, for anyone, and for agents. It is launched as Light Studio was (`apps/photo-studio`, studio.threepipe.org): an app of its own, a beta on its own subdomain, with the sign-in, projects, catalog and feedback of threepipe cloud.

What was built until now is in [rendering-and-face-model.md](rendering-and-face-model.md) and [speed.md](speed.md). Face Maker (`examples/face-maker`) is the prototype.

## What others do

Seen on 2026-12-30, from their videos, sites and repositories.

| | What is good | What it is not |
| --- | --- | --- |
| [Humanoit](https://github.com/azakhary/humanoit), MIT code | Everything in one tab: sculpting with markers, combing and tinting strands, clothes from 2D patterns, measures of the body, eyes that follow the pointer, GLB export, an assistant can drive it (MCP) | The character data is Epic's and does not come with the code. Many small controls at once |
| Mega Character Studio, not released | The best editing: a small head to pick a part from, the part glows on the face, one pad for two directions (wider, fuller), hold Tab to compare, thumbnails for eyes, views for face, bust, body and profile | Closed. One character is shown |
| [Claudia](https://claudia.actor), AGPL | The best first look: a designed haircut, freckles, a ribbed top, a light background. She performs with sound, and the hair moves | One fixed character, no editor. AGPL: ideas only, no code of it |
| [AnyHair](https://github.com/baitouwuya/any-hair), Apache 2.0 | A mesh of hair becomes strands: braids, buns, a fringe, beards. Runs in the browser (WebAssembly, 4.5 MB), makes hair cards for games too | See the test below |
| FritsKarl's studio (a picture, not released), on GNM too | The reference and the live person side by side, a wipe between them, buttons for eight angles. Hair in locks that can be picked and styled alone, a parting that is placed with a click | Many steps in a long row of tabs |
| Overclock human (announced as open source) | A skeleton with muscles that move the skin | Not out yet |
| AllSports (a video; its repository was not found) | About 1,900 motions, picked from a wall of pictures. An agent builds one, another checks it | Licence not known |
| [Human in Motion](https://human-in-motion.ai), all rights reserved | A person that walks and runs by its muscles, on GNM Body and GNM Head as in our plan. Its maker lists every source with its licence | One figure, no editor. The code, the body and the clothes may not be taken: only the sources that it names |

For motion, by their README: [Kimodo](https://github.com/nv-tlabs/kimodo) (NVIDIA, code Apache 2.0) makes motions from words, [Handcraft](https://github.com/kevintngo/handcraft) (MIT) has 64 for hands. GameRig is GPL: it can be used beside ours, not in it.

Ours: any number of people from numbers, the whole person in one JSON, all code and data open (Apache 2.0 and MIT), and one engine with Light Studio.

Where we are behind, from our own videos: the first look. Dark background, tired faces, hair like a wig, no makeup, a shirt that ends in a cut edge. This matters more for a launch than any new function.

## The body

[GNM Body](https://github.com/google/GNM/blob/main/gnm/shape/README_BODY.md) (preview, 2026-12-21, Apache 2.0): 37,105 points, 64 joints, hands, 352 numbers for a person. Measured against the head that ours is made from (GNM Head 4.0, the same file):

- eyes, teeth, gums and tongue are the same points in the same order; of the skin 9,349 of 12,466 points are in the same place, and 16,304 of 17,662 quads are the same
- the 383 expressions are the same, to 3e-7 mm
- only the neck has another mesh, from 1.37 to 1.53 m of 1.71 m

Human in Motion replaced the hands and feet of GNM Body with those of MakeHuman (CC0), and its ears with those of ICT-FaceKit (MIT). To look at before step 4: whether ours need that too.

Data for later, with the licences that its maker names (to check at each source before use): walking averages by Van Criekinge et al. 2023 (CC0), running averages by Carter et al. 2024 and Fukuchi et al. 2017 (CC BY 4.0), muscle strength from OpenSim Gait2392 (CC BY 3.0), bones and muscles from BodyParts3D (CC BY 4.0). Écorché and Z-Anatomy are CC BY-SA 4.0: what is made from them has to be shared under the same licence, so not in our packages.

So the detailed face, its expressions and its skin can stay as they are, and the body begins at the neck. It has no correction for bent joints yet. [Picture](https://files.threepipe.org/b/threepipe/pr-468/gnm-body.jpg): in orange, what is our head.

## Hair from a mesh (tested)

AnyHair's solver ran in Chromium on one of its samples, with a page of our own: 37,533 triangles in, 20,000 strands with their fringe, bun and braid out, in 29 s on a small machine without a GPU. Its points and counts go into `HairPlugin.CreateHair` as they are, and `HairPlugin` drew them on a person of Face Maker. The roots lie on the skull that the solver finds (half of them within 1.07 of its radius).

- That sample does not fit a real head: it is a cartoon's hair, 40 cm wide, with roots only at the crown. Realistic meshes are needed, and a step that brings the roots onto our scalp. The solver takes a head to keep clear of: ours was not given to it yet.
- It needs threads, so a page with cross-origin isolation (two headers). A haircut can also be made once, ahead of time, and loaded as strands.
- Its samples were made with a generator (Tripo), and nothing says under which terms. For tests only: the haircuts we ship need meshes of our own.

### Hair in sheets, as games have it (works)

AnyHair is for sculpted hair, as thick as hair is. Of 6 haircuts made of thin sheets it did 2 or 3, with holes. For those there is `plugins/character-creator/scripts/haircuts/haircut.py`: the texture of such a sheet runs along the hair, so each strand follows a line of the same u from triangle to triangle, over cuts in the texture too. It brings the roots to the scalp of our head, and knows the triangle that each strand grows on. 11,000 to 45,000 strands.

- Source: 21 haircuts of the MakeHuman community: https://files.threepipe.org/a/bfdd87ba8976c67b/. **Not all of them are CC0**, as this file said before. The page of their pack says CC0 for each, but the header of some meshes says something else:
  - Both say CC0, or the mesh says nothing: the five bobs `toigo_*` (by MRT), and `afro01`, `bob01`, `bob02`, `ponytail01`, `short01`, `short03` (MakeHuman's own). These we can ship.
  - The mesh says CC BY: `o4saken_long01` (04saken), `elvs_reverse_french_braid_bun` (Elvaerwyn). We can ship them with the name of the author.
  - The mesh says AGPL3, author unknown: `cortu_short_messy_hair`, `cortu_straight_bangs`, `culturalibre_hair_01`, `_02`, `_05`, `_06`, `elvs_french_braid_variation`, `sonntag78_blond_with_headband`. **Do not ship** them, or strands made from them, until their authors say that CC0 is right.
- On a person the haircut goes to the skull as a whole, by a smooth field. When each strand turns with its own triangle, a fringe falls apart. Then nothing of it stays inside of the face, and short hair of the same colour is under it.
- Seen on an M4 Pro at full quality: [four people](https://files.threepipe.org/b/threepipe/pr-468/new-haircuts.jpg). Good: `culturalibre_hair_05`, `toigo_inverted_bob`, `o4saken_long01`, `cortu_straight_bangs`. The bobs with a fringe have a step at the crown, where the fringe is a sheet of its own. Not usable: the afro (better grown than cut), `bob02`, and those with bare places.
- `hair.cut` in the recipe: a name or a URL (`src/face/haircut.ts`). A `.cut` has 16 bits for each number: about 4 MB for 45,000 strands.

A light wall and more light from the side did as much for the first look as the hair.

So haircuts come from meshes and not from more sliders. The sliders stay for length, colour, curl and grey.

## How it is built

| Part | Where |
| --- | --- |
| The app: only its layout and its tools | `apps/character-studio`, new |
| Sign-in, projects, drafts, catalog, feedback | `apps/photo-studio/src/cloud`, 1,966 lines. What does not know about photos moves to a folder that both apps use |
| Serving it | `services/cloud/src/studio.ts` knows one host. It gets a list: host, folder of the build, `OWN_APPS` |
| Making a person | `@threepipe/plugin-character-creator`: `Face`, later with a body |
| Drawing and moving one | `@threepipe/plugin-human`, `@threepipe/plugin-character` |

One recipe (JSON) is the truth. Sliders, the pointer on the face, presets, undo, projects and agents all change the recipe and nothing else. A kit (a haircut, eyes, makeup, an outfit) is a part of a recipe, saved in the catalog as the kind `preset` with `{app: 'character-studio', type}`, which exists for Light Studio.

## How it is used

- **Start from a person, not from sliders:** a wall of designed people.
- **Touch what you want to change:** the part under the pointer glows. Drag it, or open its pad. Tools of a part show only with that part.
- **Nine near you:** variations of the person around the current one; click the one that is closer. For all who do not know what a nasal bridge is.
- **Beside a reference:** a picture next to the person or under a wipe, from the same angle.
- **Hold to compare**, undo for everything, views for face, bust, body and profile.
- **In words:** an agent changes the recipe, and what it changed is marked and can be undone alone.
- **On to Light Studio** with one button, for the photo and the film.

## Steps

Each step ends with something that can be opened with a link, and shown in a post.

| | Step | Done when |
| --- | --- | --- |
| 0 | **A clean base.** The review comments of #468 fixed (done, 2026-12-30), the look and speed checked on a real GPU | No open comment, #468 can be merged |
| 1 | **The studio.** App, layout, parts, compare, undo, projects on the device and in the drive | A person made there is there again on another computer |
| 2 | **The first look.** Eight designed people, haircuts made from meshes, with a fringe and a parting, makeup, a few tops, backdrops and lights | Beside the three above, people do not pick ours last |
| | **Launch of the beta:** character.threepipe.org, homepage, docs | |
| 3 | **Your face.** From photos, in the browser | See below |
| 4 | **The body.** GNM Body under the head, neck without a seam, skin, poses | One recipe from head to toe, also in a GLB |
| 5 | **Life.** Idle, performances with sound, a webcam that drives the face, hair that moves | A take of ten seconds plays and can be exported |
| 6 | **Kits, games and agents.** Kits in the catalog, clothes, levels of detail and hair cards, names of bones that engines know, MCP | An agent makes a person from a sentence, and it runs in a game |

Always: speed on small computers and phones (speed.md).

### Your face

MediaPipe finds the points of a face in a photo, in the browser. Google's [XR Blocks](https://github.com/google/xrblocks) (Apache 2.0) has the code that fits GNM to them (`samples/avatar_lab/gnm/FaceFit.js`). The numbers of a GNM head are what our recipe has.

- The photo stays on the device. Nothing is sent.
- For the person's own face, or that of someone who agreed. The page asks for that.
- A likeness is private until its owner shares it.

## Not decided

- The layout. Pictures from an image generator are looked at first; Light Studio's layout is the start.
- The name. Several other projects are called Character Studio. It is in one file, as in Light Studio.
- What happens to Face Maker after the launch: a small example, or a link to the studio.
