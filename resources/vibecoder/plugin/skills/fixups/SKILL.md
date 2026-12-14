---
name: fixups
description: "Fold the branch's fixup! commits into their targets with an autosquash rebase before the PR, refusing once the PR is open if the project forbids rewriting, and never pushing."
argument-hint: "<lang> <out> [base=<ref>]"
disable-model-invocation: true
model: sonnet
effort: medium
allowed-tools: "Read, Glob, Grep, Bash(git rebase *), Bash(GIT_SEQUENCE_EDITOR=true git rebase *), Bash(gh pr view *)"
---

# Fold the fixups (guide §5.3)

`$ARGUMENTS` = `<lang> <out> [base=<ref>]`. `base=<ref>`: optional, given by the app right after `out` (an empty value, `base=` or `note=` alone, counts as not given); given → the base, no search; absent → the search of step 1. `lang`: the user's language, not used here — code-related work: your answer in English. `out`: the agent's output folder: nothing to write there.

The user clicked « fold the fixups »: that click is the confirmation — don't ask again.

1. Base: `base=` if given, else `git symbolic-ref --short refs/remotes/origin/HEAD` (e.g. `origin/main`), else `origin/main`, `origin/master`, `main` or `master`, the first that exists (`git rev-parse --verify -q <ref>`). On the base branch itself → say so, stop.
2. `git log --format='%h %s' <base>..HEAD`: no `fixup!`, `squash!` or `amend!` commit → « Rien à replier. » / « Nothing to fold. », stop. History mode: in the project's commit convention (`AGENTS.md`, `CLAUDE.md`: already in your context; re-read `AGENTS.md` only if it is not already in your context (the project's `CLAUDE.md` does not import it, or there is none)), the words « Historique simple » (« Simple history » in an English project) mean a simple history, whose corrections are ordinary commits: then say « Rien à replier : historique simple. » / "Nothing to fold: simple history." instead of « Rien à replier. ».
3. A `fixup!` exists (by hand, by `gear-fix-up`, or from before the mode): fold it as usual, in a simple history too (step 4 still protects an open PR).
4. PR open (`gh pr view --json state -q .state` prints `OPEN`): the guide (`docs/dev_guide/*.html` §5.3) and the project's `gear-fix-up` skill (read its `SKILL.md` if present: `.claude/skills/gear-fix-up/`) say whether history may still be rewritten. Forbidden, or unclear → refuse, say why and what the project does instead (usually a new commit), stop.
5. Fold in place, on the branch's own fork point (no new base commit comes in): `git merge-base HEAD <base>` first, then, with its hash (no `$(…)`):
   `GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash --autostash <hash>`
6. Conflict → `git rebase --abort` (back to the state before), report the commit being replayed and the conflicting files, stop. Never resolve it yourself.
7. Success → show `git log --format='%h %s' <base>..HEAD` and the undo command, `git reset --hard ORIG_HEAD`. Branch already pushed (`git rev-parse --verify -q @{u}`) → say that the next push needs `--force-with-lease` (the PR action does it).

Never push. Never `git push --force`.

Answer in English, 1 to 3 lines: how many commits were folded, the new log, the undo command.
