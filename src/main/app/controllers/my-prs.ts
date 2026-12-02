/** my-prs — Mes PR côté appli (note 0.16.0-mes-pr) : les PR ouvertes dont l'utilisateur est l'auteur, sur tous les
 *  projets ouverts dans VibeCoder, et celles qui l'attendent.
 *  surveyMyPrs(): void — appelé par la minuterie du relevé (controllers/vibecoder : toutes les 4 s, panneau visible ;
 *  panneau caché, rien) : un projet par famille (core/family familyGroups : la tête, ses worktrees avec elle), sa liste
 *  par fromGh (clé `mine <dossier de la tête>` : au plus un `gh pr list --author @me` toutes les 60 s, jamais
 *  attendu), gh derrière le préfixe de la tête (processes.agentPrefix) ; une liste arrivée est gardée par projet, et
 *  pushAgents repart ; gh en échec (null) : la dernière liste du projet reste.
 *  myPrsPush(agents): { prs: MyPr[]; events: MyPr[] } — appelé par pushAgents : les PR de tous les projets
 *  (core/switcher myPrViews, la page de chaque projet par core/repo githubPage) et leurs passages en attente depuis
 *  l'appel d'avant (prEvents ; la première liste d'un projet : aucun passage).
 *  notifyPrs(events): void — une notification du système par passage : le projet et le titre ; son clic : showMyPrs.
 *  showMyPrs(): void — le panneau montré (l'agent affiché, sinon le sélectionné, sinon le premier) et la vue Mes PR
 *  ouverte : le prochain agents:state porte showPrs, une fois (takeShowPrs).
 *  takeShowPrs(): boolean — showMyPrs demandé depuis le dernier appel (puis oublié).
 *  Ne connaît pas : le contenu du panneau, la ligne d'état, les canaux de la page (pushAgents envoie).
 *  Utilisé par : app/controllers/vibecoder (surveyMyPrs), app/controllers/agents (myPrsPush, notifyPrs, takeShowPrs). */
import type { AgentView, MyPr } from 'shared/bridge';

export function surveyMyPrs(): void {
  throw new Error('not implemented');
}

export function myPrsPush(agents: AgentView[]): { prs: MyPr[]; events: MyPr[] } {
  void agents;
  throw new Error('not implemented');
}

export function notifyPrs(events: MyPr[]): void {
  void events;
  throw new Error('not implemented');
}

export function showMyPrs(): void {
  throw new Error('not implemented');
}

export function takeShowPrs(): boolean {
  throw new Error('not implemented');
}
