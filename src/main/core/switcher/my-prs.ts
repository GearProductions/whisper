/** switcher/my-prs — Mes PR (note 0.16.0-mes-pr) : les PR ouvertes dont l'utilisateur est l'auteur, de tous les
 *  projets, et celles qui l'attendent.
 *  reviewOf(reviews): MyPrReview — la revue reçue : 'changes' si la décision ou une des dernières revues demande des
 *  changements, sinon 'approved' (décision ou revue approuvée), sinon 'commented' (une revue ou un commentaire),
 *  sinon 'none'.
 *  readyOf(pr): boolean — prête à fusionner : la CI verte ('ok' ; aucun check : 'pending', jamais prête), la revue
 *  approuvée ou non requise (aucune décision et aucune des dernières revues ne demande de changements), aucun conflit
 *  (mergeable 'MERGEABLE' ; 'UNKNOWN' : pas prête), pas en brouillon.
 *  myPrViews(repos, agents): MyPr[] — chaque PR de chaque projet (un projet, une liste), dans l'ordre donné, une seule
 *  fois par clé `<projet>#<numéro>` ; ci : 'none' sans aucun check (noCi) ; conflict : mergeable 'CONFLICTING' ; color : celle
 *  des robots du projet ('' sans agent du projet) ; agentId : l'agent du même projet dont la branche est sa tête ; waiting : prête
 *  ou CI rouge, et sans agent (son robot porte déjà le repère) ; url : `<page>/pull/<numéro>` d'après l'origine
 *  GitHub du dépôt (page, core/repo githubPage : I-32), null sans elle.
 *  prEvents(before, after, known): MyPr[] — les passages en attente : waiting dans after, pas waiting dans before (une
 *  PR absente de before compte : une PR nouvelle qui attend), d'un projet déjà connu (known : ceux qui avaient une liste au passage d'avant ; la première liste d'un
 *  projet n'est pas un passage).
 *  prsWaitingCount(list): number — les PR qui attendent (ajoutées au compteur de l'icône de l'appli).
 *  prCard(pr: GhPrItem): VibePrCard — la carte d'une PR de la vue des branches (note 0.16.0-interface-lecture), lue
 *  comme une de Mes PR : sa branche, ci ('none' sans aucun check), review (reviewOf), conflict (mergeable
 *  'CONFLICTING'), draft, et ses deux dates telles quelles.
 *  Ne connaît pas : Electron, gh (les listes sont données), le disque, la fenêtre.
 *  Utilisé par : app/controllers/my-prs, app/controllers/agents (prsWaitingCount), core/vibecoder (journey : prCard). */
import type { AgentView, MyPr, MyPrReview, VibePrCard, VibeReviews } from 'shared/bridge';
import type { GhMyPr, GhPrItem } from 'technicals/github';

// Un projet et sa dernière liste : son nom (la famille, AgentView.repo), sa page GitHub (null : origine hors GitHub).
export type RepoPrs = { repo: string; page: string | null; prs: GhMyPr[] };

export function reviewOf(reviews: VibeReviews): MyPrReview {
  const has = (state: string) => reviews.items.some((r) => r.state === state);
  if (reviews.decision === 'CHANGES_REQUESTED' || has('CHANGES_REQUESTED')) return 'changes';
  if (reviews.decision === 'APPROVED' || has('APPROVED')) return 'approved';
  return reviews.items.length ? 'commented' : 'none';
}

export function readyOf(pr: GhMyPr): boolean {
  return pr.ci.state === 'ok' && pr.mergeable === 'MERGEABLE' && !pr.draft
    && pr.reviews.decision !== 'REVIEW_REQUIRED' && reviewOf(pr.reviews) !== 'changes';
}

export function myPrViews(repos: RepoPrs[], agents: AgentView[]): MyPr[] {
  const seen = new Set<string>();
  const list: MyPr[] = [];
  for (const { repo, page, prs } of repos) {
    for (const pr of prs) {
      const key = `${repo}#${pr.number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const ready = readyOf(pr);
      const agentId = agents.find((a) => a.repo === repo && a.branch === pr.head)?.id ?? null;
      list.push({
        key, repo, number: pr.number, title: pr.title, ci: pr.noCi ? 'none' : pr.ci.state, conflict: pr.mergeable === 'CONFLICTING',
        color: agents.find((a) => a.repo === repo)?.color ?? '', review: reviewOf(pr.reviews), ready,
        waiting: (ready || pr.ci.state === 'ko') && !agentId, agentId, url: page ? `${page}/pull/${pr.number}` : null,
      });
    }
  }
  return list;
}

export function prEvents(before: MyPr[], after: MyPr[], known: string[]): MyPr[] {
  return after.filter((p) => p.waiting && known.includes(p.repo) && !before.some((b) => b.key === p.key && b.waiting));
}

export const prsWaitingCount = (list: MyPr[]): number => list.filter((p) => p.waiting).length;

export const prCard = (pr: GhPrItem): VibePrCard => ({
  head: pr.head, ci: pr.noCi ? 'none' : pr.ci.state, review: reviewOf(pr.reviews), conflict: pr.mergeable === 'CONFLICTING',
  draft: pr.draft, createdAt: pr.createdAt, updatedAt: pr.updatedAt,
});
