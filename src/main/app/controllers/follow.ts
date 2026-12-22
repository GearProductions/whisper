/** follow — le fichier ouvert dans l'éditeur de la page, un à la fois, de
 *  l'agent affiché : la note ('n') ou un artefact en texte ('a<i>') du dernier
 *  relevé. followCode le suit : lu jusqu'à la limite des artefacts en texte
 *  (artifactTextMax), surveillé par fs.watch de son dossier filtré sur son nom
 *  (une écriture par renommage compte), poussé par conv:vibeCode à l'ouverture
 *  et à chaque changement ; un id qui ne désigne rien : null poussé, rien lu.
 *  saveCode l'enregistre au geste de l'utilisateur : seulement le fichier suivi,
 *  s'il est encore dans le relevé, existe déjà et a été lu en entier ; la note,
 *  jamais pendant un tour de l'agent.
 *  Ne connaît pas : la page (seulement ses canaux).
 *  Utilisé par : app/ipc. */
import fs from 'node:fs';
import path from 'node:path';
import type { SendResult, VibeCode } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { vibeLang } from 'core/config';
import { artifactOf, safePath } from 'core/vibecoder';
import { loadConfig } from 'app/settings';
import { state } from 'app/state';
import { isBusy, viewAgent } from './agents';
import { artifactFile } from './artifacts';
import { lastView, refreshVibe } from './survey';

const ERRORS = {
  fr: { file: 'Ce fichier n’est plus affiché.', text: 'Texte invalide ou trop gros.', write: 'Enregistrement impossible.', busy: 'L’agent travaille : enregistrez la note à la fin de son tour.' },
  en: { file: 'This file is no longer shown.', text: 'Invalid or too large text.', write: 'Could not save.', busy: 'The agent is working: save the note once its turn ends.' },
};

// Le fichier suivi : l'agent, l'id, son chemin absolu, lu en entier ou non, son veilleur.
type Followed = { agentId: string; id: string; file: string; whole: boolean; watcher: fs.FSWatcher | null };
let followed: Followed | null = null;

const push = (code: VibeCode | null) => {
  if (state.panel && !state.panel.isDestroyed()) state.panel.webContents.send('conv:vibeCode', code);
};

// Le chemin du fichier de cet id dans le dernier relevé ; null pour tout autre id.
function fileOf(agent: AgentConfig, id: string): string | null {
  const view = lastView(agent.id);
  if (id === 'n') return view?.note ? safePath(agent.dir, view.note.path, fs.realpathSync.native) : null;
  const a = artifactOf(view, id);
  return a?.kind === 'markdown' || a?.kind === 'text' ? artifactFile(agent.id, a) : null;
}

// Le début d'un fichier ordinaire (pas un lien), au plus `max` octets, jamais le fichier entier au-delà.
function readHead(file: string, max: number) {
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return null;
    const buf = Buffer.alloc(Math.min(st.size, max));
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    return { text: buf.toString('utf8', 0, n), time: st.mtimeMs, truncated: st.size > max };
  } catch { return null; } finally { if (fd !== null) fs.closeSync(fd); }
}

function pushFollowed(me: Followed) {
  const read = readHead(me.file, loadConfig().artifactTextMax);
  me.whole = !!read && !read.truncated;
  push({ id: me.id, text: read?.text ?? null, time: read?.time ?? 0, ...(read?.truncated && { truncated: true }) });
}

// Suit le fichier de cet id (null : ne plus suivre).
export function followCode(id: unknown): void {
  followed?.watcher?.close();
  followed = null;
  if (id === null) return;
  const agent = viewAgent();
  const file = agent && typeof id === 'string' ? fileOf(agent, id) : null;
  if (!agent || !file) { push(null); return; }
  const me: Followed = { agentId: agent.id, id: id as string, file, whole: false, watcher: null };
  followed = me;
  try {
    const name = path.basename(file);
    me.watcher = fs.watch(path.dirname(file), (_ev, changed) => {
      if (followed === me && (!changed || changed.toString() === name)) pushFollowed(me);
    });
    me.watcher.on('error', () => me.watcher?.close());
    me.watcher.unref();
  } catch { /* dossier non surveillable : lu une fois */ }
  pushFollowed(me);
}

// Enregistre `text` dans le fichier suivi, désigné par son id.
export function saveCode(id: unknown, text: unknown): SendResult {
  const cfg = loadConfig();
  const say = ERRORS[vibeLang(cfg)];
  const agent = viewAgent(cfg);
  if (!agent || !followed || followed.agentId !== agent.id || id !== followed.id || !followed.whole || fileOf(agent, followed.id) !== followed.file) {
    return { ok: false, error: say.file };
  }
  if (id === 'n' && isBusy(agent.id)) return { ok: false, error: say.busy };   // l'agent écrit peut-être la note
  if (typeof text !== 'string' || Buffer.byteLength(text) > cfg.artifactTextMax) return { ok: false, error: say.text };
  try {
    if (!fs.lstatSync(followed.file).isFile()) return { ok: false, error: say.write };
    fs.writeFileSync(followed.file, text);
  } catch { return { ok: false, error: say.write }; }
  void refreshVibe({ now: true });
  return { ok: true };
}
