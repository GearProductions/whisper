---
name: mesure
description: "Measure what each ticket of the project cost, in API-equivalent dollars and active time, per branch and per action, from Claude Code's transcripts; writes the report/gains.html artifact. Use when the user asks to measure a ticket, compare a branch to the reference tickets, or compare two reviews by their cost."
argument-hint: "[--depuis YYYY-MM-DD]"
allowed-tools: "Bash(node \"${CLAUDE_SKILL_DIR}/../../bin/measure.mjs\" *), Bash(git rev-parse --path-format=absolute --git-common-dir)"
---

# Measure (cost and time per branch and per action)

`$ARGUMENTS`: optional, passed to the script as is (`--depuis YYYY-MM-DD`: ignore the messages before that day; `--base <branch>`, repeatable: the base branch, `main` and `master` by default). The artifacts folder is the additional working directory ending with `vibecoder-artifacts/<key>` (may contain spaces; call it `<dir>`).

The script reads Claude Code's transcripts of the project and of its worktrees, read-only, and writes one file, `<dir>/rapport/gains.html`. It runs no program and makes no network call, and keeps no text of the conversations: only numbers, branch, model, command and skill names, dates.

## Run it

1. The repository is the **main** one, even from a worktree: `git rev-parse --path-format=absolute --git-common-dir` prints its `.git` folder; the repository is its parent (`<repo>`).
2. `node "${CLAUDE_SKILL_DIR}/../../bin/measure.mjs" <repo> <dir> $ARGUMENTS` (quote the paths). When the base branch is known (given by the user or by the app, like the `base=` of the actions), pass it as `--base <branch>` (without `origin/`); otherwise the default `main`/`master`. No other git command to run. Exit code 2: the usage, fix the line.
3. Summarize in a few lines from what the script prints and from `<dir>/rapport/gains.html`: the branch asked about (or the latest ones), its cost, its active time, the actions that cost most, and its gap to the median when the page shows one. Name the file, the user opens it in the *Artifacts* panel.

## The reference tickets

`<dir>/rapport/references.txt`: one branch per line (`#` starts a comment), written **by the user, by hand**: choosing comparable tickets is a judgment. Never create or edit it, not even to « help »; without it the page has no gap column. Suggest the file to the user if they ask for a comparison and it does not exist.

The base branch (a conversation mixing several subjects) stays out of the median and out of the bars.
