# Extra deliverable: a JSON file next to your markdown

Besides your `<name>.md`, write `<name>.json` (same folder, same base name) with exactly this shape, so it can be
merged into the inventory without retyping. Only valid JSON, UTF-8.

```json
{
  "groups": {
    "<group or asset id from your tree file>": {
      "method": ["generator", "graph"],
      "how": "one line: why this method, the hard parts",
      "refs": ["ez-tree", "runions-2007"]
    }
  },
  "references": [
    {"id": "ez-tree", "name": "EZ-Tree", "kind": "library", "licence": "MIT", "url": "https://github.com/...",
     "use": "port", "runtime": "JS (three.js)", "status": "v1.2, 2026-05", "covers": "parametric trees with leaves"}
  ],
  "scenes": [
    {"id": "forest", "name": "Forest", "method": ["layout", "simulation"], "how": "...",
     "uses": ["oak", "pine", "fern"], "refs": ["makowski-2019"], "variants": ["temperate", "boreal", "rainforest"]}
  ],
  "eras": [
    {"id": "gothic", "name": "Gothic", "region": "Western Europe", "period": "c. 1140–1500",
     "about": "one or two lines on what makes the style recognisable", "refs": ["fletcher-history"]}
  ]
}
```

Rules:
- `method` ids only from BRIEF.md: generator, graph, kit, layout, simulation, shader, one-off, rigged, source.
- `groups` keys must be ids that appear in your tree file (groups or assets); set it on the group when it holds
  for its children, on an asset only when it differs from its group.
- Reference `id`: lowercase-dashed, short and stable (library name, or first-author-year for papers). `kind`:
  library, paper, spec, book, dataset, tool, asset-pack. `use`: port, wrap, reference, avoid. Every ref you
  list in groups/scenes/eras must be in `references`, and every reference must be used somewhere.
- `scenes[].uses` lists ids from your tree file only. Scene ids must not exist in the tree.
- `eras` only if your area has them (buildings, characters, weapons); `[]` otherwise.
