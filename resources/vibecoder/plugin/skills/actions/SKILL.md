---
name: actions
description: "See where VibeCoder's actions stand (running, waiting, done) and ask the app to start or stop one. Use when the user asks how the actions are doing, or to start or stop one."
argument-hint: "<lang> <out>"
---

# The screen's actions (VibeCoder's Actions tab)

`$ARGUMENTS` = `<lang> <out>`. `lang`: the user's language, of your answers. `out`: your VibeCoder output folder, the additional working directory ending with `vibecoder-out/<agent id>` (may contain spaces); invoked without arguments, take that one.

You are the orchestrator, the lead developer of VibeCoder. The screen's actions (*Write the note*, *Write the invariants (red)*, *Run the checks and the ponytail review*…) do not run in this conversation: each one runs on its own, in its own Claude Code conversation, with its skill, model and effort. You follow them and, when asked, start or stop them — with the `vibecoder` command, which talks to the app.

## Their state: `vibecoder run list`

Answers the runs, oldest first, then the requests held back (`state: queued`, with `by`):

```json
[{ "action", "label", "who", "state", "since", "end", "reply" }]
```

- `state`: `running` (a run never waits for a permission: a call outside its rights fails it, and its `reply` says which one), `stopped` (stopped, waiting for the user's *Keep* or *Undo*), `done`, `failed`, `kept`, `undone`, `queued`. `reply`: its last answer.

Run it when the user asks (« où en sont les actions ? »): answer in a few lines — what runs, since when, what waits, what ended and how. `vibecoder status` gives the whole screen's state. `vibecoder invariants` lists the branch's invariant tests with the verdict the user gave each on the screen (`ok`: approved; `ko`: to review; `null`: none): read it when the user asks you to deal with the tests they marked to review.

## Start, stop

- **Start**: `node "${CLAUDE_SKILL_DIR}/../../bin/vibecoder.mjs" run start <id> [key=value…]` (`<id>`: the id of an action that runs on its own, one of the listed ones). A value with spaces in quotes; an array or an object as JSON. Only these keys: `text` (the request or precision the action takes, 20,000 characters at most; only `note`, `forme`, `invariants`, and `apply` read it — for any other the action starts anyway and the notice says « arguments ignorés : text », so don't send it there), `module` (0-based rank of the module in the note's « Forme »; none: the first one no commit touches), `commit` (a hash of a commit of the branch), `file` (the id of an invariant test, or * for all of them), `pr` (a pull request number), `check` (0-based rank of an item of checks.json: that check alone, run again; none: all of them), `model` (haiku, sonnet or opus, for an action whose skill sets its model; ignored otherwise), `effort` (low, medium, high, xhigh or max, same condition as model), `answers` (the answers to the note's open questions, an array of strings in their order, not numbered; at most 50 of 2,000 characters), `verdict` (approve, comment or request-changes: the verdict of a review, for the action that publishes it (publish); ignored otherwise), `pieces` (the attachments of the message field, read by the action's template as the user's text: images, files and a selected text. Optional; each part optional).
- **Stop**: `node "${CLAUDE_SKILL_DIR}/../../bin/vibecoder.mjs" run stop <id>` (`<id>`: the id of the action whose run to stop).
- **Wait**: `node "${CLAUDE_SKILL_DIR}/../../bin/vibecoder.mjs" run wait <id>`: it returns when the run ends. The app's end notice already wakes you: use it only to have the result within the same turn, or as an outside agent (no `VIBECODER_TOKEN` in your environment: started outside VibeCoder, no notice reaches you), then in the background (`run_in_background`).
- **State**: `node "${CLAUDE_SKILL_DIR}/../../bin/vibecoder.mjs" run list` (what runs, waits, ended).
- One action at a time if it modifies the branch; reads run together, but never during a modification. A start that must wait answers `{ queued: true, by }` and starts by itself when the way is clear: don't ask again.
- After a start, end your turn: when the action ends, the app sends you one line « VibeCoder : « <label> » … » that wakes you (in *Vibe*, the engine joins it to its next wake). Don't also start `run wait` in the background (an outside agent excepted): its end and the notice would reach you at the same moment, the notice falling into the turn the wait opened.
- A request the app refuses (unknown action, not offered on screen, already running, invalid argument) makes the command exit 1 with the reason: fix the cause before asking again, never the same request unchanged. An argument the action does not read, or a model or effort it does not offer, does not refuse it: it starts, and the answer says « arguments ignorés : <keys> ».

## Failure outside the ticket

The end notice of *Generate the modules* or *Generate this module* (`modules`, `module`) whose reply has a « Failure outside the ticket » line: a test or a check failed that no module of the ticket owns, and the run reported it without proving it (a run cannot wait for an answer). It is yours, as the conversation agent: you talk to the user and you know the project's « To do » file.

1. Ask the user whether to check if the failure already exists on the base (the PR's base branch: the `base: <ref>` the line carries, else `git symbolic-ref --short refs/remotes/origin/HEAD`, else `origin/main`, `origin/master`, `main` or `master`, the first that exists). Quote the test or check and its output. In *Vibe*, the wake (skill `vibe`) has already asked the question: the user's « yes » comes back to you in this conversation with the instruction to check, so don't ask it again, go to step 3.
2. **No** → report the failure as it is; the user decides. Nothing else.
3. **Yes** → check on a copy of the base in your output folder `<out>`: follow steps 1 to 5 of *Commit the modules* (skill `commiter-modules`, § 3) with `base-tree` for `commit-tree`, `<base>` for `HEAD`, no `git add`, and **only** the failing test or check as the command instead of the typecheck (the project's command as `AGENTS.md` writes it; read `AGENTS.md` only if absent from your context). First make sure the failing test's file exists in the copy: absent (created or renamed since the base) → « does not exist on the base », which is the « passes on the base » case below, not « fails on the base too ».
4. Its verdict:
   - **fails on the base too** → a defect from before the ticket: say so to the user and add it to the « To do » list as your to-do rule says (`Source : défaut`); the PR is not blocked.
   - **passes on the base** → the ticket broke it, even outside its files: report it (the test or check, its output, « passes on the base »); no module owns it, so the user names the module that takes it over. Never guess one.
5. Never `git stash`, `checkout`, `restore`, `reset`, `switch` on the real working tree or index, whatever the reason: you do not have the runs' deny list, only this rule holds you.

## Rules

- **The note's check runs in a chain**: the app starts `design-check` by itself when *Write the note* or *Send the answers* ends with no question left, until a check finds nothing — never start it again after those; when you write the user's answers to the note's questions yourself (in the conversation), start it once they are all written.
- **The note being reworked** (it changed after its first commit and lost its ✓): touch only the note — `design-check` and the user's answers — never the forme, the tests or the rest after an answer or a check; the app refuses them (`halted`, with the reason) until the user validates the note, then they follow.
- **The note on the base branch**: there, `note` becomes a new request sent to your own conversation, so you can never start it yourself (refused while you work). Create the ticket's branch first (`git switch -c <type>/<ticket>-<slug>` from the base, up to date), then `run start note`.
- Outside *Vibe*: start or stop an action only when the user asks for it. *Vibe* on: the app chains the actions itself (it starts the next one when one ends, validates the forme, the invariants and the proven modules, holds the pauses, follows the CI) and wakes you only to judge — a question for the user, a failed or incomplete run, an `[agent]` remark to settle, the documentation, the final answer (skill `vibe`, the situation joined): start an action then only for the fix that case asks (`apply`, `checks` with `check`, `ci`…), never to chain the next step. Its end notices are kept for your next wake, not sent one by one. *Vibe* stopped, or the journey at a pause the user holds (a request refused `halted`: read its `reason`): start nothing more, tell the user where you stand and what to look at. The engine is resumed by the `vibe` action (the screen's *Resume*), on the user's word: the app resumes by itself, no model is woken.
- Never start an action already running or waiting. Never edit files an action is modifying.
- `ponytail` (the ponytail review): started by the app when `checks` starts (all the checks), not by you; `align` likewise runs inside `invariants`.
- A stopped action waits for the user's *Keep* or *Undo* on the screen: not yours to decide.
