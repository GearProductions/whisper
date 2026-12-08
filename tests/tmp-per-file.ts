// Un dossier temporaire par fichier de tests, effacé à la fin de ce fichier (setupFiles des deux projets) : beaucoup
// de tests créent leur profil et leur dépôt d'essai par mkdtemp(os.tmpdir()) sans les effacer, et le dossier du
// lancement (tests/tmp-dir.ts) ne se vidait qu'à la fin de la suite : une suite seule montait à 544 000 inodes de
// /tmp (tmpfs, 1 048 576), trois en même temps l'épuisaient (ENOSPC sur mkdtemp, mkdir, open ; note 0.16.0
// enospc-vibecoder-control). Ici, au chargement d'un fichier de tests, openFileTmp crée un dossier sous
// os.tmpdir() (le dossier du lancement) et y fait mener os.tmpdir() (TMPDIR, et TMP/TEMP sous Windows) ; la
// fonction qu'il rend, enregistrée en afterAll (après ceux du fichier), remet les trois variables comme avant et
// efface le dossier. Un effacement qui échoue (un processus encore dedans) ne casse pas le fichier : le dossier du
// lancement reste le parent et le filet.
//   openFileTmp(): () => void
// Ne connaît pas : les tests eux-mêmes, le dossier du lancement (il part de os.tmpdir(), quel qu'il soit).
// Utilisé par : vitest.config.mts (setupFiles des projets pages et principal).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';
import { TMP_VARS as VARS } from './tmp-dir';

// Crée le dossier du fichier sous os.tmpdir() et y fait mener os.tmpdir() ; rend la fonction qui remet TMPDIR, TMP
// et TEMP comme avant et efface le dossier, sans jamais lever.
export function openFileTmp(): () => void {
  const before = VARS.map((k) => process.env[k]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'file-'));
  for (const k of VARS) process.env[k] = dir;
  return () => {
    VARS.forEach((k, i) => { if (before[i] === undefined) delete process.env[k]; else process.env[k] = before[i]; });
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* le dossier du lancement reste le filet */ }
  };
}

// Chargé comme setupFile : un dossier par fichier de tests. afterAll tourne en pile (sequence.hooks 'stack') : celui-ci,
// posé le premier, part le dernier, après les afterAll du fichier.
afterAll(openFileTmp());
