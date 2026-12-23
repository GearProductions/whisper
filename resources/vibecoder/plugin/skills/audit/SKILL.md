---
name: audit
description: "Before delivering a ticket, compare what was done (the branch's journal and diff) with what was asked (the note, the user's requests): omissions, out of scope, skipped steps, failures left. Use when the user asks for an audit, or what was forgotten."
---

# The final audit

The review reads the code; the audit reads the work. It looks for what nobody sees in a diff: what is missing.

1. **Start** the subagent `vibecoder:auditeur` with the note's path, the base branch and the path of the to-do list. Its eyes are fresh: do not tell it what you did, nor what you think you forgot.
2. **Judge** each finding against the code and the note. Drop the false ones, one line each to say why.
3. **Close** what is plainly owed: a missing test, a stale line of documentation, a check to run again. Do it and say it.
4. **Ask** the rest with AskUserQuestion, one question per finding: something the note promised (do it now, put it in the to-do list, or take it out of the note), something nobody asked for (keep it or undo it). A question about the note quotes its passage between « », word for word.

Finish with what was closed, what was put off, and that the ticket is ready, or what it still waits for. The panel *Journal* shows the user the same record.
