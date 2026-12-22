/** survey — le relevé de VibeCoder : ce que l'écran montre du projet de
 *  l'agent affiché (VibeView), relu sur le disque et par git : sa branche, sa
 *  note et ce qui y a changé, ses branches, ses opérations, ses processus, ses
 *  artefacts, ses panneaux et leur disposition. Aucun réseau. Relevé à la
 *  demande et toutes les SURVEY_MS tant que la fenêtre est visible ; un relevé à
 *  la fois ; envoyé s'il diffère de celui que la page montre, donc toujours
 *  quand l'agent affiché change, et sans attendre.
 *  lastView : le dernier relevé d'un agent — la page ne désigne rien que par ses
 *  ids, jamais par un chemin (I-37). Et les gestes simples de la page : Vu,
 *  modèle, effort, mode, interrompre, la disposition, ouvrir un élément dans
 *  l'éditeur, une commande du projet.
 *  Ne connaît pas : git (technicals/git), la page (seulement ses canaux).
 *  Utilisé par : app (ipc, lifecycle, windows), controllers. */
import fs from 'node:fs';
import path from 'node:path';
import { dialog, shell } from 'electron';
import { EFFORTS, MODELS, MODES, type AgentConfig } from 'core/agents';
import { agentList, vibeLang, type Config } from 'core/config';
import { beforeOf, locateNote, nextRef, safePath, type NoteRef } from 'core/vibecoder';
import type { VibeNote, VibeView } from 'shared/bridge';
import { agentParent } from 'core/family';
import { findEditor } from 'technicals/editor';
import { gitReader, gitRun, type GitFacts } from 'technicals/git';
import { devState, reloadPages, restartApp } from 'app/dev';
import { loadConfig } from 'app/settings';
import { state } from 'app/state';
import { conversationShown } from 'app/windows';
import { agents, interruptAgent, isBusy, setAgentSetting, viewAgent } from './agents';
import { artifactFile, listArtifacts, projectArtifactsPath } from './artifacts';
import { opsOf } from './ops';
import { layoutOf, layoutPath, listPanels, panelDir, saveLayout } from './panels';
import { processAction, processView, readFile } from './processes';

const SURVEY_MS = 4000;    // fenêtre visible : au plus cet écart entre deux relevés
const THROTTLE_MS = 2000;  // un relevé qui ne presse pas (un pas de l'agent) attend au moins cela après le précédent

const NOT_GIT = { fr: 'Ce dossier n’est pas un dépôt git, ou git ne répond pas.', en: 'This folder is not a git repository, or git does not answer.' };

const views = new Map<string, VibeView>();
const refs = new Map<string, NoteRef | null>();   // la note d'avant, par agent (le surlignage)
export const lastView = (agentId: string): VibeView | null => views.get(agentId) ?? null;

// La note de la branche, son texte et ce qu'il était avant que l'agent n'y travaille.
function noteOf(agent: AgentConfig, facts: GitFacts, ignored: string[]): VibeNote | null {
  const rel = locateNote(facts.changed, ignored, facts.branch);
  const file = rel && safePath(agent.dir, rel, fs.realpathSync.native);
  const text = file ? readFile(file) : null;
  const note = rel && text !== null ? { path: rel, text } : null;
  const ref = nextRef(refs.get(agent.id) ?? null, note, isBusy(agent.id));
  refs.set(agent.id, ref);
  if (!note) return null;
  const git = facts.added.includes(note.path) ? 'new' as const : facts.dirty.includes(note.path) ? 'modified' as const : null;
  return { ...note, before: beforeOf(ref, note), ...(git ? { git } : {}) };
}

// Le relevé d'un agent, affiché ou non.
export async function survey(agent: AgentConfig, cfg: Config): Promise<VibeView> {
  const git = gitReader(gitRun(agent.dir));
  const facts = await git.facts();
  const [ignored, branches, sync] = facts
    ? await Promise.all([git.ignored('docs/tickets'), git.branches(), git.sync(facts.base)]) : [null, null, null];
  const lang = vibeLang(cfg);
  const root = projectArtifactsPath(agent.dir);
  const { artifacts, dirs } = listArtifacts(agent.id, root, cfg.artifactTextMax);
  return {
    agentId: agent.id, lang, agent: { model: agent.model, effort: agent.effort, mode: agent.mode },
    repo: facts && { branch: facts.branch, base: facts.base, changed: facts.dirty.length },
    error: facts ? null : NOT_GIT[lang],
    child: !!agentParent(agent),
    note: facts && noteOf(agent, facts, ignored ?? []),
    branches, sync, ops: opsOf(agent.id), ...processView(agent, cfg),
    artifacts, artifactsDir: root, artifactDirs: dirs,
    panels: listPanels(agent), ...layoutOf(agent),
    dev: devState(), time: Date.now(),
  };
}

const same = (a: VibeView | null, b: VibeView) => !!a && JSON.stringify({ ...a, time: 0 }) === JSON.stringify({ ...b, time: 0 });

let running: Promise<void> | null = null;
let again = false;
let forced = false;      // le prochain envoi part même inchangé (page rechargée)
let sent: VibeView | null = null;   // ce que la page montre
let last = 0;
let later: ReturnType<typeof setTimeout> | null = null;

async function pass() {
  const cfg = loadConfig();
  const agent = viewAgent(cfg);
  const force = forced;
  forced = false;
  last = Date.now();
  if (later) { clearTimeout(later); later = null; }   // ce relevé fait ce que le retardé aurait fait
  let view: VibeView | null = null;
  if (agent) {
    view = await survey(agent, cfg);
    views.set(agent.id, view);
    if (!force && same(sent, view)) return;
  }
  // Un autre agent a pu être choisi pendant le relevé : le sien suit.
  if (!state.panel || state.panel.isDestroyed() || viewAgent()?.id !== agent?.id) return;
  sent = view;
  state.panel.webContents.send('conv:vibe', view);
}

// Relève l'agent affiché ; `now` : sans attendre, et envoyé même inchangé ; un autre agent que celui de la page : sans
// attendre. Résout quand ce relevé est parti.
export function refreshVibe({ now = false }: { now?: boolean } = {}): Promise<void> {
  if (now) forced = true;
  const hurry = now || viewAgent()?.id !== sent?.agentId;
  if (running) { again ||= hurry; return running; }
  const wait = hurry ? 0 : last + THROTTLE_MS - Date.now();
  if (wait > 0) {
    later ??= setTimeout(() => { later = null; void refreshVibe(); }, wait);
    return Promise.resolve();
  }
  running = pass().catch((err) => console.error(`VibeCoder : relevé (${err instanceof Error ? err.message : err})`))
    .then(() => { running = null; if (again) { again = false; return refreshVibe({ now: true }); } });
  return running;
}

// Au lancement : tant que la fenêtre est visible, le relevé suit le disque (un commit, un éditeur, un agent…).
export function startSurvey() {
  setInterval(() => { if (conversationShown() && !state.panel!.isMinimized()) void refreshVibe(); }, SURVEY_MS).unref();
}

/* ---- Ce que demande la page ------------------------------------------------ */

const listed = (options: [string, string][], v: unknown): v is string => options.some(([o]) => o === v);

export async function setVibe(patch: unknown) {
  const cfg = loadConfig();
  const agent = viewAgent(cfg);
  if (!agent || !patch || typeof patch !== 'object') return;
  const p = patch as Record<string, unknown>;
  const note = lastView(agent.id)?.note;
  if (p.seen === true && note) refs.set(agent.id, { path: note.path, text: note.text });   // celle qu'il avait sous les yeux
  if (listed(MODELS, p.model)) setAgentSetting(agent.id, 'model', p.model);
  if (listed(EFFORTS, p.effort)) setAgentSetting(agent.id, 'effort', p.effort);
  if (listed(MODES, p.mode)) setAgentSetting(agent.id, 'mode', p.mode);
  if (p.interrupt === true) interruptAgent(agent.id);
  if ('layout' in p) saveLayout(agent, p.layout);
  if (p.reloadUi === true) reloadPages();
  if (p.restartApp === true && await confirmRestart(cfg)) restartApp();
  void refreshVibe({ now: true });
}

// Redémarrer coupe les tours en cours : des agents au travail, la question d'abord.
async function confirmRestart(cfg: Config): Promise<boolean> {
  const busy = agentList(cfg).filter((a) => isBusy(a.id));
  if (!busy.length || !agents.active()) return true;
  const fr = vibeLang(cfg) === 'fr';
  const names = busy.map((a) => a.name).join(', ');
  const { response } = await dialog.showMessageBox({
    type: 'question', buttons: fr ? ['Annuler', 'Redémarrer'] : ['Cancel', 'Restart'], defaultId: 0, cancelId: 0,
    message: fr ? `Redémarrer interrompt ${names}. Continuer ?` : `Restarting interrupts ${names}. Continue?`,
  });
  return response === 1;
}

// Un élément du relevé, par son id : 'n' (la note, à une ligne), 'a<i>' (un artefact), 'dir:a<i>' (son dossier),
// 'panel:<nom>' (sa page), 'layout' (la disposition) — dans l'éditeur, sinon montré dans le gestionnaire de fichiers.
export function openVibeItem(id: unknown, line: unknown) {
  const cfg = loadConfig();
  const agent = viewAgent(cfg);
  const view = agent && lastView(agent.id);
  if (!agent || !view || typeof id !== 'string') return;
  const artifact = (a: string) => artifactFile(agent.id, view.artifacts.find((x) => x.id === a) ?? null);
  if (id.startsWith('dir:')) {
    const file = artifact(id.slice(4));
    if (file) shell.showItemInFolder(file);
    return;
  }
  const panel = id.startsWith('panel:') ? panelDir(agent, id.slice(6)) : null;
  const file = id === 'n' ? view.note && safePath(agent.dir, view.note.path, fs.realpathSync.native)
    : id === 'layout' ? layoutPath(agent) : panel ? path.join(panel.dir, 'index.html') : artifact(id);
  if (!file || !fs.existsSync(file)) return;
  const editor = findEditor(cfg.editorCommand);
  if (editor) editor.openFile(file, Number.isInteger(line) ? line as number : undefined);
  else shell.showItemInFolder(file);
}

export async function vibeProcess(op: unknown, index: unknown) {
  const cfg = loadConfig();
  const agent = viewAgent(cfg);
  if (!agent) return;
  await processAction(agent, cfg, op, index, lastView(agent.id)?.processes ?? []);
  void refreshVibe({ now: true });
}
