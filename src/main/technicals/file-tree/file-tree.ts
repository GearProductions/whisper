/** file-tree — copier ou déplacer un fichier ou un dossier dans un dossier
 *  racine, sur le disque : un lien jamais suivi, jamais d'écrasement (le
 *  nouveau prend le premier numéro libre), racine créée et refusée si elle est
 *  un lien ; une erreur va dans `failed` et n'arrête pas les suivants ; aucun
 *  appel synchrone, aucune limite de nombre ni de taille.
 *  Un dossier n'est jamais mêlé à un dossier du même nom : il prend le premier
 *  numéro libre, comme un fichier. `moveInto` : copie puis source effacée une
 *  fois arrivée ; `renameItem` : même dossier, nom pris → 'taken' sans numéro,
 *  sinon copie exclusive puis effacement ; un dossier dont un caché ou un lien
 *  est resté (la source reste) → 'left'. Jamais `rename` (il écrase). Changer la
 *  seule casse sur un disque insensible à la casse passe par un nom provisoire
 *  visible.
 *  Ne connaît pas : les artefacts, les agents, Electron.
 *  Utilisé par : app/controllers (artifacts, artifact-ops). */
import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { numberedName, say } from 'helpers';

export type TreeReport = {
  copied: string[];                          // chemins sous root
  links: string[];                           // lien ou fichier spécial, passés
  hidden: string[];                          // dossiers cachés, passés
  failed: { path: string; error: string }[];
};

const newReport = (): TreeReport => ({ copied: [], links: [], hidden: [], failed: [] });
const fail = (report: TreeReport, p: string, e: unknown) =>
  report.failed.push({ path: p, error: e instanceof Error ? e.message : String(e) });
const code = (e: unknown) => (e as NodeJS.ErrnoException).code;
const isHidden = (name: string) => name.startsWith('.');

// Crée la racine ; un lien (même cassé) ou un fichier la refuse : on n'écrit jamais dans sa cible.
async function ensureRoot(root: string) {
  const st = await fs.lstat(root).catch(e => { if (code(e) === 'ENOENT') return null; throw e; });
  if (!st) await fs.mkdir(root, { recursive: true });
  else if (!st.isDirectory()) throw new Error(say({ fr: `${root} n'est pas un dossier (lien ou fichier)`, en: `${root} is not a folder (a link or a file)` }));
}

// Un dossier qui contient la racine (créée avant) se copierait lui-même sans fin.
async function refuseIfContains(dir: string, root: string) {
  const [d, r] = await Promise.all([fs.realpath(dir), fs.realpath(root)]);
  if (r === d || r.startsWith(d + path.sep)) throw new Error(`${dir} contient ${root}`);
}

// Prend le premier numéro libre de `name` sous `dir` : `make` crée le chemin de façon exclusive (mkdir, copie EXCL : ni
// l'un ni l'autre ne suit un lien), un nom pris (même par un lien cassé) fait passer au numéro suivant. EEXIST, ou, sous
// Windows, une autre erreur : c'est le disque qui dit si le nom est pris.
async function claimFree(dir: string, name: string, make: (target: string) => Promise<unknown>) {
  for (let n = 1; ; n++) {
    const target = path.join(dir, numberedName(name, n));
    try { await make(target); return target; } catch (e) {
      if (code(e) !== 'EEXIST' && !await fs.lstat(target).catch(() => null)) throw e;
    }
  }
}
const newDir = (dir: string, name: string) => claimFree(dir, name, (target) => fs.mkdir(target));
const copyFree = (file: string, dir: string, name: string) =>
  claimFree(dir, name, (target) => fs.copyFile(file, target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE));

// Le contenu de `from` dans `to`, un à un ; `remove` : la source part une fois arrivée.
async function walk(from: string, to: string, report: TreeReport, remove: boolean) {
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const p = path.join(from, entry.name);
    try {
      if (entry.isDirectory()) {
        if (isHidden(entry.name)) { report.hidden.push(p); continue; }
        await walk(p, await newDir(to, entry.name), report, remove);
        // non vide (échec, lien, caché resté) : rmdir refuse, la source reste
        if (remove) await fs.rmdir(p).catch(() => {});
      } else if (entry.isFile()) {
        report.copied.push(await copyFree(p, to, entry.name));
        if (remove) await fs.unlink(p);
      } else report.links.push(p);
    } catch (e) { fail(report, p, e); }
  }
}

// Copie (ou, avec `remove`, déplace) `src` sous `root` ; la source n'est effacée qu'une fois arrivée.
async function place(src: string, root: string, report: TreeReport, remove: boolean) {
  const from = path.resolve(src);
  try {
    const st = await fs.lstat(from);
    if (!st.isFile() && !st.isDirectory()) { report.links.push(from); return report; }
    if (st.isDirectory() && isHidden(path.basename(from))) { report.hidden.push(from); return report; }
    await ensureRoot(root);
    if (st.isFile()) {
      report.copied.push(await copyFree(from, root, path.basename(from)));
      if (remove) await fs.unlink(from);
    } else {
      await refuseIfContains(from, root);
      await walk(from, await newDir(root, path.basename(from)), report, remove);
      // non vide (échec, lien, caché resté) : rmdir refuse, la source reste
      if (remove) await fs.rmdir(from).catch(() => {});
    }
  } catch (e) { fail(report, from, e); }
  return report;
}

// `report` : celui où s'ajoute le résultat (un seul pour plusieurs sources, sans les fusionner).
export const copyInto = (src: string, root: string, report: TreeReport = newReport()) =>
  place(src, root, report, false);

export const moveInto = (src: string, root: string, report: TreeReport = newReport()) =>
  place(src, root, report, true);

// `from` → `to` (même dossier), sans écraser : copie exclusive puis effacement (pas de rename).
async function renameOnce(from: string, to: string, isFile: boolean): Promise<'ok' | 'taken' | 'left'> {
  try {
    if (isFile) await fs.copyFile(from, to, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    else await fs.mkdir(to);
  } catch (e) {
    if (code(e) === 'EEXIST' || await fs.lstat(to).catch(() => null)) return 'taken';
    throw e;
  }
  if (isFile) await fs.unlink(from);
  else {
    const report = newReport();
    await walk(from, to, report, true);
    if (report.failed.length) throw new Error(report.failed[0].error);
    // liens et cachés restés : la source reste, et on le dit
    if (await fs.rmdir(from).then(() => false, () => true)) return 'left';
  }
  return 'ok';
}

// Renomme dans le même dossier, sans jamais écraser. Disque insensible à la casse (Windows, macOS) : changer
// la seule casse (Rapport.md → rapport.md) se heurte à soi-même ; si le dossier ne contient pas exactement le
// nom visé, c'est ce cas, et on passe par un nom provisoire visible (jamais `rename`, qui écrase).
export async function renameItem(src: string, name: string): Promise<'ok' | 'taken' | 'left'> {
  const from = path.resolve(src);
  if (!name || name === '.' || name === '..' || path.basename(name) !== name) throw new Error(say({ fr: `nom invalide : ${name}`, en: `invalid name: ${name}` }));
  const dir = path.dirname(from);
  const to = path.join(dir, name);
  const st = await fs.lstat(from);
  if (!st.isFile() && !st.isDirectory()) throw new Error(say({ fr: `${from} est un lien ou un fichier spécial`, en: `${from} is a link or a special file` }));
  const first = await renameOnce(from, to, st.isFile());
  const base = path.basename(from);
  if (first !== 'taken' || name === base || name.toLowerCase() !== base.toLowerCase()) return first;
  if ((await fs.readdir(dir)).includes(name)) return 'taken';
  const temp = path.join(dir, `${name}.renommage`);
  const moved = await renameOnce(from, temp, st.isFile());
  return moved === 'ok' ? renameOnce(temp, to, st.isFile()) : moved;
}
