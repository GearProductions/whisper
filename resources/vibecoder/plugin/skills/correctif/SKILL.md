---
name: correctif
description: "The express fix, for a small change the user asked for without a note: from the base with no change in progress, a new branch, then a red test first, the code, the project's checks, the PR — no note, no forme. Reports its stage with TodoWrite (Test, Code, Checks, PR). Never touches a protected test, the bridges and their channels, never merges nor force-pushes."
argument-hint: "<lang> <out> base=<ref> <request…>"
disable-model-invocation: true
allowed-tools: "Read, Glob, Grep, Write, Edit, TodoWrite, Bash(git switch -c *), Bash(git add *), Bash(git commit -m *), Bash(git push -u origin HEAD), Bash(gh pr view *), Bash(gh pr create *)"
---

# Express fix — a red test, the code, the checks, the PR

Not written yet (note `docs/tickets/feat/0.16.0-express-visible.md`, its « Forme »).
