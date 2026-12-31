# Grammar sandbox: a flat land and four people

A clean, flat land with four people on it and nothing else, to try ideas on. A small model in the page decides what each of them does; one can tell them things, by
writing or by voice; and all else is put there with the sandbox's own tools: trees, houses, things, people, a horse with a wagon (*People*, Scout), hills and ponds.
What is there they can use: a tree to chop, a fire to sit at.

Its land, light, things, animations, handles and brushes are the files of [Everytown](../grammar-rts/INDEX.md) in `../grammar-rts`, not copies: what gets better there
gets better here.

## What is where
| | |
|---|---|
| `script.ts`, `start.ts` | the page; what it begins with (which of the game's rules are left out, the numbers) |
| `folk/village.ts` | all who live here and what they share: where things are, where they are brought, who hears what |
| `folk/body.ts` | how a task is done: one small script (a generator) for each act, by the orders of the game's rules (`sim/world.ts`) |
| `folk/mind.ts` | what the model is told of somebody (how they feel, the hour, what the camp lacks, what they were told), and what they could do now |
| `folk/decide.ts` | the model that decides |
| `talk/thoughts.ts` | the card that shows how somebody decided |
| `folk/words.ts`, `places.ts` | what is said, by its words: act and target, typing mistakes forgiven, chores one after the other |
| `folk/sense.ts` | what is meant, when the words do not say it: a small model compares with examples |
| `folk/lines.ts`, `talker.ts` | what they answer: ready lines, or a language model |
| `talk/` | the models in workers, the microphone, the bubbles, the cards |
| `wagon.ts` | the wagon behind its horse |

Changed for it in `../grammar-rts`: a `flat` land with nothing on it (`play/maps/flat.ts`), a meadow of grass alone (`Field.plain`), the sandbox while time goes on (`Desk.live`), four movements (`wave`, `dance`, `sit`, `sleep`),
`Match.acts`, `loose` and `minds`, and the sandbox's styles in a file of their own (`items/sandbox.css`).

## How they decide
Whenever somebody has nothing to do:
1. `mind.ts` writes a few sentences: *Ash is grumpy and lazy, but strong. It is evening. Ash feels lonely and needs a friend to talk to. The camp needs more wood.*
   And it lists what can be done now (up to ten things).
2. `decide.ts` asks the model how surely each of them follows (*The best thing for Ash to do now is to chop wood.*), less what it says of anybody on any day.
3. The best is taken, now and then the next best. `body.ts` does it.

No rule weighs one thing against another; two only limit the list: what cannot be done is not on it, nor what was done twice running. How they feel runs down by
itself, as a body does. Without the model they only do as they are told.

What the player says and is no order (*winter is coming*, *Fern is sad*) goes into the sentences, and they think again. So does who they are: click somebody and
write it anew.

### Which model
24 situations with a sensible choice among nine things, then 20 new ones, looked at once. By chance about 3 of 20 are right. (Node, processor.)

| Model | The 24 | The 20 new | Each | Size |
|---|---|---|---|---|
| **deberta-v3-xsmall-zeroshot** (does one sentence follow from another) | 16 | **15** | 0.06 s | 87 MB |
| SmolLM2-135M (which word it would go on with) | 12 | 13 | 0.3 s | 118 MB |
| Qwen3-0.6B, the same way | 18 | 12 | 1.2 s | 570 MB |
| Gemma 3 270M, SmolLM2-360M, LFM2.5-350M, the same way | 14, 13, 7 | | 0.5 to 0.8 s | |
| ModernBERT-base, deberta-v3-base (as the first) | 16, 14 | | 0.2 s | 150, 244 MB |

A language model does this far better when it may only choose than when it writes the answer (the table below).

### What it understands
It hears a need, not a state: *exhausted* brought rest one time in three, *dead tired and needs rest* nine in ten. And it holds on to words: somebody who *loves
chopping wood* chops until they drop, so who they are names no work. New sentences for it are best tried on many people and hours before they are put in.

## How something said becomes something done
1. `words.ts`: at once, no model. It says how sure it is.
2. Not sure: `sense.ts` (all-MiniLM-L6-v2) finds the examples that mean the same. To teach them something, add examples there.
3. An act and a target: `body.ts` does it. Only talk: `lines.ts` answers, or the language model once it is loaded.

A language model never decides what is done. Measured on 30 commands (Node, processor, 2 threads, q4, five examples in the prompt; act and target right):

| Model | Right | Each |
|---|---|---|
| SmolLM2-135M | 2 / 30 | 0.9 s |
| LFM2.5-350M | 2 / 30 | 1.2 s |
| Gemma 3 270M | 8 / 30 | 1.4 s |
| SmolLM2-360M | 10 / 30 | 1.8 s |
| Qwen3-0.6B | 16 / 30 | 3.0 s |
| all-MiniLM-L6-v2 with examples (the act only) | 29 / 30 | 2 ms |

Those 30 were known when the examples were written. On 40 new sentences, none like an example: words alone 11, with the model 31.

## The models
All run in the page (transformers.js), nothing that is said leaves it. The first two are served as copies from https://files.threepipe.org/p/grammar-sandbox-models/ (with their credits), the
others from Hugging Face, which lets one address load only so much in a while.
| For | Model | Size | Licence | When |
|---|---|---|---|---|
| deciding | deberta-v3-xsmall-zeroshot-v1.1-all-33 | 87 MB (and 9 of words) | MIT | by itself, at the start (`?models=0`: not) |
| meaning | all-MiniLM-L6-v2 | 23 MB | Apache-2.0 | by itself, after that one |
| ears | moonshine-tiny (English) | 28 MB | MIT | the first time the microphone is pressed |
| free talk (no button for it now: `__sandbox.load('voice')`) | LFM2.5-350M | 255 MB | LFM Open License 1.0: read it before commercial use | when one asks for it; needs WebGPU |

## To add something
- A thing: draw it in `../grammar-rts/things/outdoor.ts`, name it in `THINGS`; what it is called and good for: `CALLED` in `folk/places.ts`.
- An act: a script in `folk/body.ts`, its words in `folk/words.ts`, examples in `folk/sense.ts`, as a thing they can choose in `options()` of `folk/mind.ts`.
- Somebody: who they are in `TRAITS` of `folk/mind.ts`, their lines in `folk/lines.ts`.

## Not yet
- They do not cross bridges, and boats do not go: the ways' map knows water as shut.
- Nothing is kept when the page is closed.
- They have one thing in mind at a time that they were told, and no opinion of each other. They choose the next thing, not a plan.

Tests: `tests/unit/grammar-sandbox`, `tests/grammar-sandbox.spec.ts`. 

## Where it is
- https://little-folk.app.teenyapp.com: the one to play and to send. All of it works there: the microphone, the talking model in its worker, the models kept by the browser.
  Only the page lies there (`teenyapp.mjs`); what it loads comes from the files host, so a new version needs only the next line.
- https://files.threepipe.org/p/grammar-sandbox/: `node examples/grammar-sandbox/publish.mjs grammar-sandbox`, after `npm run build-examples`. Pages have no address of their
  own there (sandbox CSP, until #459): no microphone, the models are loaded anew each time, and the talking one runs in the page, as workers have no WebGPU.
