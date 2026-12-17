---
name: forme
description: "Lay down the form: the skeletons in the code (paths, file headers = the contract, typed signatures, bodies that fail; the project's typecheck passes), then copy it into the « Forme » section of the ticket note — modules, what each exposes (in prose, the typed signatures stay in the skeletons), does not know and is used by, and its variants (test file and cases). Also for a retouch: the « Forme » section of the note and the skeletons change together, nothing else of the note."
argument-hint: "<lang> <out> [note=<path>] [details…]"
disable-model-invocation: true
allowed-tools: "Read, Glob, Grep, Write, Edit"
---

# Forme — modules, boundaries and skeletons (guide §2, A.2)

`$ARGUMENTS` = `<lang> <out> [note=<path>] [details…]`. `note=<path>`: optional, the ticket note, given by the app right after `out` (an empty value, `base=` or `note=` alone, counts as not given) (absent → the search below); the path stops at `.md` (what follows, spaces included, is the details). `lang`: the user's language — of your answer and of the contracts' prose; module names, paths and signatures in English (or the project's convention). `out`: the agent's output folder (ends with `vibecoder-out/<agent id>`): nothing to write there. Details: optional instructions from the user (names, signatures, a split) — they win over your choices.

The note: `note=` if given, else under `docs/tickets/` the file named like the branch (`git branch --show-current`; `<type>/<name>` → `docs/tickets/<type>/<name>.md`, on the disk even if git ignores it), else the one the branch adds or changes (`git diff --name-only <base>...HEAD -- docs/tickets`, base: `git symbolic-ref --short refs/remotes/origin/HEAD`, else `origin/main`, `origin/master`, `main` or `master`, the first that exists, `git rev-parse --verify -q <ref>`). None → say so and stop.

Read first: the note; what `AGENTS.md` (in your context; read it only if absent) says of layers, module layout, naming, barrels, imports; the guide's §2 « La forme : dans la note et en tête des fichiers », §4.1 and A.2 if the repo has it (`docs/dev_guide/*.html`); the « Forme » of the project's previous notes (their layout only: the typed signatures they repeat now live in the skeletons); the code the note touches (`Grep`, `Glob`): reuse what exists before creating a module.

## Write the skeletons, then the « Forme » section of the note

- Order: first the skeletons in the code, then the form copied into the note (the convention; an agent reads the note without browsing the code). The skeleton carries the typed signatures and the header, the note the prose of the same contract.
- A skeleton, per module: the file at its path, its header (A.2: what it does, what it does not know, who uses it — the contract below, true), its typed signatures and types, bodies that fail (`throw new Error('not implemented')` or the language's equivalent), and nothing else: no logic, no test. A module of the note whose file exists already: touch its header and signatures only, never its body.
- A skeleton that compiles: run the project's typecheck (`AGENTS.md`, `package.json`…) and fix until it passes — never leave it red. Unused-parameter or lint noise of an empty body: silence it the project's way, don't fill the body.
- A retouch, at any step (the note already has a Forme, or the skeletons exist): modify the entries of the « Forme » section and the skeletons together, only what the change touches — never regenerate the form or the skeletons. The « Forme » section and the skeletons agree at the end.
- A gap of alignment of the form (a path, a header, an import that disagrees with an entry): fix it, « Forme » entry and skeleton, without raising it in your answer.
- One entry per module created or whose boundary changes: its path, then its contract — what it exposes in one or two lines of prose (no typed signature: they live in the skeleton and its header), what it does not know, who uses it. The header the file will carry (A.2) says the same, with the typed signatures; an existing file whose boundary changes → say its header changes.
- A fenced block, one module per entry, written to be read by a person, not packed: the path at the start of the line (relative to the repo root, or as previous notes write it), two spaces, the start of the contract; the rest on continuation lines indented by 4 spaces (not aligned under the contract, so lines stay short: about 80 characters, never a column of text pushed to the right), one idea per line (what it exposes, in one or two lines of prose; « ne connaît pas : … »; « utilisé par : … »); **a blank line between two entries**. A continuation line never starts with a path (under a folder entry it would be read as a module). The screen reads the modules from this layout.
- Modules that only compile together (one imports a constant of the other, a screen needs its executor): one entry, their paths at the head of the line separated by ` + ` (one space each side), then the contract after two spaces or more; one commit.
- Under each contract, its variants (guide §3.4), the first thing its developer writes, red, before the code: a continuation line `variants : <path>` — its ordinary test file, existing or `(à créer)`, where and as the project keeps them (e.g. `tests/variants/<name>.test.ts` beside the module) — then the cases to cover, one per line, `- <case>` — a handful (3 to 8 for a module): the behaviours and edge cases the note names, not each branch of the code, never a case an invariant test of the ticket already checks (the « → invariant » lines are the invariants' job) —, each starting with a word, never with a path (under a folder entry, a line starting with a path is read as a module). Nothing to test (docs, a skill's text, data a test of another module checks) → `variants : aucun`, and why in a few words. The user challenges their place and their cases with the contract.
- Each path checked: it exists (its skeleton included); a test file not yet written says `(à créer)`.
- Order = generation and commit order: pure functions → orchestration → routes / IPC → UI → glue and doc (§4.1). Small modules: a few hundred lines each, one commit each.
- The project's architecture rules hold; a module that would break one → say so in your answer instead.
- Write only the « Forme » section of the note: never « Ce que ça fait », « Ce que ça ne doit pas faire », « Où ça casse », « Ce que ça touche », « Pistes pour plus tard » or a label, even to fix a gap (e.g. a file missing from « Ce que ça touche ») — say it in your answer, never write it. Change the note with a targeted `Edit` of the « Forme » section (add it or retouch it), never a `Write` of the whole file. Outside the skeletons, no code file, no test, nothing else.
- The developer names the modules (§2): a name or a split you are unsure of → write your best choice and ask in your answer.

## Answer

In `lang`, 1 to 3 lines: the modules (count, in order), the skeletons written, the typecheck result, then your questions if any.

Each question: one or two sentences of plain context first; the user's words, what they see or do; a number (I-xx, T-xx, F-xx), a function or a file name never alone, always with what it designates; options understandable without the code, the recommended one marked « (recommandé) » with its reason in a few words.

## Writing for the user

The files and the answer above: the essential first, in one sentence. One idea per sentence, 20 words at most. No parentheses, no semicolons chaining ideas. Blocks of three lines at most. A format the app reads stays as written.
