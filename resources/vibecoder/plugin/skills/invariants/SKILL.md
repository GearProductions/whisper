---
name: invariants
description: "Write the red tests of the note's « → invariant » lines before the code, then prove, once the code is there, that each one goes red when its rule is broken. Use after the shape, and again after the code."
---

# Invariants

No « → invariant » line in the note: nothing to do, say so.

**Before the code**, start the subagent `vibecoder:testeur` with the note's path and « write ». It writes the tests, red. Read what it returns: a test that does not say its line of the note, or that mocks what it should observe, goes back to it. Show the user the rules in plain words, one line each, and go on.

**After the code**, start `vibecoder:testeur` with the note's path and « prove ». It breaks each rule in a copy of the project and checks that the test goes red. A test that stays green protects nothing: it goes back to be fixed.

A test under `tests/invariants/` that existed before the branch is protected: the app asks the user before it changes. When one fails, fix the code.
