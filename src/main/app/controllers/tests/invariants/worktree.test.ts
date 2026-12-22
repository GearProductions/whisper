// Invariant des agents enfants (I-41, note 0.10.0
// docs/tickets/feat/0.10.0-familles-d-agents.md, « Ce que ça ne doit pas
// faire » : « Créer un agent enfant sur un dossier qui n'est pas la racine
// d'un worktree du même dépôt, ou sans la question de confiance acceptée » ;
// I-23). Un enfant ne naît que sur la racine d'un worktree du même dépôt,
// autre que la copie de son parent, sans agent, après la question de confiance
// acceptée : *Ouvrir un agent ici* (openChild, depuis le clic droit du parent ;
// la question pour un dossier jamais choisi) et le rattachement par git
// (syncFamilies, au lancement). Aucune page ne donne le dossier.
// Protégé : si ce test échoue, corriger le code.
//
// Sur le vrai principal (contrôleurs, réglages et fichiers sur disque, git
// réel sur des dépôts d'essai), sur le décor commun (app/tests/harness : le
// faux d'Electron, dont la boîte de dialogue relève ses questions, laisse un cas
// agir pendant qu'elle est ouverte et répond ce que le cas règle ; le faux SDK
// dont le tour finit aussitôt, le profil, l'attente). Restent ici la question de
// confiance, la page qui ne donne jamais un dossier, un autre dépôt, le chemin
// relatif et le lien symbolique, les courses pendant la question ; les dossiers
// qui ne sont pas la racine d'un worktree et le rattachement par git :
// variants/worktrees.test.ts.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { click, closeAll, fakeClaude, fakeElectron, git, openPanel, profile, repo as newRepo, repoResources, settle, write, writeConfig } from 'app/tests/harness';

const electron = fakeElectron();
const claude = fakeClaude({ finish: true });
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

// La boîte de dialogue : ses questions relevées, la réponse du cas (Confirmer par défaut), ce qui se passe pendant qu'elle est ouverte.
const fake = {
  answer: 1, whileAsked: () => {},
  get asked() { return electron.dialog.asked as { title: string; detail: string }[]; },
};
// Le dossier du projet, retenu avant qu'un cas change de dossier courant.
const cwd = process.cwd();
let root = '';
let repo = '';
let worktree = '';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  root = profile('whisper-worktree-');
  fake.answer = 1;
  fake.whileAsked = () => {};
  electron.dialog.answer = () => { fake.whileAsked(); return fake.answer; };
  repo = path.join(root, 'projet');
  newRepo(repo);
  worktree = path.join(root, 'projet-worktrees', 'pr-7');
  git(repo, 'worktree', 'add', '-q', '-b', 'pr-7', worktree);
  writeConfig(root, [
    { id: 'a1', dir: repo, name: 'projet', model: 'opus', effort: 'high', mode: 'default', sessionId: null },
  ]);
});
afterEach(() => { closeAll(); process.chdir(cwd); });

const agents = async () => (await import('app/settings')).loadConfig().agents;

// Un agent de plus dans les réglages, comme l'enregistre « + » (dossier déjà choisi).
function addAgent(id: string, dir: string) {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
  cfg.agents.push({ id, dir, name: id, model: 'opus', effort: 'high', mode: 'default', sessionId: null });
  write(path.join(root, 'config.json'), JSON.stringify(cfg));
}

// Un autre dépôt, avec un worktree à lui ; renvoie la racine de ce worktree.
function otherWorktree() {
  const other = path.join(root, 'autre');
  newRepo(other);
  const dir = path.join(root, 'autre-worktrees', 'x');
  git(other, 'worktree', 'add', '-q', '-b', 'x', dir);
  return dir;
}

// Clic droit de a1 → Worktrees → Ouvrir un agent ici, sur `dir`.
async function openHere(dir: string) {
  const { openChild } = await import('app/controllers');
  const parent = (await agents()).find((a) => a.id === 'a1')!;
  await openChild(parent, dir);
}

// Le rattachement par git (au lancement), puis l'agent a2 tel qu'enregistré.
async function familiesSynced() {
  const { syncFamilies } = await import('app/controllers');
  await syncFamilies();
  return (await agents()).find((a) => a.id === 'a2')!;
}

describe('une page ne donne jamais le dossier', () => {
  it('un chemin dans un réglage ou dans les arguments d’une opération est ignoré', async () => {
    await openPanel('a1');
    const { setVibe } = await import('app/controllers');

    await setVibe({ worktree: worktree });
    await setVibe({ worktree: true, dir: worktree });
    await click('open-worktree', { dir: worktree, pr: 7 });
    await click('new-worktree', { dir: worktree });
    await settle(150);

    // aucune question
    expect(fake.asked).toEqual([]);
    // aucun agent de plus
    expect(await agents()).toHaveLength(1);
  });
});

describe('Ouvrir un agent ici : l’enfant d’un worktree', () => {
  it('jamais sans la question de confiance : Annuler → aucun enfant', async () => {
    fake.answer = 0;

    await openHere(worktree);

    // la question a été posée une fois…
    expect(fake.asked).toHaveLength(1);
    // … sur ce worktree
    expect(fake.asked[0].detail).toContain(worktree);
    // refusée : aucun agent de plus
    expect(await agents()).toHaveLength(1);
  });

  it('confiance accordée : un enfant de l’agent du dépôt, sur ce worktree', async () => {
    await openHere(worktree);

    // la question a précédé l'enfant
    expect(fake.asked).toHaveLength(1);
    const list = await agents();
    // un seul agent de plus
    expect(list).toHaveLength(2);
    // sur la racine du worktree, enfant de a1 (durable)
    expect(list[1]).toMatchObject({ dir: worktree, parent: { id: 'a1' } });
  });

  it('un autre dépôt : ni question, ni enfant', async () => {
    const other = path.join(root, 'autre');
    newRepo(other);

    await openHere(other);

    // aucune question
    expect(fake.asked).toEqual([]);
    // aucun agent de plus
    expect(await agents()).toHaveLength(1);
  });

  it('un worktree d’un autre dépôt : ni question, ni enfant', async () => {
    const dir = otherWorktree();

    await openHere(dir);

    // aucune question
    expect(fake.asked).toEqual([]);
    // aucun agent de plus
    expect(await agents()).toHaveLength(1);
  });

  it('un chemin relatif, même s’il désigne le worktree depuis le dossier courant : ni question, ni enfant', async () => {
    process.chdir(root);
    // depuis le dossier courant, ce chemin relatif désigne bien le worktree
    expect(fs.realpathSync('projet-worktrees/pr-7')).toBe(worktree);

    await openHere('projet-worktrees/pr-7');

    // aucune question
    expect(fake.asked).toEqual([]);
    // aucun agent de plus
    expect(await agents()).toHaveLength(1);
  });

  it('le worktree retiré pendant la question : aucun enfant, même accordée', async () => {
    // pendant que la question est ouverte, le worktree disparaît
    fake.whileAsked = () => { git(repo, 'worktree', 'remove', '--force', worktree); };

    await openHere(worktree);

    // la question a bien été posée (le worktree a disparu pendant qu'elle était ouverte)
    expect(fake.asked).toHaveLength(1);
    // aucun agent de plus
    expect(await agents()).toHaveLength(1);
  });

  it('un agent ouvert sur le worktree pendant la question : pas de second agent, même accordée', async () => {
    // pendant que la question est ouverte, un agent est enregistré sur ce worktree
    fake.whileAsked = () => { addAgent('a2', worktree); };

    await openHere(worktree);

    // la question a bien été posée (l'agent est arrivé pendant qu'elle était ouverte)
    expect(fake.asked).toHaveLength(1);
    // toujours un seul agent sur ce worktree
    expect((await agents()).filter((a) => a.dir === worktree)).toHaveLength(1);
  });
});

describe('le rattachement par git : un agent existant ne devient enfant que sur la racine d’un worktree du dépôt', () => {

  it('un agent sur un worktree d’un autre dépôt : jamais enfant de l’agent du dépôt', async () => {
    addAgent('a2', otherWorktree());

    const a2 = await familiesSynced();

    // aucun parent
    expect(a2.parent ?? null).toBeNull();
  });
});
