/** agent-menus — les menus des agents, posés sur la fenêtre (state.panel) : le
 *  menu d'un agent (écrire, ouvrir sur GitHub, dans l'éditeur, un terminal dans
 *  son dossier, couleur — celle de son parent pour un enfant —, modèle, effort,
 *  mode, interrompre, nouvelle session, retirer ; à la racine d'un dépôt, ses
 *  worktrees sans agent, si git a répondu), « Nouvel agent… » (un dossier favori
 *  ou un autre, avec la question de confiance, I-23, puis le rattachement à sa
 *  famille), et le trombone du panneau (images ou fichiers) ; dans la langue de
 *  l'écran.
 *  Ne connaît pas : les pages, git (app/controllers/worktrees).
 *  Utilisé par : app/ipc. */
import path from 'node:path';
import { app, dialog, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import { EFFORTS, MODELS, MODES, type AgentConfig, type Choice } from 'core/agents';
import { AGENT_COLORS, agentColor, agentList, colorDot, favoriteFolders } from 'core/config';
import { agentParent } from 'core/family';
import { githubPage } from 'core/repo';
import { say } from 'helpers';
import { findEditor, findTerminal } from 'technicals/editor';
import { loadConfig, saveConfig, updateAgent } from 'app/settings';
import { state } from 'app/state';
import {
  agents, claudeMissing, ensureFolderColors, freeWorktrees, interruptAgent, isBusy, newAgent, openChild, pushAgents, readFile, real,
  removeAgent, setAgentSetting, syncFamilies, trustFolder, worktreeParent,
} from 'app/controllers';
import { conversationFocusInput, openConversation } from 'app/windows';

const fr = {
  github: 'Ouvrir sur GitHub', editor: 'Ouvrir dans l\'éditeur', terminal: 'Ouvrir un terminal ici', write: '✎ Écrire un message…',
  color: 'Couleur du dossier', model: 'Modèle', openHere: 'Ouvrir un agent ici', noWorktree: 'Aucun worktree sans agent',
  interrupt: 'Interrompre', fresh: 'Nouvelle session (effacer le contexte)', remove: 'Retirer cet agent',
  favorite: 'Nouvel agent dans un dossier favori', noFavorite: 'Aucun dossier favori disponible', other: 'Choisir un autre dossier…',
  workDir: 'Dossier de travail de l\'agent', forget: 'Oublier un dossier favori', attach: 'Joindre au message',
};
const en: typeof fr = {
  github: 'Open on GitHub', editor: 'Open in the editor', terminal: 'Open a terminal here', write: '✎ Write a message…',
  color: 'Folder colour', model: 'Model', openHere: 'Open an agent here', noWorktree: 'No worktree without an agent',
  interrupt: 'Interrupt', fresh: 'New session (clear the context)', remove: 'Remove this agent',
  favorite: 'New agent in a favourite folder', noFavorite: 'No favourite folder available', other: 'Choose another folder…',
  workDir: 'Working folder of the agent', forget: 'Forget a favourite folder', attach: 'Attach to the message',
};

// Un dossier, ~ pour le home.
const short = (d: string) => {
  const home = app.getPath('home');
  return d.startsWith(`${home}${path.sep}`) ? `~${d.slice(home.length)}` : d;
};
// Un nouvel agent, puis sa famille (il peut être le worktree d'un autre).
const addAgent = (dir: string) => { newAgent(dir); syncFamilies(); };

// Le menu d'un agent (le sélecteur) : ses réglages.
export async function openAgentMenu(id: unknown) {
  const agent = agentList(loadConfig()).find((a) => a.id === id);
  if (!agent || !state.panel) return;
  // Les worktrees sans agent, relus par git avant d'ouvrir le menu (null : pas de sous-menu).
  const worktrees = agentParent(agent) ? null : (await freeWorktrees(agent))?.free;
  if (!state.panel) return;
  const busy = isBusy(agent.id);
  const page = githubPage(agent.dir, readFile); // relu à chaque clic droit
  const cfg = loadConfig();
  const editor = findEditor(cfg.editorCommand);
  const terminal = findTerminal(cfg.terminalCommand);
  // Agent au travail : le tour en cours suit le nouveau mode, le nouveau modèle.
  const radio = (key: 'model' | 'effort' | 'mode', options: Choice[]) => options.map(([value, label]) => ({
    label: say(label), type: 'radio' as const, checked: ((agent as AgentConfig)[key] || options[0][0]) === value,
    click: () => setAgentSetting(agent.id, key, value),
  }));
  const w = say({ fr, en });
  Menu.buildFromTemplate([
    { label: agent.name, enabled: false },
    { label: agent.dir, enabled: false },
    // Le dépôt affiché est celui qui sera ouvert (I-32) ; grisé sans origine GitHub.
    { label: page ? `${w.github} — ${page.slice('https://github.com/'.length)}` : w.github,
      enabled: !!page, click: () => { if (page) shell.openExternal(page); } },
    { label: editor ? `${w.editor} (${editor.name})` : w.editor,
      enabled: !!editor, click: () => editor?.open(agent.dir) },
    { label: terminal ? `${w.terminal} (${terminal.name})` : w.terminal,
      enabled: !!terminal, click: () => terminal?.open(agent.dir) },
    { type: 'separator' },
    // Sans parler (micro indisponible, lieu calme) : le champ de son panneau.
    { label: w.write, click: () => { openConversation(agent.id); conversationFocusInput(); } },
    { type: 'separator' },
    // Un enfant a la couleur de son parent (présent ; orphelin : la sienne).
    ...(worktreeParent(agent) ? [] : [{ label: w.color, submenu: AGENT_COLORS.map(([value, label, dot]) => ({
      label: `${dot} ${say(label)}`, type: 'radio' as const, checked: agentColor(agent, loadConfig()) === value,
      click: () => {
        saveConfig({ agentFolders: ensureFolderColors().map((f) => (f.dir === agent.dir ? { ...f, color: value } : f)) });
        pushAgents();
      },
    })) }]),
    { label: w.model, submenu: radio('model', MODELS) },
    { label: 'Effort', submenu: radio('effort', EFFORTS) },
    { label: 'Mode', submenu: radio('mode', MODES) },
    ...(worktrees ? [{ label: 'Worktrees', submenu: worktrees.length
      ? worktrees.map((t) => ({ label: `${t.branch ?? path.basename(t.dir)} — ${short(t.dir)}`,
        submenu: [{ label: w.openHere, click: async () => { const child = await openChild(agent, t.dir); if (child) openConversation(child.id); } }] }))
      : [{ label: w.noWorktree, enabled: false }] }] : []),
    { type: 'separator' },
    { label: w.interrupt, enabled: busy, click: () => interruptAgent(agent.id) },
    { label: w.fresh, click: () => {
      agents.forget(agent.id);
      updateAgent(agent.id, { sessionId: null });
      pushAgents(); // le panneau des conversations, s'il est ouvert, se vide
    } },
    { type: 'separator' },
    { label: w.remove, click: () => removeAgent(agent.id) },
  ] as MenuItemConstructorOptions[]).popup({ window: state.panel });
}

// « Nouvel agent… » : un nouvel agent, dans un dossier favori (déjà choisi, sans
// agent pour l'instant) ou dans un dossier à choisir, qui devient favori.
export function openAddAgentMenu() {
  if (!state.panel) return;
  const cfg = loadConfig(), w = say({ fr, en });
  const available = agents.isAvailable(cfg.agentCommand);
  const inUse = new Set(agentList(cfg).map((a) => real(a.dir) ?? a.dir)); // dossiers résolus
  const free = ensureFolderColors().filter((f) => !inUse.has(real(f.dir) ?? f.dir));
  Menu.buildFromTemplate([
    { label: free.length ? w.favorite : w.noFavorite, enabled: false },
    ...free.map((f) => ({
      label: `${colorDot(f.color)} ${path.basename(f.dir)}  —  ${short(f.dir)}`, enabled: available, click: () => addAgent(f.dir),
    })),
    { type: 'separator' },
    { label: w.other, enabled: available,
      click: async () => {
        const res = await dialog.showOpenDialog({ title: w.workDir, properties: ['openDirectory'] });
        if (!res.canceled && res.filePaths[0] && await trustFolder(res.filePaths[0])) addAgent(res.filePaths[0]);
      } },
    ...(free.length ? [{
      label: w.forget,
      submenu: free.map((f) => ({
        label: `${colorDot(f.color)} ${short(f.dir)}`,
        click: () => saveConfig({ agentFolders: favoriteFolders(loadConfig()).filter((o) => o.dir !== f.dir) }),
      })),
    }] : []),
    ...(available ? [] : [{ type: 'separator' as const }, { label: claudeMissing(), enabled: false }]),
  ] as MenuItemConstructorOptions[]).popup({ window: state.panel });
}

// Trombone du champ : choisir des images ou fichiers. Le choix revient par
// conv:attached.
export async function openAttachMenu() {
  const conv = state.panel;
  if (!conv) return;
  const res = await dialog.showOpenDialog(conv, { title: say({ fr, en }).attach, properties: ['openFile', 'multiSelections'] });
  if (!res.canceled && state.panel) state.panel.webContents.send('conv:attached', { files: res.filePaths });
}
