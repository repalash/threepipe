# AI 3D model generation and the post-processing pipeline for production game/web assets (as of 2026-12-17)

Scope: the "machines" of a 3D asset factory. These are generators (open and commercial), post-processing stages (retopology, UV, texturing/PBR, LOD/compression, rigging, parts, CAD), evaluation, and licensing. "Accessed 2026-12-17" means the page was read on that date and the page itself carries no date. Where only secondary or vendor sources exist, the notes say so.

## 1. Open models (TRELLIS.2, Hunyuan3D, SF3D/SPAR3D, Step1X-3D, Direct3D, Sparc3D, TripoSG, part-aware, 2025-2026 newcomers)

### Takeaway
TRELLIS.2 (Microsoft, MIT, 4B, PBR GLB output up to 1536³) is the most permissive high-quality open image-to-3D model in December 2026. Hunyuan3D 2.1 / Omni / Part are open-weight, but they use a Tencent community license. That license excludes the EU, UK and South Korea, caps use at 1M MAU, and bans using outputs to improve other models. Hunyuan3D 3.x appears to be API-only. Late-2026 research models (Direct3D-V3, BLIP-3D, Hunyuan3D-Buffalo) benchmark against TRELLIS.2 and Hunyuan3D 2.1 as the open state of the art. Their weight and licence status is unconfirmed.

### Cited Findings
**TRELLIS.2 (Microsoft)**
- 4B-parameter image-to-3D model. It uses "O-Voxel", a field-free sparse voxel structure that encodes geometry and appearance, plus a sparse 3D VAE with 16× spatial downsampling (configs "SC-VAE f16c32"). The pipeline has three stages, each a vanilla DiT: a sparse-structure flow model, then shape and texture flow models (each a 1.3B config). Paper: arXiv 2512.14692 (Dec 2025). — [TRELLIS.2 README](https://cdn.jsdelivr.net/gh/microsoft/trellis.2@main/README.md) (accessed 2026-12-17)
- Resolutions and times on an H100: 512³ ≈ 3 s, 1024³ ≈ 17 s, 1536³ ≈ 60 s. Mesh→O-Voxel conversion takes under 10 s on CPU, and O-Voxel→mesh under 100 ms on CUDA, with no rendering or optimization step. — [TRELLIS.2 README](https://cdn.jsdelivr.net/gh/microsoft/trellis.2@main/README.md)
- PBR attributes: base color, roughness, metallic, opacity. Exports GLB (optional WebP textures). The GLB exports in OPAQUE mode, so alpha must be reconnected by hand. Needs an NVIDIA GPU with ≥24 GB (tested on A100/H100, Linux only). — [TRELLIS.2 README](https://cdn.jsdelivr.net/gh/microsoft/trellis.2@main/README.md)
- License: MIT for model and code. The nvdiffrast and nvdiffrec dependencies have their own (non-MIT) licenses. Training examples use Objaverse-XL (Sketchfab subset). Released: weights on HF (microsoft/TRELLIS.2-4B), an HF Space demo, a shape-conditioned texturing app (`app_texturing.py`) and training code. No hosted API. Microsoft calls it "purely a research project". — [README](https://cdn.jsdelivr.net/gh/microsoft/trellis.2@main/README.md); [HF model card](https://huggingface.co/microsoft/trellis.2-4b); [project page](https://microsoft.github.io/TRELLIS.2)
- VRAM figures conflict: one 2026 listicle says 16 GB+, while the official README and image3d.io say ≥24 GB. — [image3d.io comparison](https://image3d.io/compare/hunyuan3d-2-1-vs-trellis-2-2026/)

**Hunyuan3D (Tencent)**
- Hunyuan3D 2.1 (released 13 Jun 2025, report arXiv 2506.15442, 19 Jun 2025) has two parts. Shape: Hunyuan3D-Shape-v2-1, 3.3B, flow-matching DiT. Paint: Hunyuan3D-Paint-v2-1, 2B, a PBR texture model. VRAM: ~10 GB for shape, ~21 GB for texture, ~29 GB for both. Tencent calls it "the first production-ready 3D asset generation model". — [GitHub Hunyuan3D-2.1](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1)
- 2.1 was described as fully open: weights, training and inference code, and data pipelines. — [arXiv 2506.15442](https://arxiv.org/html/2506.15442v1); [CGWorld Jun 2025](https://cgworld.jp/flashnews/01-202506-Hunyuan3D21.html)
- Hunyuan3D-Omni (arXiv 2509.21245, Sep 2025) is a controllable generation framework built on 2.1. Weights are on HF under the tencent-hunyuan-community license (~24 GB checkpoint). — [arXiv 2509.21245](https://arxiv.org/html/2509.21245v1); [HF tencent/Hunyuan3D-Omni](https://huggingface.co/tencent/Hunyuan3D-Omni/tree/main)
- Hunyuan3D-Part (released late Sep 2025) has two components: P3-SAM for part segmentation and X-Part for part generation. Its license is dated 23 Sep 2025. The lightweight model is on HF; the full version is in Hunyuan3D Studio. — [HF tencent/Hunyuan3D-Part](https://huggingface.co/tencent/Hunyuan3D-Part); [CGWorld Oct 2025](https://cgworld.jp/flashnews/01-202510-Hunyuan3D-Part.html)
- Hunyuan3D 3.0 launched in Sep 2025 as a free service with API access. Replicate lists "Hunyuan 3D 3.1 Pro" and "3.1 Rapid". I found no evidence of open 3.x weights. — [Gizmochina Sep 2025](https://www.gizmochina.com/2025/09/17/tencent-hunyuan-3d-3-0-launched/); [Replicate hunyuan-3d-3.1](https://replicate.com/tencent/hunyuan-3d-3.1)
- Hunyuan3D-Buffalo 1.0 (arXiv 2608.02711, 3 Aug 2026, v3 13 Aug 2026) is a unified model for 3D understanding (Hunyuan3D-VLM), text-to-3D, instruction-guided editing and text-grounded part generation. It is trained on an 87M-sample corpus (25M understanding, 50M text-3D, 12M editing pairs). The arXiv page confirms no weights. — [arXiv 2608.02711](https://arxiv.org/abs/2608.02711)
- License terms (Hunyuan3D 2.0 Community License): the territory excludes the EU, UK and South Korea. Products with >1M MAU must request a license, which Tencent may refuse. Tencent "claims no rights in Outputs". §5(b) bars using the works *or their outputs* "to improve any other AI model". — [HF Hunyuan3D-2 LICENSE](https://huggingface.co/tencent/Hunyuan3D-2/blob/main/LICENSE)
- Hunyuan 3D on Tencent Cloud international is credit-billed. The default text/image-to-3D call (ordinary texture) costs 20 credits, failed calls are free, and new enterprise users get 200 free credits. No official USD per credit was found. Reseller prices conflict: Runware lists 3.1 Pro "from $0.15/model", PoYo ~$0.30 base. — [Tencent Cloud docs](https://www.tencentcloud.com/document/product/1284/75281); [Runware](https://runware.ai/collections/family-hunyuan); [PoYo](https://poyo.ai/hub/hunyuan-3d-3-6-api-pricing)
- Tencent announced a global launch of a "Hunyuan 3D Engine" (Dec 2025 per CGWorld). — [Tencent](https://www.tencent.com/en-us/articles/2202235.html); [CGWorld Dec 2025](https://cgworld.jp/flashnews/01-202512-Hunyuan3DEngine.html)

**Stability AI SF3D / SPAR3D**
- Both output UV-unwrapped textured meshes; SPAR3D runs in under 1 s. SF3D also predicts per-object roughness/metallic. No explicit PBR-map statement was found for SPAR3D. — [Stability SPAR3D post (Jan 2025)](https://stability.ai/news/stable-point-aware-3d); [HF SF3D](https://huggingface.co/stabilityai/stable-fast-3d)
- License: Stability AI Community License. Free for research and for commercial use under US$1M annual revenue; above that, an Enterprise License is required. — [HF SPAR3D card](https://huggingface.co/stabilityai/stable-point-aware-3d)

**Step1X-3D, Direct3D-S2/V3, Sparc3D, TripoSG**
- Step1X-3D (StepFun, arXiv 2505.07747, May 2025) releases geometry and texture weights plus training code. Licence reported as Apache 2.0 by SourceForge and a third-party comparison; the official LICENSE file was not checked. — [HF stepfun-ai/Step1X-3D](https://huggingface.co/stepfun-ai/Step1X-3D); [creativeainews](https://www.creativeainews.com/articles/best-open-source-ai-3d-models-2026/)
- Direct3D-S2 (arXiv 2505.17412) does "gigascale" generation with spatial sparse attention. MIT per a third-party comparison (unverified). — [arXiv 2505.17412](https://arxiv.org/html/2505.17412v1); [creativeainews](https://www.creativeainews.com/articles/best-open-source-ai-3d-models-2026/)
- Direct3D-V3 (arXiv 2611.26511, 19 Nov 2026, SIGGRAPH Asia 2026 / TOG) drops the VAE/latent and runs a DiT directly on raw SDF voxel grids. It adds implicit manifold regularization for watertightness. Authors from the DreamTech group. The arXiv page does not confirm a code release. Search-snippet coverage says it treats TRELLIS.2 as its closest 1536³ rival. — [arXiv 2611.26511](https://arxiv.org/abs/2611.26511)
- Sparc3D (NTU / Math Magic / Imperial, arXiv 2505.14521, NeurIPS 2025) combines Sparcubes (sparse deformable marching cubes, watertight 1024³) with Sparconv-VAE. The project page says code "may be released upon the approval of Math Magic"; no release was confirmed. — [arXiv 2505.14521](https://arxiv.org/abs/2505.14521); [project page](https://lizhihao6.github.io/Sparc3D)
- TripoSG (VAST): a rectified-flow shape model. Weights are on HF; MIT per a third-party comparison. The official script pulls in the RMBG-1.4 background remover, which is non-commercial. — [TripoSG README](https://raw.githubusercontent.com/VAST-AI-Research/TripoSG/main/README.md); [creativeainews](https://www.creativeainews.com/articles/best-open-source-ai-3d-models-2026/)

**Other open models, 2025-2026**
- BLIP-3D (Salesforce AI Research, arXiv 2612.04855, 3 Dec 2026) is one model for text-, image- and multi-view-to-3D. It releases two datasets: BLIP3D-Real (646K filtered Sketchfab + Software Heritage assets with captions and material descriptions) and BLIP3D-Synthetic (482K). The authors report that for image-to-3D it improves geometry and all 7 material metrics, with annotators preferring it 60% vs 22% for the next best. For text-to-3D it gets 90% correct part-attribute binding vs 58% for TRELLIS-text. All self-reported; weight licence not stated on arXiv. — [arXiv 2612.04855](https://arxiv.org/abs/2612.04855)
- Roblox Cube 3D (Mar 2025, arXiv 2503.15475) is a text-to-shape model. The HF metadata license is "Cube3D Research-Only RAIL-MS", although Roblox's forum post said "OpenRAIL". A later "CubePart" model was released in the repo (licence not checked). — [Wikipedia](https://en.wikipedia.org/wiki/Cube_3D); [HF discussion](https://huggingface.co/Roblox/cube3d-v0.1/discussions/3/files); [Roblox DevForum](https://devforum.roblox.com/t/beta-cube-3d-generation-tools-and-apis-for-creators/3558947)
- A Proteus evaluation (arXiv 2611.40830) on clothed humans finds the O-Voxel models (TRELLIS.2, Pixal3D) give sharper creases than Hunyuan3D-2.1. — [arXiv 2611.40830](https://arxiv.org/pdf/2611.40830) (per search snippet)

**Part-aware generation**
- PartCrafter (NeurIPS 2025, arXiv 2506.05573) builds on a pretrained 3D mesh DiT. Each part gets its own disentangled latent token set, and parts are denoised jointly from a single image. — [arXiv 2506.05573](https://arxiv.org/html/2506.05573v1)
- OmniPart (arXiv 2507.06165) is "plan-then-synthesize". An autoregressive model first plans part bounding boxes from 2D masks; a TRELLIS model adapted for parts then generates them. — [arXiv 2507.06165](https://arxiv.org/html/2507.06165v1)
- Hunyuan3D-Part (P3-SAM + X-Part) and Hunyuan3D-Buffalo's part generation are covered above.

### Inferences
- For a commercial factory serving EU/UK customers, TRELLIS.2 (MIT) is the safest open "generator machine". Hunyuan3D weights are legally unusable there, and their output clause rules out distilling into an in-house model.
- O-Voxel's fast mesh↔voxel conversion and the texturing app make TRELLIS.2 usable as a retexturing machine for existing meshes, not just a generator.
- Research is moving to (a) native high-res voxels (1024-1536³), (b) unified generation, editing and understanding (Buffalo, BLIP-3D), and (c) part-aware output. Part-aware output matters for rigging, UVs and jewelry components.

### Gaps
- Could not confirm whether Hunyuan3D 3.x weights (or any "3.5/3.6") are open; reseller pages mention 3.6, but no primary source was found.
- TripoSF (VAST) and SparseFlex details were not retrieved.
- Official LICENSE files for Step1X-3D, Direct3D-S2 and TripoSG were not read; those licences come from a secondary source.
- Weight releases and licences for BLIP-3D, Direct3D-V3 and Buffalo are unconfirmed.

## 2. Commercial services and APIs (Meshy, Tripo, Rodin, Hunyuan cloud, Luma, CSM, Kaedim, Sloyd, NVIDIA/Shutterstock, Adobe/Autodesk, Roblox)

### Takeaway
The API market is credit-based at roughly $0.15-$1 per generated asset. Meshy has the broadest documented post-processing API (remesh, UV unwrap, rig, animate, convert, print repair). Tripo and Rodin offer quad-mesh add-ons. Luma Genie and CSM appear to have exited text-to-3D (secondary sources only).

### Cited Findings
**Meshy** (API docs, accessed 2026-12-17)
- The API requires a Pro plan or higher and is billed in credits.
- Text/Image/Multi-Image to 3D: 20 credits mesh-only, 30 with 2K/4K textures, 35 with 8K, on meshy-7.5/7.1/6. Cheaper meshy-6-lite and t2/t2.5 models cost 5/15/20. A "meshy-t3-preview" costs 10/20/25. Ultra geometry adds +5; low-poly adds +10 (meshy-7.5 only).
- Texturing (retexture): 10 credits (2K/4K), 15 (8K).
- Rigging 5; animation 3 per action (up to 10 per request); text-to-motion 3-10; video-to-motion 5 per second.
- Post-processing: Remesh 5, UV Unwrap 5, Model Edit 20, Convert 1, Resize 1. 3D printing: printability analysis free, repair 10, multi-colour 10, auto split 10.
- Image generation inside the API (nano-banana family, GPT Image) costs 3-12 credits.
- Source for all of the above: [Meshy API pricing](https://docs.meshy.ai/api/pricing.md)
- The changelog says remesh produces quad-dominant output by default (triangles via a topology parameter), and that meshy-7 retires as a model option on 31 Dec 2026. — [Meshy changelog](https://docs.meshy.ai/api/changelog)
- Output licence: free-plan outputs are CC BY 4.0 (commercial use allowed with credit to Meshy). Paid plans get a private licence with no attribution, and ownership is conditional on the inputs not infringing. — [Meshy help](https://help.meshy.ai/en/articles/9992001-can-i-use-my-generated-assets-for-commercial-projects); [Meshy free plan](https://intercom.help/meshy/en/articles/15696428-what-is-included-on-the-free-plan)

**Tripo (VAST)**
- Credit-billed API. Official dev page (H3.1 model) add-ons: quad mesh +5 credits (delivered as FBX), smart low-poly +10, detailed geometry +20. A third-party doc says quad costs +10 and is incompatible with `generate_parts`. — search snippets of [developers.tripo3d.com](https://developers.tripo3d.com/en/docs/billing) and [3daistudio Tripo doc](https://www.3daistudio.com/Platform/API/Documentation/3d-generation/tripo)
- Model line: H3.1, the P1 series, and P2 (successor to P1, native quad output; available on fal). — [fal tripo3d/p2](https://fal.ai/models/tripo3d/p2/image-to-3d)
- Credit value: secondary sources say $0.01/credit. The official billing table was not retrieved. — [Tripo credits help](https://www.tripo3d.ai/help/credit/how-do-credits-work)
- UniRig (auto-rigging, SIGGRAPH 2025) is a joint Tsinghua × Tripo release (see §3).

**Rodin (Hyper3D / Deemos)**
- The current family is Gen-2.5. fal lists Rodin v2 at $0.40 per generation and Krea lists Rodin 2.5 at $0.40/request. The official pricing page lists a Creator tier with API access, 4K textures and "High-Poly Quads", but exact USD figures could not be confirmed. — [fal Rodin v2.5](https://fal.ai/models/fal-ai/hyper3d/rodin/v2.5/llms.txt); [Krea Rodin 2.5](https://www.krea.ai/docs/api-reference/3d/rodin-v25.md); [hyper3d.ai pricing](https://hyper3d.ai/pricing)

**Community arena standings (vendor-reported)**
- "Top 3D AI" arena, captured 3 Aug 2026 from 186,939 votes:

  | Rank | Model | ELO | Cost / speed per generation |
  |---|---|---|---|
  | 1 | Tripo v3.1 | 1042 | $0.30 / 1.5 min |
  | 2 | Hitem3D v2.0 | 1025 | $0.73 / 7 min |
  | 3 | Sloyd v3 | 1015 | — |
  | 4 | N4D-2.5 | 1013 | — |
  | 5 | Triverse 3.0 | 1012 | — |
  | 6 | Rodin Gen 2.5 | 1009 | $0.29 / 4.5 min |
  | 7 | Hitem3D v2.1 | 1005 | — |
  | 8 | Meshy 6 | 1004 | $0.40 / 3 min |

  The publisher (Sloyd) ranks itself #3; ELO resets each season; no URL is given for the arena. — [Sloyd blog, 4 Aug 2026](https://www.sloyd.ai/blog/ai-3d-model-generator-rankings)

**NVIDIA Edify 3D / Shutterstock / Adobe**
- Shutterstock Generative 3D is built on NVIDIA Edify and outputs meshes with 2D PBR textures from text or an image. It entered commercial beta around SIGGRAPH 2024 and is marked as commercially usable. — [NVIDIA blog](https://blogs.nvidia.com/blog/edify-shutterstock-getty-images); [build.nvidia.com model card](https://build.nvidia.com/shutterstock/edify-3d/modelcard)
- Edify is no longer offered as a NIM microservice preview as of 6 Jun 2025 (editor's note). NVIDIA announced work with Adobe to bring Edify 3D into Firefly; I found no confirmation that it shipped. — [NVIDIA blog](https://blogs.nvidia.com/blog/edify-3d-generative-ai-custom-fine-tuning)

**Luma Genie, CSM, Kaedim, Backflip** (weak sources)
- A Jul 2026 guide says Luma's Genie text-to-3D is no longer on Luma's site and Luma has moved to video and agents. — [cinevva guide](https://app.cinevva.com/ko/guides/ai-3d-model-generators)
- The same guide (Chinese edition) claims CSM shut down Cube on 5 Jan 2026 and was acquired by Google. Unverified, with no primary source. — [cinevva zh-CN](https://app.cinevva.com/zh-CN/guides/ai-3d-model-generators)
- Kaedim is still described in 2026 roundups as an enterprise concept-art-to-game-ready service; no primary source was checked. — [aisotools 2026](https://aisotools.com/blog/best-ai-3d-modeling-tools-2026)

**Roblox**
- Cube 3D generation tools and APIs for creators are in beta. — [Roblox DevForum](https://devforum.roblox.com/t/beta-cube-3d-generation-tools-and-apis-for-creators/3558947)

**Aggregators**
- fal, Replicate, Runware, Krea and 3DAI Studio resell Tripo, Rodin, Hunyuan, TRELLIS and other models behind one API. That makes them a practical "machine bus" for a factory. — [3daistudio API](https://www.3daistudio.com/Platform/API/Tripo); [fal](https://fal.ai/models/tripo3d/p2/image-to-3d); [Replicate](https://replicate.com/tencent/hunyuan-3d-3.1)

### Inferences
- Unit economics: about $0.15-$0.75 per raw asset via API. Rigging, remesh and UV add roughly $0.05 each on Meshy, assuming ~$0.01 per credit (Meshy's USD per credit is not published in its API docs).
- Meshy's API covers most pipeline stages as separate calls. That makes it a useful baseline "all-in-one" machine to benchmark open-source stages against.

### Gaps
- No official USD per credit for Meshy, Tripo or Rodin was confirmed from primary pages in this pass.
- No primary data for Sloyd, Backflip, 3DAI Studio's own model, Autodesk (Wonder 3D / Project Bernini) or Adobe 3D.
- CSM and Luma status rests on one secondary guide.
- The current 3D Arena HF Space leaderboard did not render in fetch.

## 3. Post-processing stages (retopology, UV, texture/PBR, LOD, rigging, parts, CAD)

### Takeaway
Every generator's output still needs "assetization": retopology/decimation, UVs, de-lit PBR, LOD/compression, and rigging for characters. A May 2026 survey calls this the "assetization bottleneck". Mature open tools exist for each stage: Instant Meshes/QuadWild, xatlas/PartUV, Hunyuan3D-Paint/TRELLIS.2 texturing/Material Anything, meshoptimizer/gltfpack, and UniRig. Learned quad generators (QuadGPT, QuadLink) are emerging. For jewelry, CAD/B-rep generation via Zoo (STEP output) or CadQuery LLMs is a separate track.

### Cited Findings
**Assetization overview**
- AssetGen (arXiv 2605.26137, 22 May 2026) turns one image into a mesh with a controlled polygon budget, baked normals and a colour texture in ~30 s (Flash: ~14 s). Its stages: VecSet coarse-to-refine geometry → GPU simplification, cleaning and normal baking → fast parallel UV unwrap → multi-view texturing, back-projection and 3D inpainting. Its abstract names no PBR stage. — [arXiv 2605.26137](https://arxiv.org/abs/2605.26137)
- The survey's required production attributes: clean topology, proper UVs, PBR separated from baked lighting, skeletal rigs. Retopo, UV, material authoring and rigging are still mostly manual. — search-snippet summary of [arXiv 2605.26137](https://arxiv.org/pdf/2605.26137)

**Retopology / quad remeshing**
- Instant Meshes: open source, 100% quad output, auto-aligns to sharp features; Modo's auto-retopo uses its algorithm. — [CGChannel 2015](https://www.cgchannel.com/2015/11/download-free-auto-retopology-tool-instant-meshes); [Foundry interview](https://www.foundry.com/ja/node/509)
- QuadWild appears as the standard baseline in academic remeshing comparisons. — [Polito thesis](https://webthesis.biblio.polito.it/34087/1/tesi.pdf)
- SQuadGen (arXiv 2604.27329, 2026) is a latent-diffusion quad-layout generator targeting the spiraling loops of automatic remeshers. — [arXiv 2604.27329](https://arxiv.org/pdf/2604.27329.pdf)
- Learned "artist mesh" generators:
  - Triangle-based: MeshAnything V2, BPT, DeepMesh, FastMesh.
  - QuadGPT (ICLR 2026): the first end-to-end autoregressive quad generator. Hourglass Transformer conditioned on point clouds, tDPO fine-tuning, ~1.3M quad-dominant training models, ~230 tokens/s on an A100.
  - QuadLink (arXiv 2605.16813, rev. Jun 2026) adds a Tri-to-Quad operator and n-gon support.
  - Sources: [QuadGPT arXiv 2509.21420](https://arxiv.org/abs/2509.21420); [QuadLink](https://arxiv.org/html/2605.16813); [FastMesh](https://arxiv.org/html/2508.19188v3)
- Vendor quad options: Meshy remesh (quad default), Tripo quad (+5 credits, FBX), Tripo P2 (native quad), Rodin "High-Poly Quads". See §2.

**UV unwrapping**
- xatlas is the common choice for UV-atlasing generative outputs. HF's vertex-colour→texture tutorial calls UV generation the most time-consuming step. Retopology must run before the final UV unwrap, or UVs must be regenerated. — [HF blog](https://huggingface.co/blog/vertex-colored-to-textured-mesh); [ComfyUI Atlas node](https://comfy.icu/node/AtlasRetopologizeLayer)
- PartUV (arXiv 2511.16659) gives fewer, part-aligned charts with low distortion. It builds on PartField part decomposition and ABF++ flattening. — [arXiv 2511.16659](https://arxiv.org/abs/2511.16659v1)
- Meshy API UV Unwrap costs 5 credits. — [Meshy pricing](https://docs.meshy.ai/api/pricing.md)

**Texture / PBR generation**
- Hunyuan3D-Paint-v2-1 (2B) is a PBR texture model for any mesh (~21 GB VRAM). — [GitHub](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1)
- TRELLIS.2 ships shape-conditioned texture generation that outputs base color, roughness, metallic and opacity. — [README](https://cdn.jsdelivr.net/gh/microsoft/trellis.2@main/README.md)
- Material Anything (arXiv 2411.15138) is a two-stage diffusion approach: image-space per-view materials, then UV-space refinement. Trained on Material3D (80K+ objects with PBR and UVs). It argues texture painters (Text2Tex, SyncMVD, Paint3D) bake highlights and shadows into albedo. — [arXiv 2411.15138](https://arxiv.org/html/2411.15138v1)
- Newer PBR texturing papers: MatLat (2512.17302), UltraTex (2611.24941, baselines against Hunyuan3D 2.1), PacTure (2505.22394), MCMat (2412.14148). — [UltraTex](https://arxiv.org/pdf/2611.24941); [MatLat](https://arxiv.org/pdf/2512.17302)

**LOD / optimization for web**
- gltfpack (meshoptimizer, MIT):
  - `-si R` simplification ratio.
  - KHR_mesh_quantization (three.js r111+).
  - EXT_meshopt_compression `-c/-cc`, plus KHR_meshopt_compression `-cz`; three.js r122+ needs `setMeshoptDecoder`.
  - KTX2/BasisU `-tc` and WebP `-tw` textures.
  - GPU instancing `-mi`.
  - Drops vendor extensions and Draco; experimental Gaussian-splat PLY input.
  - Source: [gltfpack README](https://raw.githubusercontent.com/zeux/meshoptimizer/master/gltf/README.md)

**Rigging**
- UniRig (SIGGRAPH 2025 / TOG, Tsinghua × Tripo): an autoregressive skeleton predictor plus Bone-Point Cross-Attention skinning, trained on Rig-XL (14K+ rigged models). It claims +215% rigging accuracy and +194% motion accuracy over prior methods (self-reported). — [arXiv 2504.12451](https://arxiv.org/html/2504.12451); [GitHub](https://github.com/VAST-AI-Research/UniRig)
- The Meshy API rig (5 credits) and animation (3 per action) are a commercial alternative. — [Meshy pricing](https://docs.meshy.ai/api/pricing.md)

**Segmentation / parts**
- Hunyuan3D-Part P3-SAM (segmentation), PartField (used by PartUV), PartCrafter and OmniPart are covered in §1 and above.

**CAD / B-rep (relevant to jewelry)**
- Zoo Text-to-CAD returns STEP (B-rep) plus glTF. Billing is by server time for generation, and downloading STEP/glTF costs nothing extra. A third party reports 40 free credits/month on the free plan (unverified). — [Zoo billing post](https://zoo.dev/blog/turning-on-billing-for-text-to-cad); [Zoo docs](https://docs.zoo.dev/text-to-cad)
- CADmium (Mila, TMLR Jan 2026): Qwen2.5-Coder-14B with LoRA, generating JSON CAD construction sequences; code, data and models released. — [arXiv 2507.09792](https://arxiv.org/html/2507.09792v3)
- Text-to-CadQuery (~170K text-CadQuery pairs). — [arXiv 2505.06507](https://arxiv.org/html/2505.06507v1)
- Benchmarks: Text2CAD-Bench (arXiv 2605.18430, May 2026; 600 human-curated examples, CadQuery target, public leaderboard) and CADTestBench (arXiv 2605.07807; executable tests). — [Text2CAD-Bench](https://arxiv.org/pdf/2605.18430); [CADTestBench](https://arxiv.org/pdf/2605.07807)

### Inferences
- Plausible open-source factory chain:
  1. Generator (TRELLIS.2 / Hunyuan3D / API)
  2. Cleanup / repair
  3. Decimate or quad retopo (Instant Meshes/QuadWild, or a vendor remesh)
  4. UV (xatlas / PartUV)
  5. Bake or re-texture PBR (TRELLIS.2 texturing / Hunyuan3D-Paint; bake normals from the high-poly)
  6. Rig if articulated (UniRig)
  7. gltfpack for LOD, compression and KTX2 → GLB
- Ordering constraint: retopo, then UV, then texture bake.
- For jewelry (precise, symmetric, thin prongs and settings), mesh generators are weak. A CAD/B-rep path (Zoo, CadQuery LLMs) or parametric templates plus AI texturing/material assignment is likely more appropriate.

### Gaps
- No primary data retrieved for Mixamo, Anything World, RigNet, TEXGen, MeshAnything V2 itself, or the QuadWild repo.
- No primary source found for AI-specific LOD-chain generators; gltfpack documents simplification but no built-in LOD chain in the README read.
- Zoo's 2026 API price per call is unconfirmed.

## 4. Quality evaluation and failure modes

### Takeaway
Human-preference arenas (3D Arena, the vendor "Top 3D AI" arena) and automated hierarchical benchmarks (Hi3DEval) are the main quality signals. Published results are mostly self-reported by model authors. Recurring failure modes: baked lighting in albedo, dense non-production topology, thin structures, and depth hallucinated from shadows.

### Cited Findings
- 3D Arena (arXiv 2506.18787, Jun 2025) is an open pairwise-vote ELO platform for image-to-3D. Gaussian splats beat meshes by 16.6 ELO; textured beats untextured by 144.1 ELO. The HF Space is dylanebert/3d-arena; the live board was not readable in fetch. — [arXiv 2506.18787](https://arxiv.org/html/2506.18787); [HF Space](https://huggingface.co/spaces/dylanebert/3d-arena)
- Hi3DEval (NeurIPS 2025 D&B, arXiv 2508.05609) scores at object and part level and includes material realism (albedo, saturation, metallicness). It uses video-based and 3D-feature scorers, with a dataset Hi3DBench. The 3DTopia 3DGen-Leaderboard HF Space uses it, integrating 3DGen-Bench, for text- and image-to-3D. The full auto-eval pipeline was still being open-sourced. — [arXiv 2508.05609](https://arxiv.org/html/2508.05609v1); [3DGen-Leaderboard](https://huggingface.co/spaces/3DTopia/3DGen-Leaderboard/blob/main/serve/markdown.py)
- arena.ai's "3D" leaderboard ranks code-generated 3D scenes, not image-to-3D. Do not conflate the two. — [arena.ai blog](https://arena.ai/blog/introducing-the-arena-3d-leaderboard)
- Failure modes:
  - Native AI topology is "almost never production-ready" (Tripo blog); reviews cite >500K-triangle meshes with no edge flow. — [Tripo blog](https://www.tripo3d.ai/blog/explore/texture-baking-from-ai-high-poly-to-low-poly)
  - Shadows and lighting in the input image get baked into albedo and even into geometry as bumps or dents. — [3DAI Studio guide](https://www.3daistudio.com/blog/best-way-to-generate-3d-model-from-image-for-game-development)
  - Thin structures (chain-link, spokes, wire mesh) remain difficult. — [3DAI Studio guide](https://www.3daistudio.com/blog/best-way-to-generate-3d-model-from-image-for-game-development)
  - Texture painters bake highlights and shadows, which Material Anything targets. — [arXiv 2411.15138](https://arxiv.org/html/2411.15138v1)
- Printability: in image3d.io's own test, 3 of 4 meshes were watertight; one had 64 non-manifold edges before repair. — [image3d.io](https://image3d.io/compare/hunyuan3d-2-1-vs-trellis-2-2026/)

### Inferences
- A factory needs its own automated QC gate. Candidate checks:
  - watertight / non-manifold
  - triangle count vs budget
  - UV overlap and texel density
  - albedo luminance-variance check for baked lighting
  - thin-feature checks
  - render-based CLIP/VLM scoring or Hi3DEval-style scoring
- Vendor and paper ELO claims should not be trusted without in-house A/B tests on the target asset class (e.g., jewelry).

### Gaps
- No current (Dec 2026) 3D Arena standings were retrieved. GPTEval3D was not researched in this pass. No independent head-to-head of TRELLIS.2 vs Hunyuan3D 3.x vs commercial APIs was found.

## 5. Licensing of outputs and training-data issues

### Takeaway
Output ownership is generally granted to users. Model licences differ sharply:
- MIT: TRELLIS.2, gltfpack
- Apache 2.0: Step1X-3D (reported)
- Revenue-capped: Stability Community, under $1M
- Territory- and MAU-restricted, no training on outputs: Tencent Hunyuan
- Research-only: Roblox Cube RAIL-MS

Training data is largely Objaverse/Sketchfab-derived, with mixed per-asset licences.

### Cited Findings
- TRELLIS.2: MIT. Training configs use Objaverse-XL (Sketchfab). — [README](https://cdn.jsdelivr.net/gh/microsoft/trellis.2@main/README.md)
- Tencent Hunyuan3D:
  - excludes the EU, UK and South Korea
  - >1M MAU needs a licence
  - no rights claimed in outputs
  - outputs may not be used to improve other AI models
  - distillation creates a "Model Derivative"
  - Source: [LICENSE](https://huggingface.co/tencent/Hunyuan3D-2/blob/main/LICENSE)
- Stability SF3D/SPAR3D: free under $1M annual revenue; an Enterprise licence is needed above that. — [HF card](https://huggingface.co/stabilityai/stable-point-aware-3d)
- Roblox Cube3D: research-only RAIL-MS (HF metadata), contradicting Roblox's "OpenRAIL" wording. — [HF discussion](https://huggingface.co/Roblox/cube3d-v0.1/discussions/3/files)
- TripoSG: MIT model, but the default pipeline uses the non-commercial RMBG-1.4. — [creativeainews](https://www.creativeainews.com/articles/best-open-source-ai-3d-models-2026/)
- Meshy outputs: CC BY 4.0 on the free plan; private licence on paid plans; ownership conditional on non-infringing inputs. — [Meshy help](https://help.meshy.ai/en/articles/9992001-can-i-use-my-generated-assets-for-commercial-projects)
- Shutterstock/Edify 3D is marketed as commercially usable and trained on licensed data. — [build.nvidia.com](https://build.nvidia.com/shutterstock/edify-3d/modelcard)
- BLIP-3D's released dataset is drawn from filtered Sketchfab and Software Heritage assets (646K), so asset-level licences vary. — [arXiv 2612.04855](https://arxiv.org/abs/2612.04855)

### Inferences
- Pick generator machines per deployment region and revenue: TRELLIS.2 everywhere; Hunyuan3D not for EU/UK/KR users; Stability only under $1M or with an enterprise licence.
- Outputs from Hunyuan models must not be fed into training an in-house model.
- Copyright protection of purely AI-generated 3D outputs is not addressed by these vendor ToS, which only assign whatever rights exist.

### Gaps
- Did not retrieve Tripo, Rodin or Hunyuan-cloud ToS output clauses, or any 2026 court or regulatory rulings on AI-generated 3D asset copyright.
- Did not verify Objaverse-XL per-asset licence composition from primary sources.
