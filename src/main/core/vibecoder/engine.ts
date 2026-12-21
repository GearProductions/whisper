/** engine — l'enchaînement de l'appli, le moteur en route (F-103 ; note 0.16.0-appli-enchaine-etapes), sans modèle : le
 *  prochain geste d'après le relevé du créateur, le rythme et ce que le contrôleur a retenu du moteur.
 *  engineMove(o: EngineInput): EngineMove —
 *  - wait : le moteur pas en route (mode halted ou off), la pause du relevé tenue (holdsPause de vibe-mode : rythme,
 *    pause relâchée), la conversation qui travaille (busy), une course en cours (view.runs : running, asking) ou en
 *    file (view.queued) — checks et la ponytail review : la suite attend la fin des deux —, la dernière course
 *    arrêtée (ni relancée ni réveil), ou un réveil déjà fait pour cette situation (sa clé : memory.woke ou memory.wakes) ;
 *  - start : la prochaine action de l'étape en cours (l'action primary du relevé), comme un clic, sans argument (ni
 *    texte, ni modèle, ni effort : ceux de l'action ; green : l'align d'un test resté vert porte les lignes qu'il reprend) — forme, invariants, read-invariants, commit-prepare, commit,
 *    modules, prove, commit-modules, checks, fixups, pr, ci ; à une pause que le rythme ne tient pas (express, ou celle
 *    d'où l'utilisateur vient de reprendre), pas vibe, que le parcours y propose, mais l'action d'après : le premier
 *    commit après les invariants (commit si commit.md est là, sinon commit-prepare), checks après les modules ; pr, une
 *    action directe (DIRECT_ONLY : l'appelant la joue par runDirect, sans modèle) ; la PR ouverte (note
 *    0.16.0-ci-pr-sans-modele) : ci seulement quand gh dit sa CI rouge (view.pr.ci 'ko'), et jamais deux fois pour le
 *    même commit de tête jugé par gh (view.pr.headOid, comparé à memory.ciHead, celui de la dernière course ci) ;
 *    gh en cours, sans réponse ou sans check : wait ; et les
 *    enchaînements que tenait le skill vibe : repris (memory.resumed) la note modifiée depuis son commit (note.git
 *    'modified') et un module commencé, align d'abord ; un test d'invariant pas lu ou périmé après une course align :
 *    read-invariants ; un test resté vert dans un fichier que la branche crée (stayedGreen de outputs), une seule fois
 *    par ligne (memory.green) : align, read-invariants, puis prove ;
 *  - validate : les modules à valider (by 'system', comme step.validate), seulement quand la preuve passe (proofPasses
 *    de outputs, I-66) : chaque rubrique [prouvé] ou « Rien à prouver. » ; en Express+ aussi une rubrique [toi] dont la
 *    note écrit la décision, « décidé seul par l'agent (Express+) » sous sa ligne « → invariant » ; une fois Générer
 *    les modules finie, d'après le relevé seul (l'étape Modules en cours et sa prochaine action n'est plus modules, ni
 *    le premier commit qui la précède : vibe, commit-prepare, commit ; note 0.16.0-boucle-modules) — plus « chaque
 *    module commencé » d'après ses chemins ; validés, la suite est
 *    commit-modules (start), l'étape faite la Revue, et modules n'est jamais relancée ;
 *  - wake : le modèle réveillé pour juger, une fois par situation (key) : une rubrique [toi] d'un fichier de retour
 *    (returnTags : align.md, preuve.md hors des deux exceptions, ponytail.md, review.md, checks.json, ci.md — ci.md
 *    seulement tant que gh dit la CI rouge) ; la dernière course en échec, ou dont la réponse commence par « Appels
 *    refusés » (« Calls denied ») ; la PR directe (pr) refusée ou en échec depuis le départ du moteur (son dernier
 *    résultat au relevé, view.actions : failed, about porte sa ligne ; clé refused:pr:<dernier commit de la branche> : pas relancée
 *    tant que le commit est le même, un nouveau commit après un refus réveillé : start pr) ; des remarques [agent] de
 *    ponytail.md à trancher, une vérification rouge [agent], une CI rouge [agent] ; une ligne « Failure
 *    outside the ticket » dans la réponse de modules ; l'action à lancer est celle qui vient de finir sans faire
 *    avancer le parcours (stuck : pas relancée) ; la revue faite, avant pr, la documentation (docs, une fois :
 *    memory.docs) ; la CI au vert d'après gh (final, une fois, sans course).
 *  Une étape bloquée est datée par la fin de la dernière course finie depuis le départ du moteur (stuck:<étape>:<fin>) : un
 *  nouveau blocage, après une autre course, réveille de nouveau, le même une seule fois.
 *  Une fois par situation (note 0.16.0-parcours-entre-tickets) : memory.wakes retient la clé de chaque réveil fait depuis
 *  le départ du moteur (memory.woke : la dernière, comme avant) ; un réveil dont la clé y est déjà : wait. Deux situations
 *  ouvertes ensemble réveillent chacune le modèle une fois, puis le moteur attend. La preuve : proofPasses reçoit les tests
 *  d'invariants que la branche crée (base null) ; une ligne de la note et une ligne de stayedGreen se comparent par
 *  invariantLine de note (jusqu'à « → invariant »).
 *  Une course finie avant memory.since (le départ du moteur) ne compte pas. align.md « Aligné. » ou sans [toi] : la
 *  suite, sans course de plus.
 *  wakeText(move, lang: VibeLang, notices: string[]): string — la situation jointe au gabarit du skill vibe (le skill de
 *  décision) : pourquoi le modèle est réveillé (why, le fichier ou la course en cause), puis les avis de fin de course
 *  gardés depuis son dernier tour, dans l'ordre ; aucun : rien de plus.
 *  Jamais la note : aucun geste ne la valide ni ne l'écrit (I-67).
 *  Ne connaît pas : Electron, le disque, les courses vivantes (le relevé les porte), la conversation (busy passé), le
 *  modèle et l'effort d'une action.
 *  Utilisé par : app/controllers/engine (engineStep). */
import type { VibeLang, VibePause, VibeRun, VibeView } from 'shared/bridge';
import { MARK } from 'shared/self-answers';
import { readCount } from 'shared/test-cases';
import { holdsPause, type VibeMode } from './vibe-mode';
import { ciState, norm, proofOf, proofPasses, returnTags, stayedGreen } from './outputs';
import { LOCKING } from './runs';
import { REASON } from './wake';

// Pourquoi le modèle est réveillé.
export type EngineWake = 'question' | 'failed' | 'denied' | 'settle' | 'outside' | 'stuck' | 'docs' | 'final';

export type EngineMove =
  | { kind: 'wait' }
  | { kind: 'start'; action: string; green?: string[] }   // green : align d'un test resté vert, les lignes « → invariant » reprises (memory.green)
  | { kind: 'validate' }
  | { kind: 'wake'; why: EngineWake; key: string; about: string };   // about : le fichier de retour ou l'action en cause

// Ce que le contrôleur retient du moteur, de son départ (Reprendre, la note validée) à son arrêt.
export type EngineMemory = {
  since: number;            // le départ du moteur : les courses finies avant ne comptent pas
  resumed: boolean;         // repris : align d'abord si la note a changé depuis son commit et qu'un module est commencé
  green: string[];          // les lignes « → invariant » déjà reprises une fois après un test resté vert
  docs: boolean;            // le réveil de la documentation déjà fait
  woke: string | null;      // la clé du dernier réveil
  wakes?: string[];         // les clés de chaque réveil fait depuis le départ du moteur ; absent : aucun
  refused?: Record<string, number>;   // l'heure du refus en cours de chaque geste (start, validate), prise quand il arrive : le nom du réveil ; absent : aucun refus
  prTried?: string;         // le dernier commit de la branche quand la PR a été lancée la dernière fois ; absent : jamais
  ciHead?: string;         // le commit de tête jugé par gh (view.pr.headOid) quand ci a été lancé la dernière fois
};

export type EngineInput = {
  view: VibeView;           // le relevé du créateur
  mode: VibeMode;
  express: boolean;         // l'express ou Express+ (aucune pause)
  expressPlus: boolean;
  released: VibePause | null;   // la pause d'où l'utilisateur vient de reprendre
  busy: boolean;            // la conversation de l'agent travaille
  memory: EngineMemory;
};

const WAIT: EngineMove = { kind: 'wait' };
const DENIED = /^\s*(?:Appels refusés|Calls denied)/;
const OUTSIDE = /Failure outside the ticket|Échec hors du ticket/i;
// La décision prise seule en Express+, telle que la note la marque (une seule marque : celle des réponses envoyées seules).
const DECISION = Object.values(MARK).map((m) => m.trim());
// Le réveil de cette clé est déjà parti : le dernier (memory.woke), ou l'un de ceux faits depuis le départ du moteur (memory.wakes).
export const woke = (memory: EngineMemory, key: string) => memory.woke === key || !!memory.wakes?.includes(key);
// La clé du refus d'une action directe (la PR) : datée par le dernier commit de la branche.
export const directRefusalKey = (action: string, view: VibeView) => `refused:${action}:${view.commits.at(-1)?.hash ?? ''}`;

export function engineMove(o: EngineInput): EngineMove {
  const { view, memory } = o;
  if (o.mode !== 'on' || view.flow !== 'create' || !view.repo) return WAIT;
  if (holdsPause({ at: view.pause ?? null, express: o.express, released: o.released })) return WAIT;
  const runs = view.runs ?? [];
  if (o.busy || view.queued?.length || view.questions.length || runs.some((r) => LOCKING.includes(r.state))) return WAIT;

  const start = (action: string, green?: string[]): EngineMove => ({ kind: 'start', action, ...(green && { green }) });
  // Un réveil dont la clé est celle du dernier (woke) ou de l'un de ceux faits depuis le départ du moteur (wakes) : déjà fait.
  const wake = (why: EngineWake, key: string, about: string): EngineMove => (woke(memory, key) ? WAIT : { kind: 'wake', why, key, about });
  // Un ci.md écrit avant le départ de la dernière course ci n'est pas le sien (elle a fini sans le réécrire) : absent.
  const lastCi = runs.filter((r) => r.id === 'ci').sort((a, b) => b.since - a.since)[0];
  const out = (name: string) => {
    const f = view.outputs[name];
    return name === 'ci.md' && f && lastCi && f.time < lastCi.since ? undefined : f;
  };
  const points = (name: string) => { const f = out(name); return f && { ...returnTags(name, f.text), time: f.time }; };

  // La dernière course finie depuis le départ du moteur (la plus récente d'abord à fin égale).
  const last: VibeRun | undefined = runs.filter((r) => r.end !== null && r.end >= memory.since).sort((a, b) => b.end! - a.end!)[0];
  if (last) {
    if (last.state === 'failed') return wake('failed', `failed:${last.id}:${last.since}`, last.id);
    if (last.state !== 'done') return WAIT;   // gardée ou annulée : le choix de l'utilisateur
    // Appels refusés : le modèle juge une fois ; son tour fini sans question (travail complet), le parcours reprend. Incomplet :
    // il pose une question bloquante (questions.md), qui retient le moteur.
    const denied = `denied:${last.id}:${last.since}`;
    if (DENIED.test(last.reply) && !woke(memory, denied)) return wake('denied', denied, last.id);
    if (last.id === 'modules' && OUTSIDE.test(last.reply)) return wake('outside', `outside:${last.since}`, 'modules');
  }

  // La CI d'après gh seul : ci.md ne vaut que pour le rouge qu'il diagnostique, sur le commit de tête que ci a jugé (memory.ciHead) ;
  // sans commit de tête connu, le ci.md présent vaut.
  const gh = view.pr?.ci?.state;
  const head = view.pr?.headOid;
  const judged = gh === 'ko' && (head === undefined ? !!out('ci.md') : memory.ciHead === head);

  const current = view.steps.find((s) => s.status === 'current')?.id ?? null;
  const begun = view.modules.some((m) => m.started);
  if (memory.resumed && view.note?.git === 'modified' && begun) return start('align');   // la note a changé depuis son commit : les tests d'abord

  // Une rubrique [toi] d'un fichier de retour : une question pour l'utilisateur, jamais la course suivante. Un fichier de retour
  // ne compte que là où il sert : align.md tant que les invariants ne sont pas faits (ou qu'il vient d'être refait), les fichiers de
  // la Revue avant la PR, ci.md après ; preuve.md plus bas.
  const relevant: Record<string, boolean> = {
    'align.md': ['note', 'forme', 'invariants'].includes(current ?? '') || last?.id === 'align',
    'ponytail.md': !view.pr && (current === 'revue' || current === 'pr'),
    'checks.json': !view.pr && (current === 'revue' || current === 'pr'),
    'review.md': !view.pr && (current === 'revue' || current === 'pr'),
    'ci.md': judged,
  };
  for (const name of Object.keys(relevant)) {
    const p = relevant[name] && points(name);
    if (p && p.toi) return wake('question', `question:${name}:${p.time}`, name);
  }
  // Les points [agent] à trancher : les remarques de ponytail (réveillé une fois, la suite reprend sa décision prise : la
  // documentation vient après), une vérification rouge (réveillée, puis attendre qu'elle soit relancée).
  const remarks = relevant['ponytail.md'] && points('ponytail.md');
  if (remarks && remarks.agent) {
    const key = `settle:ponytail.md:${remarks.time}`;
    if (!woke(memory, key) && !memory.docs) return wake('settle', key, 'ponytail.md');
  }
  const red = relevant['checks.json'] && points('checks.json');
  if (red && red.agent) return wake('settle', `settle:checks.json:${red.time}`, 'checks.json');

  // La preuve des invariants : les modules à valider quand elle passe (I-66), le test resté vert dans un fichier que la branche
  // crée (une fois par ligne), sinon la question. L'étape Modules en cours dont Générer les modules est finie : sa prochaine action
  // n'est plus elle (ni le premier commit, avant) ; la liste des modules de la Forme est indicative (note 0.16.0-boucle-modules).
  const modulesCheck = view.steps.find((s) => s.id === 'modules')?.check;
  const next = view.actions.find((a) => a.primary)?.id;
  if (!view.pr && current === 'modules' && !['modules', 'vibe', 'commit-prepare', 'commit'].includes(next ?? '') && modulesCheck && !['ok', 'cascade'].includes(modulesCheck.state ?? '')) {
    const mustNot = view.note?.mustNot ?? [];
    const lines = mustNot.filter((m) => m.mark === 'invariant').map((m) => m.text);
    // Une ligne « → invariant » décidée seule : la marque sur sa ligne, ou sur une sous-puce dessous (les éléments sans marque qui la suivent).
    const decidedLines = new Set<string>();
    mustNot.forEach((m, i) => {
      if (m.mark !== 'invariant') return;
      for (let j = i; j < mustNot.length && (j === i || mustNot[j].mark === null); j++) {
        if (DECISION.some((d) => mustNot[j].text.includes(d))) { decidedLines.add(m.text); break; }
      }
    });
    const md = out('preuve.md')?.text ?? null;
    const created = view.invariants.filter((f) => f.base === null).map((f) => f.path);
    if (proofPasses(md, lines, false, created)) return { kind: 'validate' };
    const proof = md === null ? null : proofOf(md, lines);
    if (proof && proof.state === 'blocked') {
      const open = proof.lines.filter((l) => !l.proved && !(o.expressPlus && decidedLines.has(l.line))).map((l) => l.line);
      if (o.expressPlus && proofPasses(md, lines, true, created) && !open.length) return { kind: 'validate' };
      const green = stayedGreen(md!, created).map(norm);
      const had = (l: string) => memory.green.some((g) => norm(g) === norm(l));
      if (open.length && open.every((l) => green.includes(norm(l)) && !had(l))) return start('align', open);
      // en chemin (align, puis read-invariants, puis prove) : la ligne a déjà été reprise
      const midway = (last?.id === 'align' || last?.id === 'read-invariants') && open.every((l) => green.includes(norm(l)) && had(l));
      if (!midway) return wake('question', `question:preuve.md:${out('preuve.md')!.time}`, 'preuve.md');
    }
  }

  // Les tests changés par align : lus de nouveau ; lus, ou pas, après read-invariants : un cas encore non lu remonte.
  const unread = view.invariants.some((f) => readCount(f.cases, f.reading?.map((c) => c.title) ?? null, f.staleCases) < f.cases.length);
  if (last?.id === 'align' && unread) return start('read-invariants');
  if (last?.id === 'read-invariants' && unread) return wake('stuck', `stuck:read-invariants:${last.since}`, 'read-invariants');

  // La PR ouverte, d'après gh : vert, la réponse finale ; en cours ou sans réponse, attendre ; rouge, ci une fois par commit de tête.
  if (view.pr) {
    if ((view.pr.state ?? 'OPEN') !== 'OPEN') return WAIT;
    if (gh === 'ok') return wake('final', `final:${view.pr.number}`, 'ci');
    if (gh !== 'ko') return WAIT;
    if (!judged) return start('ci');
    const ci = out('ci.md');
    if (!ci) return wake('stuck', `stuck:ci:${head}`, 'ci');
    // un ci.md sans rien à trancher ([toi] est déjà passé) : attendre un autre commit de tête
    const state = ciState(ci.text);
    return state === 'ok' || state === 'pending' ? WAIT : wake('settle', `settle:ci.md:${ci.time}`, 'ci.md');
  }

  // L'action de l'étape en cours ; à une pause que le rythme ne tient pas, pas vibe (Reprendre) mais l'action d'après.
  let action = next ?? null;
  if (action === 'vibe') action = view.pause === 'invariants' ? (out('commit.md') ? 'commit' : 'commit-prepare') : 'checks';
  if (action === 'note' || action === 'answers') return WAIT;   // la note est à l'utilisateur
  if (!action) return current === null ? WAIT : wake('stuck', `stuck:${current}:${last?.end ?? memory.since}`, current);
  if (last?.id === action) return wake('stuck', `stuck:${action}:${last.end}`, action);
  // La PR directe refusée ou en échec depuis le départ du moteur : datée par le dernier commit de la branche (refused:pr:<commit>,
  // la clé du contrôleur), le modèle juge une fois et elle n'est pas relancée sur ce commit ; un autre commit depuis un refus
  // réveillé : un nouvel essai.
  const direct = view.actions.find((a) => a.id === 'pr')?.direct?.last;
  if (action === 'pr' && direct && !direct.ok && direct.time >= memory.since) {
    const key = directRefusalKey('pr', view);
    // un nouvel essai seulement si le commit a changé depuis le dernier essai (un échec asynchrone du même essai : réveillé, pas relancé)
    if (!woke(memory, key) && memory.prTried !== view.commits.at(-1)?.hash && memory.wakes?.some((k) => k.startsWith('refused:pr:'))) return start('pr');
    return wake('failed', key, direct.line);
  }
  if (action === 'pr' && !memory.docs) return wake('docs', 'docs', 'pr');
  return start(action);
}

// La situation, puis les avis de fin de course gardés depuis le dernier tour du modèle, dans l'ordre ; aucun avis : rien de plus.
export function wakeText(move: Extract<EngineMove, { kind: 'wake' }>, lang: VibeLang, notices: string[]): string {
  return [REASON[lang][move.why](move.about), ...notices].join('\n');
}
