---
name: relire
description: "Review a diff — one commit or the uncommitted changes — with the guide's four questions (§5.1), plus duplication and file headers, into <out>/review.md."
argument-hint: "<lang> <out> [base=<base>] <commit | WORKTREE>"
disable-model-invocation: true
model: opus
effort: high
allowed-tools: "Read, Glob, Grep, Write"
---

# Review a diff (guide §5.1)

A conformity read, not a bug hunt: does this diff stay inside what was decided?

`$ARGUMENTS` = `<lang> <out> [base=<base>] <target>`. `base=<base>`: optional, the base branch, given by the app right after `out` (an empty value, `base=` or `note=` alone, counts as not given): the base for the note's fallback below (absent → `git symbolic-ref --short refs/remotes/origin/HEAD`, else `origin/main`, `origin/master`, `main` or `master`, the first that exists). `lang`: the user's language, not used here — code-related work: `review.md` and your answer in English. `out`: the agent's output folder (ends with `vibecoder-out/<agent id>`, may contain spaces). `target`: a commit hash → `git show <hash>`; `WORKTREE` → `git diff HEAD`, plus the untracked files (`git ls-files --others --exclude-standard`), read in full.

Context: the note (under `docs/tickets/`, named like the branch, on the disk even if git ignores it, else the one the branch adds or changes) — « Ce que ça fait », « Ce que ça ne doit pas faire », the « Forme » entry of each module the diff touches; if present, `AGENTS.md` (architecture rules, protected files: in your context; read `AGENTS.md` only if absent) and the guide (`docs/dev_guide/*.html`) §5.1. Read the code around the diff, not only the diff.

## `<out>/review.md`, in English

The four questions, each answered « No. » or with what and where (`file:line`), then the remarks:

```markdown
## Out of the planned scope?
## A dependency added?
## I/O in a loop, an N+1, a blocking operation?
## A read or write without the right scoping?
## Remarks
- [toi|agent] <file:line> — <what> — <why>
```

- Tags: each point (a remark, or an answer to a question that is not « No. ») is a list line that starts with its tag, right after the `- `: `[toi]` when only the user can settle it (the code leaves the contract of the note: a signature, a boundary, a behaviour it did not decide), else `[agent]` (the agent can fix it itself: duplication, a header, a missing test, dead code…). « No. » and `- Nothing.` stay bare.

- Scope: compare with the module's contract and the note; name anything else the diff changes.
- Scoping: data of another tenant, user, agent or folder; a path or an id from outside used without a check.
- Remarks: duplication with existing code (name the existing one); a file header false to the contract or out of date; an import that breaks a « ne connaît pas »; a protected test changed; invariants or variants missing; dead code; a diff over ~400 lines (the module was too big). None → `- Nothing.`

Change nothing else, anywhere. Answer in English, 1 to 3 lines: the verdict and the most important remark.

## Writing for the user

The files and the answer above: the essential first, in one sentence. One idea per sentence, 20 words at most. No parentheses, no semicolons chaining ideas. Blocks of three lines at most. A format the app reads stays as written.
