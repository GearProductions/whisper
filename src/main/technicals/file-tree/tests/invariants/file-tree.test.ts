// Invariants de la copie et du déplacement sur le disque (note 0.13.0,
// docs/tickets/feat/0.13.0-ameliorer-artefacts.md, « Ce que ça ne doit pas
// faire ») :
//   - perdre un artefact : rien n'est effacé avant d'être arrivé, un transfert
//     qui échoue laisse le fichier sur le disque ;
//   - écraser un fichier existant ;
//   - modifier, déplacer ou supprimer ce qui est déposé : c'est copié, l'original
//     reste intact ;
//   - écrire ailleurs que sous la racine (un nom en `..` compris) ;
//   - suivre un lien : ni un lien sous la source, ni une source ou une racine qui
//     serait un lien, seul ou dans un dossier.
// Les cas de rapport, de complétude : ../variants/file-tree.test.ts.
// Le côté des agents (parent, retour, ajout) : app/controllers/tests/invariants/artifact-moves.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai disque : dossiers temporaires, vrais liens symboliques, vrais droits
// (chmod) pour qu'une copie échoue en route. Aucun fs simulé.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copyInto, moveInto } from 'technicals/file-tree';

const write = (file: string, content: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };
const read = (file: string) => fs.readFileSync(file, 'utf8');
// Liens de fichier et droits : sans équivalent simple sous Windows.
const posix = describe.skipIf(process.platform === 'win32');

let tmp = '';     // tout le cas se passe ici
let src = '';     // ce qu'on dépose (copyInto)
let from = '';    // ce qu'on déplace (moveInto)
let root = '';    // la racine d'arrivée, pas encore créée
let out = '';     // un dossier hors de tout, à ne pas toucher

// Tout ce qu'il y a sous un dossier, sans suivre aucun lien : chemin → contenu.
function snapshot(dir: string) {
  const found: Record<string, string> = {};
  for (const name of fs.readdirSync(dir, { recursive: true }).map(String)) {
    const p = path.join(dir, name);
    const st = fs.lstatSync(p);
    found[name] = st.isSymbolicLink() ? `lien:${fs.readlinkSync(p)}` : st.isDirectory() ? 'dossier' : read(p);
  }
  return found;
}
// Les contenus des fichiers sous un dossier, où qu'ils soient.
const contents = (dir: string) => (fs.existsSync(dir) ? Object.values(snapshot(dir)) : []);
// Tout le cas, sauf ce qu'il y a sous la racine.
function outsideRoot() {
  const under = path.relative(tmp, root);
  return Object.entries(snapshot(tmp)).filter(([name]) => name !== under && !name.startsWith(under + path.sep));
}

// Les droits retirés sont rendus, pour que le dossier temporaire s'efface.
const locked: string[] = [];
const lock = (p: string, mode = 0o555) => { fs.chmodSync(p, mode); locked.push(p); };
const unlock = () => { for (const p of locked.splice(0)) fs.chmodSync(p, fs.lstatSync(p).isDirectory() ? 0o755 : 0o644); };

beforeEach(() => {
  tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-file-tree-')));
  src = path.join(tmp, 'depose');
  from = path.join(tmp, 'sorties', 'enfant');
  root = path.join(tmp, 'sorties', 'parent', 'artifacts');
  out = path.join(tmp, 'dehors');
  fs.mkdirSync(src, { recursive: true });
  fs.mkdirSync(from, { recursive: true });
  fs.mkdirSync(path.dirname(root), { recursive: true });
  fs.mkdirSync(out, { recursive: true });
});
afterEach(unlock);

describe('copyInto : jamais d’écrasement', () => {
  it('un fichier du même nom : l’existant garde son texte', async () => {
    write(path.join(root, 'rapport.md'), 'ANCIEN');
    write(path.join(src, 'rapport.md'), 'NOUVEAU');

    await copyInto(path.join(src, 'rapport.md'), root);

    // l'existant n'a pas changé
    expect(read(path.join(root, 'rapport.md'))).toBe('ANCIEN');
  });

  it('un fichier du même nom : le nouveau arrive quand même', async () => {
    write(path.join(root, 'rapport.md'), 'ANCIEN');
    write(path.join(src, 'rapport.md'), 'NOUVEAU');

    await copyInto(path.join(src, 'rapport.md'), root);

    // le nouveau est quelque part sous la racine
    expect(contents(root)).toContain('NOUVEAU');
  });

  // Le premier numéro est pris aussi : le nouveau ne doit écraser aucun des deux.
  it('rapport.md et rapport-2.md déjà là : aucun des deux n’est écrasé', async () => {
    write(path.join(root, 'rapport.md'), 'UN');
    write(path.join(root, 'rapport-2.md'), 'DEUX');
    write(path.join(src, 'rapport.md'), 'NOUVEAU');

    await copyInto(path.join(src, 'rapport.md'), root);

    // le premier n'a pas changé
    expect(read(path.join(root, 'rapport.md'))).toBe('UN');
    // le deuxième n'a pas changé
    expect(read(path.join(root, 'rapport-2.md'))).toBe('DEUX');
    // le nouveau est arrivé
    expect(contents(root)).toContain('NOUVEAU');
  });

  it('un dossier mêlé à celui du même nom : le fichier existant garde son texte', async () => {
    write(path.join(root, 'maquettes', 'accueil.html'), 'ANCIEN');
    write(path.join(src, 'maquettes', 'accueil.html'), 'NOUVEAU');

    await copyInto(path.join(src, 'maquettes'), root);

    // l'existant n'a pas changé
    expect(read(path.join(root, 'maquettes', 'accueil.html'))).toBe('ANCIEN');
  });

  it('un dossier mêlé à celui du même nom : ses fichiers arrivent tous', async () => {
    write(path.join(root, 'maquettes', 'accueil.html'), 'ANCIEN');
    write(path.join(src, 'maquettes', 'accueil.html'), 'NOUVEAU');
    write(path.join(src, 'maquettes', 'autre.html'), 'AUTRE');

    await copyInto(path.join(src, 'maquettes'), root);

    // celui en conflit est arrivé
    expect(contents(root)).toContain('NOUVEAU');
    // l'autre aussi
    expect(contents(root)).toContain('AUTRE');
  });

  // Un fichier porte le nom du dossier à mêler : ni l'un ni l'autre ne se perd.
  it('un fichier qui porte le nom du dossier déposé : il reste un fichier, avec son texte', async () => {
    write(path.join(root, 'a'), 'ANCIEN');
    write(path.join(src, 'a', 'x.md'), 'NOUVEAU');

    await copyInto(path.join(src, 'a'), root);

    // le fichier n'a pas changé
    expect(read(path.join(root, 'a'))).toBe('ANCIEN');
    // le contenu du dossier est arrivé ailleurs
    expect(contents(root)).toContain('NOUVEAU');
  });

  // L'inverse : un dossier porte le nom du fichier déposé.
  it('un dossier qui porte le nom du fichier déposé : son contenu reste, le fichier arrive', async () => {
    write(path.join(root, 'a', 'x.md'), 'ANCIEN');
    write(path.join(src, 'a'), 'NOUVEAU');

    await copyInto(path.join(src, 'a'), root);

    // le contenu du dossier n'a pas changé
    expect(read(path.join(root, 'a', 'x.md'))).toBe('ANCIEN');
    // le fichier est arrivé
    expect(contents(root)).toContain('NOUVEAU');
  });
});

posix('moveInto : une copie qui échoue en route ne perd rien', () => {
  it('un fichier illisible du dossier : il reste où il était, l’échec est rapporté', async () => {
    write(path.join(from, 'a.md'), 'AVANT');
    write(path.join(from, 'm.md'), 'ILLISIBLE');
    lock(path.join(from, 'm.md'), 0o000);

    const report = await moveInto(from, root);
    unlock();

    // l'échec est rapporté
    expect(report.failed.length).toBeGreaterThan(0);
    // celui qui n'est pas arrivé est resté
    expect(read(path.join(from, 'm.md'))).toBe('ILLISIBLE');
    // l'autre est arrivé
    expect(contents(root)).toContain('AVANT');
  });
});

describe('copyInto : l’original reste intact', () => {
  it('un fichier : à sa place, même texte, même date', async () => {
    const file = path.join(src, 'rapport.md');
    write(file, 'ORIGINAL');
    const before = fs.statSync(file).mtimeMs;

    await copyInto(file, root);

    // même texte
    expect(read(file)).toBe('ORIGINAL');
    // même date de modification
    expect(fs.statSync(file).mtimeMs).toBe(before);
  });

  it('un dossier : tout y reste, à la même place, avec le même texte', async () => {
    write(path.join(src, 'lot', 'a.md'), 'A');
    write(path.join(src, 'lot', 'sous', 'b.md'), 'B');
    const before = snapshot(src);

    await copyInto(path.join(src, 'lot'), root);

    // rien n'a bougé ni changé
    expect(snapshot(src)).toEqual(before);
  });

  // Un lien dur ou une copie partagée : toucher à la copie toucherait l'original.
  it('écrire dans la copie ne change pas l’original', async () => {
    const file = path.join(src, 'rapport.md');
    write(file, 'ORIGINAL');
    await copyInto(file, root);

    fs.appendFileSync(path.join(root, 'rapport.md'), ' RETOUCHE');

    // l'original n'a pas suivi
    expect(read(file)).toBe('ORIGINAL');
  });

  it('un conflit de nom : l’original reste intact', async () => {
    const file = path.join(src, 'rapport.md');
    write(file, 'ORIGINAL');
    write(path.join(root, 'rapport.md'), 'ANCIEN');

    await copyInto(file, root);

    // même texte
    expect(read(file)).toBe('ORIGINAL');
  });
});

posix('copyInto : une copie qui échoue en route ne perd rien', () => {
  it('une racine en lecture seule : l’original reste, l’échec est rapporté, la promesse ne rejette pas', async () => {
    const file = path.join(src, 'rapport.md');
    write(file, 'ORIGINAL');
    fs.mkdirSync(root, { recursive: true });
    lock(root);

    const report = await copyInto(file, root);

    // l'original est toujours là
    expect(read(file)).toBe('ORIGINAL');
    // l'échec est rapporté
    expect(report.failed.length).toBeGreaterThan(0);
  });
});

describe('rien n’est écrit hors de la racine', () => {
  it('témoin : un dossier déposé n’écrit que sous la racine', async () => {
    write(path.join(src, 'lot', 'sous', 'a.md'), 'A');
    const before = outsideRoot();

    await copyInto(path.join(src, 'lot'), root);

    // il est arrivé
    expect(contents(root)).toContain('A');
    // rien d'autre n'a changé
    expect(outsideRoot()).toEqual(before);
  });

  // Son nom de base est `..` : le mettre sous la racine, c'est écrire dans le parent de la racine.
  it('un dossier dont le nom est `..` : rien n’est écrit dans le parent de la racine', async () => {
    write(path.join(src, 'x.md'), 'DEPOSE');
    fs.mkdirSync(path.join(src, 'sous'));
    fs.mkdirSync(root, { recursive: true });
    const before = outsideRoot();

    await copyInto(`${src}${path.sep}sous${path.sep}..`, root);

    // rien n'a changé hors de la racine
    expect(outsideRoot()).toEqual(before);
  });

});

posix('copyInto : un lien n’est jamais suivi', () => {
  beforeEach(() => { write(path.join(out, 'secret.md'), 'SECRET'); });

  it('un lien vers un fichier, seul : sa cible n’est pas copiée', async () => {
    fs.symlinkSync(path.join(out, 'secret.md'), path.join(src, 'lien.md'));

    const report = await copyInto(path.join(src, 'lien.md'), root);

    // la cible n'est pas sous la racine
    expect(contents(root)).not.toContain('SECRET');
    // le lien est rapporté comme passé
    expect(report.links.length).toBeGreaterThan(0);
  });

  it('un lien vers un dossier, seul : son contenu n’est pas copié', async () => {
    fs.symlinkSync(out, path.join(src, 'lien'));

    await copyInto(path.join(src, 'lien'), root);

    // le contenu de la cible n'est pas sous la racine
    expect(contents(root)).not.toContain('SECRET');
  });

  it('un lien vers un fichier, dans un dossier : passé, les autres fichiers arrivent', async () => {
    write(path.join(src, 'lot', 'a.md'), 'A');
    fs.symlinkSync(path.join(out, 'secret.md'), path.join(src, 'lot', 'lien.md'));

    const report = await copyInto(path.join(src, 'lot'), root);

    // témoin : le fichier ordinaire est arrivé
    expect(contents(root)).toContain('A');
    // la cible n'est pas sous la racine
    expect(contents(root)).not.toContain('SECRET');
    // le lien est rapporté comme passé
    expect(report.links.length).toBeGreaterThan(0);
  });

  it('un lien vers un dossier, dans un dossier : on n’y entre pas', async () => {
    write(path.join(src, 'lot', 'a.md'), 'A');
    fs.symlinkSync(out, path.join(src, 'lot', 'lien'));

    await copyInto(path.join(src, 'lot'), root);

    // témoin : le fichier ordinaire est arrivé
    expect(contents(root)).toContain('A');
    // le contenu de la cible n'est pas sous la racine
    expect(contents(root)).not.toContain('SECRET');
  });

  it('une racine qui est un lien : rien n’arrive dans sa cible, l’échec est rapporté', async () => {
    write(path.join(src, 'a.md'), 'A');
    fs.symlinkSync(out, root);
    const before = snapshot(out);

    const report = await copyInto(path.join(src, 'a.md'), root);

    // la cible n'a pas changé
    expect(snapshot(out)).toEqual(before);
    // l'échec est rapporté
    expect(report.failed.length).toBeGreaterThan(0);
  });

  // Un lien cassé : créer la racine « à travers » lui créerait sa cible.
  it('une racine qui est un lien cassé : sa cible n’est pas créée', async () => {
    write(path.join(src, 'a.md'), 'A');
    fs.symlinkSync(path.join(out, 'absent'), root);

    const report = await copyInto(path.join(src, 'a.md'), root);

    // la cible n'existe toujours pas
    expect(fs.existsSync(path.join(out, 'absent'))).toBe(false);
    // l'échec est rapporté
    expect(report.failed.length).toBeGreaterThan(0);
  });

  // Écrire sous ce nom écrirait dans la cible du lien.
  it('un lien sous la racine qui porte le nom du fichier : sa cible garde son texte', async () => {
    write(path.join(src, 'rapport.md'), 'NOUVEAU');
    fs.mkdirSync(root, { recursive: true });
    fs.symlinkSync(path.join(out, 'secret.md'), path.join(root, 'rapport.md'));

    await copyInto(path.join(src, 'rapport.md'), root);

    // la cible n'a pas changé
    expect(read(path.join(out, 'secret.md'))).toBe('SECRET');
    // le nouveau est arrivé, sous un autre nom
    expect(contents(root)).toContain('NOUVEAU');
  });

  // Un lien cassé semble libre (stat dit absent) : écrire sous ce nom créerait sa cible.
  it('un lien cassé sous la racine qui porte le nom du fichier : sa cible n’est pas créée', async () => {
    write(path.join(src, 'rapport.md'), 'NOUVEAU');
    fs.mkdirSync(root, { recursive: true });
    fs.symlinkSync(path.join(out, 'absent.md'), path.join(root, 'rapport.md'));

    await copyInto(path.join(src, 'rapport.md'), root);

    // la cible n'existe toujours pas
    expect(fs.existsSync(path.join(out, 'absent.md'))).toBe(false);
    // le nouveau est arrivé, sous un autre nom
    expect(contents(root)).toContain('NOUVEAU');
  });

  // Se mêler à ce « dossier » écrirait dans la cible du lien.
  it('un lien sous la racine qui porte le nom du dossier déposé : rien n’arrive dans sa cible', async () => {
    write(path.join(src, 'a', 'x.md'), 'NOUVEAU');
    fs.mkdirSync(root, { recursive: true });
    fs.symlinkSync(out, path.join(root, 'a'));
    const before = snapshot(out);

    await copyInto(path.join(src, 'a'), root);

    // la cible n'a pas changé
    expect(snapshot(out)).toEqual(before);
    // le contenu est arrivé ailleurs sous la racine
    expect(contents(root)).toContain('NOUVEAU');
  });
});

posix('moveInto : un lien n’est jamais suivi', () => {
  it('un lien du dossier déplacé : sa cible reste, rien n’en arrive sous la racine', async () => {
    write(path.join(out, 'secret.md'), 'SECRET');
    write(path.join(from, 'a.md'), 'A');
    fs.symlinkSync(out, path.join(from, 'lien'));

    await moveInto(from, root);

    // la cible n'a pas changé
    expect(read(path.join(out, 'secret.md'))).toBe('SECRET');
    // rien n'en est arrivé
    expect(contents(root)).not.toContain('SECRET');
    // le lien est resté où il était
    expect(fs.lstatSync(path.join(from, 'lien')).isSymbolicLink()).toBe(true);
  });
});
