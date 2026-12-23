---
name: conception
description: "Check the design of the ticket note before the user validates it: a subagent with fresh eyes looks for the wrong direction, forgotten cases, contradictions; its remarks become a form, the answers go into the note, then it checks what changed, until nothing blocks. Use once the note is written, or when the user asks to check the design."
---

# Checking the design

A mistake of design costs a sentence here, a ticket once coded.

1. **Check.** Start the subagent `vibecoder:concepteur` with the note's path and « first check ». Its eyes are fresh: do not tell it what you think of the note, nor how it was written.
2. **Judge.** Each remark is a claim: compare it with the note, the code and the request. Drop the false ones and those already answered, one line each to say why.
3. **Ask** the rest with AskUserQuestion, one question per remark, the most serious first, four at most per form. The question quotes between « », word for word, the passage of the note it is about (one sentence or list item: the app numbers it in the note and puts a button on the question that shows it), then says what goes wrong, in plain words. Options: « Accepter », with the exact text that would enter the note; another way out when there is a real one; « Refuser », with what it leaves open. « (recommandé) » only when the code, the note or the request settles it: never on what adds to the request, widens a right, spends, or cannot be undone.
4. **Write** the accepted answers in the note, as they were worded. A refusal is an answer too: never raised again.
5. **Again.** The note changed: `SendMessage` to the same subagent, with « re-check », the lines that changed and the answers given (it is gone: a new one, with the same). It reads only what changed and returns only what blocks. Back to 2.

**The end.** « Nothing blocking » is the expected answer, on the first check too: say so and stop. After three rounds, ask before a fourth: a note that keeps raising questions is often two tickets.

Never validate the note, never change it beyond their answers. Finish with what changed in the note, what they refused, and that it waits for their validation.
