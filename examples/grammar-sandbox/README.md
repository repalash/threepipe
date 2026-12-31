# Grammar sandbox: a flat land, four people, one agent loop

Click one of the four and type. `agent.ts` runs a standard agent loop (`ToolLoopAgent` of the AI SDK): a list of actions comes out, all of them run at the same time, their results go back in,
until there are no more. In each round one text goes in and one comes out. What makes it is switched on the page, and nothing else is different: a table (the whole prompt → the response), or a real model, Qwen3-0.6B, in the browser (570 MB, WebGPU). All of it is on the page: the data (to be changed), the code that runs, the messages, and for each round the exact text that goes into the model and comes out.

- `agent.ts`: the actions (`move`, `lookup`) and the loop
- `data.ts`: the two tables
- `model.ts`: messages and actions → text, text → actions, and the real model
- `panel.ts`, `script.ts`, `start.ts`: the page
- `publish.mjs`, `teenyapp.mjs`: put it at https://files.threepipe.org/p/grammar-sandbox/ and https://little-folk.app.teenyapp.com

The land and the toolbar are those of [Everytown](../grammar-rts/INDEX.md). The libraries come from jsDelivr. Test: `tests/grammar-sandbox.spec.ts`.
