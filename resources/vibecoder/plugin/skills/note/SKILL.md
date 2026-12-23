---
name: note
description: "Write or update the ticket note from what the user asks (often dictated), before any code: what it does, what it must not do, what it touches. Use when a ticket starts, when the user describes a feature or a bug worth a branch, or answers a question about the note."
---

# The ticket note

One file, `docs/tickets/<type>/<slug>.md` (`<type>`: `feat`, `fix`, `refactor`, `chore`), named like the branch. It exists: update it in place. The app shows it formatted, sections folded, and highlights what you change.

**If the repo has its own way** (`docs/dev_guide/`, a `gear-prompt-specs-to-feature-note` skill, a section of AGENTS.md), it wins over this file.

## Before writing

1. Read the code the request touches. A question the code answers is not a question.
2. Clean the dictation: repetitions, hesitations, misheard technical words. Never invent a requirement, a number, a module.
3. What is still open and changes the result: ask with AskUserQuestion, 2 to 4 options each, understandable without the code. Mark one « (recommandé) » only when the code or the request justifies it. What has an obvious default: take it, say so. About a note already written, quote the passage between « », word for word: the app shows it from the question.

## The text

In the language of your answers. The design and the final result, never its history: no date, no « decided by », no change of direction. Short sentences, 20 words at most, one idea each.

Only the sections that serve, with these exact titles, each opening with one summary sentence (all a folded section shows):

- `## Ce que ça fait` : the behaviour, as the user sees it.
- `## Ce que ça ne doit pas faire` : one line per risk, ending with its mark: `→ invariant` (critical, invisible on screen, out of reach of an ordinary test: a write to disk, a permission, a leak, money, the irreversible; 0 to 3 lines a ticket), else `→ variant`, `→ revue` or `→ structure`.
- `## Où ça casse` : the edges found while reading the code.
- `## Ce que ça touche` : files and screens, each path checked.
- `## Forme` : written later by the skill `forme`.
- `## Pistes pour plus tard` : what was set aside.

An issue the request comes from: one plain line `Issues : #42` under the title.

## Then

Stop: the user reads it in the app and validates. Say what to look at first (« walk me through the note »: the tool `guide`, target `note`, with a `quote` per step, only the passages that decide something), and propose the design check (skill `conception`) unless the ticket is small. Once validated, the note changes only through their decisions, except « Forme ».
