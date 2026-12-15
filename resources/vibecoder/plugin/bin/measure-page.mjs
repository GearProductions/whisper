// measure-page — la page du skill mesure, en JS lancé par node sans
// construction : le HTML statique de rapport/gains.html, sans script ni
// ressource distante (le panneau Artefacts le montre tel quel) ; une ligne par
// branche (coût, coût par famille de modèle, temps actif, sessions, écart à la
// médiane), le détail par action ; la branche de base hors des barres ; chaque
// nom échappé.
// Ne connaît pas : le disque, les transcriptions (il reçoit le relevé de
// measure-calc.mjs), le réseau.
// Utilisé par : plugin/bin/measure.mjs ; ses tests (tests/cli/measure-page.test.ts).

/** @typedef {import('./measure-calc.mjs').BranchRow} BranchRow */

// escapeHtml(text: string) → string
export const escapeHtml = (text) => { void text; throw new Error('not implemented'); };

// renderPage(rows: BranchRow[], opts: { measuredAt: string, base: string[], references: string[] }) → string
export const renderPage = (rows, opts) => { void rows; void opts; throw new Error('not implemented'); };
