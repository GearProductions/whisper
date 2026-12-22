---
name: forme
description: "Give the ticket its shape once the note is validated: the modules, their boundaries, typed skeletons that compile. Use after the note, before tests and code, for a change that creates or splits modules."
---

# The shape

1. Read the note, the layer rules of AGENTS.md, and the code around. Reuse before creating. The fewest modules that hold.
2. In the code, one skeleton per new module: the file at its path, its header in the project's style (what it does, what it does not know, who uses it), its typed signatures, bodies that throw « not implemented ». Nothing else. An existing module: its header and signatures only.
3. The project's typecheck passes.
4. In the note, `## Forme`: one entry per module, in the order to write them (pure functions, orchestration, routes or IPC, UI, docs), in a fenced block:

```
src/core/login/login.ts  opens a session from a code
    ne connaît pas : the page, the network
    utilisé par : app/controllers/login
    variants : src/core/login/tests/login.test.ts
    - an expired code is refused
    - two clicks open one session
```

`variants`: the ordinary tests to write first, 3 to 8 cases for a module, or `aucun`. No case an invariant already covers.

Then go on: the shape needs no validation, unless it contradicts the note. A small change needs no shape at all: say so and skip it.
