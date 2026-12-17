/** agents — les agents Claude Code côté appli : un agent par dossier, et la liste
 *  du sélecteur du panneau (core/switcher : par dépôt, avec l'étape, la branche,
 *  la question). L'agent sélectionné est l'agent affiché dans le panneau, retrouvé
 *  au lancement ; la dictée y va, dans son champ. Un agent t'attend (note 0.16.0-un-agent-t-attend) : chaque robot
 *  dit s'il attend l'utilisateur (core/switcher waitOf : sa conversation, ses courses, la ligne d'état de son dernier
 *  relevé) ; un passage en attente d'un autre agent, ou de l'affiché fenêtre sans le focus (agentEvents), devient une
 *  notification du système — le nom de l'agent et la phrase de son attente, une seule par passage — et le bip de la
 *  page (AgentsState.beep) ; son clic montre l'agent (showAgent). Le compteur : le nombre d'agents qui attendent sur
 *  l'icône de l'appli (app.setBadgeCount d'Electron, là où il le prend en charge, rien de plus). Un autre agent dont
 *  l'état du robot bouge (movedOthers : un tour fini, une course finie, le questionnaire écrit) est relevé
 *  (surveyQuiet), puis la liste repart. watchAgents, au lancement (app/lifecycle) : chaque agent relevé une fois, puis
 *  la liste posée sans notification ni bip (ce qui attendait déjà n'est pas un passage) ; avant, aucun événement.
 *  Mes PR (note 0.16.0-mes-pr) : pushAgents envoie aussi les PR de tous les projets (AgentsState.prs, myPrsPush de
 *  controllers/my-prs) ; une PR sans agent qui passe en attente (prête ou CI rouge) : sa notification (notifyPrs) et le
 *  bip, comme un agent ; le compteur compte aussi les PR qui attendent (prsWaitingCount ; celle dont la branche a son
 *  agent est portée par son robot, jamais deux fois) ; showMyPrs demandé (takeShowPrs) : AgentsState.showPrs, une fois.
 *  Chaque lancement de Claude Code (tour, sonde) reçoit
 *  le plugin de VibeCoder, la consigne (la règle d'écriture courte, writingRule, juste après la consigne de
 *  l'utilisateur, même s'il a déjà son fichier : note 0.16.0-liste-a-faire ; la ligne de la liste À faire, todoRule, les deux rôles : note
 *  0.16.0-a-faire ; celle des issues GitHub pour un projet dont la liste y est, todoSourceOf : note
 *  0.16.0-a-faire-issues-github), le dossier de sorties de l'agent, le dossier d'artefacts de son projet et son
 *  environnement (le port du socket et le jeton du robot, en mémoire : jamais sur le disque ni vers la page ; socket fermé, aucun).
 *  Tant que le mode Vibe de l'agent est en cours, sa conversation accepte d'elle-même la CLI de VibeCoder (autoAllow : vibeCliCall). À chaque
 *  changement des agents, les courses suivent (controllers/runs : les avis de
 *  fin en attente, envoyés dès que la conversation est libre) ; l'agent affiché, ou dont la conversation est lue,
 *  a ses courses finies vues (runsShown, T-18). L'état d'un agent
 *  est celui de sa conversation et le signal de ses courses ; ses tâches de fond sont celles de sa conversation et de ses courses
 *  (runTasksOf, T-13). Les agents se rangent par
 *  famille (core/family) : chacun ses enfants, et sa branche (celle de son
 *  dossier, lue sur le disque, ou « PR #n »). Retirer un
 *  agent oublie son processus, ses courses, ses commandes et son jeton ; ses enfants gardent leur parent ;
 *  le dossier d'artefacts du projet n'est pas touché (controllers/artifacts).
 *  Ne connaît pas : le contenu du panneau (controllers/conversation), git
 *  (la branche se lit dans .git), gh ni la règle de « prête » (pushAgents ne lit que les listes gardées par myPrsPush).
 *  Utilisé par : app (fenêtres, menus, gestionnaires ; lifecycle : watchAgents). */
import fs from 'node:fs';
import path from 'node:path';
import { app, dialog, Notification } from 'electron';
import type { AgentEvent, AgentView } from 'shared/bridge';
import { createAgentRuntime, createSessions, writingRule, type AgentConfig, type OutgoingMessage, type Sdk } from 'core/agents';
import { agentList, agentVibe, folderColors, needsTrust, type Config } from 'core/config';
import { agentParent, branchOf } from 'core/family';
import { agentEvents, movedOthers, prsWaitingCount, switcherAgents, waitingCount, type RobotState } from 'core/switcher';
import { flowRule, questionsRule, roleRule, todoRule, vibeCliCall } from 'core/vibecoder';
import { phrases } from 'shared/status-line';
import { launcher, loadSdk } from 'technicals/claude';
import { createJournal } from 'technicals/journal';
import { agentInstructions, journalFile, loadConfig, saveConfig, updateAgent, vibeOutDir, vibePluginDir } from 'app/settings';
import { state } from 'app/state';
import { conversationShown, inConversation, openConversation } from 'app/windows';
import { conversationProgress, refreshConversation } from './conversation';
import { readFile, stopAgentProcesses } from './processes';
import { projectArtifactsDir } from './artifacts';
import { todoFile, todoSourceOf } from './todo';
import { myPrsPush, notifyPrs, takeShowPrs } from './my-prs';
import { robotEnv } from 'core/commands';
import { closeRuns, runSignalOf, runsFollow, runsShown, runTasksOf, vibeOn } from './runs';
import { forgetRobot, robotAccess } from './socket';
import { lastView, surveyQuiet } from './vibecoder';

const sdk = loadSdk as unknown as () => Promise<Sdk>;
export const agents = createAgentRuntime({ loadSdk: sdk, launcher, journal: createJournal(() => journalFile()) });
export const sessions = createSessions({ loadSdk: sdk, realpath: fs.realpathSync });

export const CLAUDE_MISSING = 'Claude Code introuvable : installez-le, ou réglez la commande de lancement (⚙ Réglages → Agents → Commande de lancement).';

export const isBusy = (id: string) => ['working', 'asking'].includes(agents.state(id).status);
// L'état d'un robot : l'état de sa conversation tel quel, et le signal de ses courses à part (core/switcher fait la
// priorité) ; ses tâches de fond : celles de sa conversation et celles de ses courses.
const robotOf = (id: string) => ({ ...agents.state(id), signal: runSignalOf(id), tasks: agents.state(id).tasks + runTasksOf(id) });
export const newId = () => `a${Date.now().toString(36)}`;
// Un chemin résolu (liens symboliques : /home → /var/home) ; null s'il n'existe pas.
export const real = (dir: string) => { try { return fs.realpathSync.native(dir); } catch { return null; } };

// L'agent affiché dans le panneau, sur sa session en cours ou sur une ancienne (lue dans le
// fil, l'écran reste ; ses envois vont à la session en cours) ; `liveViewAgent` : seulement sur
// sa session en cours.
export const viewAgent = (cfg: Config = loadConfig()) => (state.convView && agentList(cfg).find((a) => a.id === state.convView!.agentId)) || null;
export const liveViewAgent = (cfg?: Config) => (state.convView && !state.convView.sessionId ? viewAgent(cfg) : null);

// Donne une couleur aux dossiers qui n'en ont pas, et l'enregistre : elle ne
// doit pas changer d'un lancement à l'autre.
export function ensureFolderColors() {
  const { folders, changed } = folderColors(loadConfig());
  if (changed) saveConfig({ agentFolders: folders });
  return folders;
}

// L'agent sélectionné : celui qui reçoit la dictée, celui du panneau.
export function selectAgent(id: string | null) {
  saveConfig({ agentSelected: id });
}

// Ce que l'agent demande : l'autorisation en attente, sinon la première question ouverte de son relevé.
const questionOf = (id: string) => {
  const perm = agents.pendingPermission(id);
  return perm ? phrases(lastView(id)?.lang ?? 'fr').wait.permission(perm.tool) : lastView(id)?.questions[0]?.text ?? null;
};

// La liste du sélecteur au dernier envoi : les événements sont ses différences (null : rien d'envoyé encore — au
// lancement, ce qui est déjà là n'est pas un événement), et l'état des robots d'alors : ce qui bouge est relevé.
let previous: AgentView[] | null = null;
let robotsBefore: Record<string, RobotState> | null = null;
let watching = false;   // le relevé du lancement en cours : aucun événement avant sa fin

// Notification du système, une par passage en attente : le nom de l'agent, la phrase de son attente ; un clic montre l'agent.
// Les PR (notifyPrs, controllers/my-prs) passent par la même : showNotifications.
export function showNotifications(items: { title: string; body: string; click(): void }[]) {
  if (!Notification.isSupported()) return;
  for (const { title, body, click } of items) {
    const n = new Notification({ title, body });
    n.on('click', click);
    n.show();
  }
}

function notify(events: AgentEvent[], cfg: Config) {
  showNotifications(events.map((e) => ({
    title: agentList(cfg).find((a) => a.id === e.agentId)?.name ?? '', body: e.detail ?? '', click: () => showAgent(e.agentId),
  })));
}

// Au lancement : chaque agent relevé une fois (l'affiché par le relevé du panneau, les autres surveyQuiet), puis la liste
// posée en silence (aucune notification, aucun bip : ce qui attendait déjà n'est pas un passage).
export async function watchAgents(): Promise<void> {
  watching = true;
  try {
    await Promise.all(agentList(loadConfig()).map(surveyQuiet));   // l'affiché : déjà relevé par lifecycle (surveyQuiet rend null)
    pushAgents();
  } finally { watching = false; }
}

// État des agents : la liste du panneau (sélecteur, notifications, compteur).
export function pushAgents() {
  const cfg = loadConfig();
  const shown = state.convView?.agentId ?? null;
  for (const a of agentList(cfg)) {
    if (agents.state(a.id).unread && inConversation(a.id)) agents.markRead(a.id); // déjà sous les yeux
  }
  if (shown) runsShown(shown); // affiché, ou sa conversation lue : ses courses finies sont vues (T-18)
  const robots = Object.fromEntries(agentList(cfg).map((a) => [a.id, robotOf(a.id)]));
  const list = switcherAgents(cfg, {
    state: (id) => { const { status, unread, signal, tasks } = robots[id]; return { status, unread, signal, tasks }; },
    step: (id) => lastView(id)?.steps.find((s) => s.status === 'current')?.id ?? null,
    branch: (dir) => branchOf(dir, readFile),
    question: questionOf,
    view: lastView,
  });
  const win = state.panel && !state.panel.isDestroyed() ? state.panel : null;
  const live = !!previous && !watching;   // ni avant le premier envoi ni pendant le relevé du lancement : aucun événement
  const events = live ? agentEvents(previous!, list, shown, !!win?.isFocused()) : [];
  const { prs, events: prEvents } = myPrsPush(list);   // toujours appelé : il retient les listes pour le prochain passage
  const prsNow = live ? prEvents : [];
  // Un autre robot qui bouge est relevé sans attendre (la liste part tout de suite, et repart à son retour) ; au lancement, watchAgents s'en charge.
  const moved = robotsBefore ? movedOthers(robotsBefore, robots, shown) : [];
  previous = list;
  robotsBefore = robots;
  app.setBadgeCount(waitingCount(list) + prsWaitingCount(prs));
  if (win) {
    win.webContents.send('agents:state', {
      agents: list, shown, prs, ...(takeShowPrs() && { showPrs: true as const }), ...((events.length > 0 || prsNow.length > 0) && { beep: true as const }),
    });
    notify(events, cfg);
    notifyPrs(prsNow);
  }
  for (const a of agentList(cfg).filter((x) => moved.includes(x.id))) void surveyQuiet(a).then((view) => view && pushAgents());
  runsFollow(agentList(cfg), cfg); // les avis de fin des courses, conversation libre ; ses demandes, tour fini
  refreshConversation(); // le panneau suit (réponse arrivée, agent au travail…)
}

// Retirer cet agent (son menu) : son processus, ses courses et ses commandes
// (I-47) partent, la sélection aussi. Son dossier reste proposé par « Nouvel
// agent… », avec sa couleur ; pas celui d'un agent de PR (le worktree de la PR, F-110).
// Ses enfants gardent leur parent : des agents ordinaires. Les artefacts sont
// ceux du projet : rien à déplacer.
export function removeAgent(id: string): void {
  const agent = agentList(loadConfig()).find((a) => a.id === id);
  if (!agent) return;
  agents.forget(id);
  closeRuns(agent);
  forgetRobot(id);
  stopAgentProcesses(id);
  const cfg = loadConfig();
  const pr = agentParent(agent)?.pr;
  saveConfig({
    agents: agentList(cfg).filter((a) => a.id !== id),
    agentSelected: cfg.agentSelected === id ? null : cfg.agentSelected,
    agentFolders: ensureFolderColors().filter((f) => !(pr && f.dir === agent.dir)),
  });
  pushAgents(); // son panneau, s'il est ouvert, se ferme (cf. refreshConversation)
}

// Interrompre le tour de l'agent (menu du robot, ⏹ Arrêter de VibeCoder).
export function interruptAgent(id: string) {
  agents.interrupt(id);
  pushAgents();
}

// Ce que reçoit Claude Code pour cet agent, à chaque tour comme à la sonde : la
// commande, la consigne (la consigne audio, la règle d'écriture courte, writingRule, la ligne du questionnaire, questionsRule,
// puis celle du rôle, roleRule : celui du dernier relevé, sinon celui de la config ; pour un créateur, celle du parcours,
// flowRule ; puis, pour les deux, la liste À faire, todoRule ;
// il change, la consigne aussi, donc launchKey : le processus est relancé au tour suivant), le
// plugin de VibeCoder (seulement s'il est là : ensureVibeFiles a pu échouer), le
// dossier de sorties de l'agent et le dossier d'artefacts de son projet, et son
// environnement : celui de l'appli plus le port du socket et le jeton du robot
// (robotEnv ; socket fermé : pas d'env, le processus hérite du sien). L'env
// n'entre dans launchKey que par sa présence : le jeton tiré une fois, aucun
// relancement de plus tant que le socket reste ouvert.
export function launchOptions(agent: AgentConfig, cfg: Config) {
  const plugin = vibePluginDir();
  const audio = agentInstructions();
  const flow = lastView(agent.id)?.flow ?? agentVibe(agent).flow;
  // Un créateur développe par le parcours de VibeCoder, d'office (flowRule) ; un relecteur ne modifie pas la branche.
  // Les deux rôles : la liste À faire du projet (todoRule), dont le fichier est celui du dépôt, même pour un worktree.
  const rule = [questionsRule(vibeOutDir(agent.id)), roleRule(flow), ...(flow === 'create' ? [flowRule()] : []), todoRule(todoFile(agent.dir), todoSourceOf(agent, cfg))].join('\n\n');
  const access = robotAccess(agent.id);
  return {
    ...(access && { env: robotEnv(process.env, access.port, access.token) }),
    command: cfg.agentCommand, instructions: [audio, writingRule(), rule].filter(Boolean).join('\n\n'),
    plugins: fs.existsSync(plugin) ? [plugin] : [], dirs: [vibeOutDir(agent.id), projectArtifactsDir(agent.dir)],
  };
}

// Modèle, effort ou mode d'un agent (son menu, la barre d'état de VibeCoder) :
// enregistré ; le processus vivant suit aussitôt le mode et le modèle (F-57),
// l'effort à son prochain lancement.
export function setAgentSetting(id: string, key: 'model' | 'effort' | 'mode', value: string) {
  updateAgent(id, { [key]: value });
  if (key === 'mode') agents.setMode(id, value);
  if (key === 'model') agents.setModel(id, value);
}

// `message` part à l'agent ; la réponse arrivera par sa pastille.
export function sendToAgent(agent: AgentConfig, message: OutgoingMessage, cfg: Config): { ok: true } | { ok: false; error: string } {
  if (isBusy(agent.id)) return { ok: false, error: `${agent.name} travaille encore : message non envoyé.` };
  if (!agents.isAvailable(cfg.agentCommand)) return { ok: false, error: CLAUDE_MISSING };
  agents.send(agent, message, {
    ...launchOptions(agent, cfg),
    onChange: pushAgents,
    onSession: (sessionId) => updateAgent(agent.id, { sessionId }),
    onProgress: conversationProgress,
    // Le mode Vibe en cours : la CLI de VibeCoder passe sans demande (la liste d'un skill ne vaut que pour son tour) ; sinon, comme avant.
    autoAllow: (tool, input) => vibeOn(agent.id) && vibeCliCall(tool, input, vibePluginDir()),
    // La demande s'affiche dans le panneau de l'agent : déjà ouvert sur lui,
    // dans son fil ; rien d'ouvert, le panneau s'ouvre sur lui, sans prendre le
    // focus. Sinon (on lit autre chose), le repère du robot attend qu'on clique.
    onPermission: () => {
      if (inConversation(agent.id)) { refreshConversation(); return; }
      if (!conversationShown()) openConversation(agent.id, { focus: false });
    },
  }).catch((err) => console.error(`agent ${agent.name} : ${err && err.message}`));
  return { ok: true };
}

// Montrer cet agent dans le panneau (son id, vérifié dans la config : un message de page n'est jamais cru).
export function showAgent(id: unknown) {
  const agent = agentList(loadConfig()).find((a) => a.id === id);
  if (agent) openConversation(agent.id);
}

// Lancé par l'appli, Claude Code ne pose pas sa question « Faire confiance à ce
// dossier ? » : on la pose ici, une fois, quand un dossier devient favori. Les
// réglages d'un projet (.claude/) peuvent lancer des commandes (hooks, MCP).
// `pr` : le worktree d'une PR (F-110) — la question est toujours posée : ses
// réglages sont ceux de la PR, écrits par son auteur, et changent à chaque push.
export async function trustFolder(dir: string, pr?: number) {
  if (!pr && !needsTrust(loadConfig(), dir)) return true;
  const { response } = await dialog.showMessageBox({
    type: 'warning', buttons: ['Annuler', 'Faire confiance et ajouter'], defaultId: 0, cancelId: 0,
    title: pr ? `PR #${pr} dans un worktree` : 'Nouveau dossier pour un agent',
    message: 'Faire confiance à ce dossier ?',
    detail: `${dir}\n\nClaude Code y sera lancé avec les réglages du projet (dossier .claude : hooks, serveurs MCP, `
      + 'autorisations), qui peuvent exécuter des commandes sur cette machine. '
      + (pr ? `Ce sont ceux de la PR #${pr}, tels que son auteur les a écrits : ils se chargeront. Relisez son dossier .claude avant d'accepter.`
        : 'N\'ajoutez que des dossiers dont vous connaissez le contenu.'),
  });
  return response === 1;
}

export function newAgent(dir: string) {
  const cfg = loadConfig();
  const list = agentList(cfg);
  const here = real(dir) ?? dir;
  let agent = list.find((a) => (real(a.dir) ?? a.dir) === here); // un seul agent par dossier (résolu)
  if (!agent) {
    agent = { id: newId(), dir, name: path.basename(dir) || dir, model: '', effort: '', mode: 'default', sessionId: null };
    saveConfig({ agents: [...list, agent] });
  }
  ensureFolderColors(); // nouveau dossier : il reçoit sa couleur et devient favori
  // Sélectionné ; panneau montré, il y affiche sa conversation (le robot
  // sélectionné et le robot affiché vont ensemble).
  if (conversationShown()) { openConversation(agent.id); return; }
  selectAgent(agent.id);
  pushAgents();
}
