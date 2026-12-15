<!--
Title: the class or package first, then what changes:
  "CascadedShadowsPlugin: mark materials dirty only when the CSM defines change"
The title becomes the commit message (squash merge). Write the description for someone who has not seen the work.
Delete the comments and any section marked "delete if …". See CONTRIBUTING.md, Pull requests.
-->

<!-- Stacked on #N: merge that first. Delete if not stacked. -->

## Summary

<!--
2 to 4 short lines: what was wrong or missing, and what it does now (before → after).
Who notices: users of a plugin, an example, the editor, the API? Link the issue, report or PR it follows.
-->

## Try it

<!--
Pages a reviewer opens and uses with clicks only: each link shows the change, with what to do and what to see there.
Not a code snippet to paste (a preview page has no console `viewer`) and not the examples index alone.
`npm run build:all`, then `npm run cloud:upload-preview -- pr-<number>`: it prints the links to the examples the branch
changes. If none of them shows the change (a fix in the core or a plugin, a material setting, a click, a timing bug),
a demo page is required: copy `scripts/pr-demo/`, before and after side by side (CONTRIBUTING.md, Pull requests,
Demo pages). Screenshots and videos: `npm run cloud:upload -- shot.png b/threepipe/pr-<number>/shot.png`.
Delete this section only when nothing can be seen (CI, types, docs wording), and say so in How it was checked.
-->

- [All examples of this build](https://files.threepipe.org/b/threepipe/pr-<number>/examples/index.html)
- [<Example title>](https://files.threepipe.org/b/threepipe/pr-<number>/examples/<example>/index.html): what to look at, and what it should show
- [Demo: <what it shows>](https://files.threepipe.org/b/threepipe/pr-<number>/demo/<name>/index.html): before (released) on the left, this PR on the right; what differs

## What to test

<!--
Numbered steps a reviewer can do on the Try it pages, each with the result to expect (on a demo page: on each side).
Then what could break outside the diff (other plugins, serialization and saved files, phones, WebGPU, Node.js) and
how to check it.
-->

1. <step>
   Expected: <what you should see>

## Changes

<!-- Grouped by area, with the reason next to each. Name the files or classes. Leave out what the summary says. -->

-

## How it was checked

<!--
The commands and what they gave: npm run typecheck, lint, test:unit, build:all, check-bundles, test:types,
test:e2e -- --grep <example>. What was looked at in a browser, on which device. What was not checked, and why.
-->

-

## Not in this PR

<!-- Known issues, limits and follow-ups, with links. Delete if none. -->

## Checklist

- [ ] Summary, Try it and What to test make sense to someone who has not seen the work
- [ ] I opened each Try it link and did the What to test steps there, and they show what this description says
- [ ] A fix has a test that fails without it
- [ ] An entry under `## [Unreleased]` in the CHANGELOG.md of each package it changes
- [ ] Docs updated for an API it adds or changes
- [ ] No `version` changed (only in a release PR, which has the `release` label)
- [ ] Milestone and labels set (`release`, `lane`, `stacked`, `blocked`, `later`)
