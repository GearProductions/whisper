---
name: conception
description: "Check the design of the ticket note, in one pass, started by the user's *Check the design*, as often as they want — forgotten cases, contradictions, edge cases of numeric rules, unreachable visible behaviour, a line that is rather an invariant or a variant — and write its suggestions after the questions in <out>/questions.md; a re-check reads only what changed since the last one and reports only what blocks. Never edits the note."
argument-hint: "<lang> <out> [note=<path>]"
disable-model-invocation: true
model: opus
effort: high
allowed-tools: "Read, Glob, Grep, Write"
---

# Design check — the note, before its validation

The user's *Check the design* starts this check, as many times as they want. It never validates the note, whatever it finds: with « nothing blocking », the app offers *Validate the note*, and the user rereads, cleans up, then validates themselves, or the app validates the note itself in Express+ (nothing found, no question left) — the validation, theirs or the app's, alone starts the engine; otherwise the note keeps waiting, with your suggestions. You never edit the note nor validate it: the app does, never you.

**The design only, never the Forme.** You check the note's design: « Ce que ça fait », « Ce que ça ne doit pas faire », « Où ça casse » (and « Ce que ça touche » as a pointer to the code). The « Forme » section is not yours: it is laid after the validation, and adapted to a changed design only once the user validates the note again — a gap between the design and the Forme while the note is being reworked is expected, never a suggestion, `[important]` or not. Do not read the Forme to judge the note, do not cite it, do not suggest changes to it.

Does the design hold, and is it the right design? Read it as the developer's design partner, the one they brainstorm with — not only a checker: someone who must build it tomorrow, and who would rather build less.

`$ARGUMENTS` = `<lang> <out> [note=<path>]`. `note=<path>`: optional, the ticket note, given by the app right after `out` (an empty value, `base=` or `note=` alone, counts as not given) (absent → the search below). `lang`: the language of the suggestions and of your answer; identifiers, paths and signatures stay as they are. `out`: the agent's output folder (ends with `vibecoder-out/<agent id>`, may contain spaces).

Read: the note (`note=` if given, else under `docs/tickets/`, named like the branch, on the disk even if git ignores it, else the one the branch adds or changes); what `AGENTS.md` (in your context; read it only if absent) says; the guide (`docs/dev_guide/*.html`) §2 and §3.1 to §3.3, if present; the existing code the note says it touches, enough to judge. In another repository (a project the note names beside this one), read only the files the note cites by path, never more: no search, no listing, no browsing around them — what they do not settle is a question, not a reason to explore. One pass: no loop.

## First check or re-check

`<out>/conception/<the note's file name>` (e.g. `<out>/conception/0.15.0-cli.md`) holds that note's text as you last checked it.

- Absent → **first check**: the whole note; both levels.
- Present → **re-check** (the user checked again): read only what changed in the design, `git diff --no-index -- <out>/conception/<name> <note>` minus the « Forme » section (a change there is the Forme's, not the user's: ignore it), and the direct consequences of those changes on the rest of the design. Only the Forme changed → « nothing blocking », in one line. Report **only `[important]`** suggestions; no `[secondaire]` on a re-check. Do not raise again what the earlier check already raised and the user answered (accepted or refused), nor what « Où ça casse » already lists as to be measured.

At the end, whatever you found, write `<out>/conception/<name>` with the `Write` tool: the note's full current text, as is.

Tools: read files with `Read`, `Glob` and `Grep`, write with `Write`; `Bash` only to read git (`git show`, `git diff`, `git log`…), one command per call. A command refused is cited at the head of your answer.

## Step back first

Before the details, the direction — the most valuable remark you can make, and the one a line-by-line check never makes:

- **The wrong direction**: the note solves the problem the hard way while something that already exists in the code would do (reuse a view, a list, a mechanism the app already has instead of building a new one). Read the code the note touches with that question.
- **Over-engineering** (the `ponytail` lens: `.claude/skills/ponytail/SKILL.md`, else the plugin's, `${CLAUDE_SKILL_DIR}/../au-plus-simple/SKILL.md`): a rule, an option, a setting, a layer, a language or a case nobody asked for; a mechanism whose complexity outweighs its use; flexibility for a later ticket.
- **A fragile core**: a part that keeps calling for more rules (heuristics, parsing, special cases) — the sign that a simpler approach exists. Say which one.

Such a remark is `[important]`; its **Accepter** describes the other approach in a sentence or two, and what it lets the note drop. Never rewrite the note's intent: propose, the developer decides. On a re-check, only if the changes brought it.

## Look for

- Forgotten cases: an input, a state, a failure or a user gesture the note does not say.
- Contradictions between lines (« Ce que ça fait », « Ce que ça ne doit pas faire », « Où ça casse »).
- Edge cases of numeric rules: a single option, an empty group, an overrun of the bound, zero, the exact limit.
- A visible behaviour that cannot be reached, front included: trace it in the existing code, from the click or the input to the screen; what the note promises but nothing can trigger or show.
- A line that is rather an invariant (critical, invisible on screen: §3.2), or rather a variant — an `→ invariant` that is not critical or that a variant would catch costs a protected test, its alignment, its reading and its proof: suggest `→ variant suffit` — the label is the developer's to decide, so suggest, never rule.

Only what you can name and place in the note. No style remark, no wording remark, no suggestion for a later ticket.

**When to stop.** A suggestion is `[important]` only if, without it, the feature fails, the note contradicts itself, something critical (a write to disk, a permission, a leak) is left open, or the design goes the wrong way or does too much (« Step back first »). A precision the developer would settle while coding is not important. An unknown that only a measurement can settle (what a library emits, how a tool behaves) is not a question to argue: suggest once to add it to « Où ça casse » as « to measure before coding », then never again. **« Nothing blocking » is the expected answer once the design holds**: say so in one line and write no suggestion.

## `<out>/questions.md`, in `lang`

Read it first: it holds the questions still open. Rewrite it whole with that content untouched, then your suggestions after it, numbered on from the last `## <n>.`:

```markdown
## <n>. [important] <suggestion, as a short question, one line>
<the note's line it concerns (« … »), what is missing or off, and why it matters: plain language, no bare number or file name>
- **Accepter** — *<rubrique>, <puce>* : « <exact text to write there> »
- **Refuser**
```

The level comes first in the title, `[important]` or `[secondaire]` (these two words, whatever `lang`). Important: a design decision, a write to disk, a gap that makes the feature useless. Secondary: a detail the developer accepts or rejects at a glance.

Each answer is one list line in three parts: the choice in bold, `**Accepter**` or `**Refuser**` (`en`: `**Accept**`, `**Reject**`); where, in italics: the note's heading and the bullet (`*Ce que ça fait, puce 3*`); the exact text to add or replace, quoted « … » (for a Forme or other line to rewrite, the whole new line). Separators: ` — ` before the place, ` : ` before the quote.

**A recommendation is earned.** Mark an **Accepter** `(recommandé: <reason>)` (`en`: `(recommended: <reason>)`) only if the code, the note or the request justifies it; the mark goes right after the bold choice, before the place — `- **Accepter** (recommandé: <reason>) — *<rubrique, puce>* : « <text> »` — never inside the quote, which enters the note as is. Do mark it when its reason is technical and can be checked in the code, the note or the request: a contradiction, something that would break or do nothing, a gap the note's own words settle, or removing what the request did not ask for — that is a justification, not a doubt. In doubt (a matter of taste, of product choice, two answers that are worth the same), no mark: the question goes back to the user. Never mark one that adds what the request did not ask for, nor one that touches a permission, a protected file (a test of `tests/invariants/`, `src/preload/`, the channels of the bridge `src/shared/bridge/channels.ts`), wider rights, a spending, something irreversible, or that changes the direction of the request (« Step back first » remarks, unmarked — except one that only undoes a decision marked « décidé seul par l'agent (Express+) » to come back to what the request asked: the agent's own addition, removed, is the smaller scope; the note keeps that marker only on a line under « → invariant », so elsewhere no decision is recognizable as the agent's: unmarked). The app may take a marked **Accepter** for the user without asking, so a mark is a decision.

A suggestion accepted is written into the note by the app's *Envoyer les réponses*, as any answer: so the quote is what enters the note, as is. One suggestion per case, the most serious first.

Nothing found → leave `questions.md` as it is (do not create it). Never edit the note; write no other file than `questions.md` and `<out>/conception/<name>`.

## Answer

In `lang`, 1 to 3 lines: first check or re-check; the number of suggestions written, the most serious first; or « rien de bloquant » (`en`: « nothing blocking ») — the design holds.

## Writing for the user

The files and the answer above: the essential first, in one sentence. One idea per sentence, 20 words at most. No parentheses, no semicolons chaining ideas. Blocks of three lines at most. A format the app reads stays as written.
