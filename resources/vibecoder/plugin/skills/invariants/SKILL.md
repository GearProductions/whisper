---
name: invariants
description: "Write the red invariant tests of the ticket from the note's « → invariant » lines, or from the pseudo-code given, in the project's language and test framework, then follow aligner once (WORKTREE: it fixes the tests itself and loops, 3 rounds at most), without committing."
argument-hint: "<lang> <out> [note=<path>] [pseudo-code…]"
disable-model-invocation: true
model: opus
effort: high
allowed-tools: "Read, Glob, Grep, Write, Edit"
---

# Invariants — red, from the note (guide §3)

`$ARGUMENTS` = `<lang> <out> [note=<path>] [pseudo-code…]`. `note=<path>`: optional, the ticket note, given by the app right after `out` (an empty value, `base=` or `note=` alone, counts as not given) (absent → the search below); the path stops at `.md` (what follows, spaces included, is the pseudo-code). `lang`: the user's language, not used here — code-related work: your answer in English. The tests follow the project's convention (`AGENTS.md`), else English. `out`: the agent's output folder (ends with `vibecoder-out/<agent id>`, may contain spaces): `align.md` and `liens.md` (by the aligner, below) are written there. Pseudo-code: optional, written by the developer — when given, it is the test to write, every case and every assertion of it, translated into the project's language and test framework.

## Read first

- The note: `note=` if given, else under `docs/tickets/` the file named like the branch (`git branch --show-current`; `<type>/<name>` → `docs/tickets/<type>/<name>.md`, on the disk even if git ignores it), else the one the branch adds or changes (`git diff --name-only <base>...HEAD -- docs/tickets`, base: `git symbolic-ref --short refs/remotes/origin/HEAD`, else `origin/main`, `origin/master`, `main` or `master`, the first that exists, `git rev-parse --verify -q <ref>`). Its « Ce que ça ne doit pas faire » lines marked `→ invariant` are the tests to write (one already covered by an existing test → skip it, say so). Its « Forme »: the names of the modules and what they do; the signatures to call are in the skeletons *Poser la forme* wrote in the code, and their headers.
- What `AGENTS.md` (in your context; read it only if absent) says: where invariants live, how they are written (e.g. an « Écrire un invariant » section), the language of code and comments, the test commands, the protected folders.
- The guide (`docs/dev_guide/*.html`) §3.1 to §3.6, if present.
- Two or three existing invariant tests: their style, harness and helpers — reuse them.

## Rules — the developer checks every one

- From the note, not from the code: never read an implementation to shape a test. The test states the property.
- Never mock the system under test: the real thing for what belongs to the system (real files, real processes, real database, real IPC); a fake server only for what is external (a third-party API, a model server). A pure function is simply called.
- One test per distinct risk of the line, never one per value of the same risk: one representative value per family of inputs, plus the bound (one test for a parent component `..`, not one per spelling of it) — usually 1 to 5 tests a « → invariant » line; each test is written out, even if it means repeating code (« quitte à répéter »): no loop or hidden table over cases (a table only if `AGENTS.md` allows it, one commented line per entry). Every test is aligned, read in pseudo-code and proved: one more costs four times.
- A one-line comment before each edge case and before each assertion: what it checks, in plain words.
- A relation, an absence or a bound rather than a value: `toEqual(other)`, `not.toContain(secret)`, `toBeLessThan(limit)`. The number lives in config; the test runs with a small limit (§3.3).
- Titles are sentences (an `it` title; a Rust fn name such as `a_token_is_never_logged`). Setup, action and checks separated by a blank line; explicit names; one assertion per fact.
- Where: the module's `tests/invariants/` folder, or what `AGENTS.md` says; cross-module ones in the root `tests/invariants/`. File header: what it guards (the note line, the project's invariant id such as `I-12`), and that it is protected: if it fails, fix the code.
- Call the signatures of the skeletons that *Poser la forme* posed. A skeleton missing: pose it as the Forme says — path, file header, signature, a body that fails (`throw new Error('not implemented')`, `todo!()`, `raise NotImplementedError`). No implementation. In a compiled language, never leave the test suite uncompilable.
- Apply the `ponytail` skill (`.claude/skills/ponytail/SKILL.md` of the project, else the plugin's copy, `${CLAUDE_SKILL_DIR}/../au-plus-simple/SKILL.md`) to helpers and harness — reuse, no new dependency — never to the cases.
- Existing invariant files are protected: change one only if the note changes that invariant, and say so. A new case added to an existing file will not be corrected later (the alignment and the proof of the invariants leave those files alone, a case that stays green goes up to the user as `[toi]`): put the ticket's invariants in a **new file**, preferably.
- Nothing in the background: this run ends when you answer, and a command still running is lost. Never set `run_in_background`, never end the `Bash` command with `&`, never answer « still running ». A long command (the mutants, a full test run) runs in the foreground, in batches that each fit under Bash's maximum timeout (600000 ms): split by file or by mutant, run the batches one after the other. What did not run (batches left, mutants not tried) is named in the answer, never implied.

## Then

Run the project's invariant command (else its test command on your files), as `AGENTS.md` writes it. Read files with Read, Glob and Grep, never `ls`, `cat` or `find`. Every new test must fail — on its assertion or on its call to the missing code, never on a mistake of its own (syntax, import path, helper). A test that already passes → check it really observes the property, and say so. Commit nothing.

## Then, the alignment — in this same run

Read `${CLAUDE_SKILL_DIR}/../aligner/SKILL.md` and follow it once with `<lang> <out> WORKTREE`: it checks the invariants only, fixes the tests itself, loops (3 rounds at most) and writes `<out>/align.md`. No more rounds here, no fix of your own after it. The modules come at a later step: a Forme module not written yet is not a gap.

Never touch « Ce que ça fait », « Ce que ça ne doit pas faire », « Où ça casse », « Ce que ça touche », « Pistes pour plus tard » or a label of the note. What remains in `align.md` is only what the aligner raises: a change of contract, or a note that makes a test impossible to write — the developer decides.

Answer in English, 1 to 3 lines: the files, the number of cases, red confirmed (or what passes and why), the alignment — « Aligned. » or what `align.md` raises — and what did not run, if anything (rule « Nothing in the background »).

## Writing for the user

The files and the answer above: the essential first, in one sentence. One idea per sentence, 20 words at most. No parentheses, no semicolons chaining ideas. Blocks of three lines at most. A format the app reads stays as written.
