/** panels — les panneaux du projet de l'agent et la disposition de la fenêtre,
 *  dans <artefacts du projet>/panels/ : listPanels (ceux livrés avec l'appli,
 *  puis ceux du projet ; un même nom remplace le livré), resolvePanel (la page
 *  servie par le schéma vibe-panel, l'API en tête et sans réseau), readPanel
 *  (une source que son panel.json déclare, ou son propre state.json ; toute
 *  autre est refusée ; `{branch}` : la branche de l'agent), savePanel (son state.json, tout ce qu'un panneau peut
 *  écrire), panelError (l'erreur de son code, gardée jusqu'à la version suivante
 *  de sa page), layoutOf (panels/layout.json : la dernière bonne disposition et
 *  ce qui ne va pas dans le fichier du moment), saveLayout.
 *  Aucun lien suivi (noLinkPath) ; un panneau ne connaît que des noms.
 *  Ne connaît pas : la page (ses canaux), ce que font les panneaux.
 *  Utilisé par : app (ipc, lifecycle), controllers (survey, tools). */
import fs from 'node:fs';
import path from 'node:path';
import type { PanelText, SendResult, VibeLang, VibePanel } from 'shared/bridge';
import { DEFAULT_LAYOUT, PANEL_NAME, parseLayout, type Layout } from 'shared/layout';
import type { AgentConfig } from 'core/agents';
import { vibeLang } from 'core/config';
import { branchOf } from 'core/family';
import {
  branchPath, JOURNAL_SOURCE, METRICS_SOURCE, noLinkPath, PANEL_CSP, PANEL_SCHEME, panelPage, PANELS_DIR, parsePanel, STATE_FILE, STATE_MAX,
} from 'core/vibecoder';
import type { Served } from 'technicals/file-scheme';
import { resourcePath } from 'technicals/paths';
import { loadConfig, page } from 'app/settings';
import { viewAgent } from './agents';
import { projectArtifactsDir, projectArtifactsPath } from './artifacts';
import { branchJournal } from './journal';
import { freshMetrics, metricsText } from './metrics';
import { readFile } from './processes';

const PAGE = 'index.html';
const lstat = (p: string) => fs.lstatSync(p, { throwIfNoEntry: false });
const shippedRoot = () => resourcePath('vibecoder/plugin/panels');   // dans le plugin : l'agent peut partir de leur page
const ownRoot = (agent: AgentConfig) => noLinkPath(projectArtifactsPath(agent.dir), PANELS_DIR, lstat);

// Le dossier du panneau `name` : celui du projet, sinon celui livré ; null sans page.
export function panelDir(agent: AgentConfig, name: string): { dir: string; shipped: boolean } | null {
  if (!PANEL_NAME.test(name)) return null;
  const own = ownRoot(agent);
  if (own && noLinkPath(own, `${name}/${PAGE}`, lstat)) return { dir: path.join(own, name), shipped: false };
  const dir = path.join(shippedRoot(), name);
  return lstat(path.join(dir, PAGE))?.isFile() ? { dir, shipped: true } : null;
}

const defOf = (dir: string, name: string, lang?: VibeLang) => parsePanel(readFile(path.join(dir, 'panel.json')), name, lang);

// La dernière erreur du code d'un panneau, et la version de sa page (sa date) qui l'a faite.
const errors = new Map<string, { time: number; message: string }>();

export function listPanels(agent: AgentConfig, lang: VibeLang): VibePanel[] {
  const names = (root: string | null) => { try { return root ? fs.readdirSync(root) : []; } catch { return []; } };
  return [...new Set([...names(shippedRoot()), ...names(ownRoot(agent))])].sort().flatMap((name) => {
    const at = panelDir(agent, name);
    if (!at) return [];
    const time = Math.floor(lstat(path.join(at.dir, PAGE))?.mtimeMs ?? 0);
    const def = defOf(at.dir, name, lang);
    const failed = errors.get(`${agent.id}/${name}`);
    const error = def.error ?? (failed?.time === time ? failed.message : undefined);
    return [{
      name, title: def.title, url: `${PANEL_SCHEME}://${name}.${agent.id}/${PAGE}?t=${time}&lang=${lang}`,
      ...(at.shipped ? { shipped: true as const } : {}), ...(error ? { error } : {}),
    }];
  });
}

// La police de l'appli, donnée aux panneaux en data: (ils n'ont pas de réseau) ; '' si elle manque.
let font: string | null = null;
function panelFont(): string {
  if (font !== null) return font;
  try {
    const name = fs.readdirSync(page('assets')).find((f) => /^inter-.*\.woff2$/.test(f));
    font = name ? `data:font/woff2;base64,${fs.readFileSync(path.join(page('assets'), name), 'base64')}` : '';
  } catch { font = ''; }
  return font;
}

// vibe-panel://<nom>.<agent>/index.html, pour l'agent affiché seulement ; sinon null (404). Un hôte par panneau :
// Chromium donne à chacun son processus, une boucle sans fin n'en fige qu'un.
export function resolvePanel(url: URL): Served | null {
  const agent = viewAgent();
  const [, name, id] = /^([a-z0-9-]+)\.([^.]+)$/.exec(url.hostname) ?? [];
  const at = agent && agent.id === id && url.pathname === `/${PAGE}` ? panelDir(agent, name) : null;
  const html = at && readFile(path.join(at.dir, PAGE));
  return html === null ? null : { body: panelPage(html, panelFont(), vibeLang(loadConfig())), type: 'text/html; charset=utf-8', csp: PANEL_CSP };
}

const no = (error: string) => ({ ok: false as const, error });

export async function readPanel(panel: unknown, source: unknown): Promise<PanelText> {
  const agent = viewAgent();
  const at = agent && typeof panel === 'string' ? panelDir(agent, panel) : null;
  if (!agent || !at || typeof source !== 'string') return no('unknown panel');
  if (source !== STATE_FILE && !defOf(at.dir, panel as string).reads.includes(source)) return no(`"${source}" is not in the "reads" of panel.json`);
  if (source === METRICS_SOURCE) return { ok: true, text: await metricsText() };
  if (source === JOURNAL_SOURCE) { await freshMetrics(); return { ok: true, text: branchJournal(agent)?.text ?? '' }; }
  const rel = source === STATE_FILE ? `${PANELS_DIR}/${panel}/${STATE_FILE}` : branchPath(source, branchOf(agent.dir, readFile));
  const file = rel && noLinkPath(projectArtifactsPath(agent.dir), rel, lstat);
  const text = file && readFile(file);
  return text === null ? no(`"${source}" is missing, too big or not a file`) : { ok: true, text };
}

export function savePanel(panel: unknown, text: unknown): SendResult {
  const agent = viewAgent();
  if (!agent || typeof panel !== 'string' || !panelDir(agent, panel)) return no('unknown panel');
  if (typeof text !== 'string' || Buffer.byteLength(text) > STATE_MAX) return no(`state: a text of ${STATE_MAX} bytes at most`);
  try { write(agent, `${panel}/${STATE_FILE}`, text); } catch (err) { return no(err instanceof Error ? err.message : String(err)); }
  return { ok: true };
}

export function panelError(panel: unknown, message: unknown) {
  const agent = viewAgent();
  const at = agent && typeof panel === 'string' ? panelDir(agent, panel) : null;
  if (!agent || !at || typeof message !== 'string') return;
  errors.set(`${agent.id}/${panel}`, { time: Math.floor(lstat(path.join(at.dir, PAGE))?.mtimeMs ?? 0), message: message.slice(0, 500) });
}

// Écrit `rel` sous le dossier des panneaux du projet, créé au besoin, jamais à travers un lien ; remplacé d'un coup.
function write(agent: AgentConfig, rel: string, text: string) {
  const root = projectArtifactsDir(agent.dir);
  const file = path.join(root, PANELS_DIR, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!noLinkPath(root, path.posix.dirname(`${PANELS_DIR}/${rel}`), lstat)) throw new Error('the panel folder is a link');
  fs.rmSync(`${file}.tmp`, { force: true });   // un lien posé là, compris
  fs.writeFileSync(`${file}.tmp`, text, { flag: 'wx' });
  fs.renameSync(`${file}.tmp`, file);
}

/* ---- La disposition ------------------------------------------------------- */

const LAYOUT = 'layout.json';
const good = new Map<string, Layout>();   // la dernière bonne, par projet
export const layoutPath = (agent: AgentConfig) => path.join(projectArtifactsPath(agent.dir), PANELS_DIR, LAYOUT);

export function layoutOf(agent: AgentConfig): { layout: Layout; layoutError: string | null } {
  const file = layoutPath(agent);
  const text = readFile(file);
  if (text === null) { good.delete(file); return { layout: DEFAULT_LAYOUT, layoutError: null }; }
  const kept = (error: string) => ({ layout: good.get(file) ?? DEFAULT_LAYOUT, layoutError: error });
  let json: unknown;
  try { json = JSON.parse(text); } catch (err) { return kept(`${LAYOUT}: ${(err as Error).message}`); }
  const r = parseLayout(json);
  if (!r.ok) return kept(r.error);
  good.set(file, r.layout);
  return { layout: r.layout, layoutError: null };
}

// null : la disposition d'origine (le fichier part) ; une disposition fautive : rien.
export function saveLayout(agent: AgentConfig, layout: unknown) {
  if (layout === null) { fs.rmSync(layoutPath(agent), { force: true }); return; }
  const r = parseLayout(layout);
  if (r.ok) write(agent, LAYOUT, `${JSON.stringify(r.layout, null, 2)}\n`);
}
