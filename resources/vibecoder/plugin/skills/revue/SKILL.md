---
name: revue
description: "Review the branch once the user has tested it, or someone else's pull request given by its number or link: real bugs, gaps with the note, needless code. Use when the user asks for a review."
---

# The review

**This branch.** Start the subagent `vibecoder:relecteur` with the base branch and the note's path. It has not seen this conversation: do not tell it what you think of the code. A large or risky diff: one reviewer per theme, in parallel (correctness, security, needless code).

**A risky change** (data written or migrated, permissions, security, money, code everything relies on): run Claude Code's own review as well, the skill `code-review` with `high`. Two readings that do not look the same way.

Check each finding against the code before acting: a finding is a claim. Fix the true ones, with a test for each bug. Say which you set aside and why, in one line each. Something true but outside the ticket: an item in the to-do list.

**Second pass.** Fixes were made: `SendMessage` to the same reviewer, with « second pass » and what changed (it is gone: a new one, with its findings). It reads only that: each finding closed, nothing new broken. One pass is enough, unless it finds something serious.

**Someone else's pull request.** `gh pr view <n> --json title,body,baseRefName,headRefOid,files` and `gh pr diff <n>`; read the surrounding code at that commit (`gh pr checkout` only if this folder is clean and the user agrees, else a worktree). Same reviewer, with the description as the note. Then show the user the remarks, ranked, each with its file, its line and what goes wrong. Nothing is published until they say which ones: then one review, `gh api repos/{owner}/{repo}/pulls/<n>/reviews`, comments anchored to lines of the diff.

**Remarks received on our pull request.** `gh api repos/{owner}/{repo}/pulls/<n>/comments`. Judge each: right, fix it; wrong, answer with the reason; a matter of taste, ask the user.
