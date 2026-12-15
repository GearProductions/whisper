#!/usr/bin/env node
// measure — le script du skill mesure : lit sa ligne (parseArgs) ; les
// transcriptions de Claude Code du dépôt et de ses worktrees
// (<CLAUDE_CONFIG_DIR ou ~/.claude>/projects/<dossier>/**/*.jsonl, sous-agents
// compris), en lecture seule, ligne par ligne (parseLine) ; la liste des tickets
// de référence, rapport/references.txt du dossier d'artefacts, lue sans jamais
// l'écrire ; measure, withGaps, renderPage ; écrit rapport/gains.html du dossier
// d'artefacts, le seul fichier écrit, réécrit à chaque passage. Aucun programme
// lancé, aucun appel réseau. Usage : code 2.
// Ne connaît pas : TypeScript, l'appli, git (le dépôt et la branche de base lui
// sont donnés).
// Utilisé par : le skill mesure (node "${CLAUDE_SKILL_DIR}/../../bin/measure.mjs") ;
// ses tests (tests/cli/measure.test.ts, tests/invariants/).

throw new Error('not implemented');
