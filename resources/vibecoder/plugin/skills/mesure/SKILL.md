---
name: mesure
description: "Say what Claude costs and why, from the app's record of every conversation on this machine: by project, branch, skill, action, model, conversation. Use when the user asks about tokens, cost, limits, or how to spend less."
---

# What it costs

The record: `${CLAUDE_PLUGIN_ROOT}/../metrics/metrics.json`, kept by the app (numbers and names, no message). Never read it whole: compute with a script.

`files`, by transcript: `{ project, title, session, agent, rows }`; `agent`: the subagent's type, null for a conversation. A row, for one day, branch and kind of work:

- `work`: the skill or command being followed, `conversation` otherwise, `⤷ <type>` for a subagent.
- Dollars, as if paid to the API: `models` (the total, by family), `reread` (the context read again at each call), `start` (the first call), `lost` (the context written again after the cache expired).
- `actions[name]`: `n` calls, `fresh` (what its result added to the context), `out` (what Claude wrote to call it), `secs`.
- `calls`, `tokens`, `peak` (the largest context), `secs` (the model's time).

Total of a row = sum of `models` = `reread + start + lost` + the `fresh` and `out` of its actions.

What usually pays, in order: shorter conversations (`reread` grows with the context and with each call), no long pause in a big one (`lost`), fewer and narrower reads, a cheaper model for mechanical work. Give figures from the record, compare like with like, and say when the sample is small. These are API prices: a subscription is billed otherwise, the proportions hold.

The user already sees the table in the panel « Métriques ». A better view for a question they keep asking: a panel (skill `panneau`, source `app:metrics`).
