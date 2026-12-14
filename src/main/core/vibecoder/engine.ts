/** engine — l'enchaînement de l'appli, le moteur en route (F-103 ; note 0.16.0-appli-enchaine-etapes), sans modèle : le
 *  prochain geste d'après le relevé du créateur, le rythme et ce que le contrôleur a retenu du moteur.
 *  engineMove(o: EngineInput): EngineMove —
 *  - wait : le moteur pas en route (mode halted ou off), la pause du relevé tenue (holdsPause de vibe-mode : rythme,
 *    pause relâchée), la conversation qui travaille (busy), une course en cours (view.runs : running, asking) ou en
 *    file (view.queued) — checks et la ponytail review : la suite attend la fin des deux —, la dernière course
 *    arrêtée (ni relancée ni réveil), ou un réveil déjà fait pour cette situation (memory.woke : sa clé) ;
 *  - start : la prochaine action de l'étape en cours (l'action primary du relevé), comme un clic, sans argument (ni
 *    texte, ni modèle, ni effort : ceux de l'action) — forme, invariants, read-invariants, commit-prepare, commit,
 *    modules, prove, commit-modules, checks, fixups, pr, ci ; à une pause que le rythme ne tient pas (express, ou celle
 *    d'où l'utilisateur vient de reprendre), pas vibe, que le parcours y propose, mais l'action d'après : le premier
 *    commit après les invariants (commit si commit.md est là, sinon commit-prepare), checks après les modules ; la PR
 *    ouverte : ci, puis de nouveau quand la CI de gh (view.pr.ci) quitte pending après un ci.md ⏳ ; et les
 *    enchaînements que tenait le skill vibe : repris (memory.resumed) la note modifiée depuis son commit (note.git
 *    'modified') et un module commencé, align d'abord ; un test d'invariant pas lu ou périmé après une course align :
 *    read-invariants ; un test resté vert dans un fichier que la branche crée (stayedGreen de outputs), une seule fois
 *    par ligne (memory.green) : align, read-invariants, puis prove ;
 *  - validate : les modules à valider (by 'system', comme step.validate), seulement quand la preuve passe (proofPasses
 *    de outputs, I-66) : chaque rubrique [prouvé] ou « Rien à prouver. » ; en Express+ aussi une rubrique [toi] dont la
 *    note écrit la décision, « décidé seul par l'agent (Express+) » sous sa ligne « → invariant » ; validés, la suite
 *    est commit-modules (start) ;
 *  - wake : le modèle réveillé pour juger, une fois par situation (key) : une rubrique [toi] d'un fichier de retour
 *    (returnTags : align.md, preuve.md hors des deux exceptions, ponytail.md, review.md, checks.json, ci.md) ; la
 *    dernière course en échec, ou dont la réponse commence par « Appels refusés » (« Calls denied ») ; des remarques
 *    [agent] de ponytail.md à trancher, une vérification rouge [agent], une CI rouge [agent] ; une ligne « Failure
 *    outside the ticket » dans la réponse de modules ; l'action à lancer est celle qui vient de finir sans faire
 *    avancer le parcours (stuck : pas relancée) ; la revue faite, avant pr, la documentation (docs, une fois :
 *    memory.docs) ; la CI au vert (final, une fois).
 *  Une course finie avant memory.since (le départ du moteur) ne compte pas. align.md « Aligné. » ou sans [toi] : la
 *  suite, sans course de plus.
 *  wakeText(move, lang: VibeLang, notices: string[]): string — la situation jointe au gabarit du skill vibe (le skill de
 *  décision) : pourquoi le modèle est réveillé (why, le fichier ou la course en cause), puis les avis de fin de course
 *  gardés depuis son dernier tour, dans l'ordre ; aucun : rien de plus.
 *  Jamais la note : aucun geste ne la valide ni ne l'écrit (I-67).
 *  Ne connaît pas : Electron, le disque, les courses vivantes (le relevé les porte), la conversation (busy passé), le
 *  modèle et l'effort d'une action.
 *  Utilisé par : app/controllers/engine (engineStep). */
import type { VibeLang, VibePause, VibeView } from 'shared/bridge';
import type { VibeMode } from './vibe-mode';

// Pourquoi le modèle est réveillé.
export type EngineWake = 'question' | 'failed' | 'denied' | 'settle' | 'outside' | 'stuck' | 'docs' | 'final';

export type EngineMove =
  | { kind: 'wait' }
  | { kind: 'start'; action: string }
  | { kind: 'validate' }
  | { kind: 'wake'; why: EngineWake; key: string; about: string };   // about : le fichier de retour ou l'action en cause

// Ce que le contrôleur retient du moteur, de son départ (Reprendre, la note validée) à son arrêt.
export type EngineMemory = {
  since: number;            // le départ du moteur : les courses finies avant ne comptent pas
  resumed: boolean;         // repris : align d'abord si la note a changé depuis son commit et qu'un module est commencé
  green: string[];          // les lignes « → invariant » déjà reprises une fois après un test resté vert
  docs: boolean;            // le réveil de la documentation déjà fait
  woke: string | null;      // la clé du dernier réveil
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

export function engineMove(_o: EngineInput): EngineMove {
  throw new Error('not implemented');
}

export function wakeText(_move: Extract<EngineMove, { kind: 'wake' }>, _lang: VibeLang, _notices: string[]): string {
  throw new Error('not implemented');
}
