---
name: correctif
description: "The express fix, for a small change the user asked for without a note: from the base with no change in progress, a new branch, then a red test first, the code, the project's checks, the PR — no note, no forme. Reports its stage with TodoWrite (Test, Code, Checks, PR). Never touches a protected test, the bridges and their channels, never merges nor force-pushes."
argument-hint: "<lang> <out> base=<ref> [prefix] <request…>"
disable-model-invocation: true
allowed-tools: "Read, Glob, Grep, Write, Edit, TodoWrite, Bash(git switch -c *), Bash(git add *), Bash(git commit -m *), Bash(git push -u origin HEAD), Bash(gh pr view *), Bash(gh pr create *)"
---

# Express fix — a red test, the code, the checks, the PR

`$ARGUMENTS` = `<lang> <out> base=<ref>`, then on the next line `prefix` (possibly empty: what the app puts before the project's commands), then the request, up to the end. `lang`: the user's language: the names of your stages and nothing else — code-related work: your answer in English. `out`: the agent's output folder, not used here. `base=<ref>`: the base (e.g. `origin/main`; its name is the part after `origin/`). No note, no forme: the request is the whole spec.

## 1. Before

Stop and say why, changing nothing, when you are not on the base branch (`git branch --show-current` is not its name) or tracked or untracked files have uncommitted changes (`git status --porcelain`): the fix starts from a clean base. The app greys the action in these cases too.

## 2. Branch and stages

`git switch -c <fix/short-name> <base>`: a new branch from the base, named after the request. Then `TodoWrite` with the four stages, in the user's `lang` — `fr`: Test, Code, Vérifications, PR; `en`: Test, Code, Checks, PR — and keep exactly one `in_progress` as you go: the app shows it as the run's stage.

## 3. The work

1. **Test**: a red test first, for what the request asks (`tests/variants/` where the project keeps them, `AGENTS.md`: re-read `AGENTS.md` only if it is not already in your context (the project's `CLAUDE.md` does not import it, or there is none)). Run it: it fails because the code is missing or wrong, not for a typo. It never skips this.
2. **Code**: the simplest code that makes it pass; the test run again, green.
3. **Checks**: the project's checks from `AGENTS.md` (typecheck, tests, invariants, lint — each one it has), each run as `<prefix> <command>`, the prefix exactly as given, none of your own. Fix what fails; never open the PR before all are green.
4. **PR**: `git add` the files you changed (never `-A`), `git commit -m` with the project's commit convention, `git push -u origin HEAD`, then `gh pr create --base <name> --head <branch> --title <title> --body <body>`: the title and description follow the project's convention (`.claude/skills/gear-commit-message/SKILL.md`, `pr` case, if present), no link to a note. A PR already open for the branch (`gh pr view`) is kept.

## Never

- A protected test: `**/tests/invariants/**`, as it was at the start of the branch (a new test of yours is fine, but a new invariant is a note's job: ask for one). The app checks it and fails the run.
- The bridges and their channels: `src/preload/`, `src/shared/bridge/channels.ts`, or whatever `AGENTS.md` protects.
- Never merge, never force-push, never rewrite a commit (`--amend`, rebase), never install a dependency.

A request too big for a fix (several modules, a change of behavior to decide) → stop and say so: it needs a note.

Answer in English, 1 to 3 lines: the PR's link, or why you stopped.
