/** journal — ce que le moteur a fait et décidé seul, lu dans le relevé (note 0.16.0-express-visible) : le journal
 *  dépliable sous la ligne d'état du créateur.
 *  journal(view: VibeView): Journal | null
 *  steps : les étapes faites du fil (status 'done'), dans leur ordre, chacune avec son nom (stepName) et son résultat en
 *  une ligne — ses faits (step.facts, que l'infobulle du fil ne montre plus) ; la Revue y ajoute ses remarques
 *  [agent] de ponytail.md : combien, appliquées (ponytail-applied.json plus récent que ponytail.md), écartées.
 *  decisions : ce que le moteur a tranché seul et que ses comptes rendus gardent, dans cet ordre de source :
 *  'align' (les rubriques `## [agent]` encore ouvertes d'align.md), 'proof' (les lignes [agent] de preuve.md, s'il y
 *  en a), 'review' (les remarques [agent] de ponytail.md qu'apply n'a pas appliquées, seulement une fois apply passé :
 *  ponytail-applied.json plus récent ; avant, aucune n'est écartée), 'ci' (les points [agent] de ci.md) ; chacune son
 *  texte sans étiquette, la citation que la bulle 💬 met dans le champ. Jamais une ligne [toi] (une question, pas une
 *  décision), jamais ce qui a été corrigé (absent des comptes rendus), ni une course relancée.
 *  Tout vient de view.steps et de view.outputs : rien de stocké, le journal survit à un redémarrage.
 *  null : le relecteur, un relevé en erreur.
 *  Ne connaît pas : le DOM, React, le pont, le disque, la conversation de l'agent (sa réponse finale).
 *  Utilisé par : app/panel/vibecoder (breadcrumb, journal-view). */
import type { VibeStepId, VibeView } from 'technicals/bridge';

export type JournalSource = 'align' | 'proof' | 'review' | 'ci';
export type JournalStep = { id: VibeStepId; name: string; result: string };
export type JournalDecision = { source: JournalSource; text: string };
export type Journal = { steps: JournalStep[]; decisions: JournalDecision[] };

export function journal(_view: VibeView): Journal | null {
  throw new Error('not implemented');
}
