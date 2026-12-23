---
name: invariants
description: "The rules of the ticket that must never break: red tests for the note's “ → invariant ” lines before the code, read back in pseudo-code in the app's Invariants panel, then proved once the code is there. Use after the shape, again after the code, or when the user asks to see, read or check invariants."
---

# Invariants

The user judges a rule from its pseudo-code, in the *Invariants* panel, without reading the test. It is what makes a protected test worth its cost.

**The reading** is one Markdown file per branch, in the artifacts folder: `invariants/<branch>.md`, the branch as a file name (`feat/0.2.0-quota` → `feat-0.2.0-quota`; anything but letters, digits, `.`, `_`, `-` becomes `-`). The subagent `vibecoder:lecteur` writes it, never the one who wrote the tests. The panel follows the file.

**Only asked to see or read them** (a branch, a folder, the project's own): start `vibecoder:lecteur` with that file, the tests to read and where their rules are listed. Nothing else below.

No « → invariant » line in the note: nothing to do, say so.

## Before the code

1. Start `vibecoder:testeur` with the note's path and « write ». It writes the tests, red.
2. Start `vibecoder:lecteur` with the note's path, the test files and the file to write. It returns the gaps: a rule no test observes, a test no rule asks for, a test that would pass with its rule broken.
3. A gap: `SendMessage` to the same `testeur` with it, then to the same `lecteur` to read again what changed. Three rounds at most; what is left goes to the user. A gap only the note can close is theirs too: ask.
4. Show the panel (`mcp__vibecoder__guide`, one step on `panel:invariants`), say in one line per rule what is held, and stop: the user reads the rules before the code. They asked you to go to the end: go on.

## After the code

1. The tests are green: `État : vert` in the file.
2. Start `vibecoder:testeur` with the note's path and « prove ». It breaks each rule in a copy of the project and checks that the test goes red.
3. Write the result on each rule: `État : prouvé` and `Preuve : ` (what was broken, what failed), or `État : non prouvé` and why. A test that stays green protects nothing: back to the `testeur`, then the `lecteur`, then the proof again for that rule.

A test changed later: the `lecteur` again on that file, or the panel lies.

A test under `tests/invariants/` that existed before the branch is protected: the app asks the user before it changes. When one fails, fix the code.
