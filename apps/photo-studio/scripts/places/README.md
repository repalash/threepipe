# The walk-in studios, with their light baked in

Work in progress. The ten studios of https://files.threepipe.org/p/photo-studio-lab/kit/ draw their light with shaders of their own. Here each
surface is drawn once by its own shader, into a picture (large, flat ones) or into a colour per vertex (fine ones). What comes out is one
GLB per studio that looks right with an unlit material, about 4 MB for the Daylight Loft.

1. `bake.cjs <studio>/final/ <folder>`: opens the studio's page (`?capture=1`, `window.loft`), reads its meshes, unwraps the large ones
   (`watlas`, installed beside the script) and draws every material in its place. Linear light, as floats.
2. `pack.mjs <folder> <out.glb>`: the picture as webp, divided by `peak` (4) and as sRGB; colours per vertex as the square root of the same.
3. `see.cjs <glb> <cameras.json> <out> <views>`: pictures from the studio's own cameras, to compare.

Left out: what Light Studio has itself (camera, tripod, cable, product). Open: leaves before the windows (they are cut out by a texture), the sky,
a seam at the floor's edge, and the paths in these scripts, which are still those of the machine they were written on.
