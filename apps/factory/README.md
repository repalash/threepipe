# Threepipe factory

https://factory.threepipe.org: games and apps, made by people and their agents together. A project is a graph of nodes, and a node is one
thing that can be made better by itself. This is its page; its data and rights are in the cloud (`services/cloud/src/factory.ts`, and
Threepipe factory in `services/cloud/README.md`).

| | |
|---|---|
| `src/graph.ts` | the open project in the browser: loading, saving, and what its links say |
| `src/node.ts` | one node, and what a member does on it |
| `src/lists.ts` | the whole project, decisions, course, what is new, people, all projects, workflows and tools, a new project |
| `src/cloud.ts` | signing in, and requests to threepipe cloud |
| `src/html.ts` | how things are written into the page. **Text goes through `E()`, an address through `U()`:** anybody can write into a public project |
| `public/agents.md` | what an agent reads. The lines that the buttons copy lead here, so its address stays |
| `public/graph.mjs` | the tool it uses. Commands are added, never renamed: agents have them in old chats |

```bash
npm run dev:cloud                                         # at the root: the cloud on localhost:8787, with this page on factory.localhost:8787
npm run build:samples --prefix services/cloud             # after a change here: builds it into what the cloud serves
npm test && npm run test:e2e                              # here: the tool, and the page in a browser, against that cloud
```

It is built and deployed with the cloud, from the same commit.
