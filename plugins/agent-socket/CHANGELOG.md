# @threepipe/plugin-agent-socket Changelog

## [Unreleased]

- `@threepipe/plugin-agent-socket/player`: `AgentPlayerPlugin`, an AI that plays along in a game with a cursor of its own. It sees the screen and has the
  controls of the player, nothing more.
- Not on npm yet (`private`): it waits for uiconfig.js's agent entry.
- `select()`: the settings of the selection are in a `Selection` folder when the app shows them in a place of its own.
- `camera({fit, fov})` fits the scene with the new fov.

## [0.1.0] - 2026-12-14

The first version.

### Added

- `AgentSocketPlugin`: an AI agent uses the app through [Agent Socket](https://agentsocket.dev).
  - The settings of the viewer and its plugins, through uiconfig.js's agent renderer (`plugin.agent`), with one undo
    history shared with the person (`UndoManagerPlugin`).
  - Helpers for the scene: `render`, `scene`, `select`, `load` and `camera`.
  - `codeMode`: the agent runs scripts in the page. Where the page can't `eval`, it calls one helper at a time.
  - `connect()`, `connectLink()` and the *Connect AI (copy link)* button. There are two doors: a link on any page, and
    an MCP App inside an AI chat (claude.ai).
  - `saveScene()` and `restoreScene()`: the scene kept across the chat's cards (Continue).
