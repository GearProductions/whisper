/** artifacts — les artefacts du projet d'un agent (le dossier du projet, ses anciens : vibecoder-out/<agent>/artifacts/) :
 *  le nom du dossier et du schéma qui les sert, le genre et le type MIME d'un
 *  fichier d'après son extension, la liste du relevé (ids a<i> dans l'ordre
 *  des noms, url, truncated ; sans la liste À faire, TODO_FILE à la racine, que seule sa vue montre :
 *  note 0.16.0-a-faire ; ni le fichier des issues lancées, ISSUES_FILE à la racine : note
 *  0.16.0-a-faire-issues-github), les dossiers du relevé (artifactDirs : ids d<i>
 *  dans l'ordre des noms), et l'artefact d'un id du dernier relevé (la page
 *  ne donne qu'un id, jamais un chemin : I-37 ; artifactItem : a<i> ou d<i>,
 *  folderOf : le dossier d'un d<i>, '' pour la racine, within : un nom est-il
 *  dans un dossier), les chemins d'un dépôt
 *  (droppedPaths : lus du File par le pont, revérifiés ici ; droppedFiles : ces
 *  chemins, plus les contenus reçus en base64 par le socket, nom sûr et bornes
 *  ADD_FILE_MAX / ADD_TOTAL_MAX vérifiés avant de décoder), la clé d'un
 *  dossier (folderKey : le même dossier, même parti ou derrière un lien), les
 *  deux libellés du dépôt et du déplacement en échec (addedLine, failedLine : fr et en), et
 *  l'emplacement par projet : la racine (ARTIFACTS_ROOT), la clé d'un projet
 *  (projectKey : le dossier git commun lu sur le disque), son dossier
 *  (projectFolder : 16 hexa du sha1), le propriétaire d'un ancien dossier
 *  (legacyOwner : la config, puis artifacts-left.json lu par leftEntries).
 *  Ne connaît pas : Electron, le disque (realpath, fichiers et texte passés), git.
 *  Utilisé par : app/controllers (artifacts, artifact-migration,
 *  vibecoder, module-code, artifact-ops). */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { commonDirOf } from 'core/family';
import { plainName } from 'helpers';
import type { VibeArtifact, VibeArtifactDir, VibeLang, VibeView } from 'shared/bridge';
import type { TreeReport } from 'technicals/file-tree';
import { TODO_FILE } from './todo';
import { ISSUES_FILE } from './todo-issues';

export const ARTIFACTS = 'artifacts';
export const ARTIFACTS_ROOT = 'vibecoder-artifacts';
export const ARTIFACT_SCHEME = 'vibe-artifact';

const PAGES = new Map([['html', 'text/html'], ['htm', 'text/html'], ['svg', 'image/svg+xml']]);
const MEDIA = new Map([
  ['png', 'image/png'], ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['gif', 'image/gif'],
  ['webp', 'image/webp'], ['avif', 'image/avif'], ['bmp', 'image/bmp'], ['ico', 'image/x-icon'],
  ['pdf', 'application/pdf'],
  ['mp3', 'audio/mpeg'], ['wav', 'audio/wav'], ['ogg', 'audio/ogg'], ['flac', 'audio/flac'], ['m4a', 'audio/mp4'],
  ['mp4', 'video/mp4'], ['webm', 'video/webm'], ['mov', 'video/quicktime'],
]);

const ext = (name: string) => path.posix.extname(name).slice(1).toLowerCase();

export function artifactKind(name: string): VibeArtifact['kind'] {
  const e = ext(name);
  if (e === 'md') return 'markdown';
  if (PAGES.has(e)) return 'page';
  if (MEDIA.has(e)) return 'media';
  return 'text';
}

// Le type MIME d'un page ou d'un media ; tout autre : application/octet-stream.
export function artifactType(name: string): string {
  const e = ext(name);
  return PAGES.get(e) ?? MEDIA.get(e) ?? 'application/octet-stream';
}

export function artifactList(
  agentId: string, files: { name: string; size: number; time: number }[], max: number,
): VibeArtifact[] {
  return files
    .filter((f) => f.name !== TODO_FILE && f.name !== ISSUES_FILE)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map((f, i) => {
      const id = `a${i}`;
      const kind = artifactKind(f.name);
      const text = kind === 'markdown' || kind === 'text';
      return {
        id, name: f.name, kind, size: f.size, time: f.time,
        url: text ? null : `${ARTIFACT_SCHEME}://${agentId}/${id}?t=${f.time}`,
        truncated: text && f.size > max,
      };
    });
}

// L'artefact de l'id dans le relevé ; un id inconnu (ou un chemin) : null.
export function artifactOf(view: VibeView | null, id: string): VibeArtifact | null {
  return view?.artifacts?.find((a) => a.id === id) ?? null;
}

// Les dossiers du relevé : triés par nom (comme les fichiers), ids d<i> dans cet ordre.
export function artifactDirs(names: string[]): VibeArtifactDir[] {
  return [...names].sort().map((name, i) => ({ id: `d${i}`, name }));
}

// L'élément du relevé d'un id : a<i> (fichier) ou d<i> (dossier) ; tout autre id, un chemin compris : null.
export function artifactItem(view: VibeView | null, id: unknown): { name: string; folder: boolean } | null {
  if (typeof id !== 'string') return null;
  const file = view?.artifacts?.find((a) => a.id === id);
  if (file) return { name: file.name, folder: false };
  const dir = view?.artifactDirs?.find((d) => d.id === id);
  return dir ? { name: dir.name, folder: true } : null;
}

// Le dossier visé : '' si l'id est absent (la racine), le nom du d<i> du relevé, null si l'id est inconnu.
export function folderOf(view: VibeView | null, id: unknown): string | null {
  if (id === undefined) return '';
  const item = artifactItem(view, id);
  return item?.folder ? item.name : null;
}

// Le nom est le dossier ou dessous ; '' (la racine) contient tout.
export function within(name: string, folder: string): boolean {
  return folder === '' || name === folder || name.startsWith(`${folder}/`);
}

// Les chemins reçus du pont : absolus, sans NUL ni segment `..`, ni racine ; le reste compté dans noPath.
// path.resolve retire le / de fin : un lien passé avec un / de fin ne serait pas suivi par lstat.
export function droppedPaths(list: unknown): { paths: string[]; noPath: number } {
  const paths: string[] = [];
  let noPath = 0;
  for (const p of Array.isArray(list) ? list : []) {
    const r = typeof p === 'string' && path.isAbsolute(p) && !p.includes('\0') && !p.split(/[\\/]/).includes('..') ? path.resolve(p) : '';
    if (path.basename(r)) paths.push(r);
    else noPath++;
  }
  return { paths, noPath };
}

// Les bornes d'un dépôt par contenu, en octets décodés : par fichier, par demande.
export const ADD_FILE_MAX = 10 * 2 ** 20;
export const ADD_TOTAL_MAX = 25 * 2 ** 20;

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/; // plat : un groupe répété ferait déborder la pile sur des Mio

// Les chemins comme droppedPaths ({ path } ou le chemin seul), les contenus { name, content en base64 } décodés ;
// un contenu refusé (nom pas sûr, base64 invalide, trop gros) est listé { path: son nom, error: la raison } (nom, base64, taille, demande).
// La taille décodée est tirée de la longueur avant de décoder : un refus ne décode rien.
export function droppedFiles(list: unknown): {
  paths: string[]; contents: { name: string; bytes: Buffer }[]; noPath: number; refused: { path: string; error: string }[];
} {
  const contents: { name: string; bytes: Buffer }[] = [];
  const refused: { path: string; error: string }[] = [];
  const rest: unknown[] = [];
  let total = 0;
  for (const item of Array.isArray(list) ? list : []) {
    const f = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
    if (!f || !('content' in f)) { rest.push(f ? f.path : item); continue; }
    const { content } = f;
    const name = plainName(f.name, false);
    const fail = (error: string) => refused.push({ path: String(f.name), error });
    if (name === null) { fail('nom'); continue; }
    if (typeof content !== 'string' || content.length % 4 !== 0) { fail('base64'); continue; }
    const size = (content.length / 4) * 3 - (content.endsWith('==') ? 2 : content.endsWith('=') ? 1 : 0);
    if (size > ADD_FILE_MAX) { fail('taille'); continue; }
    if (!BASE64.test(content)) { fail('base64'); continue; }
    if (total + size > ADD_TOTAL_MAX) { fail('demande'); continue; }
    total += size;
    contents.push({ name, bytes: Buffer.from(content, 'base64') });
  }
  return { ...droppedPaths(rest), contents, refused };
}

// Le dossier tel qu'on le compare une fois parti : le plus long début qui existe, résolu, plus la suite.
export function folderKey(dir: string, realpath: (p: string) => string): string {
  const rest: string[] = [];
  let head = path.resolve(dir);
  for (;;) {
    try { return path.join(realpath(head), ...rest); } catch { /* absent : un cran plus haut */ }
    const up = path.dirname(head);
    if (up === head) return path.join(head, ...rest);
    rest.unshift(path.basename(head));
    head = up;
  }
}

export type ArtifactsReport = TreeReport & { noPath: number };

const SHOWN = 3;
const names = (paths: string[]) =>
  paths.slice(0, SHOWN).map((p) => path.basename(p)).join(', ') + (paths.length > SHOWN ? ', …' : '');

// Ce qui s'est passé au dépôt : les ajoutés, puis ce qui a été passé ou a échoué, avec quelques noms.
export function addedLine(r: ArtifactsReport, lang: VibeLang): string {
  const fr = lang === 'fr';
  const n = r.copied.length;
  const out = [fr ? `${n} ajouté${n > 1 ? 's' : ''}.` : `${n} added.`];
  if (r.links.length)
    out.push(fr ? `Lien${r.links.length > 1 ? 's' : ''} non suivi${r.links.length > 1 ? 's' : ''} : ${names(r.links)}.`
      : `Link${r.links.length > 1 ? 's' : ''} not followed: ${names(r.links)}.`);
  if (r.hidden.length)
    out.push(fr ? `Dossier${r.hidden.length > 1 ? 's' : ''} caché${r.hidden.length > 1 ? 's' : ''} passé${r.hidden.length > 1 ? 's' : ''} : ${names(r.hidden)}.`
      : `Hidden folder${r.hidden.length > 1 ? 's' : ''} skipped: ${names(r.hidden)}.`);
  if (r.noPath)
    out.push(fr ? `${r.noPath} fichier${r.noPath > 1 ? 's' : ''} sans chemin sur le disque : déposez-${r.noPath > 1 ? 'les' : 'le'} depuis le gestionnaire de fichiers.`
      : `${r.noPath} file${r.noPath > 1 ? 's' : ''} without a path on disk: drop ${r.noPath > 1 ? 'them' : 'it'} from the file manager.`);
  if (r.failed.length)
    out.push(fr ? `${r.failed.length} échec${r.failed.length > 1 ? 's' : ''} : ${names(r.failed.map((f) => f.path))}. Première erreur : ${r.failed[0].error}`
      : `${r.failed.length} failed: ${names(r.failed.map((f) => f.path))}. First error: ${r.failed[0].error}`);
  return out.join(' ');
}

// Des artefacts n'ont pas pu partir : ils restent sur le disque.
export function failedLine(failed: number, lang: VibeLang): string {
  return lang === 'fr'
    ? `${failed} artefact${failed > 1 ? 's' : ''} resté${failed > 1 ? 's' : ''} sur le disque.`
    : `${failed} artifact${failed > 1 ? 's' : ''} left on disk.`;
}

// La clé d'un projet : le dossier git commun résolu (la valeur de git rev-parse
// --git-common-dir), lu sur le disque sans lancer git ; hors git, folderKey(dir).
// Le dossier est résolu avant de remonter : un sous-dossier atteint par un lien
// retrouve son .git. Un realpath qui lève (dossier parti) garde le chemin tel quel.
export function projectKey(dir: string, read: (file: string) => string | null, realpath: (p: string) => string): string {
  const real = (p: string) => { try { return realpath(p); } catch { return p; } };
  const common = commonDirOf(real(dir), read);
  return common ? real(common) : folderKey(dir, realpath);
}

// Le nom du dossier d'artefacts d'une clé : les 16 premiers hexa de son sha1.
export const projectFolder = (key: string): string => createHash('sha1').update(key).digest('hex').slice(0, 16);

// Le dossier de l'ancien artefact d'un agent : celui de la config, sinon celui
// d'artifacts-left.json ; null si l'id n'est connu de nulle part.
export function legacyOwner(id: string, agents: { id: string; dir: string }[], left: Record<string, string>): string | null {
  return agents.find((a) => a.id === id)?.dir ?? (Object.hasOwn(left, id) ? left[id] : null);
}

// artifacts-left.json lu : { id → dossier } ; absent, illisible, pas un objet : rien ; une valeur
// qui n'est pas une chaîne est écartée. Ne lève jamais.
export function leftEntries(text: string | null): Record<string, string> {
  let parsed: unknown = null;
  try { parsed = text === null ? null : JSON.parse(text); } catch { /* illisible : rien */ }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  return Object.fromEntries(Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string'));
}
