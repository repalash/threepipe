# Grammar sandbox: a flat land and four people

A clean, flat land with four people on it and nothing else, to try ideas on. They do what one
tells them, by writing or by voice; and all else is put there with the sandbox's own tools: trees, houses, things, people, a horse with a wagon (*People*, Scout), hills and ponds.
What is there they can use: a tree to chop, a fire to sit at.

Its land, light, things, animations, handles and brushes are the files of [Everytown](../grammar-rts/INDEX.md) in `../grammar-rts`, not copies: what gets better there
gets better here.

## To see how it works
All that happens is shown in the sandbox itself, as it happens: on the right each step from what was said to what is done, with the values the code had and where in the
code it is; the *Data* tab has every list the code reads, to look at and to change, and *Live* what is so at this moment; over their heads who they are and what they are at; on the ground, in dots, the way that was found. *Pause* and *Slow* give time to read. The steps are written down
by the code that does them (`folk/trace.ts`), so what is shown is what was.

## The data
All that is known and not worked out is in one file, `data.json`; the code only reads it. Most of its lists are empty on purpose: they are filled one after the other, in the file or in the *Data* tab
(kept in that browser; *Put back* takes it out again). A list that is empty breaks nothing: the steps say that it is. Every list filled: `tests/unit/grammar-sandbox/full-data.json`, which the unit tests use.

## What is where
| | |
|---|---|
| `data.json`, `folk/data.ts` | the lists; what holds them |
| `script.ts`, `start.ts` | the page; what it begins with (which of the game's rules are left out, the numbers) |
| `folk/village.ts` | all who live here and what they share: where things are, where they are brought, who hears what |
| `folk/body.ts` | how a job is done: its steps one after the other, and the moves a step can be (`MOVES`), by the orders of the game's rules (`sim/world.ts`) |
| `folk/memory.ts` | whose lines somebody has, and what happened to them lately |
| `folk/words.ts`, `places.ts` | what is said, by its words: which jobs, one after the other; which thing is meant, typing mistakes forgiven |
| `folk/sense.ts` | what is meant, when the words do not say it: a small model compares with examples |
| `folk/lines.ts` | what they answer: ready lines |
| `talk/` | the models in workers, the microphone, the bubbles, the cards |
| `folk/trace.ts`, `talk/inside.ts`, `way.ts` | what is shown of all this: the steps, the card, the dots |
| `talk/data-view.ts` | the lists on the screen |
| `wagon.ts` | the wagon behind its horse |

Changed for it in `../grammar-rts`: a `flat` land with nothing on it (`play/maps/flat.ts`), a meadow of grass alone (`Field.plain`), the sandbox while time goes on (`Desk.live`), four movements (`wave`, `dance`, `sit`, `sleep`),
`Match.acts`, `loose` and `minds`, and the sandbox's styles in a file of their own (`items/sandbox.css`).

## How something said becomes something done
1. `words.ts`: at once, no model: the first job of the list that has a word of it.
2. No word fits: `sense.ts` (all-MiniLM-L6-v2) finds the example sentences that mean the same. Without any the model is not loaded.
3. `body.ts` does the steps of that job. `find` looks for what it is done with when it comes to that. Only talk: `lines.ts` answers, if there is a line for it.

A language model does not turn words into orders. Measured on 30 commands (Node, processor, 2 threads, q4, five examples in the prompt; act and target right):

| Model | Right | Each |
|---|---|---|
| SmolLM2-135M | 2 / 30 | 0.9 s |
| LFM2.5-350M | 2 / 30 | 1.2 s |
| Gemma 3 270M | 8 / 30 | 1.4 s |
| SmolLM2-360M | 10 / 30 | 1.8 s |
| Qwen3-0.6B | 16 / 30 | 3.0 s |
| all-MiniLM-L6-v2 with examples (the act only) | 29 / 30 | 2 ms |

The last one with every list filled. Measured before the jobs became a list. Those 30 were known when the examples were written. On 40 new sentences, none like an example: words alone 11, with the model 31.

## The models
All run in the page (transformers.js), nothing that is said leaves it. The first is served as a copy from https://files.threepipe.org/p/grammar-sandbox-models/ (with its credits), the
others from Hugging Face, which lets one address load only so much in a while.
| For | Model | Size | Licence | When |
|---|---|---|---|---|
| meaning | all-MiniLM-L6-v2 | 23 MB | Apache-2.0 | by itself, once there are examples (`?models=0`: not) |
| ears | moonshine-tiny (English) | 28 MB | MIT | the first time the microphone is pressed |

## To add something
- A thing: draw it in `../grammar-rts/things/outdoor.ts`, name it in `THINGS`; what it is called and good for: `things` in `data.json`.
- A job: an entry of `jobs` in `data.json`: its words, example sentences and steps. No code.
- A move (what a step can be): a method in `folk/body.ts` and a line in `MOVES`.
- Somebody: their lines are `characters` in `data.json`.

## Not yet
- They do not cross bridges, and boats do not go: the ways' map knows water as shut.
- Of the land and the people nothing is kept when the page is closed.
- They do nothing by themselves.

Tests: `tests/unit/grammar-sandbox`, `tests/grammar-sandbox.spec.ts`. 

## Where it is
- https://little-folk.app.teenyapp.com: the one to play and to send. All of it works there: the microphone, the models and what is changed in the lists kept by the browser.
  Only the page lies there (`teenyapp.mjs`); what it loads comes from the files host, so a new version needs only the next line.
- https://files.threepipe.org/p/grammar-sandbox/: `node examples/grammar-sandbox/publish.mjs grammar-sandbox`, after `npm run build-examples`. Pages have no address of their
  own there (sandbox CSP, until #459): no microphone, and the models and the lists are loaded anew each time.
