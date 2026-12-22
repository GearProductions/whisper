/** files — un chemin qui ne sort pas d'un dossier : safePath (`..` et liens
 *  résolus, pour lire), noLinkPath (aucun lien, ni dossier ni fichier, sur tout
 *  le chemin : pour écrire dans le dossier d'artefacts), inside (un chemin est
 *  ou non sous un dossier).
 *  Ne connaît pas : Electron, le disque (realpath et lstat passés).
 *  Utilisé par : app/controllers (artifacts, artifact-ops, follow, panels). */
import type { Stats } from 'node:fs';
import path from 'node:path';

// `p` est `dir` ou dessous (`/a/proj2` n'est pas dans `/a/proj`), les deux chemins absolus.
function inside(dir: string, p: string): boolean {
  const r = path.relative(dir, p);
  return r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r);
}

// Le chemin absolu de `rel` dans `dir`, `..` et liens résolus par realpath (le
// dossier comme la cible) ; null s'il en sort, si `rel` est absolu ou contient
// un NUL, ou si realpath échoue.
export function safePath(dir: string, rel: string, realpath: (p: string) => string): string | null {
  if (path.isAbsolute(rel) || rel.includes('\0')) return null;
  try {
    const root = realpath(dir);
    const target = realpath(path.resolve(root, rel));
    return inside(root, target) ? target : null;
  } catch {
    return null;
  }
}

// Le chemin de `rel` sous `root` si `root` est un dossier, `rel` relatif sans
// `..` ni NUL, et chaque segment existe sans être un lien (le dernier : fichier
// ou dossier) ; null sinon. `rel` vide : `root`. Les `/` comptent aussi sous
// Windows, comme dans path.resolve.
export function noLinkPath(root: string, rel: string, lstat: (p: string) => Stats | undefined): string | null {
  if (path.isAbsolute(rel) || rel.includes('\0')) return null;
  const names = rel.split(path.sep === '\\' ? /[\\/]/ : '/').filter((n) => n && n !== '.');
  if (names.includes('..') || !lstat(root)?.isDirectory()) return null;
  let at = root;
  for (const [i, name] of names.entries()) {
    at = path.join(at, name);
    const st = lstat(at);
    if (!st || st.isSymbolicLink() || (i < names.length - 1 && !st.isDirectory())) return null;
  }
  return at;
}
