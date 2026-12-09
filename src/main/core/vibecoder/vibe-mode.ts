/** vibe-mode — le mode Vibe d'un agent (F-103), en mémoire : on (en cours),
 *  halted (arrêté par la bannière, des tours ou des courses vivent encore),
 *  off. nextVibeMode : stop : on → halted (le contrôleur évalue
 *  aussitôt le repos : off s'il l'est déjà) ; au repos (conversation libre,
 *  aucune course vivante ni demande retenue) : halted → off, on → off sans
 *  question ouverte (une question qui bloque le garde on) ; sinon inchangé.
 *  Les trois rythmes du créateur (notes 0.16.0-controle-en-trois-points, 0.16.0-express-plus) : un seul moteur, ce mode ;
 *  le rythme par défaut tient deux pauses, l'express et Express+ aucune.
 *  holdsPause(o: { at: VibePause | null; express: boolean; released: VibePause | null }): boolean — la pause où se
 *  tient le parcours (at, calculée par journey) est-elle tenue : 'note' (la note a perdu son ✓) toujours, express
 *  compris ; 'withdrawn:<étape>' (un ✓ d'étape retiré à la main, qui tient) de même, toujours, express compris,
 *  relancée ou pas ; 'invariants' et 'modules' au rythme par défaut seulement, et pas celle d'où l'utilisateur vient de
 *  relancer (released) ; null : non. Tenue, le contrôleur arrête le moteur comme la bannière (stop : la file jetée,
 *  la porte agent refuse halted), il ne repart qu'au geste de l'utilisateur.
 *  Express+ (note 0.16.0-express-plus) : pour les pauses, Express+ est l'express (express vrai) ; holdsPause inchangée.
 *  decidingModel(o: { actionId: string; expressPlus: boolean; agentModel: string; model: string; effort: string }):
 *  { model: string; effort: string } — le modèle et l'effort de la course d'une action qui écrit les recommandations
 *  ('note', 'design-check', 'answers') en Express+ : Opus à l'effort le plus haut ('max'), quel que soit le choix de
 *  l'étape (model, effort : ceux que la course aurait eus) ; l'agent sur Fable (agentModel) : 'note' et 'answers'
 *  gardent Fable, à l'effort le plus haut ('max', comme Opus), 'design-check' reste sur Opus ; jamais Fable de lui-même (I-36). Hors Express+, ou une autre action :
 *  model et effort inchangés.
 *  Express+ valide la note seul (note 0.16.0-express-plus-validation-auto) :
 *  selfValidates(o: { expressPlus: boolean; filled: boolean; note: VibeStepCheck['state'] | undefined;
 *  verified: VibeNoteCheck | null | undefined; questions: number }): boolean — l'appli valide-t-elle la note elle-même :
 *  en Express+ seulement, la note rédigée (filled) et sans son ✓ (note : l'état de sa validation d'étape), sa dernière
 *  vérification sans rien trouvé pour la conception telle qu'elle est (verified 'clean' ; 'edited', jamais vérifiée,
 *  en échec ou arrêtée : non), plus aucune question ouverte (questions : leur nombre, sans recommandée comprises).
 *  selfChecks(o: { expressPlus: boolean; note: VibeStepCheck['state'] | undefined; questions: number; busy: boolean;
 *  writing: boolean; design: string; last: string | null }): boolean — la vérification à lancer seule, en Express+, pour
 *  la note qui a perdu son ✓ (note 'changed') sans qu'une course Rédiger la note ou Envoyer les réponses l'ait changée :
 *  plus aucune question ouverte, la conversation ne travaille plus (busy), aucune course note, answers ou design-check
 *  en cours ou en file, ni la vérification en chaîne à lancer (writing), et pas déjà lancée seule pour cette conception
 *  (design : son empreinte ; last : celle de la dernière lancée seule, null : aucune).
 *  Après la validation aussi, Express+ décide seul (même note, point 8) :
 *  selfDecides(o: { expressPlus: boolean; note: VibeStepCheck['state'] | undefined; recommended: boolean; busy: boolean;
 *  writing: boolean }): boolean — l'envoi seul des réponses recommandées pour une question apparue après la validation
 *  de la note (l'orchestrateur ou une action l'a posée, aucune course note, answers ou design-check ne l'a écrite) :
 *  en Express+, la note déjà validée (note 'ok', ou 'changed' : son ✓ perdu depuis), une question ouverte qui a une
 *  réponse recommandée (recommended), la conversation libre (busy : jamais pendant le tour qui l'écrit encore), aucune
 *  course note, answers ou design-check en cours ou en file (writing). Avant la première validation (note null ou
 *  absente) : non, c'est la fin de ces courses qui décide, comme avant. Les mêmes réponses déjà envoyées seules : le
 *  contrôleur (selfSent), pas ici.
 *  Ne connaît pas : Electron, le disque, les courses (leur compte est passé), le parcours (la pause est passée), les
 *  marques (l'état de la note et sa vérification sont passés).
 *  Utilisé par : app/controllers (runs ; vibecoder : selfValidates, selfChecks, selfDecides). */
import type { VibeNoteCheck, VibePause, VibeStepCheck } from 'shared/bridge';

export type VibeMode = 'on' | 'halted' | 'off';
export type VibeRest = { busy: boolean; live: number; waiting: number; questions: number };

const atRest = (r: VibeRest) => !r.busy && !r.live && !r.waiting;

export function nextVibeMode(mode: VibeMode, e: 'stop' | VibeRest): VibeMode {
  if (e === 'stop') return mode === 'on' ? 'halted' : mode;
  if (!atRest(e)) return mode;
  return mode === 'halted' || !e.questions ? 'off' : mode;
}

export function holdsPause(o: { at: VibePause | null; express: boolean; released: VibePause | null }): boolean {
  if (!o.at) return false;
  return o.at === 'note' || o.at.startsWith('withdrawn:') || (!o.express && o.at !== o.released);
}

const DECIDING = ['note', 'design-check', 'answers'];

export function decidingModel(o: { actionId: string; expressPlus: boolean; agentModel: string; model: string; effort: string }): { model: string; effort: string } {
  if (!o.expressPlus || !DECIDING.includes(o.actionId)) return { model: o.model, effort: o.effort };
  const keepsFable = o.actionId !== 'design-check' && /fable/i.test(o.agentModel);
  return { model: keepsFable ? o.agentModel : 'opus', effort: 'max' };
}

export function selfValidates(o: {
  expressPlus: boolean; filled: boolean; note: VibeStepCheck['state'] | undefined; verified: VibeNoteCheck | null | undefined; questions: number;
}): boolean {
  return o.expressPlus && o.filled && (o.note === null || o.note === 'changed') && o.verified === 'clean' && !o.questions;
}

export function selfChecks(o: {
  expressPlus: boolean; note: VibeStepCheck['state'] | undefined; questions: number; busy: boolean; writing: boolean; design: string; last: string | null;
}): boolean {
  return o.expressPlus && o.note === 'changed' && !o.questions && !o.busy && !o.writing && o.design !== o.last;
}

export function selfDecides(o: {
  expressPlus: boolean; note: VibeStepCheck['state'] | undefined; recommended: boolean; busy: boolean; writing: boolean;
}): boolean {
  return o.expressPlus && (o.note === 'ok' || o.note === 'changed') && o.recommended && !o.busy && !o.writing;
}
