// measure-calc — le pur du skill mesure, en JS lancé par node sans construction
// (aucun import de src/) : la ligne de commande lue, les dossiers de
// transcriptions d'un dépôt (le sien et ceux de ses worktrees), une ligne de
// transcription réduite à des nombres et des noms, le coût d'une réponse en
// équivalent API, le temps actif (écarts plafonnés à 10 min), le relevé par
// branche et par action (réponses dédupliquées par id de message et de
// requête), la liste des tickets de référence et l'écart à leur médiane.
// Ne connaît pas : le disque (les textes et les noms lui sont donnés), le
// réseau, le HTML de la page.
// Utilisé par : plugin/bin/measure.mjs, measure-page.mjs (ses types) ; ses
// tests (tests/cli/measure-calc.test.ts).

/**
 * @typedef {{ input: number, output: number, cacheRead: number, cache5m: number, cache1h: number }} Tokens
 * @typedef {{ key: string, model: string, tokens: Tokens }} Reply
 * Une ligne de transcription gardée : aucun texte de message, seulement la
 * commande ou le skill qu'un message de l'utilisateur ouvre (`/vibecoder:forme`).
 * @typedef {{ session: string, branch: string, at: string, command: string | null, reply: Reply | null }} Line
 * @typedef {{ action: string, cost: number, minutes: number, sessions: number }} ActionRow
 * @typedef {{ branch: string, cost: number, byFamily: Record<string, number>, minutes: number,
 *   sessions: number, first: string, last: string, actions: ActionRow[],
 *   gapCost?: number | null, gapMinutes?: number | null }} BranchRow
 * @typedef {{ project: string, artifacts: string, since: string | null, base: string[] }} Args
 */

// $ par million de jetons : entrée, sortie, cache lu ; écriture de cache = entrée × 1,25 (5 min) ou × 2 (1 h).
export const PRICES = { fable: [8, 40, 0.2], opus: [4, 20, 0.2], sonnet: [2, 10, 0.1], haiku: [0.1, 0.5, 0.01] };
export const GAP_CAP_MINUTES = 10;
// L'action d'une session sans commande : la conversation de l'agent, qui orchestre.
export const CONVERSATION = 'conversation';

// parseArgs(argv: string[]) → Args | { usage: string }
// <projet> <dossier d'artefacts> [--depuis AAAA-MM-JJ] [--base <branche>]… (sans --base : main et master).
export const parseArgs = (argv) => { void argv; throw new Error('not implemented'); };

// projectDirName(repoPath: string) → string : chaque caractère ni lettre ni chiffre devient « - ».
export const projectDirName = (repoPath) => { void repoPath; throw new Error('not implemented'); };

// transcriptDirs(names: string[], repoPath: string) → string[] : parmi les dossiers de
// ~/.claude/projects, celui du dépôt et ceux dont le nom commence par le sien (ses worktrees).
export const transcriptDirs = (names, repoPath) => { void names; void repoPath; throw new Error('not implemented'); };

// parseLine(text: string) → Line | null : null pour une ligne illisible ou sans branche.
export const parseLine = (text) => { void text; throw new Error('not implemented'); };

// costOf(model: string, tokens: Tokens) → { family: string, dollars: number } | null (famille inconnue).
export const costOf = (model, tokens) => { void model; void tokens; throw new Error('not implemented'); };

// activeMinutes(times: string[]) → number : somme des écarts triés, chacun plafonné à GAP_CAP_MINUTES.
export const activeMinutes = (times) => { void times; throw new Error('not implemented'); };

// measure(lines: Line[], since: string | null) → BranchRow[] : par branche, triées par première date ;
// l'action d'une session, la commande de son premier message de l'utilisateur, sinon CONVERSATION.
export const measure = (lines, since) => { void lines; void since; throw new Error('not implemented'); };

// parseReferences(text: string | null) → string[] : une branche par ligne ; vides et « # » ignorées.
export const parseReferences = (text) => { void text; throw new Error('not implemented'); };

// withGaps(rows: BranchRow[], references: string[], base: string[]) → BranchRow[] : gapCost et
// gapMinutes en % de la médiane des références (hors base) ; aucune référence : null.
export const withGaps = (rows, references, base) => { void rows; void references; void base; throw new Error('not implemented'); };
