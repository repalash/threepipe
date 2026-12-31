# Character Studio: the queue

What is worked on, one thing at a time, from the top. The project is in [character-studio.md](character-studio.md). Last change: 2026-12-31.

## Why it looked worse than the others

Every person of Face Maker is one man: his surface, his skin, bent by random numbers. More sliders do not change that. The projects that look good (Claudia, its three.js version, FritsKarl's studio) all do the same:

1. They start from pictures of a designed, invented person, from several sides.
2. They fit the head to them.
3. The skin comes from the pictures, without their light.
4. They measure how close it is after each change, and look at both side by side.

## Rules

- One hero at the full level first, then a cast. Not twenty people at half of it.
- **Done** means: a picture from a real GPU beside its target, looked at, with its numbers. Someone who does not know which is which (another agent, without our words) says what looks wrong.
- A step that does not get closer is taken back, and it is written here why.
- People are invented. A likeness of a real person only of someone who agreed.
- Code and data have to be open for everyone: Apache, MIT, CC0, CC BY. Claudia is AGPL: ideas, no code.

## The target

Mockups of the studio (made with an image generator, 2026-12-31), kept outside of the repository. Their product:

| | |
| --- | --- |
| **Cast** | Blend three faces on a triangle, age on a ruler, remix |
| **Sculpt** | Drag a measure on the body, front and side; surface, muscles, bones |
| **Style** | Iris close up; three haircuts side by side; fabric on the jacket; jewellery that follows the ear, made in iJewel3D |
| **Direct** | Expressions, poses, a shot |

A dark blue-green room, one light green for what is active, few and large controls, the person as large as possible. The person of the mockups is **Nia**: a platinum crop of short coils, a high black collar, an ear cuff.

## Queue

| | Step | Done when | State |
| --- | --- | --- | --- |
| 1 | **Shape of Nia.** GNM Prediction (Google, Apache 2.0) gives the numbers of our head for a picture | Outlines and landmarks lie on the pictures, front and three quarter | done: one shape for five pictures, 1.3 to 2.8 px off |
| 1b | **A clean base.** The mesh of `Face` is the surface of one man of 58, at every age: his eye bags, folds, nose and mouth corners are on everyone, 1 to 2 mm and up to 5.6 mm. The base becomes GNM's own surface, smooth and subdivided; lids and mouth from GNM's own expressions; the man's detail only as age | Grey and without skin, our head and the fitted one look the same, less than 0.3 mm apart; the eyes close; lashes, brows and hair sit; older people still have lines | our head is the fitted one within 0.05 mm (median, lids not counted); eyes close, young and old. Left: a blind look, a real GPU |
| 2 | **A scale to measure with.** The same camera and light as the picture, both beside each other, distance of landmarks, a blind look | One command makes the page | done: `camera.py`, `over.py`, a blind look |
| 3 | **Her skin** from the pictures: without their light, filled where nothing is seen, with pores from our maps | Beside the picture at arm's length | done for now: beside the picture, `delight.py` |
| 4 | **Her hair:** short coils, platinum, dark at the roots; brows, lashes | ringlets, brows, lashes done; softer hair left |
| 5 | **What she wears:** the collar, the ear cuff; the light of the mockup | The opening picture of the mockup, live | collar, cuff, light done |
| 6 | **The studio:** `apps/character-studio` in the design of the mockups, with Nia. Cast, Sculpt, Style, Direct | It opens on a phone and on a computer, one can change her and save | the app stands and works; see the log for what is next |
| 7 | **A cast** of six to eight, each from its own sheet of pictures | Blending any three gives a person as good | |
| 8 | **Haircuts** as kits (`scripts/haircuts`, AnyHair) | No bare places, no steps | started |
| 9 | **The body:** GNM Body, neck, clothes | | |
| 10 | **Motion, muscles, the shot** | | |

## Decisions of the product

What is done until someone says otherwise:

- The design of the mockups, not that of Light Studio.
- Nia is the hero of the launch.
- The launch waits for step 6. Face Maker stays as it is until then.

## Log

- 2026-12-31: how the others work, read in their notes. Google's fitter runs on a computer without a GPU.
- 2026-12-31: Nia from the front: the landmarks are 0.9 px off on a head 700 px wide. Alone, the front and the three quarter picture give shapes 5.5 mm apart (median): one picture does not say how deep a face is. All five views together are the next try.
- 2026-12-31: our model kept 100 of GNM's 170 numbers for a head. Nia is far from what GNM's sampler makes, and 1.3 mm of her were lost. The model has all 170 now (`allmodes.py`). Why all our random people looked alike: they came from that narrow sampler, and all wear the skin of one man.
- 2026-12-31: her skin from the front picture fits our texture as it is, since both have the UVs of GNM. A model of the light by spherical harmonics burned the face; evening out what is large and soft works.
- Beside the target, still wrong, in this order: lips too thin, brows too heavy (the surface of the man, 0.7 mm, is still on everyone; and lips may be in the expression of the fit), eye whites too pink, skin too dark in our light.
- 2026-12-31: the reason for the last point, seen in grey: our mesh made of Nia's numbers has the wrinkles and the lumps of the man, the fitted head is smooth. Her full lips are in the expression of the fit (4 mm), not in her identity: a fit needs both. Putting the difference on top (`Face.surface`) brings the cheeks and lips within 0.4 to 0.8 mm, but the corners of the mouth tear, as the man's are folded. So the base has to change (1b), not each person.
- 2026-12-31: the clean base is in. The creases that were left came from the fit: Google's weights let the numbers go to 12 sigma. With a likely head and a calm face (`LIKELY=.02,1`): at most 5.9 sigma, no creases, 1.9 px off.
- 2026-12-31: her skin has less of the light of the picture now (large and middle changes of tone evened out, shine of the lips off), and is 1.5 times lighter: measured on forehead, cheek and chin beside the target.
- 2026-12-31: hair in ringlets (`hair.coils`): the strands of a lock share one spring. Before, each strand curled alone: foam. On the way: a hash gave cells on opposite sides of the head the same number, so some hairs leaned across it.
- 2026-12-31, a blind look by someone who saw only the two pictures: likeness 4 of 10, realism 3 of 10. Eyes that stare, no lashes, **head and ears 15 to 20 % too wide**, speckled hair, blotchy skin, a pale slit between the lips, painted brows, no collar.
- 2026-12-31: the width came from the lens. Google's fitter assumes a camera 40 cm away; the pictures are from a portrait lens. With one three times longer: 1.1 to 1.8 px in place of 1.9 to 4.3, and 1.0 sigma in place of 2.3. This is most of the likeness.
- 2026-12-31: skin of one tone, with only pores, moles, brows and lips of the picture; the lashes of the picture are taken out, the inside of the lips filled. `eyes.white` and `eyes.shine`.
- 2026-12-31, the second blind look, the same questions: likeness 4.5 (4 before), realism 4 (3 before). The width is gone from its list. What to do, in its order:
  1. Eyes: the lids are still those of the man of the mesh. Take the lids of the fit (GNM's own, laid on our eyeball), with her crease and the lifted outer corner.
  2. Lashes: broken specks at this size. Fewer and thicker ones that curve, in clumps, with a dark line at the lid.
  3. Hair: ringlets two to three times larger and softer, dense at the hairline, no rings on the forehead, warmer; dark roots.
  4. Brows: grown on the shape of the brow in the picture, single hairs, higher at the inner end; the painted ones out of the skin.
  5. Lips: the upper one fuller (a quarter), the bow, creases and a wet highlight; the grey film comes from the shine in the picture.
  6. Skin more golden, freckles stronger; light with darker sides of the jaw; a small, crisp light in the eyes.
  7. Collar and ear cuff (the collar can grow from the rings of the shirt).
- 2026-12-31: lids of the fit on our eyeball, closed with GNM's wink (1 done). Lashes by rules, a painted line of lashes and the wet corner: on GNM's head the eye ends 4 mm too early at the nose, the rest is skin (2 done, to improve). Brows on a mask from the picture (4 done). A high collar and leather (7, without the cuff).
- 2026-12-31: **how to take test pictures:** 20 frames or more. With 6, hair, lashes and brows are dotted, and the third blind look (4 and 3) judged that. At 20: likeness 5, realism 4.
- 2026-12-31: the scale to measure with (2 of the queue): `camera.py` gives the camera of the picture, `over.py` lays our render over it. From there jaw, nose, mouth and brows of Nia lie on those of the picture. Before, the page had turned her by 7 degrees.
- 2026-12-31, the fifth blind look: likeness 5, realism 3. The marks move by one without a reason, so also ask which of two renders is closer to the picture, without saying which is new.
- 2026-12-31: with the fit this exact, the eyes and lips of the picture stay as they are in it (`KEEP=1` of `delight.py`): crease, line of lashes, wet corner, creases of the lips. An ear cuff (`jewelry.cuff`). Which is closer, asked blind: the new one, clearly, by the eyes.
- 2026-12-31: **the studio app** (6): `apps/character-studio`, in the design of the mockups: a home of the character, Cast (blend three faces, age, remix), Sculpt (areas, a dial), Style (iris, hair, skin, top, ear cuff, brows), Direct (four looks of light, views, expressions, pictures), undo, versions, export as PNG, GLB and file. Each control was used by a script and works.
- 2026-12-31: the studio has portraits of its cast of six and pictures on the cards, three haircuts beside each other, sign-in with threepipe, My characters in the drive, feedback from the Beta badge, a layout for phones, and an end-to-end test (`npm run test:e2e` in the app: 19 checks, GLB export and a page without storage among them). The cloud Worker is ready to serve it at character.threepipe.org: its own suite passes with it (0 failures). It goes live when the user deploys the cloud and adds the domain.
- Next for the studio: look and speed on a real GPU; sign-in tried by a person on the real domain; the homepage link once it is live; faster first load (it loads about as much as Face Maker); blending with pictures as skins.
- Next for Nia, from the sixth blind look: less of the dark under her eyes and the golden streaks at the inner corners, single hairs in the tails of the brows and calmer inner ends, ringlets that one can tell apart, folds in the ears.
- Waiting for: pictures of Nia in flat light from all sides (the prompt is written; the chat of the studio has to be open in the shared tab), and a tab on files.threepipe.org for a GPU.
