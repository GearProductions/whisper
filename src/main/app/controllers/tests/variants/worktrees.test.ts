// Variants des worktrees et des familles d'agents (notes 0.10.0 et 0.12.0) : Retirer le worktree
// (removeWorktreeChild), le rattachement par git (liens symboliques), les worktrees libres, Ouvrir un agent
// ici et l'enfant d'un worktree que l'appli vient de créer (openChild) ; et, déplacés de
// invariants/worktree.test.ts (qui garde la question de confiance, un autre dépôt, le chemin
// relatif, le lien symbolique et les courses), les dossiers qui ne sont pas la racine d'un
// worktree et le rattachement par git.
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur
// disque), dans le décor commun (app/tests/harness) : faux Electron
// (fenêtres qui relèvent ce qu'on leur envoie, la boîte de dialogue répond oui
// ou non), SDK de Claude Code (le tour finit aussitôt) ; faux : la recette
// (removeWorktree répond `fake.removed`).
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeAll, fakeClaude, fakeElectron, git, openPanel, profile, repo as newRepo, repoResources, write } from 'app/tests/harness';

const fake = vi.hoisted(() => ({ removed: { ok: true, line: '' } }));
const electron = fakeElectron();
const claude = fakeClaude({ finish: true });
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());
vi.mock('app/controllers/recipe', () => ({ removeWorktree: async () => fake.removed, recipeView: () => null }));

let userData = '';
let repo = '';
let worktree = '';

const AGENT = { name: 'projet', model: '', effort: '', mode: 'default', sessionId: null };

// Un profil neuf ; la boîte de dialogue répond le premier bouton.
function fresh(prefix: string) {
  userData = profile(prefix);
  electron.dialog.answer = () => 1;
  return userData;
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  fake.removed = { ok: true, line: '' };
  fresh('whisper-worktrees-');
  repo = path.join(userData, 'projet');
  worktree = path.join(userData, 'projet-worktrees', 'pr-12');
  fs.mkdirSync(repo, { recursive: true });
  fs.mkdirSync(worktree, { recursive: true });
  write(path.join(userData, 'config.json'), JSON.stringify({
    agents: [{ ...AGENT, id: 'a1', dir: repo }, { ...AGENT, id: 'a2', dir: worktree, name: 'enfant', parent: { id: 'a1' } }],
    agentFolders: [{ dir: repo, color: '#22c55e' }, { dir: worktree, color: '#22c55e' }],
  }));
});
afterEach(closeAll);

describe('Retirer le worktree d’un enfant', () => {
  it('refusé par la recette : l’enfant et ses sorties restent', async () => {
    fake.removed = { ok: false, line: 'des modifications' };
    const { removeWorktreeChild } = await import('app/controllers');
    const { agentOutPath, loadConfig } = await import('app/settings');
    write(path.join(agentOutPath('a2'), 'recipe.log'), 'x');
    expect(await removeWorktreeChild(loadConfig().agents[1])).toEqual({ ok: false, line: 'des modifications' });
    expect(loadConfig().agents.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(fs.existsSync(path.join(agentOutPath('a2'), 'recipe.log'))).toBe(true);
  });

  it('il part, son dossier quitte les favoris, ses journaux partent, le panneau passe au parent', async () => {
    const { agentOutPath, loadConfig } = await import('app/settings');
    await openPanel('a2');
    write(path.join(agentOutPath('a2'), 'recipe.log'), 'x');
    const { removeWorktreeChild } = await import('app/controllers');
    const { state } = await import('app/state');
    expect((await removeWorktreeChild(loadConfig().agents[1])).ok).toBe(true);
    const cfg = loadConfig();
    expect(cfg.agents.map((a) => a.id)).toEqual(['a1']);
    expect(cfg.agentFolders).toEqual([{ dir: repo, color: '#22c55e' }]);
    expect(fs.existsSync(path.join(agentOutPath('a2'), 'recipe.log'))).toBe(false);
    expect(state.convView?.agentId).toBe('a1');
  });
});

describe('les familles par git', () => {
  let real = '';   // le dépôt, résolu
  let wt = '';     // son worktree, résolu
  let link = '';   // le même dossier par un lien symbolique (comme /home → /var/home)

  beforeEach(() => {
    const root = userData;
    real = path.join(root, 'g', 'projet');
    wt = path.join(root, 'g', 'projet-wt');
    fs.mkdirSync(real, { recursive: true });
    git(real, 'init', '-q');
    git(real, 'commit', '-q', '--allow-empty', '-m', 'init');
    git(real, 'worktree', 'add', '-q', '-b', 'feat-y', wt);
    link = path.join(root, 'lien');
    fs.symlinkSync(path.join(root, 'g'), link);
  });

  const config = async (agents: object[], agentFolders: object[] = []) => {
    const { saveConfig } = await import('app/settings');
    saveConfig({ agents: agents as never, agentFolders: agentFolders as never });
  };

  it('le rattachement : dossiers par un lien, un sous-dossier jamais enfant', async () => {
    fs.mkdirSync(path.join(real, 'src'));
    await config([
      { ...AGENT, id: 'a1', dir: path.join(link, 'projet') },
      { ...AGENT, id: 'a2', dir: path.join(link, 'projet-wt') },
      { ...AGENT, id: 'a3', dir: path.join(link, 'projet', 'src') },
    ]);
    const { syncFamilies } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    await syncFamilies();
    const [a1, a2, a3] = loadConfig().agents;
    expect(a1.parent).toBeUndefined();
    expect(a2.parent).toEqual({ id: 'a1' });
    expect(a3.parent).toBeUndefined();
  });

  it('les worktrees libres : sans la copie principale ni un dossier qui a un agent (même par un lien)', async () => {
    await config([{ ...AGENT, id: 'a1', dir: path.join(link, 'projet') }]);
    const { freeWorktrees } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    expect((await freeWorktrees(loadConfig().agents[0]))?.free).toEqual([{ dir: wt, branch: 'feat-y' }]);
    await config([{ ...AGENT, id: 'a1', dir: path.join(link, 'projet') }, { ...AGENT, id: 'a2', dir: path.join(link, 'projet-wt') }]);
    expect((await freeWorktrees(loadConfig().agents[0]))?.free).toEqual([]);
  });

  it('les worktrees libres : null pour un agent hors de la racine de la copie principale', async () => {
    fs.mkdirSync(path.join(real, 'src'));
    await config([{ ...AGENT, id: 'a1', dir: path.join(real, 'src') }, { ...AGENT, id: 'a2', dir: wt }]);
    const { freeWorktrees } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    const [a1, a2] = loadConfig().agents;
    expect(await freeWorktrees(a1)).toBeNull();
    expect(await freeWorktrees(a2)).toBeNull();
  });

  it('Ouvrir un agent ici : l’enfant nommé par sa branche, de la couleur du parent (dossier déjà favori : pas de question)', async () => {
    await config([{ ...AGENT, id: 'a1', dir: real }], [{ dir: real, color: '#ef4444' }, { dir: wt, color: '#22c55e' }]);
    const { openChild } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    await openChild(loadConfig().agents[0], wt);
    const cfg = loadConfig();
    expect(cfg.agents[1]).toMatchObject({ dir: wt, name: 'feat-y', parent: { id: 'a1' } });
    expect(cfg.agents[1].parent).toEqual({ id: 'a1' });
    expect(cfg.agentFolders).toContainEqual({ dir: wt, color: '#ef4444' });
  });

  it('l’enfant d’un worktree que l’appli vient de créer : sans question, le dossier résolu (donné par un lien), de la couleur du parent', async () => {
    electron.dialog.answer = () => 0;
    await config([{ ...AGENT, id: 'a1', dir: real }], [{ dir: real, color: '#ef4444' }]);
    const { openChild } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    const child = await openChild(loadConfig().agents[0], path.join(link, 'projet-wt'), true);
    expect(electron.dialog.asked).toEqual([]);
    expect(child).toMatchObject({ dir: wt, name: 'feat-y', parent: { id: 'a1' } });
    expect(loadConfig().agents[1]).toEqual(child);
    expect(loadConfig().agentFolders).toContainEqual({ dir: wt, color: '#ef4444' });
  });

  it('question refusée : null, aucun enfant', async () => {
    electron.dialog.answer = () => 0;
    await config([{ ...AGENT, id: 'a1', dir: real }]);
    const { openChild } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    expect(await openChild(loadConfig().agents[0], wt)).toBeNull();
    expect(electron.dialog.asked).toHaveLength(1);
    expect(loadConfig().agents).toHaveLength(1);
  });
});

// Ouvrir un agent ici sur des dépôts d'essai réels : un dossier qui n'est pas la racine d'un
// worktree du dépôt ne donne ni question ni agent. Chaque cas repart d'un profil neuf (son dépôt, son worktree).
describe('dossiers et rattachement : seule la racine d’un worktree du dépôt', () => {
  let root = '';
  beforeEach(() => {
    root = fresh('whisper-worktrees-racine-');
    repo = path.join(root, 'projet');
    newRepo(repo);
    worktree = path.join(root, 'projet-worktrees', 'pr-7');
    git(repo, 'worktree', 'add', '-q', '-b', 'pr-7', worktree);
    write(path.join(root, 'config.json'), JSON.stringify({
      agents: [{ id: 'a1', dir: repo, name: 'projet', model: 'opus', effort: 'high', mode: 'default', sessionId: null }],
    }));
  });

  const agents = async () => (await import('app/settings')).loadConfig().agents;

  // Un agent de plus dans les réglages, comme l'enregistre « + » (dossier déjà choisi).
  function addAgent(id: string, dir: string) {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
    cfg.agents.push({ id, dir, name: id, model: 'opus', effort: 'high', mode: 'default', sessionId: null });
    write(path.join(root, 'config.json'), JSON.stringify(cfg));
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

  describe('Ouvrir un agent ici : l’enfant d’un worktree', () => {
    it.each([
      ['un dossier qui n’existe pas', () => path.join(root, 'nulle-part')],
      ['la copie du parent', () => repo],
      ['un sous-dossier du dépôt', () => { fs.mkdirSync(path.join(repo, 'src')); return path.join(repo, 'src'); }],
      ['un sous-dossier du worktree', () => { fs.mkdirSync(path.join(worktree, 'src')); return path.join(worktree, 'src'); }],
      ['un fichier du worktree', () => { write(path.join(worktree, 'a.txt'), 'a'); return path.join(worktree, 'a.txt'); }],
      ['un dossier hors de tout dépôt', () => { fs.mkdirSync(path.join(root, 'vide')); return path.join(root, 'vide'); }],
    ])('%s : ni question, ni enfant', async (_name, target) => {
      await openHere(target());

      // aucune question
      expect(electron.dialog.asked).toEqual([]);
      // aucun agent de plus
      expect(await agents()).toHaveLength(1);
    });

    it('un worktree qui a déjà un agent : ni question, ni second agent', async () => {
      addAgent('a2', worktree);

      await openHere(worktree);

      // aucune question
      expect(electron.dialog.asked).toEqual([]);
      // toujours un seul agent sur ce worktree
      expect((await agents()).filter((a) => a.dir === worktree)).toHaveLength(1);
    });
  });

  describe('le rattachement par git : un agent existant ne devient enfant que sur la racine d’un worktree du dépôt', () => {
    it('un agent à la racine d’un worktree du dépôt : enfant de l’agent du dépôt', async () => {
      addAgent('a2', worktree);

      const a2 = await familiesSynced();

      // rattaché à a1
      expect(a2.parent).toMatchObject({ id: 'a1' });
    });

    it.each([
      ['un agent sur un sous-dossier d’un worktree du dépôt', () => path.join(worktree, 'src')],
      ['un agent sur un sous-dossier de la copie principale', () => path.join(repo, 'src')],
    ])('%s : jamais enfant', async (_name, target) => {
      fs.mkdirSync(target(), { recursive: true });
      addAgent('a2', target());

      const a2 = await familiesSynced();

      // aucun parent
      expect(a2.parent ?? null).toBeNull();
    });
  });
});
