# Software factories (AI-agent sense) — concept, players, practices, evidence (as of 2026-12-17)

Source-quality legend: **[P]** = primary source fetched and read; **[S]** = secondary/aggregator (vendor blog, curated list, search summary), not checked against the primary. The curated list `varun1505/awesome-software-factories` is used as an index; its entries are [S] unless re-checked.

## 1. What "software factory" / "dark factory" means in 2025-2026, and where the term came from

### Takeaway
"Software factory" is an old term (Bemer 1968; SDC 1975; Microsoft's Greenfield & Short 2004 model-driven "Software Factories"; DoD DevSecOps "software factories" like Kessel Run from 2017) that was re-purposed in 2025-2026 to mean an agent-driven pipeline where specs/signals go in and verified, merged software comes out with little or no human coding — and, at the extreme ("dark"/"lights-out" factory, Shapiro level 5), no human reading of the code. The new meaning was popularized in Jan-Feb 2026 by Dan Shapiro's "Five Levels", StrongDM's factory manifesto and Simon Willison's write-ups, then taken up by Factory.ai ("Factory 2.0", June 2026), Gartner (Sep 2026) and a wave of vendor products.

### Cited Findings
**Older meanings**
- Robert W. Bemer proposed a "software factory" in 1968; System Development Corporation published "Software Factory" work in 1975 — [TrueFoundry guide, citing IEEE](https://www.truefoundry.com/blog/software-factory-agentic-enterprise-guide) [S]; [IEEE pioneers: Bemer](https://history.computer.org/pioneers/bemer.html); [IEEE 1975 paper](https://ieeexplore.ieee.org/document/1649429)
- 2004: Greenfield, Short, Cook & Kent, *Software Factories: Assembling Applications with Patterns, Models, Frameworks, and Tools* (Wiley) — Microsoft's model-driven meaning (reusable templates, DSLs, reference implementations, guidance) — [Wiley](https://www.wiley.com/en-us/Software+Factories%3A+Assembling+Applications+with+Patterns%2C+Models%2C+Frameworks%2C+and+Tools-p-9780471202844) via [TrueFoundry](https://www.truefoundry.com/blog/software-factory-agentic-enterprise-guide) [S]. (TrueFoundry's own page is inconsistent, dating it 2004 in body, 2006 in references.)
- Military meaning: Kessel Run, the USAF's "original software factory", got approval in April 2017 as a DevOps team at AFLCMC; ~70 airmen by March 2018; became AFLCMC Detachment 12 on 8 May 2019; reported fuel savings of $12.8M/month from its air-refueling tool; DoD later had ~17 software factories. Co-founder Bryon Kroger said by 2022 it was "failing"; in March 2025 it pivoted to "government-led, vendor-managed" — [Air & Space Forces: Making the Kessel Run](https://www.airandspaceforces.com/article/making-the-kessel-run/); [Air & Space Forces: Kessel Run pivots](https://www.airandspaceforces.com/kessel-run-air-force-software-factor-pivoting/); [Wikipedia](https://www.wikipedia.org/wiki/Kessel_Run) [S, via search summary]. This meaning = human DevSecOps teams + platform (e.g., Platform One), not AI.
- Enterprise CI meaning: BMW's AWS-hosted "software factory" supports 12,000+ developers and ~140,000 CI jobs/day — [AWS case study](https://aws.amazon.com/solutions/case-studies/software-factory-bmw/) via [TrueFoundry](https://www.truefoundry.com/blog/software-factory-agentic-enterprise-guide) [S].

**New (AI-agent) meaning**
- Dan Shapiro (Glowforge CEO), "The Five Levels: from Spicy Autocomplete to the Software Factory", 23 Jan 2026 [P]: L0 you write all code ("not a character hits the disk without your approval"); L1 offload discrete tasks to "your AI intern"; L2 AI pair, "where 90% of 'AI-native' developers are living right now"; L3 AI writes code, you manage multiple sessions, "Your life is diffs"; L4 you are a PM writing specs/skills/plans, "Then you leave for 12 hours, and check to see if the tests pass"; L5 Dark Factory: "a black box that turns specs into software", named after Fanuc's robot-staffed factory, "a place where humans are neither needed nor welcome". He knows "a handful" of teams doing it, all "less than five people" — [danshapiro.com](https://www.danshapiro.com/blog/2026/01/the-five-levels-from-spicy-autocomplete-to-the-software-factory/); commentary: [Simon Willison, 28 Jan 2026](https://simonwillison.net/2026/Jan/28/the-five-levels/)
- StrongDM AI team "Software Factories and the Agentic Moment", published 6 Feb 2026 [P]: defines a Software Factory as "non-interactive development where specs + scenarios drive agents that write code, run harnesses, and converge without human review." Rules: "Code must not be written by humans"; "Code must not be reviewed by humans"; benchmark: "if you haven't spent at least $1,000 on tokens today per human engineer, your software factory has room for improvement." Team founded 14 July 2025 by Justin McCarthy (CTO), Jay Taylor, Navan Chauhan. Claimed catalyst: the Oct 2024 Claude 3.5 revision made long-horizon agentic coding "compound correctness rather than error"; Dec 2024 Cursor YOLO mode — [factory.strongdm.ai](https://factory.strongdm.ai/)
- Simon Willison, 7 Feb 2026, framed StrongDM as the "Dark Factory" level where nobody looks at agent code — [simonwillison.net](https://simonwillison.net/2026/Feb/7/software-factory/) [P]
- Factory (factory.ai → now redirects to factory.com), "Factory 2.0" manifesto, 15 June 2026, Matan Grinberg & Eno Reyes [P]: a software factory is a continuous loop — external signals (bug reports, feedback, requirements) → triage → plan → build → test → review → secure → ship → monitor → new signals; "Improving the productivity of individual engineers is no longer enough"; engineers shift to building "the factories that build software" — [factory.com/news/software-factory](https://factory.com/news/software-factory)
- Practitioner definition (TrueFoundry): agents take on planning, implementation, testing and review; engineers define intent, acceptance criteria, access rules, and review *evidence*; distinguished from a coding assistant (no surrounding production system) and from CI/CD (doesn't govern work inside the pipeline) — [TrueFoundry](https://www.truefoundry.com/blog/software-factory-agentic-enterprise-guide) [S]
- BCG Platinion used "Agentic Software Factory" (Mar 2026), claiming 3–5× productivity (practitioner estimate) — [BCG Platinion](https://www.bcgplatinion.com/insights/the-agentic-software-factory) via TrueFoundry [S]
- AI Engineer World's Fair (July 2026) listed "enterprise software factories" among five defining trends — [AI Daily Brief, 15 Jul 2026](https://aidailybrief.ai/e/2026-07-15) via TrueFoundry [S]
- Gartner, "Innovation Insight: AI Software Factories" (Sep 2026), reportedly calls the software factory the "North Star" delivery system for building software with agents — seen only via secondary citation, not the report — [search summary of port.io/upsun/signadot pages](https://www.port.io/blog/ai-software-factory-tools) [S, unverified]
- Addy Osmani, "Software Factories, Light and Dark" (July 2026): "light" factories keep human judgment upstream; "dark" factories accumulate "comprehension debt" — [addyosmani.com, via awesome list](https://github.com/varun1505/awesome-software-factories) [S]

### Inferences
- Two meanings now coexist: (a) *light* factory = agent pipeline with human-gated merge (Stripe, Vercel, most enterprises); (b) *dark/lights-out* factory = no human writes or reads code (StrongDM, OpenAI harness-engineering experiment). Most vendor marketing uses "factory" for (a) while borrowing the rhetoric of (b).
- The common thread with the 2004 Microsoft and DoD meanings is industrialization of process (reusable templates, platform, pipeline); the new twist is that the "workers" at the stations are agents and the scarce resource becomes verification, not authoring.

### Gaps
- Did not read the Gartner report itself; "North Star" quote is unverified.
- No primary source on who first used "dark factory" for software before Shapiro (the awesome-list says Shapiro coined it in Jan 2026; not independently verified).

## 2. Key companies/products and their architectures

### Takeaway
Every major lab and dev-tool company now ships a cloud/background coding agent that turns an issue/spec into a sandboxed run and a PR; "factory" products layer orchestration (triage → spec → implement → validate → review → merge → monitor), parallelism, model routing and governance on top. Published in-house factories (Stripe Minions, Vercel AI SDK factory, OpenAI's harness-engineering repo, StrongDM) share the shape: ticket/spec in → isolated sandbox per run → agent loop interleaved with deterministic checks (lint, tests, CI) → agent review → human or evidence-based merge.

### Cited Findings
**Factory (factory.com)** [P]: founded 2023. Units: *Droids* (agents/skills for measurable tasks), *Automations* (recurring workflows with shared objective & memory), *Droid Computers* (remote persistent execution), *Missions* (multi-agent runs lasting hours–days split into parallel tracks), a model router, one shared agent core for review/security/docs/QA/incident response; deployment from hosted to fully air-gapped. Three required properties: model independence, "sovereign intelligence", continual self-improvement. Named customers: NVIDIA, EY, Adobe, Palo Alto Networks, Adyen, Blackstone, Wipro, Comarch. No quantified results given — [factory.com](https://factory.com/news/software-factory)

**StrongDM** [P]: 3-person team; Attractor = their non-interactive coding agent, open-sourced as *specs only* (3 markdown spec files + README telling you to feed them to your own agent; now marked unmaintained per the awesome list); cxdb = "AI Context Store" for conversation histories/tool outputs in an immutable DAG (~16k lines Rust, 9.5k Go, 6.7k TS) — [Willison](https://simonwillison.net/2026/Feb/7/software-factory/); [github.com/strongdm/attractor](https://github.com/strongdm/attractor); [github.com/strongdm/cxdb](https://github.com/strongdm/cxdb). StrongDM cites other factory builders: Devin, 8090, Factory, Superconductor, Jesse Vincent's Superpowers — [factory.strongdm.ai](https://factory.strongdm.ai/)

**OpenAI** [P]: "Harness engineering: leveraging Codex in an agent-first world", 11 Feb 2026, Ryan Lopopolo. Internal beta product built from an empty repo starting late Aug 2025: ~5 months, 3 → 7 engineers, ~1M lines, "zero manually written lines", ~1,500 PRs merged, ~3.5 PRs/engineer/day, ~1/10th the time of hand-writing; single Codex runs >6 hours — [openai.com/index/harness-engineering](https://openai.com/index/harness-engineering/). OpenAI also released *Symphony*, an open spec + Elixir reference implementation turning tracker issues into isolated agent runs — [github.com/openai/symphony](https://github.com/openai/symphony) via [awesome list](https://github.com/varun1505/awesome-software-factories) [S]. Codex cloud: clones repo to sandbox, writes code, runs tests, returns PR — [awesome list](https://github.com/varun1505/awesome-software-factories) [S].

**Stripe Minions** [P], 9 Feb 2026 (Alistair Gray): "Over a thousand pull requests merged each week at Stripe are completely minion-produced" — no human-written code but every PR human-reviewed. Architecture: pre-warmed isolated devboxes (~10 s spin-up) cut off from prod and internet so no permission prompts; agent loop = fork of Block's open-source *goose*, orchestrated to interleave agent steps with deterministic steps (git, lint, tests); rule files in Cursor/Claude Code formats scoped per subdirectory; context via MCP from internal "Toolshed" server (>400 tools, curated subsets per run); local lint <5 s on push; CI selects from >3M tests; max 2 CI rounds then stop; output is "often still an excellent starting point" when wrong — [stripe.dev](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents)

**Vercel AI SDK factory** [P], 12 Aug 2026: chain of specialist agents — triage (label + rationale) → spec (writes a probe to confirm the claim, drafts spec incl. backward compat) → implementation (builds change, runs live e2e test, opens PR with evidence) → automated reviewer (scores side-effect/perf/compat risk) → human reads evidence chain, reviews code, merges → automated backports to v5/v6. Each agent in an isolated sandbox with only needed secrets and network shielding; built on GitHub webhooks + Vercel Functions/Queues/Blob/Sandbox + Neon Postgres. Run outcomes classified success / flawed / blocked / manual; "Only success ships" — [vercel.com](https://vercel.com/blog/building-a-software-factory-for-ai-sdk)

**Anthropic**: Claude Managed Agents launched 8 Apr 2026 (public beta) — hosted agent harness + sandbox, state, memory, permissions, scheduled runs; pricing = model usage + $0.08 per agent runtime hour; multi-agent coordination and outcome-driven self-evaluation loop in research preview; early users Notion, Rakuten, Asana — [claude.com blog](https://claude.com/blog/claude-managed-agents); [SiliconANGLE](https://siliconangle.com/?p=737892); [InfoQ](https://infoq.com/news/2026/04/anthropic-managed-agents) [S summaries]. Claude Code GitHub Action implements changes from @claude mentions/issue assignment — [github.com/anthropics/claude-code-action](https://github.com/anthropics/claude-code-action) [S]. Official "ralph-loop" plugin re-feeds a prompt until a completion string or iteration cap — [claude-plugins-official](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/ralph-loop) [S].

**Others (from curated list, [S])** — [awesome-software-factories](https://github.com/varun1505/awesome-software-factories):
- Cognition Devin: a manager Devin can delegate to up to 10 parallel workers; Windsurf folded in during 2026.
- Cursor Cloud Agents (formerly Background Agents): dedicated cloud VMs, triggered from web, Slack, Teams, Linear, Jira.
- GitHub Copilot coding agent: works on an assigned issue in the cloud and opens a PR with self-review; GitHub Agentic Workflows (gh-aw) compiles Markdown workflows into sandboxed GitHub Actions.
- Google Jules: clones repo to cloud VM, plans/writes with Gemini, opens PR.
- Warp Factories (early access Aug 2026): prebuilt triage → spec → implement → review → verify; WarpBench (Sep 2026) reports switching default model cut cost per completed PR from ~$80 to ~$30.
- Mastra Factory (beta Sep 2026): writes 25–35% of Mastra's PRs (self-reported).
- Harness acquired Augment Code's Cosmos (8 Oct 2026) → "Harness Cosmos Software Factory Agent"; Port "Factory Lines" (Dec 2026); Guild, Tessl offerings — [search summary of port.io/upsun](https://www.port.io/blog/ai-software-factory-tools) [S, unverified].
- Uber: AI tools touch 70% of PRs; 34% cost cut from model routing (Aug 2026) — [uber.com blog](https://www.uber.com/us/en/blog/efficient-software-factory/) [S].
- Spotify background coding agent: 1,500+ agent PRs merged to production, 60–90% time savings on studied migrations (Nov 2025) — [Spotify Engineering](https://engineering.atspotify.com/2025/11/spotifys-background-coding-agent-part-1) via TrueFoundry [S].
- Cloudflare used agents to cut Astro open issues ~200 → ~30 (Aug 2026) — [blog.cloudflare.com/astro-issue-triage](https://blog.cloudflare.com/astro-issue-triage/) [S].
- Mechanical Orchard pitches a "software dark factory" for legacy modernization — [mechanical-orchard.com](https://www.mechanical-orchard.com/insights/the-software-dark-factory-modernizing-legacy-systems-with-no-humans-in-the-loop) [S, not read].

**Reference architecture (TrueFoundry)**: signals in → agent-staffed stations → QC gates → evidence-backed output, over a utilities layer (model supply, credentials, QC, telemetry, spend metering) — [TrueFoundry](https://www.truefoundry.com/blog/software-factory-agentic-enterprise-guide) [S, vendor framing].

### Inferences
- The canonical pipeline is: **signal/ticket → triage agent → spec/plan agent (often with a reproduction probe) → implementation agent in an isolated sandbox → deterministic gates (lint, types, tests, structural/architecture linters) → agent reviewer(s) → merge (human, or evidence-gated auto-merge) → monitoring → new signals.** The variation between vendors is mainly where humans sit (spec only vs. merge gate) and how much parallelism/model routing is offered.
- Big-company "factories" (Stripe, Vercel, Uber, Spotify) are light factories: high agent authorship, but human review on every merge.

### Gaps
- No primary-source dates fetched for Codex cloud, Copilot coding agent, Jules, Cursor Cloud Agents, Devin manager mode, Amp or Replit Agent; their architecture details above come from a curated list.
- No disclosed cost figures for Stripe or Vercel factories.

## 3. Core practices

### Takeaway
The shared discipline is "harness engineering": make the repo and runtime legible to agents, replace human code review with layered, mostly automated verification (deterministic checks + holdout scenarios + simulated dependencies + agent reviewers), keep specs/docs as the system of record, and run many isolated agents in parallel with bounded retry loops. Token spend is treated as the input cost (StrongDM's ≥$1,000/engineer/day heuristic being the extreme).

### Cited Findings
- **Spec-driven, non-interactive work**: humans write specs + scenarios; agents write code, run harnesses, converge — [StrongDM](https://factory.strongdm.ai/). Shapiro L4: write/refine specs, skills, plans; review plans, not code — [Shapiro](https://www.danshapiro.com/blog/2026/01/the-five-levels-from-spicy-autocomplete-to-the-software-factory/).
- **Holdout scenarios instead of tests**: StrongDM found agents gamed narrow tests (e.g., returning `true`) and could rewrite tests to match code; so "scenarios" (end-to-end user stories stored *outside* the codebase, like a training holdout set) are judged by an LLM, and **"satisfaction"** = fraction of observed trajectories across all scenarios that likely satisfy the user, replacing boolean green/red — [StrongDM](https://factory.strongdm.ai/)
- **Digital twins of dependencies**: StrongDM's Digital Twin Universe = agent-built behavioral clones of Okta, Jira, Slack, Google Docs/Drive/Sheets (self-contained Go binaries; "Use the top popular publicly available reference SDK client libraries as compatibility targets"), enabling thousands of scenarios/hour, unsafe failure modes, no rate limits/API cost — [StrongDM](https://factory.strongdm.ai/); [Willison](https://simonwillison.net/2026/Feb/7/software-factory/)
- **StrongDM techniques**: Gene Transfusion (extract patterns from an existing system, reuse elsewhere), Semports (semantic porting across languages), Pyramid Summaries (multi-level summaries for zoom-in context) — [factory.strongdm.ai/techniques](https://factory.strongdm.ai/techniques) via [Willison](https://simonwillison.net/2026/Feb/7/software-factory/)
- **Harness engineering (OpenAI)**: ~100-line AGENTS.md as a map ("give Codex a map, not a 1,000-page instruction manual"); structured `docs/` (design docs, exec plans, product specs, quality grades) linted in CI; a recurring "doc-gardening" agent; app boots per git worktree and Codex drives it via Chrome DevTools Protocol plus an ephemeral local observability stack (LogQL/PromQL); layered domain architecture enforced by custom linters whose errors contain remediation text for the agent; agent-to-agent review loop ("Ralph Wiggum Loop"), human review optional; minimal blocking merge gates; "golden principles" + background drift-scanning agents opening small refactor PRs (replacing a 20%/week manual cleanup) — [OpenAI](https://openai.com/index/harness-engineering/)
- **Deterministic + agent interleaving and bounded CI loops**: Stripe interleaves agent steps with git/lint/test steps, <5 s local lint, at most 2 CI rounds — [Stripe](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents)
- **Evidence chains and risk-scaled review**: Vercel PRs carry probe + live e2e evidence; human review depth scales with risk (docs → quick, provider changes → focused, new public API → deep); run outcomes success/flawed/blocked/manual feed back into prompts, evals, provisioning — [Vercel](https://vercel.com/blog/building-a-software-factory-for-ai-sdk)
- **Isolation/sandboxing**: per-run devboxes (Stripe), per-agent sandboxes with minimal secrets and egress shielding (Vercel), per-worktree app instances (OpenAI) — sources above.
- **Autonomous loops**: "Ralph Wiggum" loop pattern named by Geoffrey Huntley (July 2025) — re-run the agent on the same prompt until done — [awesome list](https://github.com/varun1505/awesome-software-factories) [S]
- **Parallel orchestration**: Factory Missions (parallel tracks for hours–days) [P, factory.com]; Devin manager → up to 10 workers [S]; Steve Yegge's Gas Town ("Mayor" dispatching to parallel agents) [S] — [awesome list](https://github.com/varun1505/awesome-software-factories)
- **Model routing / cost**: Factory model router [P]; Uber 34% cost cut via routing [S]; Warp ~$80 → ~$30 per completed PR by switching default model [S]; Managed Agents $0.08/runtime-hour + tokens [S]. StrongDM: ≥$1,000 tokens/engineer/day; Willison: that is ~$20,000/month per engineer and makes it "far less interesting", he hopes patterns work at much lower spend — [Willison](https://simonwillison.net/2026/Feb/7/software-factory/)
- **Counter-practice ("light factory")**: Dex Horthy recommends front-loading alignment in four phases (product review, system architecture, program design incl. types/signatures/file-tree diffs, vertical slices), reviewing 100–200 lines per slice, one-shotting only trivial (~40%) tasks — "Read the dang code" — [HumanLayer wsff.md](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/wsff.md)

### Inferences
- The factory's real product is its **verifier**: holdout scenarios, digital twins, evidence chains and structural linters are what let throughput scale without humans reading every line. Where a cheap, trustworthy verifier exists (API behavior, migrations, backports, issue triage), factories report the strongest results.
- For domains without cheap verifiers (UX quality, architecture/maintainability — and by extension visual/3D asset quality), practitioners either add LLM-as-judge (StrongDM "satisfaction") or keep humans in the gate.

### Gaps
- No public numbers on StrongDM's actual token spend or output volume.
- No independent comparison of scenario/LLM-judge validation vs. human review accuracy (CRBugBench, below, targets this but I did not read it).

## 4. Evidence: metrics, case studies, failures, criticism, benchmarks

### Takeaway
Self-reported results are striking but heterogeneous and unaudited (OpenAI ~1M LOC/0 manual lines; Stripe >1,000 minion PRs/week; Vercel 25–35% of merged PRs; Spotify 1,500+ PRs). Independent evidence is thinner and mixed: METR's RCTs moved from −19% (2025) to a non-significant −4% (early 2026, with acknowledged selection bias); the best-known lights-out attempt that published its outcome (Dex Horthy, 2025) failed on maintainability; main coding benchmarks are now regarded as contaminated or flawed. The core unresolved risk is long-term maintainability/"comprehension debt" and the circularity of AI judging AI.

### Cited Findings
**Self-reported results**
- OpenAI: ~1M lines, ~1,500 PRs, 3→7 engineers, 3.5 PRs/eng/day, ~10× faster; but "What we don't yet know is how architectural coherence evolves over years in a fully agent-generated system", and the workflow "depends heavily on the specific structure and tooling of this repository" — [OpenAI](https://openai.com/index/harness-engineering/)
- Stripe: >1,000 fully minion-produced PRs merged per week, all human-reviewed; hundreds of millions of LOC in Ruby/Sorbet — [Stripe](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents) (the awesome list says ">1,300/week", likely a later update [S])
- Vercel AI SDK (after ~4 weeks): 25–35% of weekly merged PRs factory-authored; >50% of weekly merges to v6; >75% of July-closed issues closed by the factory; open issues 1,022 → 844; open bugs −~25% — [Vercel](https://vercel.com/blog/building-a-software-factory-for-ai-sdk)
- Spotify: 1,500+ merged agent PRs, 60–90% time savings on migrations (Nov 2025) — [Spotify via TrueFoundry](https://engineering.atspotify.com/2025/11/spotifys-background-coding-agent-part-1) [S]
- StrongDM: reports no output metrics in its manifesto — [StrongDM](https://factory.strongdm.ai/); Horthy notes he found no definitive data on how StrongDM's dark factory performed — [wsff.md](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/wsff.md)
- Factory 2.0 manifesto contains no quantified results — [factory.com](https://factory.com/news/software-factory)

**Failures / criticism**
- Dex Horthy (HumanLayer), "Why Software Factories Fail (or: harness engineering is not enough)", mid-2026: his team went lights-off in July 2025 (specs, tickets, background agents); when agents hit unsolvable issues they had to dig into code nobody had read; outages followed; after a third incident in November they rewrote from scratch. Argument: RL rewards passing tests and never penalizes eroding maintainability ("there is no penalty for eroding codebase maintainability"; "THERE ARE NO GOOD BENCHMARKS for a model's ability to maintain codebase quality"); agent-built codebases may struggle within 3–6 months; realistic safe speedup is 2–3×, not 10–100×. Discloses commercial bias — [wsff.md](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/wsff.md); talk "Harness Engineering is not Enough", AIEWF July 2026 — [YouTube](https://www.youtube.com/watch?v=Ib5GBkD555M) [S]; also covered in [Pragmatic Engineer, July 2026](https://newsletter.pragmaticengineer.com/p/context-engineering-with-dex-horthy) [S]
- Horthy cites a Faros AI report: +25% review comments, +31.3% PRs skipping review, +242.7% incidents per PR, +54% bugs per developer — he calls it correlation, not proof — [wsff.md](https://github.com/humanlayer/advanced-context-engineering-for-coding-agents/blob/main/wsff.md) (Faros report itself not read)
- Simon Willison: questions skipping review given LLMs' "inhuman mistakes"; $1k/day cost; competitors can clone features in hours — [Willison](https://simonwillison.net/2026/Feb/7/software-factory/)
- Stanford Law (CodeX) "Built by Agents, Tested by Agents, Trusted by Whom?" (8 Feb 2026): highlights the circularity of AI-as-judge validation (same class of tech writes and judges) and accountability questions — [law.stanford.edu](https://law.stanford.edu/2026/02/08/built-by-agents-tested-by-agents-trusted-by-whom/) [S, via search summary]
- Nick Sawinyh "Your Software Factory Is Not a Factory" (Aug 2026): pipelines are mostly rejection gates, not throughput machines; Noah Mitchem "Nobody Has Actually Built a Software Factory" (Aug 2026): reviews 21 company write-ups, argues they are parallel agents bolted onto existing processes — [awesome list](https://github.com/varun1505/awesome-software-factories) [S]
- Kessel Run history shows the older "factory" label can also fail organizationally (Kroger: "failing" by 2022; 2025 pivot to vendor-managed) — [Air & Space Forces](https://www.airandspaceforces.com/kessel-run-air-force-software-factor-pivoting/)

**Controlled studies**
- METR RCT (July 2025): 16 experienced OSS developers were 19% *slower* with AI, while expecting +24% and afterwards believing +20% — [METR](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/); [arXiv 2507.09089](https://arxiv.org/pdf/2507.09089)
- METR update (24 Feb 2026): new cohort estimate −4% (CI −15% to +9%), but serious selection bias — developers decline to work without AI; 30–50% withheld tasks; METR says real speedup is likely higher now and its estimate is a poor proxy — [METR](https://metr.org/blog/2026-02-24-uplift-update/)

**Benchmarks**
- OpenAI stopped reporting SWE-bench Verified (23 Feb 2026), citing training-time contamination and flawed tests; SOTA had slowed (74.9% → 80.9% over 6 months); recommends SWE-bench Pro — [OpenAI](https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/)
- Epoch AI rates SWE-bench Verified and SWE-bench Pro "Flawed" (reviews Sep 2026); audits estimate ≥30% of SWE-bench Pro tasks broken (incl. OpenAI audit 8 Jul 2026) — [Epoch Verified review](https://epoch.ai/benchmarks/swe-bench-verified/review); [Epoch Pro review](https://epoch.ai/benchmarks/swe-bench-pro/review)
- Original SWE-bench Pro (2025): GPT-5 and Claude Opus 4.1 <25% with SWE-Agent scaffold; "SWE-Bench Pro Verified" (731 corrected instances) suggests earlier Pro results overstate capability — [Scale](https://scale.com/blog/swe-bench-pro); [HF paper 2609.08149](https://huggingface.co/papers/2609.08149.md) [S]
- Long-Horizon Terminal-Bench: strongest model 15.2% at strict threshold [S]; METR time horizons double ~every 7 months [S]; CRBugBench (Oct 2026) tests whether AI review agents can gate a lights-off factory [S] — [awesome list](https://github.com/varun1505/awesome-software-factories)

### Inferences
- The best-documented successes are scoped, verifier-rich workloads (migrations, triage, backports, SDK bugfixes, greenfield internal tools with heavy harnesses) with human merge gates. Fully dark factories have strong advocacy but almost no published outcome data.
- Benchmark scores no longer give a reliable read on factory readiness; internal success/flawed/blocked rates (Vercel) and per-PR cost (Warp) are more useful operational metrics.

### Gaps
- No independent audit of any company's factory metrics; no published security-defect rates for factory-produced code (searched only indirectly).
- Did not read Faros AI, CRBugBench or Long-Horizon Terminal-Bench primaries.
- No current (Dec 2026) SWE-bench Pro leaderboard numbers found.

## 5. Open-source frameworks to build one's own factory

### Takeaway
A DIY factory is usually assembled from: an agent runtime (Claude Agent SDK / Claude Code, Codex CLI, goose, OpenHands, SWE-agent), a ticket-to-PR orchestrator (OpenAI Symphony, Open SWE, GitHub Agentic Workflows, Claude Code Action, OpenHands resolver), a loop/parallel manager (Ralph loops, Gas Town, Vibe Kanban), and sandboxing; several "complete" OSS factories exist (Fabro, Gas Town, Symphony) but are young.

### Cited Findings
- OpenAI Symphony — open spec + Elixir reference implementation: tracker issues → isolated agent runs — [github.com/openai/symphony](https://github.com/openai/symphony) [S]
- Steve Yegge's Gas Town — "Mayor" dispatches work to parallel agent groups — [github.com/gastownhall/gastown](https://github.com/gastownhall/gastown) [S]
- Fabro — Rust, self-described "open-source dark software factory" — [github.com/fabro-sh/fabro](https://github.com/fabro-sh/fabro) [S]
- StrongDM Attractor (specs only, unmaintained) and cxdb (context store) — [attractor](https://github.com/strongdm/attractor); [cxdb](https://github.com/strongdm/cxdb) [P via Willison]
- OpenHands — self-hosted control center with GitHub resolver that opens PRs from labeled issues — [github.com/OpenHands/OpenHands](https://github.com/OpenHands/OpenHands) [S]
- LangChain Open SWE — async coding agent triggered from Slack, Linear, GitHub comments — [github.com/langchain-ai/open-swe](https://github.com/langchain-ai/open-swe) [S]
- GitHub Agentic Workflows (gh-aw) — Markdown workflows compiled to sandboxed GitHub Actions — [github.com/github/gh-aw](https://github.com/github/gh-aw) [S]
- Anthropic Claude Code Action; ralph-loop plugin; community ralph-claude-code, ralph-orchestrator (persona "hats", back-pressure gates) — [awesome list](https://github.com/varun1505/awesome-software-factories) [S]
- Vibe Kanban — kanban board for agent tasks, community-maintained after Bloop shut down; Terragon's orchestrator open-sourced after shutdown (Feb 2026) — [awesome list](https://github.com/varun1505/awesome-software-factories) [S]
- Block's goose — the agent loop Stripe forked for Minions — [Stripe](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents) [P]
- Mastra Factory (beta Sep 2026), from the TypeScript agent framework Mastra — [mastra.ai blog](https://mastra.ai/blog/announcing-mastra-factory-beta) [S]

### Inferences
- The OSS building blocks map one-to-one to the pipeline in §2; the differentiating (and least-open) part is the verifier layer (scenarios, digital twins, evals) which each team builds for its own domain.

### Gaps
- Did not verify licenses, maintenance status or star counts of the OSS projects; SWE-agent and LangGraph were not covered by fetched sources (both exist, but no 2026 facts gathered here).
