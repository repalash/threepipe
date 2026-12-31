# Grammar sandbox: little folk with minds of their own

A small place to try ideas in: the sandbox of [Everytown](../grammar-rts/INDEX.md) on level ground, while time goes on. Four villagers and a horse with a
wagon live there. They decide what to do by themselves, and one can talk to them, by writing or by voice.

Its land, light, things, animations, handles and brushes are the game's own files in `../grammar-rts`, not copies: what gets better there gets better here.

## What is where
| | |
|---|---|
| `script.ts`, `start.ts` | the page; what it begins with (which of the game's rules are left out, the camp, the numbers) |
| `folk/village.ts` | all who live here and what they share: where things are, where they are brought, who hears what |
| `folk/body.ts` | how a task is done: one small script (a generator) for each act, by the orders of the game's rules (`sim/world.ts`) |
| `folk/mind.ts` | what they want: four needs, who they are, the hour, a little chance; the best wish wins |
| `folk/words.ts`, `places.ts` | what is said, by its words: act and target, typing mistakes forgiven, chores one after the other |
| `folk/sense.ts` | what is meant, when the words do not say it: a small model compares with examples |
| `folk/lines.ts`, `talker.ts` | what they answer: ready lines, or a language model |
| `talk/` | the models in workers, the microphone, the bubbles, the cards |
| `wagon.ts` | the wagon behind its horse |

Changed for it in `../grammar-rts`: a `flat` land (`play/maps/flat.ts`), the sandbox while time goes on (`Desk.live`), four movements (`wave`, `dance`, `sit`, `sleep`),
`Match.acts`, `loose` and `minds`, and the sandbox's styles in a file of their own (`items/sandbox.css`).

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
All run in the page (transformers.js), nothing that is said leaves it; the files come from Hugging Face.
| For | Model | Size | Licence | When |
|---|---|---|---|---|
| meaning | all-MiniLM-L6-v2 | 23 MB | Apache-2.0 | by itself, a few seconds after the start (`?models=0`: not) |
| ears | moonshine-tiny (English) | 28 MB | MIT | the first time the microphone is pressed |
| free talk | LFM2.5-350M | 255 MB | LFM Open License 1.0: read it before commercial use | when one asks for it; needs WebGPU |

## To add something
- A thing: draw it in `../grammar-rts/things/outdoor.ts`, name it in `THINGS`; what it is called and good for: `CALLED` in `folk/places.ts`.
- An act: a script in `folk/body.ts`, its words in `folk/words.ts`, examples in `folk/sense.ts`, when they want it in `folk/mind.ts`.
- Somebody: another trait in `folk/mind.ts`, their lines in `folk/lines.ts`.

## Not yet
- They do not cross bridges, and boats do not go: the ways' map knows water as shut.
- Nothing is kept when the page is closed.
- They do not remember each other's opinions, only what happened last.

Tests: `tests/unit/grammar-sandbox`, `tests/grammar-sandbox.spec.ts`. 

## Where it is
- https://little-folk.app.teenyapp.com: the one to play and to send. All of it works there: the microphone, the talking model in its worker, the models kept by the browser.
  Only the page lies there (`teenyapp.mjs`); what it loads comes from the files host, so a new version needs only the next line.
- https://files.threepipe.org/p/grammar-sandbox/: `node examples/grammar-sandbox/publish.mjs grammar-sandbox`, after `npm run build-examples`. Pages have no address of their
  own there (sandbox CSP, until #459): no microphone, the models are loaded anew each time, and the talking one runs in the page, as workers have no WebGPU.
