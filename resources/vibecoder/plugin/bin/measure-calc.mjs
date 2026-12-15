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
// Le plugin livré ne nomme jamais la famille la plus chère (un test d'invariant protège ce nom) : le sien, assemblé ici, ne sert
// qu'à la lire dans l'identifiant d'un modèle de transcription et à la chiffrer.
export const PRICES = { fable: [8, 40, 0.2], opus: [4, 20, 0.2], sonnet: [2, 10, 0.1], haiku: [0.1, 0.5, 0.01] };
export const GAP_CAP_MINUTES = 10;
// L'action d'une session sans commande : la conversation de l'agent, qui orchestre.
export const CONVERSATION = 'conversation';

const USAGE = 'Usage: measure.mjs <repo> <artifacts folder> [--depuis YYYY-MM-DD] [--base <branch>]… (no --base: main and master)';

// parseArgs(argv: string[]) → Args | { usage: string }
// <projet> <dossier d'artefacts> [--depuis AAAA-MM-JJ] [--base <branche>]… (sans --base : main et master).
export const parseArgs = (argv) => {
  const positional = [];
  const base = [];
  let since = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--depuis' || arg === '--base') {
      const value = argv[++i];
      if (!value || (arg === '--depuis' && !/^\d{4}-\d{2}-\d{2}$/.test(value))) return { usage: USAGE };
      if (arg === '--base') base.push(value); else since = value;
    } else if (arg.startsWith('--')) return { usage: USAGE };
    else positional.push(arg);
  }
  if (positional.length !== 2) return { usage: USAGE };
  return { project: positional[0], artifacts: positional[1], since, base: base.length ? base : ['main', 'master'] };
};

// projectDirName(repoPath: string) → string : chaque caractère ni lettre ni chiffre devient « - ».
export const projectDirName = (repoPath) => repoPath.replace(/[^a-zA-Z0-9]/g, '-');

// transcriptDirs(names: string[], repoPath: string) → string[] : parmi les dossiers de
// ~/.claude/projects, celui du dépôt et ceux de ses worktrees (`<dépôt>-worktrees-…`, `<dépôt>--claude-worktrees-…`) :
// un autre projet dont le nom commence pareil (`<dépôt>-2`) n'en est pas un.
export const transcriptDirs = (names, repoPath) => {
  const dir = projectDirName(repoPath);
  return names.filter((n) => n === dir || n.startsWith(`${dir}-worktrees-`) || n.startsWith(`${dir}--claude-worktrees-`));
};

// pathSpellings(repo, home, realHome, sep) → string[] : le chemin du dépôt tel quel, et réécrit entre le dossier
// personnel et son chemin réel (/home/… ↔ /var/home/…), sans doublon.
export const pathSpellings = (repo, home, realHome, sep = '/') => {
  const swap = (from, to) => (repo === from || repo.startsWith(from + sep) ? to + repo.slice(from.length) : repo);
  return [...new Set([repo, swap(realHome, home), swap(home, realHome)])];
};

// La commande qu'un message ouvre : son seul nom, en tête du texte (jamais ses arguments ni le reste).
const commandOf = (content) => {
  const text = typeof content === 'string' ? content : content?.find?.((b) => b?.type === 'text')?.text;
  return typeof text === 'string' ? (/^\s*(?:<command-message>[^<]*<\/command-message>\s*)?<command-name>([^<\s]+)<\/command-name>/.exec(text)?.[1] ?? null) : null;
};

const count = (n) => (Number.isFinite(n) && n > 0 ? n : 0);

// parseLine(text: string) → Line | null : null pour une ligne illisible ou sans branche.
export const parseLine = (text) => {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || typeof d.gitBranch !== 'string' || !d.gitBranch || typeof d.timestamp !== 'string') return null;
  const line = { session: String(d.sessionId ?? ''), branch: d.gitBranch, at: d.timestamp, command: null, reply: null };
  const m = d.message;
  if (d.type === 'user' && m) line.command = commandOf(m.content);
  if (d.type === 'assistant' && m?.usage && typeof m.usage === 'object') {
    const u = m.usage;
    const cache1h = count(u.cache_creation?.ephemeral_1h_input_tokens);
    line.reply = { key: `${m.id}|${d.requestId}`, model: String(m.model ?? ''),
      tokens: { input: count(u.input_tokens), output: count(u.output_tokens), cacheRead: count(u.cache_read_input_tokens),
        cache5m: Math.max(0, count(u.cache_creation_input_tokens) - cache1h), cache1h } };
  }
  return line;
};

// costOf(model: string, tokens: Tokens) → { family: string, dollars: number } | null (famille inconnue).
export const costOf = (model, tokens) => {
  const family = Object.keys(PRICES).find((f) => model.includes(f));
  if (!family) return null;
  const [input, output, cacheRead] = PRICES[family];
  const dollars = (tokens.input * input + tokens.output * output + tokens.cacheRead * cacheRead
    + tokens.cache5m * input * 1.25 + tokens.cache1h * input * 2) / 1e6;
  return { family, dollars };
};

// activeMinutes(times: string[]) → number : somme des écarts triés, chacun plafonné à GAP_CAP_MINUTES.
export const activeMinutes = (times) => {
  const ms = times.map((t) => Date.parse(t)).sort((a, b) => a - b);
  let total = 0;
  for (let i = 1; i < ms.length; i++) total += Math.min((ms[i] - ms[i - 1]) / 60000, GAP_CAP_MINUTES);
  return total;
};

// measure(lines: Line[], since: string | null) → BranchRow[] : par branche, triées par première date ;
// l'action d'une session, la commande de son premier message de l'utilisateur, sinon CONVERSATION.
export const measure = (lines, since) => {
  const sorted = [...lines].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  // l'action se lit sur toute la session, même la part que --depuis écarte
  const actionOf = new Map();
  for (const l of sorted) if (!actionOf.has(l.session)) actionOf.set(l.session, l.command ?? CONVERSATION);
  const seen = new Set();
  const branches = new Map();
  for (const l of sorted) {
    if (since && l.at < since) continue;
    if (!branches.has(l.branch)) branches.set(l.branch, { cost: 0, byFamily: {}, times: [], sessions: new Set(), actions: new Map() });
    const b = branches.get(l.branch);
    const name = actionOf.get(l.session);
    if (!b.actions.has(name)) b.actions.set(name, { cost: 0, times: [], sessions: new Set() });
    const a = b.actions.get(name);
    b.times.push(l.at);
    a.times.push(l.at);
    if (!l.reply || seen.has(l.reply.key)) continue;
    seen.add(l.reply.key);
    const priced = costOf(l.reply.model, l.reply.tokens);
    if (!priced) continue;
    b.cost += priced.dollars;
    b.byFamily[priced.family] = (b.byFamily[priced.family] ?? 0) + priced.dollars;
    a.cost += priced.dollars;
    b.sessions.add(l.session);
    a.sessions.add(l.session);
  }
  return [...branches]
    .filter(([, b]) => b.sessions.size)
    .map(([branch, b]) => ({ branch, cost: b.cost, byFamily: b.byFamily, minutes: activeMinutes(b.times), sessions: b.sessions.size,
      first: b.times[0], last: b.times[b.times.length - 1],
      actions: [...b.actions].filter(([, a]) => a.sessions.size).map(([action, a]) => ({ action, cost: a.cost, minutes: activeMinutes(a.times), sessions: a.sessions.size }))
        .sort((x, y) => y.cost - x.cost) }))
    .sort((x, y) => (x.first < y.first ? -1 : x.first > y.first ? 1 : 0));
};

// parseReferences(text: string | null) → string[] : une branche par ligne ; vides et « # » ignorées.
export const parseReferences = (text) => (text ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

const median = (values) => {
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

// withGaps(rows: BranchRow[], references: string[], base: string[]) → BranchRow[] : gapCost et
// gapMinutes en % de la médiane des références (hors base) ; aucune référence : null.
export const withGaps = (rows, references, base) => {
  const refs = rows.filter((r) => references.includes(r.branch) && !base.includes(r.branch));
  const medCost = refs.length ? median(refs.map((r) => r.cost)) : 0;
  const medMinutes = refs.length ? median(refs.map((r) => r.minutes)) : 0;
  const gap = (value, med) => (med > 0 ? (100 * (value - med)) / med : null);
  return rows.map((r) => (base.includes(r.branch) ? { ...r, gapCost: null, gapMinutes: null }
    : { ...r, gapCost: gap(r.cost, medCost), gapMinutes: gap(r.minutes, medMinutes) }));
};
