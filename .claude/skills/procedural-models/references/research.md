# What research found about matching real objects (2026-12-09)

Four research passes (pro car modelling, parametric car models and fitting, image-to-3D and photo reconstruction,
reference data). Sources are linked; weak sources are marked. Verify a claim before building on it.

## Why the first models looked wrong
- Proportions were read by eye from perspective photos; scale varies across a perspective photo, and two readings
  were wrong (a belt line taken as a wedge, roof and bonnet heights).
- One lofted skin with flat decals for lamps, grille and shut lines: no depth, so it reads as a toy whatever the
  proportions.
- Comparisons used a different camera and light from the photo, so the gap could not be measured.

## Reference setup (how pros do it)
- Most online blueprints are not OEM drawings; those traced from photos carry perspective and lens errors, and their
  views do not line up. Pros use blueprints only to start, then photos on image planes with the right focal length,
  checked against published wheelbase, track and height.
  https://blenderartists.org/t/vehicle-blueprints/640384 ,
  https://80.lv/articles/creating-toyota-starlet-in-maya-substance-3d-painter-unity/
- Camera matching: fSpy (vanishing points, GPL-3) https://github.com/stuffmatic/fSpy ; PnP from 4+ known points
  (6+ to solve the lens too; solve radial distortion), better than vanishing points on curved bodies.
  https://github.com/RT-studios/camera-pnpoint , https://en.wikipedia.org/wiki/Perspective-n-Point
- Estimated precision with a solved camera (not from a source): about 3-6 mm per clicked point on a 4000 px photo
  of a car; larger errors come from lens distortion, ride-height and tyre differences between cars, and depth along
  the view (one photo does not fix it: use several, and the object's symmetry).

## Surfaces and details
- Class-A goal is clean highlights: G2 continuity across patches, checked with zebra stripes and curvature.
  https://help.autodesk.com/cloudhelp/2024/ENU/Alias-Getting-Started/files/theory-builders/GUID-64611955-D2CC-44F2-98F0-D4F1FE931D8B.html ,
  https://cad.onshape.com/help/content/surfacing.htm
- Designers judge proportion, volume and tension; a few lines structure the body, the rest is sculpted volume.
  https://www.cardesignnews.com/designers/derek-jenkins-on-the-art-of-automotive-surfacingnbsp/2707455
- Panel gaps about 3-5 mm (vendor and service-manual sources: indicative).
  https://www.manualslib.com/manual/1973750/Dodge-Zb-2005.html?page=1006
- Windscreens are laminated, about 4.5-5 mm; the black frit band hides the adhesive and fades out in dots.
  https://en.wikipedia.org/wiki/Laminated_glass , https://hackaday.com/2024/01/18/tech-in-plain-sight-windshield-frit
- Lamps: a thick lens with optics on its back, reflectors and housing inside.
  https://blenderartists.org/t/creating-photoreal-vehicle-headlights-taillights/1409130
- Car paint: base, flakes, clearcoat with strong Fresnel; in three.js `clearcoatNormalMap` is separate from the base
  normal map. https://threejs.org/docs/pages/MeshPhysicalMaterial.html.md
- Stance: tyre-to-arch gap, track, rim size, overhangs, cabin position; arches concentric with the wheels.
  https://www.cardesignnews.com/cars/what-is-stance-and-how-do-we-achieve-a-good-one/451467

## Parametric models and fitting
- No open, permissively licensed parametric car body exists to start from. DrivAerNet++ (26 parameters: width,
  length, roof height, greenhouse angle, windscreen and rear-window angle and length, pillar thickness, arch offset,
  bumper and lid curvature, rear type, wheel type) is a validated list of style knobs to copy; its data is
  CC BY-NC 4.0 (code MIT). https://arxiv.org/html/2406.09624v2 , https://github.com/Mohamedelrefaie/DrivAerNet
- Realistic procedural cars in practice come from a well-made base form plus morph parameters, not a loft from
  scratch (an inference from DrivAer's approach and the generators found).
- ShapeNet is non-commercial only (https://www.shapenet.org/terms); nvdiffrast is NVIDIA's own licence
  (https://github.com/NVlabs/nvdiffrast/blob/main/LICENSE.txt).
- Gradient-free fitting (CMA-ES, as Scan2CAD uses) on outline IoU, feature-line distance and keypoints runs on CPU
  with our own renderer. https://arxiv.org/pdf/1811.11187
- Subdivision cages fitted to targets: https://arxiv.org/pdf/2208.01685 ; quad remeshers Instant Meshes and
  QuadriFlow (BSD).
- No source reports mm-level body accuracy from photos: measure our own.

## Image-to-3D
- TRELLIS.2 (connected here as the Hugging Face Space `microsoft-trellis-2`): one image to a GLB with PBR maps, code
  and weights MIT, rendering through nvdiffrast (separate licence, per its README). No metric scale (unit cube); the
  paper reports no shape accuracy against real geometry; hidden sides are invented. The Space removes backgrounds
  with BRIA RMBG-2.0 (CC BY-NC) unless the image already has alpha: send our own RGBA masks.
  https://github.com/microsoft/TRELLIS.2 , https://huggingface.co/spaces/microsoft/TRELLIS.2/blob/main/app.py
- Others: Hunyuan3D-2mv (multi-view; licence excludes the EU, UK, South Korea), SAM 3D Objects, Stable Fast 3D,
  TripoSR (MIT). None gives metric scale or reports vehicle accuracy.
- Use: a scaffold for starting values and unseen surfaces only, placed in metric space by the calibrated photos.
  Fit the model to the photos, not to the AI mesh.

## Reference data (checked in the PDFs, 2026-12-09)
- Rule: use manufacturer sheets; accept a figure only if overhangs + wheelbase add up to the length. Databases and
  Wikipedia infoboxes contradict themselves (carsales' Camry XV80 overhangs do not add up; Wikipedia's Urbino 12
  height matches no Solaris sheet).
- Toyota Camry XV70 (Toyota UK sheet, 2021,
  https://media.toyota.co.uk/wp-content/uploads/sites/5/2021/03/1614162882210222MCamryTechSpec.pdf): 4885 x 1840 x
  1445 mm, wheelbase 2825, overhang 975 front / 1085 rear, track 1590/1615 (17 in) or 1580/1605 (18 in), ground
  clearance 145, 215/55 R17.
- Honda Accord 11th gen (Honda Canada 2023 sheet): 4971 long, 1449 high, wheelbase 2830, track 1600/1600 (17 in) or
  1590/1613 (19 in), 225/50 R17 or 235/40 R19. VW Passat B8 saloon (GTE sheet 2015): 4767 x 1832 x 1456, wheelbase
  2791, track 1549/1520.
- Mercedes-Benz Citaro C2 12 m (facts sheet, https://www.mercedes-benz-bus.com/gb/en/models/citaro/facts-citaro.pdf):
  12135 x 2550 x 3095 mm (2950 over the mirrors; 3120/3130 with air conditioning), wheelbase 5900, overhang 2805 /
  3430, 275/70 R22.5, floor 370, entry 320, door clear width 1250, window sill (parapet) 952 above the ground, inner
  standing height 2313, approach/departure 7 deg. Door positions are in no public source: measure them on calibrated
  photos. MAN Lion's City 12: 12185 long, wheelbase 6005, overhang 2775/3405. Solaris Urbino 12: 12000 long,
  wheelbase 5900, overhang 2700/3400, doors 1230 wide.
- No accurate, freely licensed drawings or 3D models: blueprint sites disclaim accuracy and forbid republishing;
  Sketchfab CC BY models of these vehicles have no stated provenance (some look extracted from games). Use them, if at
  all, only to cross-check, and never put them in the repo or the cloud.
- Photos: Wikimedia Commons model categories (e.g. Category:Toyota_Camry_(XV70), Category:Mercedes-Benz_Citaro_C2_(12_m));
  pick long-lens shots from axle height with both hubs round; manufacturer press galleries are for measuring, not
  republishing.
- Car shapes can be protected by design registrations: keep models generic (a class, fitted across several cars),
  never a trace of one car.
