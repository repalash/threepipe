# Web-3D (three.js / glTF) and jewelry/product-visualization asset factories

Scope: the delivery side and domain side of an AI-driven 3D asset factory, for threepipe (three.js framework) and iJewel / iJewel3D (jewelry 3D). Research date: 2026-12-17. "Observed" = checked directly by this researcher on 2026-12-17 (npm registry, raw GitHub files, live Gradio API), not taken from a search summary.

## 1. Web delivery pipeline: glTF/GLB processing, validation, USDZ, thumbnails, gem material extensions

### Takeaway
The open glTF toolchain covers a factory's whole "make it web-ready and prove it" stage: glTF-Validator gives a machine-readable JSON pass/fail, glTF-Transform and gltfpack do compression (Draco / meshopt / KTX2-Basis / WebP), and three.js can export USDZ for iOS. Khronos ratified KHR_materials_dispersion, and three.js's GLTFLoader reads every gem-relevant material extension (transmission, volume, ior, dispersion, specular, iridescence). Render-fidelity comparison is available as a website but has no turnkey headless mode, so automated thumbnails and turntables need a custom headless-browser stage.

### Cited Findings
**Validation**
- Khronos glTF-Validator checks against the glTF 2.0 spec and "writes a validation report (in JSON-format) with all found issues and asset stats". It checks JSON/GLB structure, the JSON schemas, binary buffers (including `accessor.min/max`), images and extensions. The CLI writes `<asset>.report.json`, takes a directory recursively, and `-o` prints JSON to stdout. Ships as npm `gltf-validator` — [glTF-Validator README](https://github.com/KhronosGroup/glTF-Validator) (observed 2026-12-17).
- The latest npm `gltf-validator` is still a prerelease, `2.0.0-dev.3.10` — [npm registry](https://registry.npmjs.org/gltf-validator/latest) (observed 2026-12-17).

**Optimization and compression**
- glTF-Transform CLI `@gltf-transform/cli` is at v4.5.1 — [npm registry](https://registry.npmjs.org/@gltf-transform/cli/latest) (observed 2026-12-17). The v4.4 changelog added more KTX2 formats in ImageUtils and extensions such as KHR_mesh_primitive_restart. The v4.5 changelog fixed `palette()` keeping UVs — [CHANGELOG](https://github.com/donmccurdy/glTF-Transform/blob/main/CHANGELOG.md).
- glTF-Transform has one-shot `gltf-transform optimize in.glb out.glb --texture-compress webp`, plus composable steps: `draco` (edgebreaker), `meshopt --level medium` (geometry, morph targets, animation), `resize`, `webp`, and KTX2/Basis `uastc` (e.g. `--level 4 --rdo --zstd 18`) and `etc1s` — [glTF-Transform CLI README](https://github.com/donmccurdy/glTF-Transform/tree/main/packages/cli) (observed 2026-12-17).
- glTF-Transform ships a `KHRMaterialsDispersion` extension class, so gem materials survive a scripted pipeline — [gltf-transform.dev](https://gltf-transform.dev/modules/extensions/classes/KHRMaterialsDispersion).
- gltfpack (meshoptimizer; npm `gltfpack` 1.3.0 observed 2026-12-17) does vertex-cache optimization, quantization (`KHR_mesh_quantization`, three.js r111+), mesh merging, animation resampling and node pruning. Its flags include:
  - `-c` / `-cc`: `EXT_meshopt_compression` (three.js r122+ via `GLTFLoader.setMeshoptDecoder`)
  - `-cz`: the newer Khronos `KHR_meshopt_compression` at a higher compression level
  - `-tc`: KTX2/BasisU (`KHR_texture_basisu`)
  - `-tw`: WebP
  - `-si R`: simplify to a triangle ratio
  - The README says native binaries beat npm for large files and texture compression.
  - Source: [gltfpack README](https://github.com/zeux/meshoptimizer/blob/master/gltf/README.md).
- Caveat for jewelry: gltfpack by default "substantially changes" data: it merges non-animated meshes and quantizes positions. `-vpf` keeps float positions — [gltfpack README](https://github.com/zeux/meshoptimizer/blob/master/gltf/README.md).

**Loader support (three.js)**
- three.js latest on npm is 0.187.0 (r187) — [npm registry](https://registry.npmjs.org/three/latest) (observed 2026-12-17).
- three.js `GLTFLoader` (dev branch) recognizes these extensions — [three.js GLTFLoader.js](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/loaders/GLTFLoader.js) (observed 2026-12-17):
  - KHR_materials_: anisotropy, clearcoat, diffuse_roughness, dispersion, emissive_strength, ior, iridescence, sheen, specular, transmission, unlit, variants, volume
  - EXT_materials_bump, EXT_materials_diffuse_roughness, EXT_mesh_gpu_instancing, EXT_meshopt_compression, EXT_texture_avif, EXT_texture_webp
  - KHR_mesh_quantization, KHR_texture_basisu, KHR_texture_transform

**Gem material extensions**
- KHR_materials_dispersion is "Complete, Ratified by the Khronos Group". It adds one `dispersion` parameter and builds on KHR_materials_volume (which builds on transmission). It must not be combined with pbrSpecularGlossiness or unlit. Ben Houston (Threekit) is listed as a contributor — [Khronos spec README](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_dispersion/). Babylon.js loader typings still label its own support "experimental" (loader status, not spec status) — [Babylon loaders d.ts](https://unpkg.com/@babylonjs/loaders@8.1.1/glTF/2.0/Extensions/KHR_materials_dispersion.d.ts).
- Khronos keeps a 3D Commerce `DispersionTest` sample model for checking renderer agreement — [glTF-Assets DispersionTest](https://github.khronos.org/glTF-Assets/model/DispersionTest).

**USDZ**
- three.js `USDZExporter.parseAsync(scene, options)` has these defaults: `ar.anchoring.type: 'plane'`, `includeAnchoringProperties: true`, `onlyVisible: true`, `quickLookCompatible: false`, `maxTextureSize: 1024` — [three.js USDZExporter.js](https://github.com/mrdoob/three.js/blob/dev/examples/jsm/exporters/USDZExporter.js) (observed 2026-12-17). A browser or Node factory can therefore emit USDZ from the same scene graph.
- Shopify auto-converts an uploaded GLB to USDZ for iOS — [Shopify 3D ecommerce blog (2026)](https://www.shopify.com/blog/3D-ecommerce) (third-party summary of Shopify pages; see §4).

**Render fidelity and reference renderers**
- Khronos glTF Render Fidelity compares how glTF Sample Asset models render across viewers — [glTF Render Fidelity about](https://github.khronos.org/glTF-Render-Fidelity/about). The site was redesigned around side-by-side comparison in March 2026 — [Digital Production, 2026-03-23](https://digitalproduction.com/2026/03/23/gltf-sample-assets-and-fidelity-site-refresh/). model-viewer keeps its own fidelity results — [modelviewer.dev/fidelity](https://modelviewer.dev/fidelity).
- The Khronos glTF Sample Renderer (`@khronosgroup/gltf-viewer`) is meant for embedding "or to be used for automated testing" — [npm @khronosgroup/gltf-viewer](https://npmjs.com/package/@khronosgroup/gltf-viewer). This researcher found no official headless mode in its search results. A community fork renders offline via Electron, limited to the virtual desktop size — [bsdorra fork](https://github.com/bsdorra/glTF-Sample-Viewer). Filament has a headless render-diff CI tool — [Filament renderdiff](https://google.github.io/filament/dup/test_ci_renderdiff.html).

**threepipe-specific (repo check, 2026-12-17)**
- threepipe already has:
  - a `plugins/gltf-transform` package with a Draco exporter and a spec-gloss converter
  - `USDZLoadPlugin` (import only)
  - a `TransmissionPlugin` with dispersion handling
  - Source: local checkout `/home/user/threepipe` (`plugins/gltf-transform/src/GLTFDracoExportPlugin.ts`, `src/plugins/import/USDZLoadPlugin.ts`, `src/plugins/rendering/TransmissionPlugin.ts`).
- The grep found no USDZ exporter plugin in threepipe `src/plugins`.

### Inferences
- A deterministic QA gate for a factory could run, in order:
  1. glTF-Validator JSON report: fail on errors
  2. glTF-Transform `inspect`/stats: triangle, texture and size budgets
  3. compression: meshopt + KTX2 or WebP
  4. re-validate
  5. headless render of the result in the *target* viewer (threepipe) against a reference render (Khronos Sample Renderer or a path tracer) for image-diff
  
  Every step except the last has an off-the-shelf CLI.
- For jewelry, avoid gltfpack's default mesh merging and fixed-point quantization on gem meshes. Each gem must remain a separate node/material for gem shaders and configurators. Use glTF-Transform with explicit steps, or gltfpack `-kn/-km`-style keep flags (check `gltfpack -h`).
- Dispersion is now a ratified, loader-supported glTF property. A factory can therefore write gem IOR, dispersion and volume into the GLB instead of viewer-specific config. Viewer-specific diamond shaders (multi-bounce refraction) still go beyond what KHR_materials_* expresses (see §3).
- A threepipe USDZ export plugin wrapping three.js `USDZExporter` would close the iOS Quick Look gap for a web-native factory (not verified as absent in webgi-plugins, which is not fully open).

### Gaps
- I found no source for a ratification date of KHR_materials_dispersion.
- I did not confirm `gltf-transform validate` behavior in v4.5 or the exact keep-node/keep-material flag names in gltfpack 1.3. Run `gltfpack -h`.
- No official headless/CI mode documented for the Khronos Sample Renderer was found.
- Turntable/thumbnail automation (Puppeteer/Playwright + WebGL/WebGPU in headless Chrome, model-viewer `toBlob`) is not covered here by a primary source. I found none in time.

## 2. AI + three.js: agents writing scenes, vibe-coding tools, and integrating gen-3D APIs

### Takeaway
By late 2026, "agent drives a 3D editor through MCP" is mainstream. Spline rebuilt its editor "for the agentic era" with a hosted MCP server (Aug 2026), and several community three.js MCP servers inspect or modify live scenes. Vibe-coding platforms (Rosebud) generate whole three.js games. Text/image-to-3D shows up inside these tools as a cloud call to third-party generators.

### Cited Findings
- Spline V2 was announced as "a complete rebuild of our 3d editor, for the agentic era". The changelog dates it 2026-08-21 and the blog post 2026-08-20. External agents (Claude Code, Cursor, etc.) drive the editor through MCP tools — [Spline changelog: Introducing Spline V2](https://updates.spline.design/changelog/introducing-spline-v2); [Spline blog](https://blog.spline.design/spline-v2).
- Spline's hosted MCP endpoint is `https://mcp.spline.design/mcp`. Each conversation gets its own cloud editor instance. A desktop variant bridges to live editor tabs — [Spline MCP Server docs](https://docs.spline.design/generate/spline-mcp-server). Generation runs in the cloud even when an agent triggers it — [The New Stack](https://thenewstack.io/spline-v2-mcp-agents/) (page returned 403 to fetch; claim from search snippet only).
- Spline first shipped AI text-to-3D and image-to-3D on 2024-04-16 — [Spline changelog](https://updates.spline.design/changelog/ai-powered-3d-generation-features). Its current flow:
  - The user picks from four previews, then turns one into a textured model.
  - The user can choose between "different SOTA AI 3D generation models".
  - Generation uses monthly AI credits on paid plans.
  - Source: [Spline AI 3D Generation docs](https://docs.spline.design/generate/ai-3d-generation).
- `threejs-devtools-mcp` (npm) connects an agent to a running three.js app to inspect and modify scenes in real time. Tool counts differ across listings (39 / 47 / 52) — [Socket npm page](https://socket.dev/npm/package/threejs-devtools-mcp).
- Other community servers:
  - `scene-mcp`: agents create and explore 3D worlds over a three.js WebSocket pipeline — [LobeHub listing](https://lobehub.com/mcp/nirholas-scene-mcp)
  - a forum project, January 2026: a three.js app driven by an MCP server via WebSocket — [three.js forum: Hello3DMCP](https://discourse.threejs.org/t/hello3dmcp-ai-driven-3d-interactive-app/89133.md); [GitHub aidenlab/Hello3DLLM](https://github.com/aidenlab/Hello3DLLM)
- A three.js + agent tutorial advises exposing a fixed set of parameterized tools rather than letting the agent run arbitrary JS — [runoob Three.js Agent & MCP](https://www.runoob.com/threejs/threejs-agent-mcp.html).
- Rosebud AI generates browser games, including 3D games built on three.js, from prompts. The generated JS is editable in a Code tab on paid plans. Rosebud self-reports 70k creators and 1M+ games — [Rosebud three.js builder](https://lab.rosebud.ai/ai-website-builder-three-js-editor); [Rosebud blog: vibe coding](https://lab.rosebud.ai/blog/vibe-coding-is-eating-game-development).
- Hugging Face's "VibeGame" post (Sept 2025) explores vibe-coding games — [HF blog](https://huggingface.co/blog/vibegame).
- Meshy exports GLB, USDZ, FBX, OBJ, STL and BLEND, and generates PBR maps (base color, normal, metallic, roughness). These drop straight into a GLTFLoader pipeline — [Meshy jewelry use case](https://www.meshy.ai/use-cases/jewelry-design).

### Inferences
- For threepipe, the Spline model applies directly: a hosted, per-session editor instance exposed as MCP tools. threepipe already has an editor and a plugin system, and this session's environment already shows a threepipe-editor MCP app. The pattern matches the "fixed tool set, not arbitrary JS" advice above.
- Gen-3D integration in web tools is a thin adapter: async job submit → poll or webhook → GLB URL → GLTFLoader. Tool vendors abstract over several back-end models ("choose between SOTA models"). A factory should keep the generator pluggable.

### Gaps
- Bezi, Womp, and Tripo/Meshy official three.js or Spline plugins were not covered by primary sources in this pass.
- I found no primary source on LLM-generated R3F code quality benchmarks.

## 3. Jewelry-specific AI 3D/CAD: tools, manufacturability, web gem rendering, limits of image-to-3D

### Takeaway
As of late 2026, AI text/image-to-3D for jewelry yields concept meshes, not manufacturable CAD. Vendors (Meshy) say so outright and tell users to rebuild shanks, prongs and stone seats in Rhino, MatrixGold or 3Design. Casting rules (≈0.5–0.8 mm minimum walls, ≥0.5 mm holes, sprue planning) and precise gem seats are where AI meshes fail. Parametric "text-to-CAD" (Zoo, outputs B-rep STEP plus code) is the closest path to exactness but is mechanical-CAD-oriented. Web gem rendering in three.js still relies on custom refraction shaders beyond KHR_materials_*.

### Cited Findings
**AI tools and their stated limits**
- Meshy's jewelry page:
  - It "generates the overall form and detail, not parametric measurements".
  - Ring size, wall thickness and tolerances are set later, in the slicer or CAD.
  - Its recommended workflow: import the mesh "into Rhino, MatrixGold, 3Design, or Blender as a reference" and "rebuild the shank, prongs, and stone seats at exact sizes". Then print a resin or wax master for lost-wax casting.
  - Inputs: text or PNG/JPG/WEBP up to 20 MB.
  - Source: [Meshy jewelry design](https://www.meshy.ai/use-cases/jewelry-design) (fetched 2026-12-17).
- A GIA *Gems & Gemology* article (Fall 2024) concluded generative AI is better for generating new ideas than for perfecting an existing design — [GIA G&G Fall 2024](https://www.gia.edu/gems-gemology/fall-2024-artificial-intelligence-in-jewelry-design).
- Diatech Studio is a jewelry-specific platform that accepts text, sketches or CAD as input. It claims an enterprise feature that makes 3D CAD from 2D images (vendor/G2 claim, unverified) — [G2 Diatech Studio](https://www.g2.com/products/diatech-studio/reviews).
- ShapeProof Studio (listing dated 2026-09-27) generates editable Rhino geometry from prompts and reference images. Its authors say stone settings, clearances, proportions and manufacturing constraints still need professional refinement — [lablab.ai listing](https://lablab.ai/u/@vivektrivedivk676).
- A jeweler community post reports Meta SAM 3D producing a convincing rotating model from a flat jewelry photo, "but some details were off / not reliable yet" (anecdotal) — [Skool AI for Jewelers](https://www.skool.com/ai-for-jewelers/ai-image-to-3d-cad-for-jewelry-is-on-the-way).

**Parametric text-to-CAD**
- Zoo Text-to-CAD returns generated KCL code plus geometry "in the standardized B-Rep or mesh format selected by the user". The API is `POST /ai/text-to-cad/{output_format}` (e.g. STEP) — [Zoo: Introducing Text-to-CAD](https://docs.zoo.dev/research/introducing-text-to-cad); [Zoo API reference](https://docs.zoo.dev/docs/api/ml/generate-a-cad-model-from-text).
- A third-party eval lists Zoo Text-to-CAD v2.4 (2026-02-12) producing AP242 STEP (unverified against Zoo) — [evals-for-ai-cads](https://evals-for-ai-cads.vercel.app/agents/zoo-text-to-cad-2.4).
- Research on LLM → STEP/CadQuery generation: STEP-LLM — [arXiv 2601.12641](https://arxiv.org/abs/2601.12641); Text-to-CadQuery — [arXiv 2505.06507](https://arxiv.org/html/2505.06507v1).

**Manufacturability constraints (casting/printing)**
- Cooksongold (precious-metal printing):
  - minimum 0.8 mm for structural/external walls
  - 0.5 mm for claws and small setting bezels
  - holes ≥ 0.5 mm
  - Source: [Cooksongold design guidelines](https://help.cooksongold.com/kb/guide/en/what-are-the-3d-printing-design-guidelines-X1FhHyZB90/Steps/2749862).
- i.materialise: 0.6–0.8 mm for most gold, silver, bronze or brass models; ≥1 mm for fragile wire parts; ≥3 release holes for hollow models — [i.materialise blog](https://i.materialise.com/blog/?p=22486).
- Formlabs:
  - 0.7 mm minimum shell for hollow castable-wax patterns
  - True Cast resin suits parts up to 5 mm thick
  - avoid filigree in some resins
  - build sprue attachment points into the CAD; thick regions cast better near the sprue
  - Source: [Formlabs casting white paper](https://formlabs.com/white-papers/introduction-to-casting-for-3d-printed-jewelry-patterns/).
- Shrinkage is ~2–3% for silver and 1.5–2% for brass/bronze (community guide, lower authority) — [Cults3D guide](https://cults3d.com/:4089441).

**Web gem rendering (three.js)**
- There is no core three.js diamond material. drei's `MeshRefractionMaterial` (R3F) is the common route. It needs an env map, resolution and `aberrationStrength`. Vanilla ports are a recurring forum pain point — [drei docs](https://drei.docs.pmnd.rs/shaders/mesh-refraction-material); [three.js forum: vanilla port](https://discourse.threejs.org/t/meshrefractionmaterial-threejs-vanilla/57348).
- A 2018 forum shader handled Fresnel, refraction, TIR and dispersion — [three.js forum: Real Time Diamond Rendering](https://discourse.threejs.org/t/real-time-diamond-rendering/4284.md). New open-source "two real-time diamond shaders" (Diamond Shader Lab) — [three.js forum](https://discourse.threejs.org/t/i-made-two-real-time-diamond-shaders/92948.md). Codrops' multi-side refraction technique — [Codrops](https://tympanus.net/codrops/?p=44326).

### Inferences
- A jewelry factory should split work by fidelity:
  1. AI image/text-to-3D for concept and marketing visuals (web renders, where a GLB with proper metal and gem materials suffices)
  2. a CAD stage (human or parametric generator) for production: exact stone seats, ring sizing, ≥0.5–0.8 mm walls, sprues
- Automated checks a factory can run on any mesh before calling it "printable":
  - watertightness and self-intersections
  - minimum wall thickness, via thickness analysis against the 0.5/0.8 mm thresholds above
  - minimum hole size
  - volume → metal weight
- For web visualization, AI meshes fail on gems: facets come out as baked texture, not true faceted geometry with correct IOR. A practical approach is to detect gem regions and replace them with procedural cut-gem meshes (round brilliant, etc.) at parametric sizes, then apply a dispersion/volume material or a dedicated diamond shader. This is an inference; I found no source describing a shipping product that does it.
- Zoo-style "code + B-rep" output is the right shape for exact jewelry parts (shank profiles, prong counts as parameters). Its current models target mechanical parts; no jewelry-specific evaluation was found.

### Gaps
- MatrixGold, Gemvision (Stuller), 3DESIGN, RhinoGold/Rhino 8 AI features: no primary sources gathered on AI features as of Dec 2026.
- I found no independent benchmark of AI jewelry generators.
- iJewel/iJewel3D's own published diamond-rendering approach (webgi) was not checked from public sources in this pass.

## 4. Product visualization / e-commerce asset factories

### Takeaway
Platform specs are simple: Shopify wants a GLB of about 4 MB and at most 15 MB, and auto-generates USDZ. Third-party guidance converges on under 50–200k triangles and 2K–4K PBR textures, validated with Khronos glTF-Validator. The vendors split into generators (Hexa, Avataar, Threedium "Julian NXT": photos/CAD → 3D) and transformers or distributors (VNTANA: CAD → optimized web assets). Their throughput and QA claims are self-reported.

### Cited Findings
- Shopify:
  - A 3D model must be a GLB — [Shopify Help: 3D models](https://help.shopify.com/en/manual/products/product-media/expert-3d-model).
  - The partner checklist targets ~4 MB with a 15 MB ceiling — [Shopify Partners: creating 3D models](https://help.shopify.com/en/partners/manage-clients-stores/creating-media/3d-models/creating-3d-models).
  - A third-party summary reports a 500 MB upload limit with auto-optimization above 15 MB, and auto GLB→USDZ conversion — [Shopify blog 2026](https://www.shopify.com/blog/3D-ecommerce).
- Amazon: the only spec found was a vendor's: real-world size, <200k triangles, square 2K–4K PBR textures, must pass Khronos glTF Validator. This is not Amazon's own documentation — [render-friends](https://render-friends.com/services/glb-ar-3d-models/).
- Conflicting rules of thumb: <3 MB / <40k polys / 2K textures — [neural4d blog](https://blog.neural4d.com/image-to-3d/shopify-3d-model-5-step-guide-to-boost-ar-sales-2026/). Versus <10 MB / <50k triangles — [compress-glb](https://compress-glb.com/blog/shopify-3d-models/).
- VNTANA "content transformation" automates CAD/3D → web, visual, training and "AI-ready" assets at enterprise scale ("prep once, reuse everywhere") — [VNTANA 3D model optimization](https://www.vntana.com/solutions/3d-model-optimization/).
- Threedium:
  - Its documentation covers DCC, AI, scanning (photogrammetry) and hybrid modeling workflows plus mesh optimization for web — [Threedium modeling workflows](https://threedium.io/3d-model/modeling-workflows).
  - Its AI creation layer is "Julian NXT", credit-based (third-party listing) — [lumesa.ai roundup](https://www.lumesa.ai/post/9-best-3d-product-visualization-software-tools-for-ecommerce).
- Hexa turns 2D images or CAD into 3D "within hours", with an API for e-commerce integration (third-party listing) — [retail-tech-report](https://retail-tech-report.com/posts/startups-index-hexa/).
- Avataar's "Velocity" turns existing product images into 3D, renders, video and interactive experiences without a new shoot. It is a managed service with custom pricing (third-party; pricing conflicts across listicles) — [fibbl roundup](https://fibbl.com/best-product-rendering-visualization-services/); [SuperAGI](https://superagi.com/top-10-ai-3d-model-generators-for-ecommerce-boosting-sales-with-stunning-product-visuals-3/).

### Inferences
- Common pipeline stages across these vendors:
  1. ingest (photos / CAD / scans)
  2. generate or convert
  3. retopo / decimate
  4. PBR material assignment
  5. optimize to platform budget
  6. validate
  7. export GLB + USDZ
  8. render stills/spins
  9. human QA
  10. distribute via viewer/CDN or platform API
  
  For jewelry, the material-assignment step (metal alloys, gem species/cut) is the highest-value automation. That is iJewel's domain advantage.
- A factory should encode platform budgets as named profiles (Shopify: ≤15 MB, target 4 MB; marketplace profile: ≤200k tris) and gate on validator plus budget checks.

### Gaps
- No primary Amazon 3D/AR seller specification was retrieved (likely behind Seller Central).
- No primary sources for Cylindo, or for Hexa's/Avataar's actual QA steps, were found.
- No independent throughput or cost benchmarks were found.

## 5. Hosted inference options to wire into the factory

### Takeaway
Three integration patterns:
- **HF Spaces via `gradio_client`:** free or cheap, quota-bound, endpoints can change without notice. Pin by inspecting `view_api()`.
- **fal.ai queue API:** async submit, poll or SSE status, webhook, cancel, retries. Per-generation pricing.
- **Replicate / Modal / Runware:** per-GPU-second, or self-hosted.

The live microsoft/TRELLIS.2 Space exposes a one-shot `/generate_glb` endpoint, which makes it scriptable.

### Cited Findings
**microsoft/TRELLIS.2 Space** (observed via `gradio_client.Client("microsoft/TRELLIS.2").view_api()`, 2026-12-17; host `https://microsoft-trellis-2.hf.space`) — [Space](https://huggingface.co/spaces/microsoft/TRELLIS.2)
- 5 named endpoints: `/start_session`, `/preprocess_image(input)`, `/start_generation(randomize_seed, seed) -> (seed, glb)`, `/generate_glb(...) -> glb filepath`, and `/lambda`.
- `/generate_glb` parameters:
  - `image`, `seed`
  - `resolution` ∈ {'512', '1024', '1536'}, default 1024
  - per-stage sampler settings for sparse structure, shape SLAT and texture SLAT: guidance strength, rescale, steps (default 12 each), rescale_t
  - `decimation_target` (default 300000)
  - `texture_size` (default 2048)
- The GitHub `app.py` differs from the live Space:
  - default `decimation_target` is 500000 (range 100k–1M)
  - texture 1024–4096
  - no `@spaces.GPU` decorator
  - export via `glb.export(..., extension_webp=True)`, so textures are WebP inside the GLB and need `EXT_texture_webp` in the loader
  - Source: [microsoft/TRELLIS.2 app.py](https://raw.githubusercontent.com/microsoft/TRELLIS.2/main/app.py) (fetched 2026-12-17).
- Model weights: [microsoft/TRELLIS.2-4B](https://huggingface.co/microsoft/trellis.2-4b). Runware also hosts TRELLIS.2 as `microsoft:trellis-2@4b` — [Runware docs](https://runware.ai/docs/providers/microsoft). The Space has an open "Errors on Space" discussion — [Space discussions](https://huggingface.co/spaces/microsoft/TRELLIS.2/discussions).

**HF ZeroGPU** — [HF ZeroGPU docs](https://huggingface.co/docs/hub/spaces-zerogpu) (fetched 2026-12-17)
- Hardware: NVIDIA RTX Pro 6000 Blackwell. `large` (default) is half a GPU with 48 GB at 1× quota; `xlarge` is a full GPU with 96 GB at 2× quota.
- Default function duration is 60 s. It can be overridden or made dynamic, and shorter durations get better queue priority.
- Daily GPU quota and queue priority by tier:

  | Tier | Daily GPU quota | Queue priority |
  |---|---|---|
  | Unauthenticated | 2 min | low |
  | Free | 5 min | medium |
  | PRO / Team | 40 min | highest |
  | Enterprise | 60 min | highest |

- PRO, Team and Enterprise can extend with credits at $1 per 10 GPU-minutes. The quota resets 24 h after first use. Remaining quota affects queue priority.
- Hosting limits: 2 ZeroGPU Spaces on free accounts, 10 on PRO, 50 for orgs. ZeroGPU is Gradio-only and has no `torch.compile` (AoT compile only).

**fal.ai queue API** — [fal Queue docs](https://fal.ai/docs/model-apis/model-endpoints/queue) (fetched 2026-12-17)
- Submit: `POST https://queue.fal.run/{owner}/{app}` with `Authorization: Key $FAL_KEY`. Returns `request_id`, `status_url`, `response_url`, `cancel_url`.
- Status goes `IN_QUEUE` → `IN_PROGRESS` → `COMPLETED`. Poll `/requests/{id}/status` or use SSE `/status/stream`.
- Webhook: `?fal_webhook=<url>`. The payload carries `request_id`, a status of OK or ERROR, and the output. Respond 200 fast, and dedupe on `request_id` because deliveries may be retried.
- Cancel: `PUT .../cancel` → 200 / 202 / 400 / 404.
- Priority: "normal" or "low" via `X-Fal-Queue-Priority`.
- No queue size limit. Runner failures (503/504/connection errors) are retried up to 10×.
- Media URLs on fal.media expire per the account's settings, so copy outputs to your own storage.

**Pricing (per-generation; sources conflict, check live pages)**
- fal Hunyuan3D: Pro $0.50/gen, Rapid $0.30, PBR +$0.20 — [fal Hunyuan 3D page](https://fal.ai/hunyuan-3d). Hunyuan3D v2 mini: $0.10/gen — [fal hunyuan3d/v2/mini](https://fal.ai/models/fal-ai/hunyuan3d/v2/mini).
- Price aggregator claims (unverified):
  - fal TRELLIS v1 ≈ $0.02/gen — [apipricing.ai](https://apipricing.ai/3d)
  - Replicate TRELLIS: ≈$0.037/run per one source vs $0.82 per another; Replicate community models bill per GPU-second — [stlgenie](https://stlgenie.com/guides/ai-3d-generator-cost/); [apipricing.ai](https://apipricing.ai/3d)
  - fal is cheaper than self-hosting on Modal/RunPod (L40S ≈ $0.95/h) below ~3,000 generations/month — [trellis3.app blog](https://trellis3.app/blog/trellis-3-cloud-api-pricing-fal-runpod-modal) (secondary, possibly SEO site)

### Inferences
- Factory adapter interface: `submit(image, params) → jobId`; `status(jobId)`; `result(jobId) → GLB bytes`; `cancel(jobId)`. Implementations:
  - fal: native queue + webhook
  - HF Space: `gradio_client` `submit()`/job, polling; pin `view_api()` output and fail loudly on schema drift, since the live Space and GitHub `app.py` already differ
  - Replicate / Modal: predictions API, or self-hosted container
- Always copy outputs to durable storage (fal media expires; Space temp files are per-session). Normalize them on ingest: re-encode WebP textures to KTX2 if needed, validate, and record the generator, version and params as provenance in glTF `extras`/`asset.extras`.
- Each ZeroGPU call costs at least the decorated duration against a small daily quota (5 min free, 40 min PRO). Spaces suit prototyping, not batch production. Batch work should go to fal/Replicate or a dedicated GPU (in this org's setup, the ijewelOS GPU host).

### Gaps
- No primary Replicate or Modal docs were fetched this pass (webhooks, rate limits, cold starts).
- fal rate and concurrency limits are not on the queue page; they are documented elsewhere ("Scaling Parameter Reference") and were not retrieved.
- I did not run an actual `/generate_glb` call, so latency and output quality on the live Space are unmeasured.
