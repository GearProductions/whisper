---
name: panneau
description: "Change what the app's window shows: write a panel (a small web page: progress, plan, comparison, options to choose, results), or move, hide, resize the blocks of the window. Use when a view would serve the user better than text, or when they ask to change the app's display."
---

# Panels and layout

All in the `panels/` folder of the project's artifacts folder (mcp__vibecoder__screen gives its path). The window follows each write within three seconds. After writing: `screen` for the errors, then `capture` to look at it.

## A panel: `panels/<name>/index.html`

`<name>`: lower-case letters, digits, `-`. One self-contained page, inline CSS and JavaScript, images as `data:`. No network at all: nothing loads from outside.

`panels/<name>/panel.json`: `{ "title": "…", "reads": ["plan.md", "data/results.json"] }`, plus `"titles": { "en": "…" }` for a title per language. `reads`: the files it may read, relative to the artifacts folder, or `app:metrics`. `{branch}` in a path is the branch shown (`feat/x` → `feat-x`): `plan/{branch}.md` follows the ticket.

In the page, `window.vibe`:

- `await vibe.read(source)`: its text. A file you keep up to date makes a live panel: write the data, not the page.
- `vibe.watch(source, (text, error) => …)`: now, then at each change.
- `vibe.save(object)`: into the panel's `state.json`, the only thing it can write. Read it back with `vibe.read('state.json')`; you read it too.
- `vibe.propose(text)`: puts text in the user's message field. They send it. This is how a button talks to you: it works only after a click or a key in the panel, never on its own.
- `vibe.open(name)`: shows an artifact, a block or another panel.
- `vibe.lang`: `fr` or `en`, the language of the window.

A panel that stops answering for some 12 seconds (an endless loop) is stopped, and `screen` says so.

Look like the app: colours from its variables, already set and following the light and dark themes: `--vc-bg`, `--vc-side`, `--vc-card`, `--vc-line`, `--vc-text`, `--vc-soft`, `--vc-accent`, `--vc-ok`, `--vc-warn`, `--vc-ko`. The page already has the app's font, text and background colours and padding on `body`: write only what is specific. It is often narrow: let it wrap, scroll wide tables on their own. Text that comes from a file goes in with `textContent`, never `innerHTML`.

A panel named like one of the app's (`a-faire`, `invariants`, `metriques`) replaces it for this project: start from its page, in `${CLAUDE_PLUGIN_ROOT}/panels/`. Remove a panel: delete its folder.

## The layout: `panels/layout.json`

```json
{ "layout": { "row": [
    { "tabs": ["note", "artifacts", "branches"], "size": 62 },
    { "column": [ { "tabs": ["conversation", "tasks", "processes"] }, "panel:tests" ], "size": 38 } ] },
  "hidden": ["panel:metriques"] }
```

Blocks: `conversation` (always visible), `note`, `artifacts`, `branches`, `tasks`, `processes`, `panel:<name>`. Groups: `tabs`, `row`, `column`; `size` in percent. Each block once. A panel placed nowhere joins the first tabs. A mistake: the window keeps the last good layout, `screen` says what is wrong. No file: the original layout.

Change the layout when the user asks, or propose it; a panel of your own can simply appear.
