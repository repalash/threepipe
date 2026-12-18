# rts-set: brief for each set's agent

You build one set of assets for a medieval RTS / battle-simulator game in the threepipe modelling stack. Six agents
work at once, one set each; the set lists are in the agent prompts. Quality over quantity: the last round of kits
was judged "slop, no standout" because it had no visual bar and was graded by tests. This round is graded by eye
against `refs.png`.

## Read first

1. `demos/rts-set/ART.md` - the bar, palette, budgets, conventions. Binding.
2. The reference sheet https://files.threepipe.org/p/asset-factory/rts-set/v1/sheets/refs-kaykit.png - download and open it. Professional CC0 RTS buildings at 1-6k triangles: that is
   the level to reach or beat, in our own original design.
3. `skills/threepipe-modelling/SKILL.md` and `references/cookbook.md`, `references/commands.md` - the command API.
   `npm run -s modelling -- help <op>` for one command. Materials: `lib.mjs` `paint` (library materials by palette
   name; equal looks share). `part {list: true}` lists the standard parts and kits (boards, posts, rails, hinges,
   handles, ...): use them where they fit.
4. `demos/rts-set/lib.mjs`, `run.sh`, `sheet/README.md`.

## Rules

- Your files go in `demos/rts-set/<your-set>/` only: one build script per asset (`<asset>.mjs`), your own helper
  module if you want one, and `README.md` (spec table first, results last). Do not edit `lib.mjs`, `ART.md`,
  `run.sh`, `sheet/`, anything under `plugins/`, or another set's folder. If the tools need a change, write it in
  your report with a minimal repro.
- Do not rebuild the CLI (`npm run build:modelling-cli`) - it is built and shared. Do not git commit, push or stash.
- Build each asset: `bash demos/rts-set/run.sh <set> <asset>` (from `/home/user/tpme`). GLBs land in
  `tmp/rts-set/<set>/`.
- Spec before geometry: in your README, a table of every asset you will build with its footprint, height, the parts
  that make its silhouette, its story props, its moving parts and its budget. Then build.

## Look at your work on the GPU (required)

The sheet renders on the GPU host through the `ij` CLI (already set up; never print `~/.config/ij/token`).
Your host folder is `~/ij-work/rts-<your-set>` and your port is given in your prompt.

    cd /home/user/tpme/tmp/rts-set/<set>
    # cases.json: [{"name": "house", "file": "house.glb", "note": "..."}] for the GLBs to show
    tar czf /tmp/<set>.tgz cases.json *.glb -C /home/user/tpme/demos/rts-set/sheet sheet.html render.mjs
    ij put '~/ij-work/rts-<set>.tgz' < /tmp/<set>.tgz
    ij -t 400 'mkdir -p ~/ij-work/rts-<set> && cd ~/ij-work/rts-<set> && tar xzf ../rts-<set>.tgz && ln -sfn ~/ij-work/tp-master/node_modules/three three && node render.mjs . ./sheet.png <port> cell=360'
    ij get '~/ij-work/rts-<set>/sheet.png' > sheet.png

(Use your own scratch path instead of `/tmp/<set>.tgz` if you prefer; `ij -t` sets the wait; if a run is moved to a
background job, `ij job <id>` reads it.) Then Read `sheet.png` (crop it with PIL to look closer). For every asset,
judge it against refs.png and the ART.md bar: silhouette from the RTS camera, chunkiness, plinth, story props, team
colour, no floating or intersecting-wrong parts, no z-fighting, no paper-thin parts. Fix and render again. At least
two rounds per asset; write in your README what each round changed.

## Report (your final message)

- A table: asset, triangles, draws, materials, budget met?, moving parts.
- The paths of your final sheet PNG(s) and GLBs.
- Honest weaknesses per asset (what still looks wrong), not a sales pitch. If something is below the bar, say so.
- Tool problems you hit, each with a minimal repro, and what you did instead.
