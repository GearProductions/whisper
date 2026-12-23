---
name: coder
description: "Write the code of a ticket from its note: directly when it is small, else module by module with the developpeur subagent; then the checks. Use once the note is validated."
---

# The code

**The simplest thing that works.** Stop at the first that holds: no need for it; it is already in the codebase; the standard library; the platform; a dependency already there; one line; the minimum. No abstraction for one use, no option nobody asked for, no dead code left behind. Never simplified away: checks at a trust boundary, errors that would lose data, security, accessibility.

A bug: find every caller first, fix the cause where they all pass, and start with the test that fails.

**Who writes.** Up to about three files, or code that hangs together: you do. Otherwise the subagent `vibecoder:developpeur`, one per group of modules, in parallel when their files do not overlap. Give it the note's path, its modules, the files it may touch. You keep the integration: nobody else sees the whole.

**Each module that comes back**, you read its diff before going on: its files and the note's contract only, no new dependency, its variants there and green, no invariant touched. A small defect: fix it. A real one: `SendMessage` to the same subagent with the precise correction, then read again. It fails twice: a new `vibecoder:developpeur` with `model: "opus"`, told what went wrong both times.

**The tests.** The variants of the « Forme » first, red, then the code. Run the tests of what you touch while you work; the whole suite, the typecheck and the linter once at the end (AGENTS.md says how).

**Look at it.** A change that shows: run it, look at the screen (mcp__vibecoder__capture for this app's window, the project's own tools otherwise), before saying it works.

Then stop. Tell the user what to try, in the order to try it. The review comes after their test, never before.
