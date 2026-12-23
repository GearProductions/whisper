/** artifacts — les artefacts du projet de l'agent (<userData>/vibecoder-artifacts/<clé>/,
 *  partagé par le dépôt, ses worktrees et leurs agents) : projectArtifactsPath /
 *  projectArtifactsDir (le dossier du projet d'un dossier, d'après projectKey lu
 *  sur le disque : sans le créer / créé), listArtifacts (le relevé de ce
 *  dossier : les fichiers, et les dossiers même vides, ni lien ni dossier caché,
 *  sans ceux des panneaux et du journal ; au plus LIST_MAX fichiers), artifactFile (un
 *  artefact du dernier relevé de l'agent affiché, sans lien, dans le dossier de
 *  son projet : I-37), resolveArtifact (pour serveFiles, le schéma
 *  vibe-artifact : une page ou un media seulement), copyArtifact (la sélection
 *  dans un dossier choisi ; un fichier du même nom remplacé seulement après
 *  Remplacer), addArtifacts (les fichiers déposés, copiés sans rien écraser ni
 *  suivre de lien).
 *  Ses réponses (la forme de DirectResult) sont en anglais ; ses boîtes de
 *  dialogue dans la langue de VibeCoder (vibeLang).
 *  Ne connaît pas : la page (ses canaux), les libellés de l'écran.
 *  Utilisé par : controllers (survey, ops, artifact-ops, follow, panels, agents), app/lifecycle. */
import fs from 'node:fs';
import path from 'node:path';
import { app, dialog } from 'electron';
import type { VibeArtifact, VibeArtifactDir } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { vibeLang } from 'core/config';
import { ARTIFACTS_ROOT, JOURNAL_DIR, PANELS_DIR, addedLine, artifactDirs, artifactItem, artifactList, artifactOf, artifactType, droppedPaths, folderOf, noLinkPath, projectFolder, projectKey, safePath } from 'core/vibecoder';
import type { ArtifactsReport } from 'core/vibecoder';
import type { DirectResult } from 'technicals/direct';
import { copyInto } from 'technicals/file-tree';
import { FRAME_CSP, type Served } from 'technicals/file-scheme';
import { loadConfig } from 'app/settings';
import { viewAgent } from './agents';
import { readFile } from './processes';
import { lastView } from './survey';

const LIST_MAX = 1000;   // les premiers fichiers trouvés seulement
const lstat = (p: string) => fs.lstatSync(p, { throwIfNoEntry: false });

const LABELS = {
  fr: { title: 'Copier dans le projet', exists: (n: string) => `« ${n} » existe déjà dans ce dossier. Le remplacer ?`, cancel: 'Annuler', replace: 'Remplacer',
    unknown: 'Refusé : artefact inconnu.', unknownFolder: 'Refusé : dossier inconnu.', cancelled: 'Annulé : rien de copié.', failed: (n: string, why: string) => `Échec : ${n} : ${why}`,
    copied: (to: string) => `Copié dans ${to}.`, kept: (n: string) => `${n} laissé tel quel.`, notFile: (n: string) => `Refusé : ${n} n'est pas un simple fichier.`, replaced: (n: string) => `${n} remplacé.` },
  en: { title: 'Copy to project', exists: (n: string) => `"${n}" already exists in this folder. Replace it?`, cancel: 'Cancel', replace: 'Replace',
    unknown: 'Refused: unknown artifact.', unknownFolder: 'Refused: unknown folder.', cancelled: 'Cancelled: nothing copied.', failed: (n: string, why: string) => `Failed: ${n}: ${why}`,
    copied: (to: string) => `Copied to ${to}.`, kept: (n: string) => `Not replaced: ${n} left as is.`, notFile: (n: string) => `Refused: ${n} is not a regular file.`, replaced: (n: string) => `Replaced ${n}.` },
};

// Le dossier d'artefacts du projet de ce dossier, sans le créer : <userData>/vibecoder-artifacts/<clé>.
export function projectArtifactsPath(dir: string): string {
  return path.join(app.getPath('userData'), ARTIFACTS_ROOT, projectFolder(projectKey(dir, readFile, fs.realpathSync.native)));
}

// Le même, créé au besoin : Claude Code le reçoit en dossier de travail. Un échec ne bloque pas l'agent (I-29).
export function projectArtifactsDir(dir: string): string {
  const folder = projectArtifactsPath(dir);
  try { fs.mkdirSync(folder, { recursive: true }); } catch { /* l'agent part sans */ }
  return folder;
}

// Les fichiers et les dossiers de `root` et de ses sous-dossiers, relatifs à root ; ni lien (ni fichier ni
// dossier pour son Dirent) ni dossier caché (un fichier caché, oui) ni panneau ni journal ; root un dossier, pas un lien ; au plus
// LIST_MAX fichiers (les dossiers ne comptent pas).
function listFiles(root: string): { files: string[]; dirs: string[] } {
  const files: string[] = [];
  const dirs: string[] = [];
  const walk = (r: string) => {
    try {
      for (const e of fs.readdirSync(path.join(root, r), { withFileTypes: true })) {
        const rel = path.posix.join(r, e.name);
        if (e.isFile()) { if (files.length < LIST_MAX) files.push(rel); }
        // la limite atteinte : plus de descente (ses dossiers seulement, pas tout un arbre relu à chaque relevé)
        else if (e.isDirectory() && !e.name.startsWith('.') && rel !== PANELS_DIR && rel !== JOURNAL_DIR) { dirs.push(rel); if (files.length < LIST_MAX) walk(rel); }
      }
    } catch { /* illisible : sans lui */ }
  };
  if (lstat(root)?.isDirectory()) walk('');
  return { files, dirs };
}

// Les artefacts de `root`, le dossier du projet (leur nom, taille, date ; pas leur texte), `max` : la limite du texte ;
// et ses dossiers, même vides.
export function listArtifacts(agentId: string, root: string, max: number): { artifacts: VibeArtifact[]; dirs: VibeArtifactDir[] } {
  const found = listFiles(root);
  const files = found.files.flatMap((name) => {
    const st = lstat(path.join(root, name));
    return st ? [{ name, size: st.size, time: Math.floor(st.mtimeMs) }] : [];
  });
  return { artifacts: artifactList(agentId, files, max), dirs: artifactDirs(found.dirs) };
}

// Le fichier de l'artefact `a` (artifactOf du dernier relevé) de l'agent affiché en VibeCoder, dans le dossier de son projet ;
// null pour un autre agent, aucun artefact, un lien (la racine ou le fichier), ou un chemin qui sort du dossier.
export function artifactFile(agentId: string, a: VibeArtifact | null): string | null {
  const agent = viewAgent();
  if (!a || agent?.id !== agentId) return null;
  const root = projectArtifactsPath(agent.dir);
  try { if (!fs.lstatSync(root).isDirectory() || !fs.lstatSync(path.join(root, a.name)).isFile()) return null; } catch { return null; }
  return safePath(root, a.name, fs.realpathSync.native);
}

// vibe-artifact://<agent>/a<i> → l'artefact, une page (en bac à sable) ou un media ; sinon null (404).
export function resolveArtifact(url: URL): Served | null {
  const id = /^\/(a\d+)$/.exec(url.pathname)?.[1];
  const a = id ? artifactOf(lastView(url.hostname), id) : null;
  if (!a || (a.kind !== 'page' && a.kind !== 'media')) return null;
  const file = artifactFile(url.hostname, a);
  return file ? { file, type: artifactType(a.name), ...(a.kind === 'page' ? { csp: FRAME_CSP } : {}) } : null;
}

// Le chemin d'un élément du relevé (a<i> ou d<i>) sous le dossier du projet de l'agent affiché, du bon genre
// (fichier ou dossier) et sans lien sur son chemin ; null sinon.
function itemFile(agent: AgentConfig, id: unknown): string | null {
  const item = artifactItem(lastView(agent.id), id);
  if (!item || viewAgent()?.id !== agent.id) return null;
  const file = noLinkPath(projectArtifactsPath(agent.dir), item.name, lstat);
  const st = file && lstat(file);
  return st && (item.folder ? st.isDirectory() : st.isFile()) ? file : null;
}

// Copier dans le projet (au clic) : la sélection (ids du dernier relevé) dans le dossier choisi, sous son nom de
// base ; un fichier du même nom remplacé seulement après Remplacer (et s'il n'est qu'un fichier, pas un lien) ;
// un dossier numéroté s'il existe déjà, jamais mêlé ni remplacé.
export async function copyArtifact(agent: AgentConfig, ids: string[]): Promise<DirectResult> {
  const done = (ok: boolean, line: string): DirectResult => ({ ok, line, detail: '' });
  const files = ids.map((id) => itemFile(agent, id)).filter((f) => f !== null);
  const l = LABELS[vibeLang(loadConfig())];
  if (!files.length || files.length !== ids.length) return done(false, l.unknown);
  const pick = await dialog.showOpenDialog({ title: l.title, defaultPath: agent.dir, properties: ['openDirectory', 'createDirectory'] });
  const chosen = pick.canceled ? undefined : pick.filePaths[0];
  if (!chosen) return done(true, l.cancelled);
  const lines: string[] = [];
  let ok = true;
  for (const file of files) {
    const base = path.basename(file);
    const dest = path.join(chosen, base);
    if (lstat(file)?.isDirectory()) {
      const r = await copyInto(file, chosen);
      if (r.failed.length) ok = false;
      lines.push(r.failed.length ? l.failed(base, r.failed[0].error) : l.copied(path.join(chosen, base)));
      continue;
    }
    try {
      await fs.promises.copyFile(file, dest, fs.constants.COPYFILE_EXCL);
      lines.push(l.copied(dest));
      continue;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    const { response } = await dialog.showMessageBox({
      type: 'question', buttons: [l.cancel, l.replace], defaultId: 0, cancelId: 0, title: l.title, message: l.exists(base),
    });
    if (response !== 1) lines.push(l.kept(base));
    else if (!lstat(dest)?.isFile()) { ok = false; lines.push(l.notFile(dest)); }
    else { await fs.promises.copyFile(file, dest); lines.push(l.replaced(dest)); }
  }
  return done(ok, lines.join(' '));
}

// Ajouter : copie les chemins déposés (droppedPaths) un à un par copyInto, dans le dossier visé du dernier relevé
// (absent : la racine) ; un dossier visé inconnu, disparu ou devenu un lien : rien n'est copié.
export async function addArtifacts(agent: AgentConfig, files: unknown, folder?: unknown): Promise<DirectResult> {
  const target = folderOf(lastView(agent.id), folder);
  const { paths, noPath } = droppedPaths(files);
  const to = target === null || !paths.length ? null : noLinkPath(projectArtifactsDir(agent.dir), target, lstat);
  if (to === null && paths.length) return { ok: false, line: LABELS[vibeLang(loadConfig())].unknownFolder, detail: '' };
  const report: ArtifactsReport = { copied: [], links: [], hidden: [], failed: [], noPath };
  for (const p of paths) await copyInto(p, to!, report);
  return { ok: !report.failed.length && report.copied.length > 0, line: addedLine(report, vibeLang(loadConfig())), detail: '' };
}
