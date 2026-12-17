# Agentic and Procedural Game Asset Factories (as of 2026-12-17)

Scope: systems where LLM agents or automated pipelines author game assets (3D, materials, animation, 2D, audio, levels/scenes), how studios set up these pipelines, and evidence of real production use. Not covered here: the general software-factory idea and the per-model survey of image-to-3D models (other researchers cover those).

Source-quality note: many 2026 items reached me only through trade press (CG Channel, Digital Production, 80.lv, PC Gamer) or aggregator/explainer sites (voyager.so, strayspark, mcp.film and similar). Where I could not open a primary page (blender.org/lab returned 403, the Autodesk blog returned 403), the note says so. Search snippets were treated as leads, not facts, unless a fetch confirmed them.

---

## 1. LLM agents driving DCC tools and engines (MCP everywhere)

### Takeaway
By late 2026, Model Context Protocol (MCP) has become the standard way to connect agents to content tools. Blender (via Blender Lab), Unity, Unreal (5.8), Maya and 3ds Max (2027.3) and Cascadeur all ship first-party MCP servers, mostly labelled experimental, beta or tech preview. Houdini and Godot are still served by community servers. The community blender-mcp started the trend in 2025 and showed its security risks in 2026 (exec() of LLM code, a repo ownership takeover).

### Cited Findings

**Blender**
- ahujasid/blender-mcp is a community add-on plus MCP server that lets any LLM control Blender. It is not an official Blender product. Reported star counts range widely by snapshot: about 26.8k on star-history, 27–29k in Sept 2026, and 36.1k on one Nov 2026 listing under the name "mcp-for-blender" — [star-history](https://www.star-history.com/ahujasid/blender-mcp/); [Archestra catalog](https://archestra.ai/mcp-catalog/ahujasid__mcp-for-blender).
- Ownership incident, Aug 2026. A "MCPBlender" GitHub org was created 8 Aug 2026. On 9 Aug the creator, Siddharth Ahuja, posted that his "GitHub account was hacked and all my ownership was stripped". blender-mcp (25,701 stars at transfer) and ableton-mcp (2,895) now 301-redirect to MCPBlender/*. The article notes that `execute_blender_code` runs LLM Python through `exec()` with no sandbox, and cites CVE-2026-10661 and CVE-2026-10662. Who controls the org is unknown — [huuush.com, 10 Aug 2026](https://huuush.com/en/blog/security/blender-mcp-github-repository-ownership-takeover). (Single source. I did not verify the CVEs.)
- Blender Lab, the Blender Foundation's experimental group, publishes an official MCP server. Secondary sources report v1.0.0 on 27 Apr 2026 and v1.0.3 as current, Blender 5.1+ required, add-on plus server, docs at blender.org/lab/mcp-server. The official page reportedly warns that it runs AI-written code without guards — [strayspark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026); [drydock.si](https://drydock.si/guides/blender-mcp); [aztech3d setup](https://aztech3d.com/en/guides/blender-official-mcp-setup/). (blender.org/lab returned 403 to my fetch, so I could not confirm on the primary page.)
- Anthropic shipped nine Claude connectors for creative tools, including Blender and Adobe, on 28 Apr 2026. Blender's developers built the Blender connector. It is MCP-based, so other LLMs can use it — [9to5Mac, 28 Apr 2026](https://9to5mac.com/2026/04/28/anthropic-releases-9-new-claude-connectors-for-creative-tools-including-blender-and-adobe/); [Digital Production, 30 Apr 2026](https://digitalproduction.com/2026/04/30/anthropic-funds-blender-ships-claude-connector/).
- Anthropic became a Blender Development Fund Corporate Patron in Apr 2026 (reported at about €240k/yr, aimed at core and Python API work). The move was controversial with users. Blender's CEO said "this is not AI takeover" — [CG Channel, 29 Apr 2026](https://www.cgchannel.com/2026/04/ai-developer-anthropic-becomes-blenders-latest-corporate-patron/); [80.lv](https://80.lv/articles/blender-ceo-on-anthropic-funding-this-is-not-ai-takeover).
- Foundation stance as reported: "no generative AI functionality is currently available or planned to be integrated in Blender" (attributed to Francesco Siddi). The Lab MCP is a separate download — [strayspark](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026) (secondary quote; not verified on blender.org).

**Unreal Engine**
- UE 5.7 added an experimental in-editor AI Assistant (F1 on any UI element; Q&A and C++ help, runs on Epic's service). It does not automate the editor — [Dola AI explainer](https://dolaai.pro/blog/unreal-engine-5-7-ai-assistant); [voyager.so](https://voyager.so/blog/unreal-engine-mcp).
- UE 5.8 (PC Gamer article dated 17 Jun 2026) shipped an experimental Model Context Protocol plugin. Epic's forum post describes it as connecting LLMs to Unreal "for automated asset creation, testing, optimization". It reportedly runs a local HTTP server in the editor (default port 8000, `-ModelContextProtocolPort=N`). Users reported "connection closed" bugs at launch — [PC Gamer, 17 Jun 2026](https://www.pcgamer.com/software/unreal-engine-5-8-launches-with-improved-terrain-and-vegetation-tools-a-lumen-lite-option-for-faster-global-illumination-and-for-the-times-we-now-live-in-an-open-standard-plugin-for-llm-systems/); [UE forum release thread](https://forums.unrealengine.com/t/unreal-engine-5-8-released/2729274); [UE forum bug](https://forums.unrealengine.com/t/5-8-experimental-modelcontextprotocol-mcp-server-instantly-drops-connections/2729488). One report says Epic plans MCP as integral to UE6 — [cryptobriefing](https://cryptobriefing.com/unreal-engine-5-8-mcp-server-support/) (low-quality source; unconfirmed).
- Community UE MCP servers remain common: EngineWire/ChiR24 (UE 5.0–5.9: levels, Blueprints, UI, materials, VFX), ue-mcp, Monolith, ivanmurzak/unreal-mcp — [GitHub ChiR24/Unreal_mcp](https://github.com/ChiR24/Unreal_mcp); [ue-mcp.com](https://ue-mcp.com/).

**Unity**
- Unity 6.2 (Aug 2025) replaced Muse and Sentis with "Unity AI". Assistant replaced Muse Chat; Generators replaced Muse Sprite, Texture and Animate; Sentis became the Inference Engine. It uses a points model with no separate $30/mo Muse subscription — [CG Channel, Aug 2025](https://www.cgchannel.com/2025/08/unity-rolls-out-unity-ai-in-unity-6-2/); [Digital Production, 22 Aug 2025](https://digitalproduction.com/2025/08/22/unity-6-2-welcomes-ai-but-pace-caution-user-liability-on-copyright/).
- Unity AI open beta for all Unity 6 developers (blog of 11 May 2026). The Unity MCP Server lets any MCP agent read and modify the scene hierarchy, create, edit and delete GameObjects, edit C# scripts, read the console, read and write component values, and inspect build settings. Projects can register custom C# MCP tools. The first connection from an agent shows a "Pending Connection" that the developer must Accept. Supported clients include Claude Code, Cursor, Windsurf, Claude Desktop and VS Code Copilot. Separate Generators exist: UI, 3D Object, Material, Cubemap and Sprite — [Unity blog, 11 May 2026](https://unity.com/blog/unity-ai-mcp-how-to-get-started).
- The AI Gateway lets you bring your own model subscriptions into the Editor (Pro/Enterprise/Industry; Personal gets a trial). Third-party agents via the Gateway do not use Unity credits. Unity says the "Unity AI" brand name is being retired and the tools are "still in beta" — [Unity AI product page](https://unity.com/products/ai); [Unity get-started blog](https://unity.com/blog/unity-ai-how-to-get-started).

**Autodesk Maya / 3ds Max**
- Maya 2027.3 (Nov 2026) added an integrated MCP Server (Tech Preview) so Claude, ChatGPT and others can control Maya. 3ds Max got the same. The server runs locally. A read-only mode limits clients to scene inspection. In 3ds Max, the user confirms every suggested MAXScript before it runs. The built-in Autodesk Assistant (introduced in Maya 2027) can now modify scenes as well as inspect them. Assistant and MCP are included in the host subscription; external agent costs are separate — [CG Channel, Nov 2026](https://www.cgchannel.com/2026/11/autodesk-releases-maya-2027-3/); [Digital Production, 20 Nov 2026](https://digitalproduction.com/2026/11/20/maya-3ds-max-mcp-arnold-viewport/); [Autodesk Assistant for Maya docs](https://help.autodesk.com/cloudhelp/2027/ENU/Maya-Assistant/files/MAYA_ASSISTANT.html). (The Autodesk blog returned 403 to my fetch.)

**Houdini / SideFX**
- No official general SideFX MCP server was found. Houdini's built-in ML nodes (ML Train Regression / Style Transfer / OIDN) build datasets and train networks driven by PDG. Houdini 21 added user-defined architectures declared in Python — [voyager.so Houdini](https://voyager.so/resources/apps/houdini).
- Community MCP servers: fxhoudinimcp (198 tools, including 12 PDG/TOPs tools for cooking, work items and schedulers; tested on Houdini 20.5/21/22) — [GitHub healkeiser/fxhoudinimcp](https://github.com/healkeiser/fxhoudinimcp); [PyPI 2.11.0](https://pypi.org/project/fxhoudinimcp/2.11.0/). NodeArchitect builds HDAs from natural language — [SideFX forum](https://www.sidefx.com/forum/topic/103890/). houdini-bridge-mcp uses only typed tools with no arbitrary-code path — [mcpservers.org](https://mcpservers.org/servers/eviscerations/houdini-bridge-mcp).
- SideFX's own position is set out in a talk titled "AI Inside Houdini, Not Instead of It" — [SideFX Houdini Talks](https://www.sidefx.com/learn/talks/ai-inside-houdini-not-instead-of-it/).

**Godot**
- No first-party MCP server. The main community server, godot-ai (MIT), connects Claude Code, Codex and Cursor to a live Godot 4.7+ editor and is on the Godot Asset Library/Store — [GitHub hi-godot/godot-ai](https://github.com/hi-godot/godot-ai); [PyPI](https://pypi.org/project/godot-ai/). No Godot Foundation AI policy found.

**Roblox**
- Cube Foundation Model introduced Mar 2025. "4D generation" beta announced 4 Feb 2026 (Anupam Singh, SVP Eng). Players type a prompt in-experience and get a functional object. Schemas split objects into parts: Car-5 (body plus four named wheel MeshParts) and Body-1 (any single mesh). Scripts are retargeted to each generated object's dimensions. In early access, the game Wish Master generated over 160,000 objects, and players using 4D averaged 64% more play time. Roblox is building an "open-vocabulary schema system", and its eventual goal is full scenes (assets, environments, code, animations) from prompts. "Real-time dreaming" world-model research was demoed by CEO Baszucki — [Roblox newsroom, 4 Feb 2026](https://about.roblox.com/newsroom/2026/02/accelerating-creation-powered-roblox-cube-foundation-model).

**Cascadeur (animation DCC)**
- Cascadeur 2026.3 adds MCP plus Python API expansion, so Claude Code and other agents can drive it. It also adds MetaHuman facial animation (alpha) and creature and mocap-cleanup tools — [Cascadeur blog](https://cascadeur.com/blog/view/cascadeur-2026-3-mcp-facial-animation-creature-animation).

**Adobe Substance 3D / NVIDIA**
- Substance 3D Sampler text-to-texture (Firefly) has been in beta since Mar 2024. Adobe says it was trained on licensed and public-domain content — [Adobe newsroom 2024](https://news.adobe.com/news/news-details/2024/adobe-brings-firefly-generative-ai-into-substance-3d-workflows/default.aspx). A May 2026 community thread reports text-to-material in Sampler v6, but users could not consistently find it — [Adobe community](https://community.adobe.com/questions-69/where-is-texture-prompt-to-material-feature-1560478). The Substance 3D Viewer has a Generate (text-to-3D) workspace — [Adobe help](https://helpx.adobe.com/substance-3d-viewer/interface/generate-workspace.html).
- NVIDIA ACE is mainly used for runtime characters, not authoring assets: inZOI "Smart Zoi" and PUBG Ally (test via PUBG Arcade from early 2026; Ally Duo beta until 30 Jun). Other named adopters: NARAKA mobile PC, MIR5 — [NVIDIA GeForce news](https://www.nvidia.com/en-eu/geforce/news/nvidia-ace-autonomous-ai-companions-pubg-naraka-bladepoint/); [NVIDIA JP PUBG Ally beta](https://www.nvidia.com/ja-jp/geforce/news/pubg-ally-ai-teammate-beta-available-now/).

### Inferences
- The "agent drives DCC" layer is now a commodity. Every major DCC or engine exposes scene read/write plus script execution over MCP, so differentiation is moving to safety (typed tools vs exec, read-only modes, per-script approval) and to which project-specific tools a studio registers (Unity custom C# tools, Houdini HDAs).
- Two safety patterns are emerging: (a) arbitrary-code MCPs (blender-mcp, Blender Lab, fxhoudinimcp) that are powerful but risky, and (b) typed or approval-gated tools (houdini-bridge-mcp, 3ds Max per-script confirm, Maya read-only, Unity Pending Connection). Production factories will likely want (b) plus sandboxed headless workers.
- Roblox's schema approach (parts plus behaviours plus script retargeting) is the clearest public example of generating functional assets, not static meshes. That is a key requirement for game asset factories.

### Gaps
- Could not open blender.org/lab/mcp-server or the Autodesk M&E blog (403), so Blender Lab version and date details and Autodesk's exact wording are secondary-sourced.
- No official Epic MCP tool list found (the UE 5.8 release-notes fetch did not include the MCP section).
- No 2026 Adobe Substance AI announcement was confirmed. No first-party Omniverse/USD gen-AI asset-pipeline information was gathered.
- The Blender MCP CVE numbers and current repo control are unverified.

---

## 2. Code-as-asset: LLMs writing procedural geometry, plus procedural generators

### Takeaway
Research has converged on "LLM writes Blender Python (or CAD code), renders, a VLM critiques, the LLM repairs". These outputs are editable, parametric and dataset-free. Infinigen shows the purely procedural (no-ML) end of the spectrum at photoreal quality. The 2026 literature is now about benchmarks and multi-agent scene-scale versions.

### Cited Findings
- **3D-GPT** (Sun et al., Oct 2023): training-free LLM agents that generate Python code to control Blender procedural modeling (via Infinigen) — [arXiv 2310.12945](https://arxiv.org/html/2310.12945v2).
- **SceneCraft** (Hu et al., ICML 2024): an LLM agent that converts text into Blender Python. It plans a scene graph blueprint, turns it into numeric layout constraints, and handles scenes with up to ~100 assets. It uses a VLM-in-the-loop for refinement and library learning — [arXiv 2403.01248](https://arxiv.org/abs/2403.01248); [PMLR](https://proceedings.mlr.press/v235/hu24g.html).
- **BlenderAlchemy** (Huang, Yang, Guibas, Stanford, 2024): edits an existing Blender state toward a language or reference-image intent by iteratively refining a Blender Python program, with GPT-4V/Gemini as the vision loop — [arXiv 2404.17672](https://arxiv.org/pdf/2404.17672).
- **LL3M** (Lu, Chen, Dinh, Lang, Holtzman, Hanocka, UChicago; arXiv 11 Aug 2025): multi-agent planner, retrieval (BlenderRAG) and coder agents write Blender code. A VLM critic reviews multi-view renders. No 3D datasets or finetuning needed. Supports co-creative natural-language edits. Code at threedle/ll3m — [arXiv 2508.08228](https://arxiv.org/abs/2508.08228); [project page](https://threedle.github.io/ll3m); [GitHub](https://github.com/threedle/ll3m).
- **MeshCoder** (Dai et al., NeurIPS 2025): turns point clouds into editable Blender Python scripts. The authors built a dataset of ~1M objects in 41 categories and trained a multimodal LLM on it — [arXiv 2508.14879](https://arxiv.org/html/2508.14879v1); [NeurIPS](https://neurips.cc/virtual/2025/poster/117054).
- **ShapeCraft** (Oct 2025): LLM agents for structured, textured, interactive 3D modeling — [arXiv 2510.17603](https://arxiv.org/pdf/2510.17603).
- 2026 follow-ons at scene scale and for benchmarks: SimWorlds, a multi-agent system for dynamic 3D scenes — [arXiv 2607.01766](https://arxiv.org/pdf/2607.01766); 3DCodeVerse, "3D worlds as code" — [arXiv 2610.22341](https://arxiv.org/html/2610.22341v1); ReWorldBench, which evaluates code-based reconstruction and editing of realistic scenes — [arXiv 2611.36206](https://arxiv.org/pdf/2611.36206). (Titles only; I did not read these.)
- **Infinigen Indoors** (Raistrick et al., CVPR 2024): Blender-based, 100% procedural photoreal interiors with no external assets. Ships in Infinigen ≥1.4.0, BSD-3 licence. A constraint solver handles layouts — [arXiv 2406.11824](https://arxiv.org/html/2406.11824v1); [CG Channel](https://www.cgchannel.com/2025/06/open-source-tool-infinigen-indoors-generates-procedural-3d-interiors/); [Infinigen docs "Hello Room"](https://infinigen.cs.princeton.edu/docs/latest/HelloRoom.html). AWS Deadline Cloud documents an Infinigen render-farm job bundle, which shows batch-farm use — [AWS docs](https://docs.aws.amazon.com/deadline-cloud/latest/developerguide/examples-jb-infinigen.html).

### Inferences
- The shared architecture is plan → retrieve API docs → write code → execute headless → render N views → VLM critique → patch code. The same loop sits behind production MCP agents in section 1, so research methods carry over directly to studio tooling.
- Code-as-asset output is parametric and diffable, which suits versioning and procedural variation better than neural meshes. It is currently strongest for hard-surface, props and layout, not organic or detailed sculpted assets (inferred from the categories and examples these papers show).

### Gaps
- CAD-Recode was not found in my searches. I have no production-use evidence of LL3M, SceneCraft or MeshCoder style systems in shipped games.

---

## 3. Scene / world generation

### Takeaway
World models (Genie 3) are interactive video, not exportable assets. Marble and HunyuanWorld produce exportable splats and meshes, but reviewers judge their meshes below production quality. LLM layout agents over asset libraries (Holodeck) and procedural systems remain the practical route to editable levels.

### Cited Findings
- **World Labs Marble**: exports Gaussian splats (PLY, free) and collider meshes (GLB). High-quality mesh export is paid (~$2.80 per a third-party guide). Docs list splat import guides for Unreal, Unity, Blender and Houdini. NVIDIA shows Marble → Isaac Sim for robotics environments — [NVIDIA dev blog](https://developer.nvidia.com/blog/simulate-robotic-environments-faster-with-nvidia-isaac-sim-and-world-labs-marble/); [World Labs docs llms.txt](https://docs.worldlabs.ai/llms.txt); [Marble blog](https://worldlabs.ai/blog/marble-world-model). Hands-on review: splat-derived meshes are poor and no substitute for modelling — [design4real](https://design4real.de/en/world-labs-marble-practical-test/). One listing claims Marble shuts down on 8 Jan 2027 — [gamedevaitools](https://gamedevaitools.com/tools/world-labs-marble/) (**unverified single source; conflicts with other coverage**).
- **Google Genie 3 / Project Genie**: Project Genie (a Google Labs web app) launched 29 Jan 2026 for US Google AI Ultra subscribers, reportedly widening to eligible subscribers worldwide in May 2026. Sessions are capped at 60 seconds. No public API or SDK, no asset export — [Wikipedia: Project Genie](https://en.wikipedia.org/wiki/Project_Genie_(website)); [DataCamp guide](https://www.datacamp.com/tutorial/google-genie-3-guide). A Genie 4 announcement on 27 Oct 2026 is reported by one encyclopedia source — [Wikipedia: Genie](https://en.wikipedia.org/wiki/Genie_(world_model)) (unverified).
- **Tencent HunyuanWorld 1.0** (Jul 2025): text or image → explorable 3D world with mesh export (Draco) for CG pipelines. It is built on Flux. The licence is "tencent-hunyuanworld-1.0-community", not OSI open source — [arXiv 2507.21809](https://arxiv.org/abs/2507.21809); [HF card](https://huggingface.co/tencent/HunyuanWorld-1).
- **Tencent Hy3D / HY 3D Studio**: HY 3D Studio launched globally in Mar 2026 as an image → mesh → topology → UV → texture → rig → animate chain (promotional source) — [quasa.io](https://quasa.io/media/tencent-launches-hy-3d-studio-globally-a-game-changer-for-automated-3d-pipelines). Hy3D 3.6 (late Nov 2026) targets high-poly plus PBR via API and is not open-weights — [retailnews.asia](https://retailnews.asia/tencent-releases-hy3d-3-6-for-commercial-3d-production); [asiadaily](https://asiadaily.org/news/20692/).
- **Holodeck** (Penn/AI2, CVPR 2024): GPT-4 plans the scene and populates it from Objaverse on AI2-THOR. About $0.2 per room at the time — [arXiv 2312.09067](https://arxiv.org/abs/2312.09067).
- **Tencent GDC 2026**: Tencent AI Summit sessions on "multi-agent scene layout reasoning" and "intent-driven scene editors". ASI World is an AI content pipeline split into narrative, scene and asset stages, claimed to generate a full SRPG from one prompt over an extended session — [Tencent Games PR, 6 Mar 2026](https://tools.prnewswire.com/en-us/live/20823/release/20260306EN03327).
- **Roblox** states the eventual goal of full-scene generation (assets, environments, code, animations) from prompts, plus "real-time dreaming" world-model research — [Roblox newsroom, 4 Feb 2026](https://about.roblox.com/newsroom/2026/02/accelerating-creation-powered-roblox-cube-foundation-model).

### Inferences
- For game factories, the usable output today is (a) splat backdrops or skyboxes plus coarse colliders from Marble or HunyuanWorld, or (b) layout graphs placed over curated asset libraries (Holodeck/SceneCraft style). Interactive world models are previs and ideation tools, not asset sources.

### Gaps
- Did not cover Hunyuan3D-Omni, Meta's 3D generation work, or SpatialLM in depth (overlaps with the image-to-3D survey; not searched due to budget).
- Marble's status in 2027 and Genie 4 need checking on the primary pages.

---

## 4. Other asset types: textures/materials, 2D sprites, animation, audio, NPCs

### Takeaway
2D art is where AI is most used in shipped games: about 63–76% of Steam AI disclosures cite art. Engines and DCCs now bundle sprite, texture and material generators. Animation is moving to AI posing and inbetweening plus text-to-motion. Voice/TTS is the most contested use. Runtime NPCs (ACE, Ubisoft Teammates) are still mostly betas.

### Cited Findings
- **2D/sprites**: Layer.ai raised $6.5M seed in May 2025 (Arcadia, a Zacconi-linked vehicle) and says 200+ studios use it, including Zynga, SciPlay and Huuuge — [SiliconANGLE, 14 May 2025](https://siliconangle.com/2025/05/14/layer-raises-6-5m-ai-powered-video-game-production-tools/); [BusinessWire](https://www.businesswire.com/news/home/20250514458900/en). Scenario lets studios train custom style generators on their own art; it raised a $6M seed in Jan 2023 (CB Insights says $11.5M total) — [TechCrunch, 19 Jan 2023](https://techcrunch.com/2023/01/19/scenario-lands-6m-for-its-ai-platform-that-generates-game-art-assets); [CB Insights](https://www.cbinsights.com/company/scenario/financials). Unity's built-in Sprite, Material, Cubemap, UI and 3D Object Generators — [Unity blog, 11 May 2026](https://unity.com/blog/unity-ai-mcp-how-to-get-started).
- **Textures/materials**: Adobe Substance Sampler text-to-texture (see section 1). Unity Material Generator (above).
- **Animation**:
  - Cascadeur 2026.1 (Apr 2026): AI Root Motion and Unreal Live Link. 2026.2 (Aug 2026): better quadruped AutoPosing, "Motion Generation" and AI inbetweening on larger datasets. 2026.3 adds MCP — [CG Channel, 6 Aug 2026](https://www.cgchannel.com/2026/08/nekki-releases-cascadeur-2026-2-with-animation-layers/); [Digital Production, 9 Apr 2026](https://digitalproduction.com/2026/04/09/cascadeur-2026-1-adds-unreal-live-link-filament-rendering-and-ai-root-motion.md); [Cascadeur blog](https://cascadeur.com/blog/view/cascadeur-2026-3-mcp-facial-animation-creature-animation).
  - Rokoko Create (Apr 2026): free browser text-to-animation, 5 FBX exports a month — [CG Channel, 3 Apr 2026](https://www.cgchannel.com/2026/04/rokoko-create-generates-full-body-animations-for-free/).
  - Animcraft 6.0 adds text-to-animation based on NVIDIA Kimodo (a kinematic motion diffusion model trained on ~700 h of optical mocap) — [Digital Production, 14 Sep 2026](https://digitalproduction.com/2026/09/14/animcraft-6-0-adds-ai-rigging-and-kimodo/).
  - Tencent's in-house VISVISE suite covers 3D animation generation, auto-rigging, auto-skinning, modelling and asset management. MoreFun Studios showed AI-generated kung-fu motions at GDC 2026 — [Tencent PR, 6 Mar 2026](https://tools.prnewswire.com/en-us/live/20823/release/20260306EN03327).
  - Embark uses reinforcement learning for multi-legged drone locomotion in Arc Raiders — [PC Gamer](https://pcgamer.com/gaming-industry/arc-raiders-use-of-ai-highlights-the-tension-and-confusion-over-where-machine-learning-ends-and-generative-ai-begins).
- **Voice/audio**: Embark uses TTS trained on hired actors' performances for many voice lines in The Finals and Arc Raiders. The audio director said recording everything was impractical. Embark says it won't "open the floodgates" for all AI. Nexon's CEO said people should assume every game company uses AI — [PC Gamer](https://www.pcgamer.com/games/third-person-shooter/there-was-some-really-fair-criticism-arc-raiders-devs-understand-why-players-were-so-upset-about-its-ai-use-but-admit-that-it-was-too-impractical-to-record-every-voice-line/); [PCGamesN](https://www.pcgamesn.com/arc-raiders/ai-usage-following-success-embark-interview); [GamesRadar](https://www.gamesradar.com/games/third-person-shooter/after-arc-raiders-ai-voice-actor-controversy-owner-nexon-says-people-should-just-assume-every-game-company-is-now-using-ai).
- **NPCs/runtime**: Ubisoft "Teammates" was announced 21 Nov 2025 as a playable gen-AI R&D experiment (voice-commanded squadmates) — [Game Developer](https://www.gamedeveloper.com/business/ubisoft-s-first-playable-generative-ai-experience-is-an-r-d-experiment-called-teammates-); [Ubisoft PR PDF](https://staticctf.ubisoft.com/8aefmxkxpxwl/2QCAorjku7w7gH1LGORV3t/6e8f347be3ecab7daa4769e5300086bc/Ubisoft_Unveils_%C3%A2__Teammates%C3%A2____Its_First_Playable_Generative_AI_Experience_Through_Closed_Player_Testing.pdf). The team reportedly became a subsidiary, "Motherbrain" (dates inconsistent across sources) — [frnt.com](https://frnt.com/story/91996/ubisoft-launches-motherbrain-subsidiary-to-advance-generative-ai-in-gaming). NetEase's Where Winds Meet uses gen-AI for NPC conversations and face generation — [Gfinity](https://www.gfinityesports.com/article/netease-defies-anti-ai-sentiment-with-full-pipeline-integration).

### Inferences
- Texture, sprite and material generation is now a bundled feature, not a standalone product category. Standalone 2D vendors (Scenario, Layer) differentiate on style-locked custom models and studio workflow.

### Gaps
- ElevenLabs SFX use in games, Move.ai, Kinetix, Uthana and Leonardo: no reliable 2026 information found within budget.

---

## 5. Studio adoption, labour/legal controversy, quality gates

### Takeaway
By Oct–Nov 2026, about half of new Steam releases disclosed gen-AI. Disclosure concentrates in small, cheap, low-review games. Big studios use AI (Activision, Embark, Tencent, NetEase, Krafton) but are punished publicly when low-quality output leaks (Black Ops 7 calling cards, Clair Obscur placeholder textures). Developer sentiment is majority negative even as usage rises.

### Cited Findings

**Steam disclosure statistics**
- Sulka Haro census (4 Nov 2026): 65,287 Steam games from Jul 2023 to 2 Nov 2026. October 2026: 1,982 of 3,897 new releases (~51%) disclosed AI; a Reddit analysis counted 49.9%. The growth pace rose from ~1.3 to ~2.5 points per month. AI-disclosed games make up 68% of monthly volume growth. In Oct 2026, AI debuts (1,466) outnumbered non-AI debuts (1,326) for the first time — [Sulka Haro Substack, 4 Nov 2026](https://fragwyz.substack.com/p/half-of-new-steam-games-now-disclose).
- Same source on commercial outcomes: AI games were ~42% of launches but ~12% of sales last quarter. The top two AI titles made 83–92% of AI revenue in mature quarters. Median AI-game price is $4.99. Average positive reviews: 76.4% vs 81.5%. 160 games added a disclosure after launch and 105 removed one, with removal more common among bigger games (2.5% at 100+ reviews) — [Sulka Haro](https://fragwyz.substack.com/p/half-of-new-steam-games-now-disclose).
- Of 2,502 October 2026 Next Fest demos disclosing AI, 76% mentioned art and 0.3% said the game was "substantially AI-built". Demo disclosure share: 21% (Feb), 26% (Jun), ~34% (Oct) per GameDiscoverCo — [Sulka Haro](https://fragwyz.substack.com/p/half-of-new-steam-games-now-disclose).
- Bazzaz and Cooper (arXiv, Aug 2026; 508,192 reviews): AI-disclosing games were recommended 68.4% of the time vs 86.3% for procedural-generation games. Players past two hours recommended AI games 79.5% of the time — cited in [Sulka Haro](https://fragwyz.substack.com/p/half-of-new-steam-games-now-disclose).
- Other trackers: 47% of 2026 titles with fewer than 10 reviews disclose vs 14% with 1,000+ reviews — [finalboss.io](https://finalboss.io/steam-ai-disclosures-hit-49-9-what-buyers-should-check). Art is 63% of disclosures — [Academynet](https://academynet.org/article/nearly-half-of-new-steam-releases-disclose-generative-ai-content). About 3% generate content live — [Dexerto](https://www.dexerto.com/gaming/almost-half-of-all-new-steam-games-use-ai-now-3423933/). Steam data missing flags since late Oct 2026 — [pcgame.com](https://www.pcgame.com/steam-ai-statistics). (Aggregators; figures vary by method.)
- Valve's disclosure form, clarified mid-Jan 2026: it covers AI content players consume (shipped assets, marketing), not efficiency tools such as coding assistants. It keeps the pre-generated vs live-generated split; live-generated content must describe its guardrails; there is an overlay report button — [PC Gamer](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/); [TechPowerUp, 16 Jan 2026](https://www.techpowerup.com/345302/steam-ai-disclosure-gets-clarification-for-ai-in-dev-tools).

**Developer surveys**
- GDC State of the Industry (Jan 2026; ~2,300 respondents): 36% use gen-AI and 52% think it has a negative impact on the industry, up from 30% and 18% in prior years — [GDC](https://gdconf.com/article/gdc-2026-state-of-the-game-industry-reveals-impact-of-layoffs-generative-ai-and-more/); [Game Developer](https://www.gamedeveloper.com/business/layoffs-ai-and-next-gen-what-2-600-game-professionals-told-gdc-this-year). A Nov 2026 GDC report: 40% use and 55% negative, 2,600+ respondents — [GamingOnLinux, Nov 2026](https://www.gamingonlinux.com/2026/11/gdc-november-2026-survey-shows-40-percent-of-developers-using-generative-ai/); [PC Gamer](https://pcgamer.com/software/ai/40-percent-of-game-developers-use-generative-ai-according-to-a-new-report-but-more-than-half-reckon-the-technology-has-a-negative-impact-on-the-games-industry). Contradicted by the Game Developer Collective/Omdia survey: 29% in early 2026 vs 36% in early 2025 — [Outlook Respawn](https://respawn.outlookindia.com/gaming/gaming-news/survey-indicates-falling-generative-ai-use-among-game-developers).

**Specific studios**
- **Activision**: Steam pages for Black Ops 6, Warzone and Black Ops 7 state "Our team uses generative AI tools to help develop some in game assets". No asset list was given. Black Ops 7's AI-looking calling cards drew backlash (Nov 2025) — [PC Gamer](https://www.pcgamer.com/games/call-of-duty/call-of-duty-admits-its-using-generative-ai-to-help-develop-some-in-game-assets-and-suddenly-all-those-poorly-made-calling-cards-make-sense); [PCGamesN](https://www.pcgamesn.com/call-of-duty-black-ops-7/ai-assets-steam-disclosure).
- **Sandfall (Clair Obscur: Expedition 33)**: the Indie Game Awards rescinded Game of the Year and Best Debut (Dec 2025) after gen-AI placeholder textures shipped. The studio says they were patched out after slipping through QA — [Yahoo/IGN syndication](https://tech.yahoo.com/gaming/articles/indie-game-awards-strips-clair-111710724.html).
- **Larian**: in Dec 2025, CEO Swen Vincke said gen-AI was used for concept art, presentations and placeholder text. After backlash, he said there will be no gen-AI art in Divinity — [Notebookcheck](https://www.notebookcheck.net/Larian-Studios-walks-back-generative-AI-use-in-Divinity-after-fan-backlash-clarifies-future-AI-role.1201780.0.html); [Malay Mail, 10 Jan 2026](https://www.malaymail.com/news/tech-gadgets/2026/01/10/award-winning-baldurs-gate-studio-rejects-ai-art-for-new-divinity-project-amid-industry-backlash/204895).
- **Embark**: TTS voices and RL locomotion, as in section 4.
- **Krafton**: declared "AI First" in Oct 2025, with ~100B won (~$70M) for a GPU cluster for agentic AI and ~30B won a year from 2026 for employee AI tools — [PC Gamer](https://www.pcgamer.com/software/ai/krafton-is-now-an-ai-first-company-will-spend-usd70-million-on-a-gpu-cluster-to-serve-as-the-foundation-for-accelerating-the-implementation-of-agentic-ai); [Asiae, 23 Oct 2025](https://www.asiae.co.kr/en/article/2025102311585579811). NHN Cloud was picked to run 1,000+ Blackwell Ultra GPUs (Jan 2026) — [Asiae, Jan 2026](https://www.asiae.co.kr/en/article/2026011909511400121). In Dec 2026 the board approved 527B won more, including a "KRAFTON GRID" data-centre subsidiary — [MT, 1 Dec 2026](https://www.mt.co.kr/en/tech/2026/12/01/2026120116185334590).
- **Tencent**: GDC 2026 Machine Learning Summit talk "The Scalable Game Asset-Assisted Production Pipeline of Honor of Kings" (TiMi). VISVISE suite. ASI World pipeline. The Tencent AI Summit covered "bottlenecks in large-scale production" — [Tencent PR, 6 Mar 2026](https://tools.prnewswire.com/en-us/live/20823/release/20260306EN03327).
- **NetEase**: Feb 2026 reports (via Suda51) that NetEase banned gen-AI were denied by NetEase ("did not occur") — [GamesRadar](https://www.gamesradar.com/games/marvel-rivals-owner-netease-says-heck-no-we-didnt-shut-down-our-ai-department-or-warn-devs-off-it-the-situation-described-did-not-occur). Its earnings claim AI integration across concept, art, 3D assets, animation and QA — [Insider Gaming](https://insider-gaming.com/netease-praises-ai-integration-in-latest-earnings-update/). GDC session: "LifeAfter: AIGC paradigm change in mobile game art production" — [GDC schedule](https://schedule.gdconf.com/session/lifeafter-aigc-paradigm-change-in-mobile-game-art-production/915039).
- **Ubisoft**: Teammates and Motherbrain (section 4). Ubisoft says teams decide whether AI fits — [droidfeats](https://droidfeats.com/ubisoft-says-generative-ai-is-optional-for-its-game-teams/). A claim that "non-use needs explanation" comes only from [BigGo Finance](https://finance.biggo.com/news/7d148d3d-e0d1-4318-af5f-abe5dd541385) (**unverified; conflicting**).

**Labour/legal**
- SAG-AFTRA Interactive Media Agreement (ratified Jul 2025, 95.04%) ended the ~year-long strike. It requires consent and disclosure for digital replicas, including "Independently Created Digital Replicas". Real-time generation must be disclosed and pays at least 7.5× scale. Replica usage reports are required — [TheWrap](https://www.thewrap.com/sag-aftra-video-game-deal-details/); [Davis+Gilbert](https://www.dglaw.com/sag-aftras-new-video-game-agreement/).
- Unity's 6.2 terms put copyright liability for AI output on users — [Digital Production, 22 Aug 2025](https://digitalproduction.com/2025/08/22/unity-6-2-welcomes-ai-but-pace-caution-user-liability-on-copyright/).

### Inferences
- The industry's quality gate failures are public: Clair Obscur and Black Ops 7 both came from placeholder or secondary gen-AI assets escaping QA. Any asset factory needs provenance tags on every asset (AI vs human, model, prompt) so that placeholders can be found and replaced before ship, and so Steam/SAG-AFTRA disclosures can be produced automatically.
- Revenue concentration (AI games ~12% of sales) and lower review scores suggest mass-produced AI asset volume is not yet converting into commercial success. The upside goes to established studios using AI behind the scenes, not to fully AI-built games.

### Gaps
- No quantitative productivity numbers from any AAA studio (Tencent and NetEase claims are qualitative).
- The "Totally Human" Steam analysis named in the brief was not found.
- The Ubisoft internal policy and Motherbrain dates are unconfirmed.

---

## 6. Pipeline architecture patterns (batch generation, auto-validation, catalogs, versioning, approval)

### Takeaway
The recurring architecture is: an orchestrator agent, typed or approval-gated DCC tools via MCP, headless batch workers (PDG/TOPs, render farms), automated multi-view render-and-judge by VLMs, schema/part constraints for functional assets, then human approval and provenance metadata. Exchange formats are glTF/GLB for runtime and splat PLY for worlds. USD is assumed for DCC interchange, but I found no 2026 primary evidence for it.

### Cited Findings
- **Render-and-judge (VLM QA)**:
  - Gen3DEval (CVPR 2025, Meta) fine-tunes a vision LLM for pairwise comparison of multi-view RGB and normal renders, scoring appearance, surface quality and text fidelity, with Elo-style rankings that align with human judgment — [arXiv 2504.08125](https://arxiv.org/html/2504.08125v1).
  - A cross-model VLM-judge protocol (Jun 2026) uses a fixed 24-view headless render rig, two independent open judge families (Cohen's κ ≈ 0.83) and position-bias correction. It finds cheap proxy metrics fall short — [arXiv 2606.18451](https://arxiv.org/abs/2606.18451).
  - 3D-DefectBench (Jul 2026) uses nine binary defect labels covering geometry, texture and prompt adherence. Six-view RGB is about as good as denser inputs with depth or normals — [arXiv 2607.10826](https://arxiv.org/abs/2607.10826).
  - The LL3M and BlenderAlchemy critics use the same loop inside generation — [arXiv 2508.08228](https://arxiv.org/abs/2508.08228).
- **Batch orchestration**:
  - Houdini PDG/TOPs, exposed to agents via fxhoudinimcp's 12 PDG tools (cook, work items, schedulers) — [GitHub](https://github.com/healkeiser/fxhoudinimcp).
  - Infinigen as AWS Deadline Cloud job bundles — [AWS docs](https://docs.aws.amazon.com/deadline-cloud/latest/developerguide/examples-jb-infinigen.html).
  - Tencent ASI World stages narrative → scene → asset — [Tencent PR](https://tools.prnewswire.com/en-us/live/20823/release/20260306EN03327).
- **Functional constraints**: Roblox schemas (named MeshParts) plus script retargeting — [Roblox newsroom](https://about.roblox.com/newsroom/2026/02/accelerating-creation-powered-roblox-cube-foundation-model).
- **Approval/permission gates**:
  - Unity MCP "Pending Connection" accept — [Unity blog](https://unity.com/blog/unity-ai-mcp-how-to-get-started).
  - 3ds Max confirms each MAXScript; Maya MCP read-only mode — [Digital Production, 20 Nov 2026](https://digitalproduction.com/2026/11/20/maya-3ds-max-mcp-arnold-viewport/).
  - Typed, no-exec Houdini MCP — [mcpservers.org](https://mcpservers.org/servers/eviscerations/houdini-bridge-mcp).
  - The Blender Lab warning to use a machine without sensitive data — [strayspark](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026).
- **Catalog/DAM**: Tencent VISVISE includes digital asset management alongside generation — [Tencent PR](https://tools.prnewswire.com/en-us/live/20823/release/20260306EN03327).
- **Formats**: Marble exports PLY splats and GLB colliders — [NVIDIA](https://developer.nvidia.com/blog/simulate-robotic-environments-faster-with-nvidia-isaac-sim-and-world-labs-marble/). HunyuanWorld exports Draco-compressed meshes — [arXiv 2507.21809](https://arxiv.org/abs/2507.21809). Rokoko Create exports FBX — [CG Channel](https://www.cgchannel.com/2026/04/rokoko-create-generates-full-body-animations-for-free/).
- **Human-in-the-loop as the norm in vendor docs**: Tencent Cloud guides present Hunyuan outputs as starting points refined in Blender or Maya before export to Unreal or Unity — [Tencent Cloud techpedia](https://www.tencentcloud.com/techpedia/146576?lang=en).

### Inferences
- A defensible "asset factory" reference design, synthesised from the above:
  1. Brief/spec with a schema (parts, budgets, style ref).
  2. Generator stage (code-as-asset agent, image→3D model, or procedural HDA), run as batch work items.
  3. Automatic validation: technical checks (tri count, UVs, manifoldness, naming, scale) plus a 6–24-view VLM judge with bias correction.
  4. Provenance metadata (model, prompt, licence, AI flag) in the catalog.
  5. Human approval gate before promotion.
  6. Export to glTF/USD and the engine via MCP (Unity/UE) with approval prompts.
- The VLM-judge literature (2026) shows judges are sensitive to render setup and presentation order. A factory should fix its render rig and use pairwise or bias-corrected judging, not a single absolute score.

### Gaps
- No primary 2026 source found on USD-based AI asset pipelines (NVIDIA Omniverse/OpenUSD) or on glTF validation in AI pipelines. These are inferred standards, not evidenced.
- No public studio post-mortem describes a full end-to-end automated asset factory with metrics. The closest are Tencent and NetEase GDC talk titles, whose content I could not access.
