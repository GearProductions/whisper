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
import { stepName, t } from './i18n';
import { AGENT_REMARK, sections, withoutApplied } from './outputs';
import { tagOf } from './tags';

export type JournalSource = 'align' | 'proof' | 'review' | 'ci';
export type JournalStep = { id: VibeStepId; name: string; result: string };
export type JournalDecision = { source: JournalSource; text: string };
export type Journal = { steps: JournalStep[]; decisions: JournalDecision[] };

// Les rubriques `## [agent] …` d'un compte rendu : titre sans l'étiquette, puis le détail.
const agentRubrics = (md: string): string[] => sections(md).flatMap((s) => {
  const { tag, text } = tagOf(s.title);
  return s.title && tag === 'agent' ? [[text, s.body].filter(Boolean).join('\n')] : [];
});

// Les remarques [agent] de ponytail.md : « adresse suite », l'étiquette retirée (la ligne seule : pas ses sous-lignes).
const agentRemarks = (md: string): string[] => md.split('\n').flatMap((line) => {
  const m = AGENT_REMARK.exec(line);
  return m ? [`${m[1]} ${line.slice(m[0].length).trim()}`.trim()] : [];
});

// apply est passé : ponytail-applied.json au moins aussi récent que ponytail.md, avec sa liste.
const applyRan = (applied: { text: string; time: number } | undefined, ponytailTime: number): boolean => {
  if (!applied || applied.time < ponytailTime) return false;
  try { return Array.isArray(JSON.parse(applied.text)?.applied); } catch { return false; }
};

export function journal(view: VibeView): Journal | null {
  if (view.flow === 'review' || view.error) return null;
  const s = t(view.lang);
  const { 'align.md': align, 'preuve.md': proof, 'ponytail.md': ponytail, 'ponytail-applied.json': applied, 'ci.md': ci } = view.outputs;

  const total = ponytail ? agentRemarks(ponytail.text).length : 0;
  const dropped = ponytail && applyRan(applied, ponytail.time) ? agentRemarks(withoutApplied(ponytail, applied)) : null;
  const remarks = dropped && total ? s.journal.remarks(total, total - dropped.length, dropped.length) : '';

  const decisions: [JournalSource, string[]][] = [
    ['align', align ? agentRubrics(align.text) : []],
    ['proof', proof ? agentRubrics(proof.text) : []],
    ['review', dropped ?? []],
    ['ci', ci ? agentRubrics(ci.text) : []],   // ses `## [agent]` ; verte, ci.md n'a que sa première ligne
  ];
  return {
    steps: view.steps.filter((x) => x.status === 'done').map((x) => ({
      id: x.id, name: stepName(s, view.flow, x.id),
      result: [x.facts, x.id === 'revue' && remarks].filter(Boolean).join(' · '),
    })),
    decisions: decisions.flatMap(([source, texts]) => texts.map((text) => ({ source, text }))),
  };
}
