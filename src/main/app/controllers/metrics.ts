/** metrics — le relevé de ce que coûte Claude Code, tous projets : les
 *  transcriptions de ~/.claude/projects lues au lancement, puis quand on le
 *  demande (freshMetrics), seules celles qui ont changé étant relues ; celle
 *  d'une conversation en cours, à partir d'où on s'était arrêté. Gardé dans
 *  <données de l'appli>/metrics/metrics.json : des nombres et des noms, aucun
 *  message (core/metrics). Claude Code efface les vieilles transcriptions au
 *  bout d'un mois environ : ce fichier les garde, un fichier illisible est donc
 *  mis de côté, jamais écrasé. La même lecture tient le journal des branches
 *  (controllers/journal).
 *  Ne connaît pas : ce qu'en montre le panneau. Utilisé par : controllers
 *  (panels : la source app:metrics ; tools), app/lifecycle. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { metricsReader, type FileMetrics } from 'core/metrics';
import { loadConfig } from 'app/settings';
import { journalOf, journalProjects } from './journal';

const VERSION = 1;
const FRESH_MS = 20_000;
const LIVE_MS = 3_600_000;   // une transcription écrite depuis moins longtemps : sa lecture reste ouverte
const CHUNK = 1024 * 1024;
// journal : sa lecture a aussi servi au journal (un relevé d'avant lui : à relire une fois).
type Store = { version: number; made: number; files: Record<string, FileMetrics & { size: number; time: number; session: string; agent: string | null; journal?: true }> };
type Reading = { at: number; metrics: ReturnType<typeof metricsReader>; log: ReturnType<typeof journalOf> };

const root = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const storeFile = () => path.join(app.getPath('userData'), 'metrics', 'metrics.json');

let store: Store | null = null;
let scanning: Promise<void> | null = null;
const readings = new Map<string, Reading>();   // les conversations en cours, et où on en est

function load(): Store {
  const empty = { version: VERSION, made: 0, files: {} };
  let text: string;
  try { text = fs.readFileSync(storeFile(), 'utf8'); } catch { return empty; }
  try {
    const kept = JSON.parse(text) as Store;
    if (kept.version === VERSION && kept.files) return kept;
  } catch { /* illisible */ }
  fs.renameSync(storeFile(), `${storeFile()}.${Date.now()}`);
  return empty;
}

function save(s: Store) {
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
  fs.writeFileSync(`${storeFile()}.tmp`, JSON.stringify(s));
  fs.renameSync(`${storeFile()}.tmp`, storeFile());
}

// <projet>/<session>.jsonl, ou <projet>/<session>/subagents/agent-….jsonl, dont le .meta.json dit quel sous-agent c'est.
function whose(file: string): { session: string; agent: string | null } {
  const parts = path.relative(root(), file).split(path.sep);
  if (!parts.includes('subagents')) return { session: path.basename(file, '.jsonl'), agent: null };
  let agent = 'sous-agent';
  try { agent = String(JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, '.meta.json'), 'utf8')).agentType || agent); } catch { /* sans méta */ }
  return { session: parts[1], agent };
}

// Les lignes entières de `file` depuis l'octet `from`, tant que `line` ne rend pas false ; rend où reprendre.
async function eachLine(file: string, from: number, line: (text: string) => boolean | void): Promise<number> {
  let at = from;
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of fs.createReadStream(file, { start: from, highWaterMark: CHUNK })) {
    rest = rest.length ? Buffer.concat([rest, chunk as Buffer]) : chunk as Buffer;
    const end = rest.lastIndexOf(0x0a) + 1;
    if (!end) continue;
    for (const text of rest.toString('utf8', 0, end).split('\n')) if (line(text) === false) return at;
    rest = rest.subarray(end);
    at += end;
  }
  return at;
}

// Une à une, au fil du disque : la fenêtre reste vive pendant le premier relevé.
async function scan() {
  store ??= load();
  let entries: fs.Dirent[];
  try { entries = await fs.promises.readdir(root(), { recursive: true, withFileTypes: true }); } catch { return; }
  const projects = journalProjects(loadConfig());
  let changed = false;
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
    const file = path.join(e.parentPath, e.name);
    const key = path.relative(root(), file);
    try {
      const { size, mtimeMs } = await fs.promises.stat(file);
      const kept = store.files[key];
      const same = kept?.size === size && kept.time === mtimeMs;
      if (same && kept.journal) continue;
      const { session, agent } = whose(file);
      const before = readings.get(key);
      const r = before && before.at <= size ? before
        : { at: 0, metrics: metricsReader(agent), log: journalOf(projects, agent ? e.name.slice(0, -'.jsonl'.length) : session, agent ?? '') };
      r.at = await eachLine(file, r.at, (text) => {
        r.log.line(text);
        if (same && r.log.ours === false) return false;   // déjà compté, et pas un projet de l'appli
        r.metrics.line(text);
      });
      r.log.save();
      store.files[key] = same ? { ...kept, journal: true } : { size, time: mtimeMs, session, agent, journal: true, ...r.metrics.done() };
      if (Date.now() - mtimeMs < LIVE_MS) readings.set(key, r); else readings.delete(key);
      changed = true;
    } catch { readings.delete(key); /* partie entre-temps : l'enregistrement d'avant reste */ }
  }
  store.made = Date.now();
  if (changed) save(store);
}

// Relever, une fois à la fois ; un échec (disque plein…) ne casse rien : le relevé en mémoire sert.
export const scanMetrics = () => (scanning ??= scan().catch((err) => console.error(`métriques : ${err.message}`)).finally(() => { scanning = null; }));

// Un relevé d'il y a quelques secondes au plus.
export async function freshMetrics() { if (!store || Date.now() - store.made > FRESH_MS) await scanMetrics(); }

// Le relevé en JSON : { file, made, files } ; `file` : où il est, pour l'agent qui voudrait le calculer autrement.
export async function metricsText(): Promise<string> {
  await freshMetrics();
  return JSON.stringify({ file: storeFile(), made: store?.made ?? 0, files: Object.values(store?.files ?? {}).filter((f) => f.rows.length) });
}
