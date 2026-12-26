# NVIDIA SimReady Assets: GLB copies (later)

The catalog has a row per SimReady asset (`lists/simready.json`, `npm run assets -- simready`). Each row links its root
USD on Hugging Face and uses NVIDIA's render as its cover. The rows are wip ("USD/MDL: no threepipe copy yet"):
threepipe loads no USD composed of payloads with MDL materials. This is the plan to give each row a GLB, so it can be
viewed.

## Per asset

1. **Fetch the package.** This is the folder's `simready_usd/`, as its BOM lists it
   (`.metadata/com.nvidia.simready.packaging.bom.json`): the root USD, `payloads/` and `source_assets/`. Skip the
   `.thumbs/`.
   - Check each file's sha256 against the BOM.
   - The packages are large (the X-ray generator's is 248 MB, by its BOM: large PNG maps and a 26 MB geometry payload). Fetch one batch at a time and drop
     each package once its GLB is staged.
2. **Import in Blender** with its USD importer, the root USD, in a script like `blender-export-glb.py`:
   - payloads composed;
   - the physics payloads off (`payloads/PhysX|MuJoCo|Newton/disabled.usda`), since glTF has no physics;
   - Y up, metres: read `metersPerUnit` and `upAxis` in each root's layer, and scale to them.
3. **Rebuild the MDL materials as PBR.**
   - The packages use OmniPBR, OmniPBRBase and OmniPBR_ClearCoat, with textures named `_alb`, `_nor` and `_orm`
     (occlusion, roughness, metallic, the glTF channel order).
   - Map OmniPBR's inputs to the Principled BSDF. These are the input names as NVIDIA documents OmniPBR; confirm them in
     the package's OmniPBR.mdl, which wasn't read for this plan:
     - `diffuse_texture` and `diffuse_tint` to the base colour;
     - `normalmap_texture` to the normal;
     - `ORM_texture` to occlusion, roughness and metallic;
     - `reflection_roughness_constant` and `metallic_constant` when there is no map;
     - `emissive_color_texture` and `emissive_intensity` to emission;
     - `opacity_texture` to alpha;
     - clear coat to KHR_materials_clearcoat.
   - Take each input's default from OmniPBR.mdl, not from memory.
   - Write down, in the row's `changes`, what has no glTF counterpart (detail maps, UV projections, flip-tangent options).
4. **Export a GLB.**
   - Blender's glTF exporter, WebP textures at most 2k (as the other catalog copies), meshopt or quantized geometry.
   - Write a report of what didn't survive, as `blender-export-glb.py` does.
5. **Check it against NVIDIA's thumbnail.**
   - Render it with `npm run assets -- render`, from NVIDIA's view: their `.thumbs/256x256/<root>.usd.png` is a
     top-down three-quarter view on dark grey.
   - Compare the still with the cover: the silhouette by an IoU of the alpha masks, the colour by a mean ΔE. List what
     is over a threshold for a look, and don't fix it by hand.
6. **Stage it as an a/ folder**, with its NOTICE (CC BY 4.0, credit NVIDIA, a link to the package).
   - The row gets the GLB as its default file. The root USD stays a file (format usd).
   - `metadata.wip` goes, and `changes` says what the conversion did.

## In batches

- A category or a few hundred assets per batch. A batch is fetched, converted, checked, staged, uploaded
  (`npm run assets -- upload --folders-only`) and rendered, then the row is rebuilt from the list with the GLB, then
  inserted.
- `lists/simready.json` keeps its rows: the converter adds the GLB to an asset once its folder is staged, the way the
  exports' `exports.json` works (`stage-exports`).
- Disk: one batch's packages at a time. They can be tens of GB for a few hundred assets.

## Open

- Where the conversion runs: Blender on a machine with room, or the GPU VM.
- Whether to bake the physics colliders into `extras` (as the props' colliders are) for apps that want them.
- The variants, where a package has several root USDs: none of the 3,285 has more than one today.
