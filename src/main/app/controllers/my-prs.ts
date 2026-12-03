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
 *  prHeads(dir): string[] — (note 0.16.0-a-faire-groupes-etat) les branches de tête des PR ouvertes du projet dont la
 *  tête de famille est dans ce dossier, d'après la dernière liste gardée (GhMyPr.head) ; aucune liste : aucune. Aucun
 *  appel à gh.
 *  Ne connaît pas : le contenu du panneau, la ligne d'état, les canaux de la page (pushAgents envoie).
 *  Utilisé par : app/controllers/vibecoder (surveyMyPrs), app/controllers/agents (myPrsPush, notifyPrs, takeShowPrs),
 *  app/controllers/todo (prHeads). */
import type { AgentView, MyPr } from 'shared/bridge';
import { agentList } from 'core/config';
import { familyGroups } from 'core/family';
import { githubPage } from 'core/repo';
import { myPrViews, prEvents, type RepoPrs } from 'core/switcher';
import { ghRun, githubReader, type GhMyPr } from 'technicals/github';
import { loadConfig } from 'app/settings';
import { openConversation } from 'app/windows';
import { pushAgents, showNotifications, viewAgent } from './agents';
import { readFile, agentPrefix } from './processes';
import { fromGh } from './vibecoder';

const lists = new Map<string, GhMyPr[]>();   // par dossier de tête : la dernière liste arrivée (un échec de gh ne l'efface pas)
let before: MyPr[] = [];                      // les PR rendues au dernier myPrsPush
let known: string[] = [];                     // les projets qui avaient une liste à ce moment-là
let showPrs = false;

export function surveyMyPrs(): void {
  const cfg = loadConfig();
  for (const { agent } of familyGroups(agentList(cfg))) {
    const gh = githubReader(ghRun(agent.dir, agentPrefix(agent, cfg)));
    fromGh(`mine ${agent.dir}`, async () => {
      const list = await gh.myPrs();
      if (list) lists.set(agent.dir, list);
      return list;
    }, pushAgents);
  }
}

export function myPrsPush(agents: AgentView[]): { prs: MyPr[]; events: MyPr[] } {
  const repos: RepoPrs[] = [];
  for (const { agent } of familyGroups(agentList(loadConfig()))) {
    const prs = lists.get(agent.dir);
    if (prs) repos.push({ repo: agent.name, page: githubPage(agent.dir, readFile), prs });
  }
  const prs = myPrViews(repos, agents);
  const events = prEvents(before, prs, known);
  before = prs;
  known = repos.map((r) => r.repo);
  return { prs, events };
}

export function notifyPrs(events: MyPr[]): void {
  showNotifications(events.map((e) => ({ title: e.repo, body: e.title, click: showMyPrs })));
}

export function showMyPrs(): void {
  const cfg = loadConfig();
  const list = agentList(cfg);
  const agent = viewAgent(cfg) ?? list.find((a) => a.id === cfg.agentSelected) ?? list[0];
  showPrs = true;
  if (agent) openConversation(agent.id);   // montre le panneau et renvoie la liste des agents
  else pushAgents();
}

export function prHeads(dir: string): string[] {
  return lists.get(dir)?.map((p) => p.head) ?? [];
}

export function takeShowPrs(): boolean {
  const was = showPrs;
  showPrs = false;
  return was;
}
