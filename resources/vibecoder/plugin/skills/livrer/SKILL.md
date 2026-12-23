---
name: livrer
description: "Deliver the ticket: documentation, commits, push, pull request, CI until green. Use when the user says it works and wants a commit, a push or a PR."
---

# Delivering

A ticket of several steps not audited yet: propose the skill `audit` first, in one line, then go on with what the user says.

1. **Documentation.** The note says what the code does. README, SPEC, AGENTS follow where a behaviour or a rule changed.
2. **Checks.** Typecheck, linter, whole test suite: green, now, not earlier.
3. **Commits**, by the project's convention (AGENTS.md, the last commits). One commit per idea. Look at `git status` first: nothing foreign, no secret, nothing generated.
4. **Push**, never on the default branch. A rewritten branch: `--force-with-lease`.
5. **The PR**, `gh pr create`: the title of a commit; the body: what changes for the user, how to try it, the risks. A note with `Issues : #42`: `Closes #42`. The project's template if it has one.
6. **CI.** `gh pr checks <n> --watch` in the background. Red: read the log of the failing job (`gh run view --log-failed`), fix the cause, push. Red before this branch too: say so, do not fix it here.

The user merges, unless they told you to. After the merge: the item leaves the to-do list; the worktree can go.
