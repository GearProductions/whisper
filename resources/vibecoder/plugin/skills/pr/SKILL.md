---
name: pr
description: "Push the branch and open its pull request with the project's title and description convention, or pick up the one already open, and record it in <out>/pr.json."
argument-hint: "<lang> <out> [base=<ref>]"
disable-model-invocation: true
model: sonnet
effort: medium
allowed-tools: "Read, Glob, Grep, Write, Bash(git push -u origin HEAD), Bash(git push --force-with-lease -u origin HEAD), Bash(gh pr view *), Bash(gh pr list *), Bash(gh pr create *)"
---

# Open the PR (guide §5.2, A.3)

`$ARGUMENTS` = `<lang> <out> [base=<ref>]`. `base=<ref>`: optional, given by the app right after `out` (an empty value, `base=` or `note=` alone, counts as not given); given → the base (its name is the part after `origin/`), no search; absent → the search of § 1. `lang`: the user's language, not used here — code-related work: your answer in English. The title and description follow the project's convention. `out`: the agent's output folder (ends with `vibecoder-out/<agent id>`, may contain spaces).

## 1. Before

Base: `base=` if given, else `git symbolic-ref --short refs/remotes/origin/HEAD` (e.g. `origin/main`), else the first of `origin/main`, `origin/master` that `git rev-parse --verify` finds; its name is the part after `origin/`. Stop and say why when:
- you are on the base branch;
- `fixup!`, `squash!` or `amend!` commits remain in `<base>..HEAD`: fold them first (this check is skipped when the project declares a simple history: the words « Historique simple » / « Simple history » in its commit convention, `AGENTS.md` or `CLAUDE.md`, already in your context; re-read `AGENTS.md` only if it is not already in your context (the project's `CLAUDE.md` does not import it, or there is none) — no fold is asked);
- tracked files have uncommitted changes (`git status --porcelain --untracked-files=no`): they would be missing from the PR.

## 2. Push

The branch: `git branch --show-current`. `git push -u origin HEAD`. Rejected because folding the fixups rewrote a branch pushed earlier → `git push --force-with-lease -u origin HEAD`. Rejected for any other reason (someone else pushed) → stop and report. Never `git push --force`.

## 3. The PR

- One already open for this branch (`gh pr view --json number,url,title,state`, state `OPEN`) → keep it as is: the push updated it.
- Otherwise `gh pr create --base <name> --head <branch> --title <title> --body-file <out>/pr-body.md` (write the description there first). Title and description: the project's convention — its `gear-commit-message` skill, `pr` case, if present (`.claude/skills/gear-commit-message/SKILL.md`; look nowhere else; skip the clipboard), what the PR changes (`git log`, `git diff <base>..HEAD`), and its last merged PRs (`gh pr list --state merged --limit 3 --json title,body`). Without a convention: the title is the note's title; the description starts with the link to the note (`gh browse -n <note path> --branch <branch>` prints it; `gh repo` is refused), then « Ce que ça fait » in a few lines, then the modules, one line each (path — contract), then the invariants if any. End with the attribution line your own instructions ask for, if any. Whatever the convention: a note git ignores (`git check-ignore -q <note>`, the file named like the branch under `docs/tickets/`) gets no link and no path, in the title or the description. Also whatever the convention: one line `Closes #n` in the description (before the attribution line) per number of the note's `Issues : #n, …` line (read the note even when git ignores it; no such line → no `Closes`; a `#n` elsewhere in the note is only cited), so GitHub closes the issue at merge.
- Never merge.

## 4. `<out>/pr.json`

`{"number":<n>,"url":"…","title":"…"}` — valid JSON, nothing else.

Answer in English, 1 to 3 lines: the PR's link, created or picked up.
