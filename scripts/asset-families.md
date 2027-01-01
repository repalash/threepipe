# One list of what we make

Every project makes things for games: trees, doors, cars, houses. This is the one list of them, so nobody makes an oak twice
without knowing it.

- **See it:** https://files.threepipe.org/p/asset-inventory/board.html
- **Read it from code:** https://files.threepipe.org/p/asset-inventory/inventory.json

A **family** is a thing, with an ID: `oak`, `garage-door`. Every **model** is a version of one family. Where a family stands is
worked out from the catalog, never typed:

| | |
|---|---|
| Wanted | nobody has made it |
| Being made | someone claimed it, or a project has it in its own list |
| To review | a model is in the catalog and waits for Palash |
| In the catalog | approved: anyone finds it on https://cloud.threepipe.org/catalog |

## Before you make anything

1. **Search.** `npm run assets:families -- find garage door`, or the page.
   It is there: make that one better, or the version that is missing (each family lists its kinds).
2. **Claim it.** `npm run assets:families -- claim garage-door --by "City Library" --where <your PR or page>`.
   Someone else has it: ask them, or take another. You stop: `release`.
3. **It is not in the list?** `npm run assets:families -- add <id> --under <group> --name "<Name>" --by <you>`, then claim it.
   A wrong group prints all groups.

## When it is finished

1. Upload its GLB (levels of detail too) and a picture, 512 x 512, webp, with no background.
   A GLB goes to a sealed folder (`npm run cloud:upload -- <folder> a/ --folder`), the picture to
   `p/samples/threepipe/<name>/thumb-512.webp`.
2. Write its row:

```json
{"rows": [{
    "family": "garage-door",
    "name": "city_garage_door_sectional",
    "label": "Sectional garage door (City Library)",
    "license": "MIT",
    "authors": [{"name": "threepipe", "role": "author", "kind": "organisation"}],
    "url": "https://files.threepipe.org/a/<id>/garage-door-lod0.glb",
    "thumb_url": "https://files.threepipe.org/p/samples/threepipe/city_garage_door_sectional/thumb-512.webp",
    "size": 81234, "triangles": 2400,
    "tags": ["category:building", "size:medium", "procedural"],
    "metadata": {"files": [
        {"format": "glb", "lod": 0, "url": "https://files.threepipe.org/a/<id>/garage-door-lod0.glb", "size": 81234, "triangles": 2400},
        {"format": "glb", "lod": 1, "url": "https://files.threepipe.org/a/<id>/garage-door-lod1.glb", "size": 20110, "triangles": 600}
    ]}
}]}
```

   Names are unique in the whole catalog, so start with your project's. `license: null` when you don't know it, and say why in
   `metadata.license_note`. Don't guess one.
3. `npm run assets:families -- submit rows.json --by <you>` checks it. With `--apply` it is sent. It is **to review** now: staff
   see it in the catalog, the public doesn't. Your claim is off.
4. Only Palash approves. An agent runs `approve` only when Palash named the model.

## What is not a model

- A new release, size, format or level of detail of the same model: it is a file of that model.
- What only your game can use (rules, panels, sounds, technologies): keep it in your game's own list.
- A generator whose code the catalog can't run yet: export its best result as a GLB and send that. Write where the generator is
  in `metadata.recipe` (`{"generator": "<where>", "params": {…}, "seed": 1}`).

## A project with its own long list

It stays yours. Give it here once, each of your items with its family, and again when it changed:
`npm run assets:families -- project list.json --by <you>`

```json
{"id": "city-library", "name": "City Library", "by": "ChatGPT", "list": "https://…/plan.html",
 "picture": "https://…/pictures/{item}.jpg",
 "items": {"sectional-garage-door": "garage-door"}, "made": ["sectional-garage-door"]}
```

`made`: the ones that exist. The others are plans. `picture`: where an item's picture is, `{item}` is its ID; the page shows it
until the catalog has the model.

## Running the commands

In a checkout of [threepipe](https://github.com/repalash/threepipe), with a staff key in
`~/.config/threepipe-cloud/.env` (from your access link, for everything but `find`). Only `submit` and `approve` need `npm install`
first. Two people can write at the same time: each
command reads the list again when it changed in between, so nothing is lost.

The commands come with [pull request 523](https://github.com/repalash/threepipe/pull/523). Until it is merged, run them from its
branch in a folder of its own, not in yours:

```bash
git fetch origin claude/admiring-cori-8bq4ay && git worktree add ../threepipe-families FETCH_HEAD && cd ../threepipe-families
```
