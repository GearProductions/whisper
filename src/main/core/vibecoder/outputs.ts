/** outputs — ce que les skills écrivent pour l'écran dans le dossier de
 *  sorties de l'agent : les seuls noms que le principal y lit, et leur
 *  lecture (cas d'un test lus en pseudo-code, questions ouvertes et leur
 *  niveau, cases à cocher, un JSON, le worktree d'une PR, la branche d'une nouvelle demande
 *  (new-request.json), les remarques ponytail appliquées) ;
 *  la ligne de la consigne qui fait vider questions.md par la conversation.
 *  La preuve des invariants par mutation (note 0.16.0-controle-en-trois-points) : preuve.md, une sortie connue de
 *  plus (OUTPUTS), écrite par le skill prouver — une rubrique par ligne « → invariant » de la note,
 *  `## [prouvé] <la ligne>` (« [proved] ») puis le mutant qui a fait échouer son test, ou `## [toi] <la ligne>` puis
 *  pourquoi elle remonte à l'utilisateur ; sans ligne « → invariant » : « Rien à prouver. ».
 *  toiCount(md: string): number — les rubriques `## [toi]` d'un fichier de retour (align.md, preuve.md).
 *  parseProof(md: string): VibeProofLine[] — les rubriques de preuve.md, dans l'ordre ; une rubrique sans étiquette
 *  connue n'est pas prouvée.
 *  proofOf(md: string | null, lines: string[]): VibeProof — l'état de la preuve pour les lignes « → invariant » de la
 *  note (lines, leur texte) : 'none' sans ligne ; 'missing' sans fichier, ou si une ligne de la note n'a pas sa
 *  rubrique ; 'blocked' si une rubrique est [toi] ou pas prouvée ; 'ok' si chaque ligne de la note est prouvée.
 *  Elle ne lit que preuve.md et les lignes de la note, ni le code ni les tests : une preuve passée le reste quand le
 *  code change ensuite (une correction après l'essai à l'écran) ; seule une nouvelle course la remplace.
 *  Express+ décide seul après la validation (note 0.16.0-express-plus-validation-auto, point 8 ; I-66 changée en
 *  Express+ seulement) : proofPasses(md: string | null, lines: string[], expressPlus: boolean): boolean — la porte de
 *  la preuve des modules : 'ok' ou 'none' de proofOf, à tous les rythmes ; en Express+ aussi quand chaque ligne de la
 *  note a sa rubrique et que chacune est [prouvé] ou [toi] (l'étiquette [toi] telle que toiCount la lit) —
 *  jamais une ligne sans rubrique, ni une rubrique sans étiquette ou sous une étiquette inconnue. proofOf ne change pas :
 *  la ligne [toi] reste « non prouvée » dans le relevé. Elle ne lit pas la note : la décision de l'accepter non prouvée,
 *  écrite sous sa ligne « → invariant », est l'affaire du skill vibe.
 *  Le parcours entre deux tickets (note 0.16.0-parcours-entre-tickets) : proofOf et proofPasses comparent une ligne de la
 *  note et le titre d'une rubrique par invariantLine de note (jusqu'à « → invariant ») : une décision écrite dessous ne
 *  cache plus la rubrique. proofPasses(md, lines, expressPlus, created?: string[]) : en Express+, une rubrique [toi] dont
 *  une ligne `vert : <fichier>` nomme un fichier hors de created (les tests d'invariants que la branche crée ; absent :
 *  aucun) ne passe pas — elle demande de toucher un test protégé, la décision revient à l'utilisateur ; hors Express+ :
 *  inchangée.
 *  Express+ (note 0.16.0-express-plus) : parseQuestions(md: string): VibeQuestion[] lit aussi la réponse recommandée
 *  d'une question (recommended) : la seule de ses réponses proposées marquée « (recommandé » ou « (recommended »
 *  hors du texte cité « … » (`- <réponse> (recommandé: <raison>)`, skill note ; `- **Accepter** (recommandé: <raison>)
 *  — *<où>* : « … »`, skill conception) ; aucune ou plusieurs : pas de recommended ; la réponse garde son texte.
 *  L'interface pour la lecture (note 0.16.0-interface-lecture) : parseQuestions rend aussi le titre (title : la ligne
 *  `##`, sans numéro ni niveau) et le contexte (context : les lignes entre le titre et la première réponse, jointes
 *  par un blanc ; aucune : pas de context) ; text reste le titre et le contexte fondus, comme avant.
 *  L'appli enchaîne les étapes (note 0.16.0-appli-enchaine-etapes) : la lecture des fichiers de retour, pour engine.
 *  returnTags(name: string, text: string): { toi: number; agent: number } — les points étiquetés `[toi]` et `[agent]`
 *  d'un fichier de retour : align.md, preuve.md, ponytail.md, review.md (chaque titre `##` ou ligne de liste qui commence
 *  par son étiquette, après sa marque et, pour ponytail.md, l'adresse `<fichier>:L<ligne>` qui la précède) ; ci.md (ses titres `##` seuls, un par check en échec : la première ligne est
 *  l'état, ciState) ; checks.json (le detail de chaque contrôle en erreur seulement : un ok ou un avertissement porte
 *  aussi [agent], il ne compte pas) ; un nom inconnu ou un JSON illisible : { toi: 0, agent: 0 }.
 *  stayedGreen(md: string, created: string[]): string[] — les lignes « → invariant » (le texte de leur rubrique) dont la
 *  rubrique [toi] de preuve.md dit qu'un test est resté vert dans un fichier que la branche crée : sa ligne fixe
 *  `vert : <fichier>` (`en` : `green: <file>`, skill prouver), le fichier parmi created ; un autre [toi] (pas de test,
 *  rouge sur la copie intacte, aucun mutant qui compte, un fichier d'avant la branche) : absent.
 *  ciState(md: string): 'ok' | 'ko' | 'pending' | null — l'état que dit la première ligne de ci.md (✓, ✗, ⏳, après son
 *  étiquette) ; aucun des trois : null.
 *  Ne connaît pas : le disque (textes passés), git, la note entière (les lignes seules), les skills.
 *  Utilisé par : core/vibecoder (journey : proofOf, proofPasses ; self-answers ; engine : returnTags, stayedGreen,
 *  ciState), app/controllers (vibecoder : proofPasses, worktrees, agents). */
import path from 'node:path';
import { okRef } from 'helpers';
import type { ReadingCase, VibeCheck, VibeProof, VibeProofLine, VibeQuestion } from 'shared/bridge';
import { invariantLine } from './note';

// Les noms fixes. S'y ajoutent, par PR : pr-<n>.json, pr-<n>-note.md,
// pr-<n>-commits.md, pr-<n>-review.json, pr-<n>-worktree.json ; et les lectures
// invariants/<blob>.md.
export const OUTPUTS: readonly string[] = [
  'questions.md', 'align.md', 'review.md', 'commit.md', 'checks.json', 'ponytail.md', 'pr.json', 'ci.md',
  'ecran.md',          // le plan à l'écran (skill ecran), une sortie de branche, les deux rôles
  'lancement.json',   // la proposition des commandes du projet (skill lancement), adoptée par controllers/processes
  'ponytail-applied.json', // { applied: ["<fichier>:L<ligne>", …] } : les remarques de ponytail.md que la course apply a appliquées
  'new-request.json',      // { branch } : la branche d'une nouvelle demande (skill nouvelle-demande)
  'preuve.md',             // la preuve des invariants par mutation (skill prouver), lue par journey
  'liens.md',              // quel test garde quelle ligne « → invariant » de la note (skill aligner), lu par la page (ruleGroups)
];

// Un nom de sortie connu, rien d'autre : ni `..`, ni autre dossier qu'invariants/.
export function isOutputName(name: string): boolean {
  return OUTPUTS.includes(name) || /^pr-[1-9]\d*(-note\.md|-commits\.md|-review\.json|-worktree\.json|\.json)$/.test(name)
    || /^invariants\/[0-9a-f]{40}\.md$/.test(name);
}

// Un JSON écrit par un skill : un objet (ou tableau), sinon null.
export function json(text: string | null | undefined): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text ?? '');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

// pr-<n>-worktree.json (écrite par l'appli, prWorktreeReady) : le dossier du worktree, un chemin
// absolu sans caractère de contrôle, et sa branche ; sinon null.
export function worktreeCard(text: string | null | undefined): { dir: string; branch: string } | null {
  const card = json(text);
  const dir = card?.dir;
  if (typeof dir !== 'string' || !path.isAbsolute(dir) || /[\0-\x1f\x7f]/.test(dir)) return null;
  return { dir, branch: typeof card!.branch === 'string' ? card!.branch : '' };
}

// new-request.json (skill nouvelle-demande) : la branche, un ref sûr (okRef) ; sinon null.
export function newRequestCard(text: string | null | undefined): { branch: string } | null {
  const branch = json(text)?.branch;
  return typeof branch === 'string' && okRef(branch) ? { branch } : null;
}

const BULLET = /^\s*(?:[-*+]|\d+[.)])\s+/;
const LABEL = /^\s*\**\s*(cas limites|edge cases|garantit|guarantees?|attention|warning)\s*\**\s*:\s*\**\s*(.*)$/i;

// invariants/<blob>.md : un cas par titre `##` (tel que dans le test), son bloc
// ```pseudo, « Cas limites : » (liste), « Garantit : », « Attention : » ;
// en anglais « Edge cases: », « Guarantees: », « Warning: ».
export function parseReading(md: string): ReadingCase[] {
  const cases: ReadingCase[] = [];
  let c: ReadingCase | null = null;
  let fence: string[] | null = null;   // le bloc de code en cours
  let field: 'edges' | 'guarantees' | 'warning' | null = null;
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      if (fence && c && !c.pseudo) c.pseudo = fence.join('\n');
      fence = fence ? null : [];
      continue;
    }
    if (fence) { fence.push(line); continue; }
    const h = /^##\s+(.*?)\s*$/.exec(line);
    if (h) { cases.push(c = { title: h[1], pseudo: '', edges: [], guarantees: '', warning: null }); field = null; continue; }
    if (!c || !line.trim()) continue;
    const label = LABEL.exec(line);
    if (label) {
      const word = label[1].toLowerCase();
      field = word.startsWith('cas') || word.startsWith('edge') ? 'edges' : word.startsWith('g') ? 'guarantees' : 'warning';
      if (label[2]) add(c, field, label[2]);
    } else if (field) add(c, field, line.replace(BULLET, '').trim());
  }
  return cases;
}

function add(c: ReadingCase, field: 'edges' | 'guarantees' | 'warning', text: string) {
  if (field === 'edges') c.edges.push(text);
  else c[field] = c[field] ? `${c[field]} ${text}` : text;
}

// questions.md : `## <n>. <question>` puis ses réponses proposées en liste ; vide : plus de question.
// Le niveau en tête du titre, après le numéro (`## 1. [important] …`, `## 1. [secondaire] …`) : dans level
// ('important', 'secondary'), retiré de text ; un autre crochet, ou aucun : pas de level, le titre tel quel.
// La réponse recommandée (note 0.16.0-express-plus) : recommended, voir l'en-tête. Le titre et le contexte
// (note 0.16.0-interface-lecture) : title, context, voir l'en-tête.
export function parseQuestions(md: string): VibeQuestion[] {
  const out: VibeQuestion[] = [];
  for (const line of md.split(/\r?\n/)) {
    const h = /^##\s+(?:(\d+)[.)]\s*)?(.*?)\s*$/.exec(line);
    const q = out[out.length - 1];
    if (h) {
      const level = /^\[(important|secondaire)\](?:\s+|$)/.exec(h[2]);
      const title = level ? h[2].slice(level[0].length) : h[2];
      out.push({ n: h[1] ? Number(h[1]) : out.length + 1, text: title, title, options: [], ...(level && { level: level[1] === 'important' ? 'important' : 'secondary' }) });
    } else if (q && BULLET.test(line)) q.options.push(line.replace(BULLET, '').trim());
    else if (q && line.trim() && !q.options.length) {
      q.text = `${q.text} ${line.trim()}`.trim();
      q.context = q.context ? `${q.context} ${line.trim()}` : line.trim();
    }
  }
  for (const q of out) {
    // La marque hors du texte cité « … » (un « fermé ou non : le reste de la ligne est cité) ; une seule, sinon aucune.
    const marked = q.options.flatMap((o, i) => /\((?:recommandé|recommended)/i.test(o.replace(/«[^»]*(?:»|$)/g, '')) ? [i] : []);
    if (marked.length === 1) q.recommended = marked[0];
  }
  return out;
}

// La ligne ajoutée à la consigne de la conversation d'un agent (F-100, étape 1) :
// les skills de VibeCoder ne s'y chargent jamais d'eux-mêmes, c'est elle qui
// fait suivre au questionnaire les réponses données dans la conversation.
export function questionsRule(out: string): string {
  return `VibeCoder: when the user answers the ticket note's open questions in this conversation, write each decision in the note at its place, then rewrite ${out}/questions.md with the questions still open (empty file: no more questions); an answer asking for your advice keeps its question.`;
}

// Les cases d'une liste (`- [ ]`, `- [x]`).
export function parseChecklist(md: string): VibeCheck[] {
  return md.split(/\r?\n/).flatMap((line) => {
    const m = /^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.*?)\s*$/.exec(line);
    return m ? [{ text: m[2], done: m[1] !== ' ' }] : [];
  });
}

// Les rubriques `## [toi]` d'un fichier de retour (align.md, preuve.md) : ce qui remonte à l'utilisateur.
export function toiCount(md: string): number {
  return md.split(/\r?\n/).filter((line) => /^##\s+\[toi\]/.test(line)).length;
}

// preuve.md : une rubrique par ligne « → invariant » de la note, prouvée ([prouvé], [proved]) ou pour l'utilisateur ([toi]).
// Le détail : le texte de la rubrique, jusqu'au titre suivant.
export function parseProof(md: string): VibeProofLine[] {
  return rubrics(md).map((r) => ({ line: r.line, proved: r.label === 'prouvé' || r.label === 'proved', detail: r.detail }));
}

// Le seul lecteur des rubriques `## [étiquette] <ligne>` de preuve.md : l'étiquette (undefined sans crochets), la ligne, le détail.
function rubrics(md: string): { label: string | undefined; line: string; detail: string }[] {
  const out: { label: string | undefined; line: string; detail: string[] }[] = [];
  for (const row of md.split(/\r?\n/)) {
    const h = /^##\s+(?:\[([^\]]*)\]\s*)?(.*?)\s*$/.exec(row);
    if (h) out.push({ label: h[1], line: h[2], detail: [] });
    else if (out.length) out.at(-1)!.detail.push(row);
  }
  return out.map((r) => ({ ...r, detail: r.detail.join('\n').trim() }));
}

// Une ligne de la note et un titre de rubrique se comparent coupés après « → invariant », à l'espace près.
export const norm = (s: string) => invariantLine(s).trim().replace(/\s+/g, ' ');

// L'état de la preuve pour les lignes « → invariant » de la note (leur texte) ; md null : pas de preuve.md.
// Une ligne se compare à l'espace près ; une ligne n'est prouvée que si toutes ses rubriques le sont.
export function proofOf(md: string | null, lines: string[]): VibeProof {
  if (!lines.length) return { state: 'none', lines: [] };
  const proof = md === null ? [] : parseProof(md);
  const got = lines.map((line): VibeProofLine & { found: boolean } => {
    const mine = proof.filter((r) => norm(r.line) === norm(line));
    return { line, proved: mine.length > 0 && mine.every((r) => r.proved), detail: (mine.find((r) => !r.proved) ?? mine[0])?.detail ?? '', found: mine.length > 0 };
  });
  const state = got.some((l) => !l.found) ? 'missing' : got.every((l) => l.proved) ? 'ok' : 'blocked';
  return { state, lines: got };
}

// La porte de la preuve des modules (step.validate, l'étape Modules faite) : voir l'en-tête ; en Express+, une rubrique [toi] passe.
// Hors 'ok' et 'none', en Express+ : chaque ligne de la note a au moins une rubrique, toutes sous une étiquette connue.
// created : les tests d'invariants que la branche crée ; une rubrique [toi] dont la ligne `vert : <fichier>` en nomme un autre ne passe pas.
export function proofPasses(md: string | null, lines: string[], expressPlus: boolean, created: string[] = []): boolean {
  const state = proofOf(md, lines).state;
  if (state === 'ok' || state === 'none') return true;
  if (!expressPlus || md === null) return false;
  const all = rubrics(md);
  return lines.every((line) => {
    const mine = all.filter((r) => norm(r.line) === norm(line));
    return mine.length > 0 && mine.every((r) => ['prouvé', 'proved', 'toi'].includes(r.label ?? '')
      && !(r.label === 'toi' && greenOf(r.detail).some((f) => !created.includes(f))));
  });
}

// Les points [toi] et [agent] d'un fichier de retour : voir l'en-tête.
// Un point : un titre `##`, ou une ligne de liste, qui commence par son étiquette (après l'adresse `<fichier>:L<ligne>` de ponytail.md).
const POINT = /^(?:##\s+|\s*(?:[-*+]|\d+[.)])\s+(?:\S+:L\d+\s+)?)\[(toi|agent)\]/;
const TITLE = /^##\s+\[(toi|agent)\]/;
const TAG = /^\s*\[(toi|agent)\]/;

export function returnTags(name: string, text: string): { toi: number; agent: number } {
  const tags: string[] = [];
  if (name === 'checks.json') {
    const items = json(text)?.items;
    for (const c of Array.isArray(items) ? items as ({ ok?: unknown; level?: unknown; detail?: unknown } | null)[] : []) {
      // en erreur seulement : ni level ok ni warning, et sans level, ok faux (comme journey)
      const fails = c?.level === 'error' || (c?.level !== 'ok' && c?.level !== 'warning' && c?.ok === false);
      const tag = fails && typeof c?.detail === 'string' ? TAG.exec(c.detail)?.[1] : undefined;
      if (tag) tags.push(tag);
    }
  } else if (['align.md', 'preuve.md', 'ponytail.md', 'review.md', 'ci.md'].includes(name)) {
    const re = name === 'ci.md' ? TITLE : POINT;
    for (const line of text.split(/\r?\n/)) { const tag = re.exec(line)?.[1]; if (tag) tags.push(tag); }
  }
  return { toi: tags.filter((t) => t === 'toi').length, agent: tags.filter((t) => t === 'agent').length };
}

// Les lignes « → invariant » dont un test est resté vert dans un fichier que la branche crée (preuve.md) : voir l'en-tête.
// La ligne fixe, seule sur la sienne : `vert : <fichier>` (`green: <file>`), le fichier entre accents graves ou non.
const GREEN = /^\s*(?:vert|green)\s*:\s*`?([^\s`]+)`?\s*$/;
// Les fichiers nommés par les lignes « vert : » d'une rubrique, un `./` de tête retiré (les chemins de `created` n'en ont pas).
const greenOf = (detail: string): string[] => detail.split('\n').flatMap((l) => { const f = GREEN.exec(l)?.[1]; return f ? [f.replace(/^\.\//, '')] : []; });

export function stayedGreen(md: string, created: string[]): string[] {
  const lines = rubrics(md).filter((r) => r.label === 'toi' && greenOf(r.detail).some((f) => created.includes(f)));
  return [...new Set(lines.map((r) => r.line))];
}

// L'état de la CI que dit la première ligne de ci.md : voir l'en-tête.
export function ciState(md: string): 'ok' | 'ko' | 'pending' | null {
  const first = md.split(/\r?\n/).find((l) => l.trim());
  const mark = first?.replace(TAG, '').trim()[0];
  return mark === '✓' ? 'ok' : mark === '✗' ? 'ko' : mark === '⏳' ? 'pending' : null;
}
