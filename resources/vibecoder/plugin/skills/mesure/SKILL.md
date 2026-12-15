---
name: mesure
description: "Measure what each ticket of the project cost, in API-equivalent dollars and active time, per branch and per action, from Claude Code's transcripts; writes the report/gains.html artifact. Use when the user asks to measure a ticket, compare a branch to the reference tickets, or compare two reviews by their cost."
allowed-tools: "Bash(node \"${CLAUDE_SKILL_DIR}/../../bin/measure.mjs\" *)"
---

# Mesure — not implemented

Runs `node "${CLAUDE_SKILL_DIR}/../../bin/measure.mjs" <repo> <artifacts> [--depuis AAAA-MM-JJ] [--base <branch>]`, then reports.
