/** metrics — le relevé de ce que coûte Claude Code, tous projets : les
 *  transcriptions de ~/.claude/projects lues au lancement, puis quand on le
 *  demande (metricsText), seules celles qui ont changé étant relues. Gardé dans
 *  <données de l'appli>/metrics/metrics.json : des nombres et des noms, aucun
 *  message (core/metrics). Claude Code efface les vieilles transcriptions au
 *  bout d'un mois environ : ce fichier les garde, un fichier illisible est donc
 *  mis de côté, jamais écrasé.
 *  Ne connaît pas : ce qu'en montre le panneau. Utilisé par : controllers/panels
 *  (la source app:metrics), app/lifecycle. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { app } from 'electron';
import { metricsReader, type FileMetrics } from 'core/metrics';

const VERSION = 1;
const FRESH_MS = 20_000;
type Store = { version: number; made: number; files: Record<string, FileMetrics & { size: number; time: number; session: string; agent: string | null }> };

const root = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const storeFile = () => path.join(app.getPath('userData'), 'metrics', 'metrics.json');

let store: Store | null = null;
let scanning: Promise<void> | null = null;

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

// Une à une, au fil du disque : la fenêtre reste vive pendant le premier relevé.
async function scan() {
  store ??= load();
  let entries: fs.Dirent[];
  try { entries = await fs.promises.readdir(root(), { recursive: true, withFileTypes: true }); } catch { return; }
  let changed = false;
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
    const file = path.join(e.parentPath, e.name);
    const key = path.relative(root(), file);
    try {
      const { size, mtimeMs } = await fs.promises.stat(file);
      const kept = store.files[key];
      if (kept?.size === size && kept.time === mtimeMs) continue;
      const { session, agent } = whose(file);
      const reader = metricsReader(agent);
      for await (const line of readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity })) reader.line(line);
      store.files[key] = { size, time: mtimeMs, session, agent, ...reader.done() };
      changed = true;
    } catch { /* partie entre-temps : l'enregistrement d'avant reste */ }
  }
  store.made = Date.now();
  if (changed) save(store);
}

// Relever, une fois à la fois ; un échec (disque plein…) ne casse rien : le relevé en mémoire sert.
export const scanMetrics = () => (scanning ??= scan().catch((err) => console.error(`métriques : ${err.message}`)).finally(() => { scanning = null; }));

// Le relevé en JSON : { file, made, files } ; `file` : où il est, pour l'agent qui voudrait le calculer autrement.
export async function metricsText(): Promise<string> {
  if (!store || Date.now() - store.made > FRESH_MS) await scanMetrics();
  return JSON.stringify({ file: storeFile(), made: store?.made ?? 0, files: Object.values(store?.files ?? {}).filter((f) => f.rows.length) });
}
