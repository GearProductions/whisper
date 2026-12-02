/** switcher/my-prs — Mes PR (note 0.16.0-mes-pr) : les PR ouvertes dont l'utilisateur est l'auteur, de tous les
 *  projets, et celles qui l'attendent.
 *  reviewOf(reviews): MyPrReview — la revue reçue : 'changes' si la décision ou une des dernières revues demande des
 *  changements, sinon 'approved' (décision ou revue approuvée), sinon 'commented' (une revue ou un commentaire),
 *  sinon 'none'.
 *  readyOf(pr): boolean — prête à fusionner : la CI verte ('ok' ; aucun check : 'pending', jamais prête), la revue
 *  approuvée ou non requise (aucune décision et aucune des dernières revues ne demande de changements), aucun conflit
 *  (mergeable 'MERGEABLE' ; 'UNKNOWN' : pas prête), pas en brouillon.
 *  myPrViews(repos, agents): MyPr[] — chaque PR de chaque projet (un projet, une liste), dans l'ordre donné, une seule
 *  fois par clé `<projet>#<numéro>` ; agentId : l'agent du même projet dont la branche est sa tête ; waiting : prête
 *  ou CI rouge, et sans agent (son robot porte déjà le repère) ; url : `<page>/pull/<numéro>` d'après l'origine
 *  GitHub du dépôt (page, core/repo githubPage : I-32), null sans elle.
 *  prEvents(before, after, known): MyPr[] — les passages en attente : waiting dans after, ni waiting ni présente dans
 *  before, d'un projet déjà connu (known : ceux qui avaient une liste au passage d'avant ; la première liste d'un
 *  projet n'est pas un passage).
 *  prsWaitingCount(list): number — les PR qui attendent (ajoutées au compteur de l'icône de l'appli).
 *  Ne connaît pas : Electron, gh (les listes sont données), le disque, la fenêtre.
 *  Utilisé par : app/controllers/my-prs. */
import type { AgentView, MyPr, MyPrReview, VibeReviews } from 'shared/bridge';
import type { GhMyPr } from 'technicals/github';

// Un projet et sa dernière liste : son nom (la famille, AgentView.repo), sa page GitHub (null : origine hors GitHub).
export type RepoPrs = { repo: string; page: string | null; prs: GhMyPr[] };

export function reviewOf(reviews: VibeReviews): MyPrReview {
  void reviews;
  throw new Error('not implemented');
}

export function readyOf(pr: GhMyPr): boolean {
  void pr;
  throw new Error('not implemented');
}

export function myPrViews(repos: RepoPrs[], agents: AgentView[]): MyPr[] {
  void repos; void agents;
  throw new Error('not implemented');
}

export function prEvents(before: MyPr[], after: MyPr[], known: string[]): MyPr[] {
  void before; void after; void known;
  throw new Error('not implemented');
}

export function prsWaitingCount(list: MyPr[]): number {
  void list;
  throw new Error('not implemented');
}
