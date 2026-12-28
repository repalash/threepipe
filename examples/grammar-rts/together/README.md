# Play together with an AI

An AI in a chat plays along in the person's browser tab, through a link of [Agent Socket](https://agentsocket.dev): it sees the screen, and all it does it
does with a cursor of its own, on what is in front there. Nothing here knows the game. Made for *Age of Internet*
(branch `claude/determined-brahmagupta-mkdrpf`), taken out of it for all; Everytown uses it with [items/friend.ts](../items/friend.ts).

| | |
|---|---|
| `together.ts` | the link, its five tools (`look`, `do`, `ask`, `state`, `screenshot`) and what the AI reads first. A game hands in a `Table` |
| `hand.ts` | the cursor, its words and questions, the view that goes along. A game hands in a `Field`: a camera over some ground |
| `screen.ts` | reads a page as one who looks at it: windows, buttons, what covers what; and presses for real |
| `panel.ts` | the window with the link, and all styles |

```ts
const friend = new Together(table, document.body), open = panel(friend, document.body)
button.onclick = () => open()
// in every frame: friend.draw(seconds)
```

- `data-private` on an element: the AI neither reads nor presses it.
- Agent Socket's runtime comes from agentsocket.dev when the person asks for a link, not before.
- A canvas that calls `setPointerCapture` has to allow for a pointer that is not real (`capture` in `items/hands.ts`).
- To come: into `@threepipe/plugin-agent-socket` (#354), beside its tools for the editor.
