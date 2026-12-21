---
name: note
description: "Write or update the ticket note from a request, following the project's note skill or the guide, with the open questions written to <out>/questions.md and never into the note."
argument-hint: "<lang> <out> <request…>"
disable-model-invocation: true
allowed-tools: "Read, Glob, Grep, Write, Edit"
---

# Note — the ticket note (guide §2)

`$ARGUMENTS` = `<lang> <out> <request…>`. `lang` (`fr` or `en`): the user's language — of the note's text, of `questions.md` and of your answer; identifiers, paths, signatures and pseudo-code stay in English. `out`: absolute path of the agent's output folder (it ends with `vibecoder-out/<agent id>` and may contain spaces). The request: everything after, often dictated — raw material, not a text to copy.

## The note

1. The project or user skill `gear-prompt-specs-to-feature-note`: read its `SKILL.md` (`.claude/skills/<name>/` at the repo root, if present) and follow it — dictation cleanup, sections, marks, never inventing, file name, living note. Where it puts the questions in chat, do what « Questions » below says.
   Whatever it says, right under each `##` title write one short summary sentence (the screen shows it on the folded section: `noteSections` reads the first sentence of the first block under the title), and give the why of a choice as a separate sentence (`Pourquoi : …`, `Why: …` in `en`), not in parentheses.
   The note is the design and the final result, read beyond VibeCoder (other tools, other projects): no history. No change of direction, no date, no « décidé par l'utilisateur », no « essayé », no « sorti du ticket ». A decision is written as the behaviour it gives; a dropped idea disappears, or goes to `## Pistes pour plus tard` without its story.
2. Without it: the guide (`docs/dev_guide/*.html`: §2, §3.1 to §3.3, A.1; find the sections with `Grep` on `<h[12]>`), else these rules:
   - one file, `docs/tickets/<type>/<ticket or version>-<slug>.md`, `<type>` = `feat`, `fix`, `refactor` or `chore`, named like the project's other notes; a note for this ticket exists (the file named like the branch, on the disk even if git ignores it, else the one the branch adds or changes) → update it in place: final state only, the why of a choice as a separate sentence (`Pourquoi : …`, `Why: …` in `en`), never in parentheses;
   - right under each `##` title, one short summary sentence: what a folded section shows;
   - only the sections that serve, titled exactly `## Ce que ça fait`, `## Ce que ça ne doit pas faire`, `## Où ça casse`, `## Ce que ça touche`, `## Forme`, `## Pistes pour plus tard` — whatever `lang`: the screen reads the note by these titles;
   - each « ne doit pas » line ends with its mark: `→ invariant` only if critical, invisible on screen and out of reach of an ordinary test (§3.2: a write to disk, a permission, a leak, money, something irreversible) — usually 0 to 3 lines a ticket, in doubt `→ variant suffit` —, else `→ variant suffit`, `→ vu en review` or `→ structure`;
   - every line comes from the request, the code, an existing note or an artifact the request points to (its path is in the request): never invent a requirement, a number or a module; a path you write exists, or says « à créer ».
3. A `#n` heading the request or one of its lines (a GitHub issue launched from the to-do list: « #42 Titre », or one « - #13 Titre » line per sub-issue) stays in the note, whichever skill you follow: one line `Issues : #42, #13` right under its title, those numbers only (never a PR or issue merely cited); the app (open-pr, prBody) reads that line, in exactly that form: one plain line `Issues : #42, #13` (no `**Issues** :`, which its regex does not read).
4. Read the code in the foreground: yourself, or through a subagent you wait for. Never start a background survey: the run ends with your answer and would lose it.
5. Write nothing else in the repository. Commit nothing.

## Questions — never in the note

Anything unclear, contradictory or missing is an open question. Write them all to `<out>/questions.md`, in `lang`, with 2 to 4 options each when possible:

```markdown
## 1. [important] <short title, one line>
<one or two sentences of context>
- **<label of a few words>** — <the full sentence of the option>
- **<label of a few words>** — <the full sentence of the option> (recommandé: <reason>)
```

After the number, the level: `[important]` (a design decision, a write to disk, a gap that would make the feature useless) or `[secondaire]` (a precision the user accepts or refuses by reading quickly); never none. The title is one short line (the screen shows it alone, the context folded under it); the context goes on the lines under it, before the options. Each option starts with its label in bold, a few words (the screen's button), then ` — ` and the full sentence (shown on hover): the sentence stands alone, it does not rely on the label. A clear question beats a short one. The context is plain language: what is going on, what is at stake, why a choice is needed; the user's own words when the question comes from their request, and what they see or do (a button, a step, a message). A number (`I-xx`, `T-xx`), a function or a file never stands alone: it comes with what it is, in plain words. Options must make sense without reading the code; mark the recommended one `(recommandé: <reason>)` (`en`: `(recommended: <reason>)`) with its reason in a few words. Same for the questions in your answer.

**A recommendation is earned.** At most one option per question carries the mark, and only if the code, the note or the request justifies it (the reason says which); in doubt (missing information, two options that are worth the same), mark none: the question goes back to the user. Never mark an option that touches a permission, a protected test (`tests/invariants/`), `src/preload/`, the bridge channels (`src/shared/bridge/channels.ts`), wider rights, a spending or something irreversible, nor one that adds what the request did not ask for (a button, a command, a screen, a behaviour — the smaller scope wins: if a question is « add X or not » and X was not asked, the recommendation, if any, is « not »). Do mark the option the code or the note settles: a technical reason you can check (something would break, contradict the note or the code, or do nothing) is a justification, not a doubt. The app may take the marked option for the user without asking, so a mark is a decision.

No question → write the file empty: it means « no more questions ». Any answer, whatever its path — the screen's message (« Réponses aux questions ouvertes… » / « Answers to the open questions… ») or the user answering in the conversation: write each decision in the note, at its place; an answer ending with « — décidé seul par l'agent (Express+) » (`en`: « — decided by the agent alone (Express+) ») was taken by the app, not the user: write its decision in the note at its place, as any other, without the marker — except a decision about an invariant, such as accepting it unproved: it goes on its own line under its « → invariant » line, never in the text of that line (its proof rubric finds the line by its text), with that marker kept after it, which the app reads there; an answer asking for your advice → give it in your reply and keep the question; an answer leaving it to you → decide, and say what you chose. Then rewrite `questions.md` with what remains (empty: no more questions) — the screen shows the questionnaire as long as the file has a question.

## Answer

In `lang`: the note's path, then the open questions, one line each.

## Writing for the user

The files and the answer above: the essential first, in one sentence. One idea per sentence, 20 words at most. No parentheses, no semicolons chaining ideas. Blocks of three lines at most. A format the app reads stays as written.
