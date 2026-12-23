/** agents — les agents Claude Code côté appli : un par dossier, et la liste du
 *  sélecteur (core/switcher : par dépôt, avec la branche et l'attente). L'agent
 *  sélectionné est celui du panneau, retrouvé au lancement ; la dictée va dans
 *  son champ. Un autre agent (ou l'affiché, fenêtre sans le focus) qui passe en
 *  attente : une notification du système, le bip de la page, et le compteur sur
 *  l'icône ; ce qui attendait déjà au lancement n'en fait pas.
 *  Chaque lancement de Claude Code reçoit (launchOptions) la consigne de
 *  l'utilisateur, la règle d'écriture, ce qu'est VibeCoder (appRule), la langue
 *  des réponses (agentLang, par le réglage de Claude Code), le plugin
 *  de l'appli, le dossier d'artefacts du projet, les outils de l'appli
 *  (controllers/tools) et le garde-fou (core/vibecoder/guard).
 *  Retirer un agent oublie son processus et ses commandes ; ses enfants gardent
 *  leur parent ; les artefacts, au projet, ne bougent pas.
 *  Ne connaît pas : le contenu du panneau (controllers/conversation).
 *  Utilisé par : app (windows, menus, ipc, lifecycle), controllers. */
import fs from 'node:fs';
import path from 'node:path';
import { app, dialog, Notification } from 'electron';
import type { AgentEvent, AgentView, AsideResult } from 'shared/bridge';
import {
  createAgentRuntime, createSessions, EDIT_TOOLS, writingRule, type AgentConfig, type Guard, type OutgoingMessage, type TurnHooks, type Sdk,
} from 'core/agents';
import { agentLang, agentList, folderColors, needsTrust, vibeLang, type Config } from 'core/config';
import { branchOf } from 'core/family';
import { agentEvents, switcherAgents, waitingCount, waitPhrases, type Wait } from 'core/switcher';
import { appRule, askProtected, guardCommand, isProtected } from 'core/vibecoder';
import { say } from 'helpers';
import { launcher, loadSdk } from 'technicals/claude';
import { gitReader, gitRun } from 'technicals/git';
import { createJournal } from 'technicals/journal';
import { agentInstructions, journalFile, loadConfig, pluginDir, saveConfig, updateAgent } from 'app/settings';
import { state } from 'app/state';
import { conversationNotice, conversationShown, inConversation, openConversation } from 'app/windows';
import { projectArtifactsDir } from './artifacts';
import { conversationProgress, refreshConversation } from './conversation';
import { readFile, stopAgentProcesses } from './processes';
import { agentTools } from './tools';

const sdk = loadSdk as unknown as () => Promise<Sdk>;
export const agents = createAgentRuntime({ loadSdk: sdk, launcher, journal: createJournal(() => journalFile()) });
export const sessions = createSessions({ loadSdk: sdk, realpath: fs.realpathSync });

export const claudeMissing = () => say({
  fr: 'Claude Code introuvable : installez-le, ou réglez la commande de lancement (⚙ Réglages → Agents → Commande de lancement).',
  en: 'Claude Code not found: install it, or set the launch command (⚙ Settings → Agents → Launch command).',
});

export const isBusy = (id: string) => ['working', 'asking'].includes(agents.state(id).status);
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

// Ce que l'agent demande : sa première question, son plan, sinon l'autorisation d'un outil.
function asks(id: string, cfg: Config): Wait | null {
  const p = agents.pendingPermission(id);
  if (!p) return null;
  const asked = p.tool === 'AskUserQuestion' ? (p.input as { questions?: { question?: unknown }[] } | null)?.questions?.[0]?.question : null;
  const phrases = waitPhrases(vibeLang(cfg));
  if (p.tool === 'AskUserQuestion') return { kind: 'question', text: typeof asked === 'string' ? asked : phrases.question };
  return p.tool === 'ExitPlanMode' ? { kind: 'question', text: phrases.plan } : { kind: 'permission', text: phrases.permission(p.tool) };
}

// La liste au dernier envoi : les événements sont ses différences ; null, au lancement : aucun événement.
let previous: AgentView[] | null = null;

// Une notification par passage en attente ; un clic montre l'agent.
function notify(events: AgentEvent[], list: AgentView[]) {
  if (!Notification.isSupported()) return;
  for (const { agentId, detail } of events) {
    const n = new Notification({ title: list.find((a) => a.id === agentId)?.name ?? '', body: detail ?? '' });
    n.on('click', () => showAgent(agentId));
    n.show();
  }
}

// L'état des agents : la liste du panneau, les notifications, le compteur.
export function pushAgents() {
  const cfg = loadConfig();
  const shown = state.convView?.agentId ?? null;
  for (const a of agentList(cfg)) {
    if (agents.state(a.id).unread && inConversation(a.id)) agents.markRead(a.id); // déjà sous les yeux
  }
  const list = switcherAgents(cfg, {
    state: agents.state, branch: (dir) => branchOf(dir, readFile), asks: (id) => asks(id, cfg),
  }, vibeLang(cfg));
  const win = state.panel && !state.panel.isDestroyed() ? state.panel : null;
  const events = previous ? agentEvents(previous, list, shown, !!win?.isFocused()) : [];
  previous = list;
  app.setBadgeCount(waitingCount(list));
  if (win) {
    win.webContents.send('agents:state', { agents: list, shown, lang: vibeLang(cfg), ...(events.length ? { beep: true as const } : {}) });
    notify(events, list);
  }
  void refreshConversation(); // le panneau suit (réponse arrivée, agent au travail…)
}

// Retirer cet agent (son menu) : son processus et ses commandes partent, la sélection aussi. Son dossier reste proposé
// par « Nouvel agent… », avec sa couleur.
export function removeAgent(id: string): void {
  if (!agentList(loadConfig()).some((a) => a.id === id)) return;
  agents.forget(id);
  stopAgentProcesses(id);
  const cfg = loadConfig();
  saveConfig({
    agents: agentList(cfg).filter((a) => a.id !== id),
    agentSelected: cfg.agentSelected === id ? null : cfg.agentSelected,
    agentFolders: ensureFolderColors(),
  });
  pushAgents(); // son panneau, s'il est ouvert, se ferme (cf. refreshConversation)
}

// Interrompre le tour de l'agent (son menu, ⏹ Arrêter).
export function interruptAgent(id: string) {
  agents.interrupt(id);
  pushAgents();
}

// Avant chaque outil, quel que soit le mode : les commandes qui ne se défont pas, et un test protégé que la branche n'a
// pas créé — dans n'importe quelle copie du dépôt, d'où la lecture par git depuis le dossier du fichier.
const guard: Guard = async (tool, raw) => {
  const input = (raw ?? {}) as Record<string, unknown>;
  if (tool === 'Bash') return guardCommand(String(input.command ?? ''));
  const file = EDIT_TOOLS.has(tool) ? input.file_path ?? input.notebook_path : null;
  if (typeof file !== 'string' || !isProtected(file) || !fs.existsSync(file)) return null;
  const git = gitReader(gitRun(path.dirname(file)));
  return await git.exists(await git.base(), `./${path.basename(file)}`) ? askProtected(file) : null;
};

// Ce que reçoit Claude Code pour cet agent, à chaque tour comme à la sonde. Le plugin, seulement s'il est là
// (ensurePlugin a pu échouer).
export function launchOptions(agent: AgentConfig, cfg: Config) {
  const artifacts = projectArtifactsDir(agent.dir);
  return {
    command: cfg.agentCommand,
    instructions: [agentInstructions(), writingRule(), appRule(artifacts)].filter(Boolean).join('\n\n'),
    plugins: fs.existsSync(pluginDir()) ? [pluginDir()] : [], dirs: [artifacts],
    language: agentLang(cfg) === 'fr' ? 'french' : 'english',
    tools: (loaded: Sdk) => agentTools(loaded, agent.id), guard,
  };
}

// Modèle, effort ou mode d'un agent (son menu, la barre d'état) :
// enregistré ; le processus vivant suit aussitôt le mode et le modèle,
// l'effort à son prochain lancement.
const beforePlan = new Map<string, string>();   // le mode d'avant le mode plan : celui qu'un plan approuvé rend
export function setAgentSetting(id: string, key: 'model' | 'effort' | 'mode', value: string) {
  const old = agentList(loadConfig()).find((a) => a.id === id)?.mode ?? 'default';
  if (key === 'mode' && value === 'plan' && old !== 'plan') beforePlan.set(id, old);
  updateAgent(id, { [key]: value });
  if (key === 'mode') agents.setMode(id, value);
  if (key === 'model') agents.setModel(id, value);
}
// Son plan approuvé : l'agent reprend le mode qu'il avait avant.
export const leavePlan = (id: string) => setAgentSetting(id, 'mode', beforePlan.get(id) ?? 'default');

const LOST = {
  fr: 'L\'ancienne conversation n\'existe plus : Claude Code efface celles qui n\'ont pas servi depuis un mois. Votre message en ouvre une neuve.',
  en: 'The old conversation no longer exists: Claude Code deletes those not used for a month. Your message starts a new one.',
};

// Ce qu'un agent reçoit et ce dont il prévient, pour un message comme pour une question à part.
function turnHooks(agent: AgentConfig, cfg: Config): TurnHooks {
  return {
    ...launchOptions(agent, cfg),
    onChange: pushAgents,
    onSession: (sessionId) => updateAgent(agent.id, { sessionId }),
    onProgress: conversationProgress,
    // La demande s'affiche dans le panneau de l'agent : déjà ouvert sur lui,
    // dans son fil ; rien d'ouvert, le panneau s'ouvre sur lui, sans prendre le
    // focus. Sinon (on lit autre chose), le repère de l'agent attend qu'on clique.
    onPermission: () => {
      if (inConversation(agent.id)) { void refreshConversation(); return; }
      if (!conversationShown()) openConversation(agent.id, { focus: false });
    },
  };
}

// `message` part à l'agent ; la réponse arrivera par sa pastille. Au travail, il le lit à sa prochaine étape.
export function sendToAgent(agent: AgentConfig, message: OutgoingMessage, cfg: Config): { ok: true } | { ok: false; error: string } {
  if (agents.add(agent.id, message)) return { ok: true };
  if (!agents.isAvailable(cfg.agentCommand)) return { ok: false, error: claudeMissing() };
  const hooks = turnHooks(agent, cfg);
  // La conversation reprise n'existe plus : le même message en ouvre une neuve.
  const send = async (a: AgentConfig): Promise<void> => {
    await agents.send(a, message, hooks);
    if (!a.sessionId || !agents.lastReply(a.id)?.lost) return;
    await agents.close(a.id);
    updateAgent(a.id, { sessionId: null });
    conversationNotice(say(LOST), 'status');
    return send({ ...a, sessionId: null });
  };
  send(agent).catch((err) => {
    // Un autre message est parti pendant que celui-ci attendait Claude Code : il suit.
    if (err?.message === 'busy' && agents.add(agent.id, message)) return;
    console.error(`agent ${agent.name} : ${err && err.message}`);
  });
  return { ok: true };
}

// Une question à part (/btw) : l'agent y répond sans s'interrompre ni la garder dans sa conversation.
export async function askAgentAside(agent: AgentConfig, question: string, cfg: Config): Promise<AsideResult> {
  if (!agents.isAvailable(cfg.agentCommand)) return { ok: false, error: claudeMissing() };
  const answer = await agents.aside(agent, question, turnHooks(agent, cfg)).catch(() => null);
  return answer ? { ok: true, answer } : { ok: false, error: say({ fr: 'Claude Code n\'a pas répondu à cette question.', en: 'Claude Code did not answer this question.' }) };
}

// Montrer cet agent dans le panneau (son id, vérifié dans la config : un message de page n'est jamais cru).
export function showAgent(id: unknown) {
  const agent = agentList(loadConfig()).find((a) => a.id === id);
  if (agent) openConversation(agent.id);
}

// Lancé par l'appli, Claude Code ne pose pas sa question « Faire confiance à ce
// dossier ? » : on la pose ici, une fois, quand un dossier devient favori. Les
// réglages d'un projet (.claude/) peuvent lancer des commandes (hooks, MCP).
export async function trustFolder(dir: string) {
  if (!needsTrust(loadConfig(), dir)) return true;
  const { response } = await dialog.showMessageBox({
    type: 'warning', defaultId: 0, cancelId: 0,
    buttons: say({ fr: ['Annuler', 'Faire confiance et ajouter'], en: ['Cancel', 'Trust and add'] }),
    title: say({ fr: 'Nouveau dossier pour un agent', en: 'New folder for an agent' }),
    message: say({ fr: 'Faire confiance à ce dossier ?', en: 'Trust this folder?' }),
    detail: `${dir}\n\n${say({
      fr: 'Claude Code y sera lancé avec les réglages du projet (dossier .claude : hooks, serveurs MCP, autorisations), qui peuvent exécuter des commandes sur cette machine. '
        + 'N\'ajoutez que des dossiers dont vous connaissez le contenu.',
      en: 'Claude Code will run there with the project\'s settings (.claude folder: hooks, MCP servers, permissions), which can run commands on this machine. '
        + 'Only add folders whose content you know.',
    })}`,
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
  // Sélectionné ; panneau montré, il y affiche sa conversation (l'agent
  // sélectionné et l'agent affiché vont ensemble).
  if (conversationShown()) { openConversation(agent.id); return; }
  selectAgent(agent.id);
  pushAgents();
}
