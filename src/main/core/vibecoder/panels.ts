/** panels — les panneaux d'un projet : une page web (<nom>/index.html) que
 *  l'appli montre dans un cadre sans réseau, avec panel.json ({ title, reads,
 *  titles : { en } })
 *  et state.json, tout ce qu'elle peut écrire. Ici : lire panel.json et dire ce
 *  qui ne va pas (parsePanel, en anglais, pour l'agent), les sources qu'il peut
 *  lire (un chemin sous le dossier d'artefacts, `app:metrics`, `app:journal` ; `{branch}` y
 *  vaut la branche affichée : branchPath), la page
 *  servie avec l'API `window.vibe` avant son code (panelPage), sa politique de
 *  sécurité (PANEL_CSP : aucun réseau).
 *  L'API, vue du panneau : read(source) → le texte ; watch(source, rappel) → à
 *  chaque changement ; save(objet) → state.json ; propose(texte) → dans le champ
 *  de la conversation, l'utilisateur envoie ; open(nom) → un artefact ; le thème
 *  dans data-theme et les variables --vc-* ; lang, la langue de l'écran.
 *  Ne connaît pas : le disque, Electron, la fenêtre (elle répond aux messages).
 *  Utilisé par : app/controllers/panels. */
import type { VibeLang } from 'shared/bridge';

export const PANEL_SCHEME = 'vibe-panel';
export const PANELS_DIR = 'panels';
export const METRICS_SOURCE = 'app:metrics';
export const JOURNAL_SOURCE = 'app:journal';   // celui de la branche affichée
export const JOURNAL_DIR = 'journal';           // où il est gardé, sous le dossier d'artefacts
export const STATE_FILE = 'state.json';
export const STATE_MAX = 1024 * 1024;

export const PANEL_CSP = "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
  + "img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'";

const TITLE_MAX = 60;
const READS_MAX = 20;
export type PanelDef = { title: string; reads: string[] };

// Un chemin relatif sous le dossier d'artefacts, ou ce que l'appli relève.
const okSource = (s: unknown): s is string => s === METRICS_SOURCE || s === JOURNAL_SOURCE || (typeof s === 'string' && s !== '' && s.length <= 300
  && !/^[/\\]|^[A-Za-z]:|[\\\x00-\x1f]/.test(s) && !s.split('/').some((part) => part === '..' || part === ''));

// `{branch}` dans une source : la branche en un nom de fichier (feat/x → feat-x), pour ce qui est propre à un ticket ;
// null quand il n'y a pas de branche.
export const branchPath = (source: string, branch: string | null): string | null => {
  if (!source.includes('{branch}')) return source;
  const name = (branch ?? '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^\.+/, '');
  return name ? source.replaceAll('{branch}', name) : null;
};

// panel.json lu (null : absent) ; `titles.<langue>` passe avant `title` ; `name` : le titre par défaut ; error : ce qui ne va pas, le reste gardé.
export function parsePanel(text: string | null, name: string, lang: VibeLang = 'fr'): PanelDef & { error?: string } {
  const def: PanelDef = { title: name, reads: [] };
  if (text === null) return def;
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (err) { return { ...def, error: `panel.json: ${(err as Error).message}` }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...def, error: 'panel.json: expected { "title": "…", "reads": ["…"] }' };
  const { title: own, titles, reads } = raw as { title?: unknown; titles?: Record<string, unknown> | null; reads?: unknown };
  const title = titles?.[lang] ?? own;
  if (typeof title === 'string' && title.trim()) def.title = title.trim().slice(0, TITLE_MAX);
  if (reads === undefined) return def;
  if (!Array.isArray(reads) || reads.length > READS_MAX) return { ...def, error: `panel.json: "reads" must be a list of ${READS_MAX} sources at most` };
  const bad = reads.find((r) => !okSource(r));
  def.reads = reads.filter(okSource);
  return bad === undefined ? def
    : { ...def, error: `panel.json: "reads" has ${JSON.stringify(bad)} (a path inside the artifacts folder, "${METRICS_SOURCE}" or "${JOURNAL_SOURCE}")` };
}

// L'API, exécutée avant le code du panneau : tout passe par des messages à la fenêtre, qui garde le dernier mot.
const API = (lang: VibeLang) => `(() => {
  const waiting = new Map(); let last = 0;
  const post = (m) => parent.postMessage({ vibe: 1, ...m }, '*');
  const ask = (m) => new Promise((ok, no) => { waiting.set(++last, [ok, no]); post({ ...m, id: last }); });
  addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== parent || !m || m.vibe !== 1) return;
    if (m.type === 'ping') return post({ type: 'pong' });
    if (m.type === 'theme') {
      const root = document.documentElement;
      root.dataset.theme = m.theme; root.style.colorScheme = m.theme;
      for (const [k, v] of Object.entries(m.vars || {})) root.style.setProperty(k, v);
      return;
    }
    const w = waiting.get(m.id); waiting.delete(m.id);
    if (w) m.ok ? w[0](m.text) : w[1](new Error(m.error));
  });
  addEventListener('error', (e) => post({ type: 'error', message: e.message + ' (' + e.lineno + ':' + e.colno + ')' }));
  addEventListener('unhandledrejection', (e) => post({ type: 'error', message: String((e.reason && e.reason.message) || e.reason) }));
  addEventListener('DOMContentLoaded', () => post({ type: 'ready' }));
  const read = (source) => ask({ type: 'read', source });
  window.vibe = {
    lang: '${lang}',
    read,
    watch(source, change) {
      let seen;
      const look = () => document.hidden ? undefined : read(source).then((t) => { if (t !== seen) change(seen = t); }, (err) => { if (seen !== null) { seen = null; change(null, err); } });
      look(); const timer = setInterval(look, 3000); return () => clearInterval(timer);
    },
    save: (state) => ask({ type: 'save', text: typeof state === 'string' ? state : JSON.stringify(state, null, 2) }),
    propose: (text) => post({ type: 'propose', text: String(text) }),
    open: (name) => post({ type: 'open', name: String(name) }),
  };
})();`;

// L'allure de l'appli, avant les styles du panneau, qui gagnent : il n'écrit que ce qui lui est propre.
const BASE = "body{margin:0;padding:14px 16px;font:14px/1.55 'Inter',system-ui,sans-serif;color:var(--vc-text);background:var(--vc-bg)}"
  + '::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent}'
  + '::-webkit-scrollbar-thumb{background:var(--vc-edge);border-radius:4px}';

// La page du panneau, l'API en tête (avant tout autre script) ; font : Inter en data: (la police de l'appli), '' sans elle.
export function panelPage(html: string, font = '', lang: VibeLang = 'fr'): string {
  const face = font && `@font-face{font-family:'Inter';src:url('${font}') format('woff2');font-weight:100 900}`;
  const script = `<style>${face}${BASE}</style><script>${API(lang)}</script>`;
  const head = /<head[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + script + html.slice(head.index + head[0].length);
  const top = /^\s*<!doctype[^>]*>\s*(<html[^>]*>)?/i.exec(html)?.[0] ?? '<!doctype html>';
  return html.startsWith(top) ? top + script + html.slice(top.length) : top + script + html;
}
