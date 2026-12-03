/** switcher/my-prs — la vue Mes PR sans le DOM (note 0.16.0-mes-pr).
 *  prPick(pr): { show: string } | { open: string } | null — le clic sur une PR : un agent sur sa branche → il est
 *  montré (son id) ; sinon sa page sur GitHub (l'adresse donnée par le principal, I-32) ; ni l'un ni l'autre : rien.
 *  prsWaiting(prs?): number — les PR qui t'attendent (le repère --vc-wait de l'icône Mes PR) ; absent : 0.
 *  Ne connaît pas : le DOM, React, le pont.
 *  Utilisé par : app/panel (panel-app), app/panel/vibecoder (agent-notices). */
import type { MyPr } from 'technicals/bridge';

export function prPick(pr: MyPr): { show: string } | { open: string } | null {
  if (pr.agentId) return { show: pr.agentId };
  return pr.url ? { open: pr.url } : null;
}

export function prsWaiting(prs?: MyPr[]): number {
  return prs?.filter((p) => p.waiting).length ?? 0;
}
