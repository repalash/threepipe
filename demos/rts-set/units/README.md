# rts-set / units

Battle-simulator units: one stylised segmented body (1.83 m, big head and hands), every body part its own object with
its origin on its joint, gear as separate objects, a segmented warhorse, and the weapons as separate GLBs.

## Spec

| asset | footprint (x × z) | height | silhouette | story props / gear | moving parts (objects, pivot at joint) | budget |
| --- | --- | --- | --- | --- | --- | --- |
| body-base | 0.9 × 0.5 m | 1.83 m | big round head, barrel chest, chunky fists and boots, A-pose | hair, belt, boots; team shirt | head, torso, pelvis, arm-upper/-lower/hand ×2, leg-upper/-lower/foot ×2 (15) | 2,500 |
| villager | 1.0 × 1.2 | 1.84 | team hood with tail and cowl, tunic skirt, pick | pick (weapon) | body (15) + hood, weapon | 2,500 |
| militia | 1.4 × 0.9 | 1.86 | iron skullcap, padded coat, big round shield | sword, round shield, team sash | body + helmet, weapon, shield | 2,500 |
| spearman | 1.2 × 0.8 | 2.78 (spear) | wide-brimmed kettle hat, 2.7 m spear, kite shield | team tabard | body + helmet, weapon, shield | 2,500 |
| archer | 0.9 × 0.7 | 1.84 | team hood, longbow taller than the shoulder, quiver | quiver with arrows and strap, bow | body + hood, quiver, bow | 2,500 |
| crossbowman | 1.2 × 1.3 | 1.97 | sallet with neck tail, team pavise on the back, crossbow | pavise and strap, crossbow | body + helmet, pavise, weapon | 2,500 |
| knight | 1.0 × 1.0 | 2.10 | great helm with team plume, pauldrons, team surcoat, plate limbs | gold cross, sword | body (head = gorget) + helmet, pauldron-l/-r, weapon | 2,500 |
| horse | 0.9 × 2.3 | 2.06 (ears) / 1.6 withers | barrel under a team caparison with gold hem, raised neck and long head | saddle, stirrups, noseband | `horse` (static) + neck, head, tail, leg-upper/-lower ×4 (11) | 2,500 |
| mounted-knight | 1.0 × 2.3 | 4.25 (lance) | knight seated, lance upright | lance with vamplate | horse's + knight's | 5,000 (unit + horse) |
| sword, axe, pick, spear, mace, bow, crossbow, lance | - | 0.84-3.5 m | each its own head shape | - | one object, grip at the origin | 300 |
| round-shield, kite-shield | 0.7, 0.6 wide | - | dished round with boss / kite with stripe | - | one object, grip at the origin | 300 |

## Rig and conventions

- Metres, +Y up, feet on the ground (min y = 0, checked from the GLB bounds), centred in x, facing +Z; the unit's left
  is +X. Parts `<unit>-<part>`; each part's node origin is its joint and its rotation is identity (the mesh is posed in
  the A-pose), so a game turns a part about its own origin. Parent chain by name: pelvis > torso > head > helmet/hood;
  torso > arm-upper > arm-lower > hand > weapon/shield/bow; torso > quiver/pavise; arm-upper > pauldron;
  pelvis > leg-upper > leg-lower > foot. Horse: `horse` > neck > head, `horse` > tail, `horse` > leg-upper-xx > leg-lower-xx.
- Worn gear has the pivot of the part it rides on (helmet = neck joint). A held item's origin is the fist's grip point
  and its node carries its turn (not baked), so its mesh is byte-for-byte the weapon GLB's mesh and a game can swap it.
- `pose-test` (not an asset) turns the militia's parts about their own origins (sword arm up, shield forward, head
  turned, a stride) to show the pivots are on the joints; `mounted-knight` seats the knight the same way (its leg nodes
  carry the turn).
- No static object for a unit: every body part is a moving part, so `deliver` is not used; `finishUnit` (body.mjs) is
  lib.mjs `finish` with a 50° smoothing angle (`keepSharpEdges: false`) so the 10-12-sided limbs read round.

Files: `body.mjs` (shape helpers and the body), `gear.mjs` (weapons, shields, helmets, hood, quiver, pavise,
pauldron), `units.mjs` (one builder per unit), `animals.mjs` (horse), one script per asset, `stats.mjs` (tris, draws,
materials, pivots from a GLB), `sheet.sh` (the GPU sheet).

Materials (≤ 6 each): villager skin cloth team leather timber iron · militia skin cloth team leather steel iron ·
spearman skin cloth team leather timber steel · archer skin cloth team leather timber timber-light · crossbowman skin
cloth team leather timber iron · knight steel team iron leather gold · horse timber-light leather iron team gold ·
mounted knight timber-light leather iron team gold steel. To stay within six, the spear's ferrule and the kite shield's
rim are steel (not iron) and the lance shaft is painted team.

## Rounds

1. Body base alone (`sheet-r1`): reads as a person; nose a pointed wedge, hands small for "big hands", legs thin,
   shoulder balls stuck up out of the torso. → rounder nose, hands 0.125 × 0.15 × 0.145, thicker thighs/shins, bigger
   boots, shoulders lowered and the chest squared.
2. Body + weapons (`sheet-r2`): weapons read; round shield 472 tris (over 300).
3. All six units (`sheet-r3`): helmets, hood and skullcap inside-out (a lathe profile written top-down gives inward
   faces), cowl and skirt hollow (open lathe profiles), skullcap and kettle hat covered the eyes, the knight's eye slit
   floated in front of the helm. → `lathe` helper orients the profile, ring profiles `closed`, helmets raised, slit flush.
4. (`sheet-r4`) fixed; belt-box corners poked through skirts as jagged shards. → pelvis and belt as oval lathes.
5. Horse and mounted knight (`sheet-r5`): coat-coloured shards through the caparison (leg tops outside its ellipse),
   stilt legs, short neck, stirrup leathers through the cloth. → legs inset, caparison widened, longer neck, thicker
   legs and hooves, stirrups outside the cloth; round shield cut to 248 tris.
6. Final (`sheet.png`, all 20 cases incl. pose test): no shards, no floating parts seen; numbers below.

## Results

| asset | tris | draws | materials | budget | moving parts |
| --- | --- | --- | --- | --- | --- |
| body-base | 1,566 | 17 | 5 | 2,500 ✓ | 15 body parts |
| villager | 1,986 | 20 | 6 | ✓ | 15 + hood, weapon |
| militia | 2,236 | 26 | 6 | ✓ | 15 + helmet, weapon, shield |
| spearman | 2,068 | 25 | 6 | ✓ | 15 + helmet, weapon, shield |
| archer | 2,226 | 25 | 6 | ✓ | 15 + hood, quiver, bow |
| crossbowman | 2,150 | 25 | 6 | ✓ | 15 + helmet, pavise, weapon |
| knight | 2,312 | 29 | 5 | ✓ | 15 + helmet, 2 pauldrons, weapon |
| horse | 1,616 | 22 | 5 | ✓ | neck, head, tail, 8 leg parts |
| mounted-knight | 3,992 | 51 | 6 | 5,000 ✓ | horse's 11 + knight's 19 |
| sword / axe / pick / spear / mace | 144 / 116 / 76 / 56 / 164 | 3/3/2/2/2 | ≤ 3 | 300 ✓ | - |
| bow / crossbow / lance | 136 / 182 / 208 | 3 | 3 | ✓ | - |
| round-shield / kite-shield | 248 / 248 | 4 | 4 | ✓ | - |

Weak points: draws are high (17-29 a unit) because every part is its own object with up to three materials; the faces
are box eyes and a nose, no mouth; the padded coats are plain (militia reads mostly white); the crossbow is held in one
hand at the hip; the bowstring (2 cm) vanishes at RTS distance; the horse's legs are straight posts and its head a
tapered block; rigid parts overlap at the knees and elbows when bent far (pose test).
