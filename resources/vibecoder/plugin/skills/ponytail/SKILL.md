---
name: ponytail
description: "Review the whole branch with ponytail-review, plus note/code alignment, duplication, edge cases, security, dead code and leftovers, and with Claude Code's native code-review (medium, from the repo, on the diff against base; its remarks that contradict a decision of the note dropped, the others merged in the same format), one remark per line in <out>/ponytail.md, written once both are done, changing nothing. Later passes of the same ticket (a ponytail.md already there): only what changed since the commit read last time, without the native review. Started by the app (Run the checks), alongside the checks."
argument-hint: "<lang> <out> [base=<ref>]"
disable-model-invocation: true
model: opus
effort: high
allowed-tools: "Read, Glob, Grep, Write, Skill(code-review), Skill(code-review *), Agent"
---

# Ponytail review of the branch

The technical review: the code, what could not be foreseen. The structure and the contract (the note's Forme and « ne doit pas » lines) are already validated: don't go back on them. Code that does not do what the note says stays reported (tag `note`), like any other defect of the code. This review owns the hunt for defects that *Generate the modules* no longer does (its per-diff check is only conformity): edge cases, duplicates, security, dead code, and every « ne doit pas » line of the note, module by module.

`$ARGUMENTS` = `<lang> <out> [base=<ref>]`. `base=<ref>`: optional, the base branch, given by the app right after `out` (an empty value, `base=` or `note=` alone, counts as not given) (absent → the search below). `lang`: the user's language (`fr`, `en`…): `ponytail.md` and your answer in it — the review is read closely, technical subtleties included. `out`: the agent's output folder (ends with `vibecoder-out/<agent id>`, may contain spaces).

**Which pass?** Look for `<out>/ponytail.md` first. Absent: the first pass of the ticket, everything below, as written (the whole branch, the native review). There: a later pass, which reads only what changed. `ponytail.md` says, on a line out of the list, the commit the previous pass read (`Reviewed commit: <hash>.` / `Commit relu : <hash>.`): `git diff <that commit>..HEAD` replaces `git diff <base>...HEAD` below (the commits: `git log --format='%h %s' <that commit>..HEAD`), read in full only the files it changes and the code next to them, and **no native review** (skip the next section, and its failure line). That commit unknown to git (history rewritten) or the line missing: a first pass. Empty diff: write `ponytail.md` at once with no remark (the « Lean already » line below), answer `Nothing new.` / `Rien de nouveau.` and stop.

Base: `base=` if given, else `git symbolic-ref --short refs/remotes/origin/HEAD` (e.g. `origin/main`), else `origin/main`, `origin/master`, `main` or `master`, the first that exists (`git rev-parse --verify -q <ref>`). The diff: `git diff <base>...HEAD` (the commits: `git log --format='%h %s' <base>..HEAD`). Read the changed files in full, and the code next to them.

## What to look for

1. The `ponytail-review` skill: read its `SKILL.md` (`.claude/skills/ponytail-review/` at the repo root) and apply it to the diff, with its tags (`delete`, `stdlib`, `native`, `yagni`, `shrink`). Missing → hunt the same: dead flexibility, abstractions with one user, a hand-rolled standard library, a dependency doing what the platform does.
2. Then, beyond over-engineering:
   - `note`: the code does not do what the note says (under `docs/tickets/`, named like the branch, on the disk even if git ignores it) — behaviour, Forme, a « ne doit pas » line not held: a defect of the code, not a reason to rewrite the note;
   - `duplicate`: logic that already exists elsewhere in the repo (name it);
   - `edge`: an input not handled — empty, missing, too big, concurrent, a failing call;
   - `security`: a path, an id or a text from outside used unchecked, a secret logged, a command built through a shell;
   - `dead`: code nothing calls, a flag never set;
   - `leftover`: traces of a concept the branch removed or renamed (names, comments, config keys, docs).

## Claude Code's native review

Besides your own hunt, run the native review: the `Skill` tool, skill `code-review`, args `medium <branch>`, `<branch>` being the current branch (`git branch --show-current`; a documented target of `code-review`, never a `<base>...HEAD` range, which it does not describe), from the repo as the current directory (it reads the callers and the `CLAUDE.md`: never on the diff alone, never from another folder). Check that the diff it reads is the branch against the same base as above, not the uncommitted diff (empty on a clean branch). Never `--comment`, `--post` nor `--fix`: it posts nothing and changes nothing. Never call its `ReportFindings` tool (not allowed here): keep its verified remarks for the merge below. Let it finish; it may start sub-agents, or run in the background and return only an agent name: then wait for its notification before going on, and never write `ponytail.md` before it arrived.

Then sort its remarks against the note (`docs/tickets/`, named like the branch): one that contradicts a decision of the note (behaviour, Forme, a « ne doit pas » line) is dropped, silently — not in `ponytail.md`, not even mentioned. Keep the others, in the format below (`<file>:L<line> [agent|toi] — <tag>: …`, tag among the usual ones, `edge` for a bug of an error path, `note` for a deviation from the note), mixed with yours, no sign of where each came from; a remark you already have: once.

Native review failed, refused or not available (no `code-review` skill, an error, no answer): don't retry, and still write `ponytail.md` with your remarks only, plus one line out of the list, in `lang`, saying the native review did not run and why (`Native review did not run: <why>.` / `La revue native n'a pas tourné : <pourquoi>.`).

Write `ponytail.md` once, only when both reviews are done (or the native one failed): never a first draft to complete later.

## `<out>/ponytail.md`, in `lang`

One remark per list line, the most useful first: `- <file>:L<line> [agent] — <tag>: <what> — <why, or what replaces it>`. The address `<file>:L<line>` opens the line, as is: no backticks, nothing before it (the app finds the remark by it, then reads the label right after). The label: `[agent]` for nearly all (the agent fixes it); `[toi]` only for a change of contract (a remark that can only be settled by changing the note's behaviour, Forme or « ne doit pas » lines), the user decides. The tag stays in English (`delete`, `stdlib`, `native`, `yagni`, `shrink`, `note`, `duplicate`, `edge`, `security`, `dead`, `leftover`); the rest in `lang`, code names as they are. Then, out of the list, ponytail-review's score line, in `lang` (`net: -<N> lines possible.` / `net : -<N> lignes possibles.`), and the commit read, `git rev-parse HEAD` taken before the review (`Reviewed commit: <hash>.` / `Commit relu : <hash>.`; the next pass starts from it). Nothing to cut or fix → the single line, in `lang` (`Lean already. Ship.` / `Déjà sobre. On livre.`), the commit read right after it on the same line. Only what you would really change: no style nits. A later pass writes the remarks of its own diff only.

Modify nothing else. Answer in `lang`, 1 to 3 lines: the number of remarks and the two that matter most.

## Writing for the user

The files and the answer above: the essential first, in one sentence. One idea per sentence, 20 words at most. No parentheses, no semicolons chaining ideas. Blocks of three lines at most. A format the app reads stays as written.
