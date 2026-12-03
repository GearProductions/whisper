// Variants de la liste À faire côté appli (note 0.16.0-a-faire) : le fichier a-faire.md à la racine du dossier des
// artefacts du projet (le même pour un dépôt et son worktree), le relevé (éléments, agent sur la base), markTodo et
// dropTodo (relus à l'instant de l'écriture), openTodo (créé vide au besoin), les liens refusés, les échecs avalés.
// Sur le vrai contrôleur et de vrais fichiers (userData temporaire, config.json réel) ; faux : Electron (userData) et
// controllers/vibecoder (le dernier relevé de chaque agent, réglé par le cas).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentConfig } from 'core/agents';

const fake = vi.hoisted(() => ({ userData: '', views: {} as Record<string, unknown> }));
vi.mock('electron', () => ({ app: { getPath: () => fake.userData }, dialog: {} }));
vi.mock('app/windows', () => ({ conversationNotice: () => {} }));
vi.mock('app/controllers/agents', () => ({ viewAgent: () => null }));
vi.mock('app/controllers/vibecoder', () => ({ lastView: (id: string) => fake.views[id] ?? null }));

const { dropTodo, markTodo, openTodo, todoFile, todoView: view } = await import('app/controllers/todo');
const { loadConfig } = await import('app/settings');
const { projectArtifactsPath } = await import('app/controllers/artifacts');

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'pipe' });
const mk = (id: string, dir: string, parent?: string): AgentConfig =>
  ({ id, dir, name: id, model: '', effort: '', mode: 'default', sessionId: null, ...(parent ? { parent: { id: parent } } : {}) });
const setAgents = (...agents: AgentConfig[]) => fs.writeFileSync(path.join(fake.userData, 'config.json'), JSON.stringify({ agents }));
const onBranch = (branch: string) => ({ repo: { branch, base: 'main', changed: 0 } });

// Le relevé donne la configuration et le dossier du projet (la racine, créée ou non par le cas).
const todoView = (a: AgentConfig, here: { branch: string; base: string } | null) => view(a, here, loadConfig(), root);

let dir = '';
let root = '';
let file = '';
let agent: AgentConfig;

beforeEach(() => {
  fake.userData = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-afaire-')));
  fake.views = {};
  dir = path.join(fake.userData, 'projet');
  fs.mkdirSync(dir, { recursive: true });
  root = projectArtifactsPath(dir);
  file = path.join(root, 'a-faire.md');
  agent = mk('a1', dir);
});

const put = (text: string) => { fs.mkdirSync(root, { recursive: true }); fs.writeFileSync(file, text); };
const read = () => fs.readFileSync(file, 'utf8');
const LIST = '## Un\nContexte un.\nSource : demande\n\n## Deux\nContexte deux.\nSource : défaut\n';

describe('todoFile', () => {
  it('un worktree et son dépôt : le même fichier, à la racine du dossier du projet, rien de créé', () => {
    const repo = path.join(fake.userData, 'depot');
    const tree = path.join(fake.userData, 'depot-worktrees', 'enfant');
    fs.mkdirSync(repo, { recursive: true });
    git(repo, 'init', '-q', '-b', 'main');
    git(repo, 'commit', '-q', '--allow-empty', '-m', 'init');
    git(repo, 'worktree', 'add', '-q', '-b', 'enfant', tree);

    expect(todoFile(tree)).toBe(todoFile(repo));
    expect(todoFile(repo)).toBe(path.join(projectArtifactsPath(repo), 'a-faire.md'));
    expect(fs.existsSync(projectArtifactsPath(repo))).toBe(false);
  });
});

describe('todoView : les éléments', () => {
  it('le fichier lu : ses éléments dans l’ordre', () => {
    put(LIST);
    expect(todoView(agent, null).items.map((i) => i.title)).toEqual(['Un', 'Deux']);
  });

  it('pas de fichier : aucun élément, rien de créé', () => {
    expect(todoView(agent, null).items).toEqual([]);
    expect(fs.existsSync(root)).toBe(false);
  });

  it('le fichier un lien : aucun élément', () => {
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(fake.userData, 'dehors.md'), LIST);
    fs.symlinkSync(path.join(fake.userData, 'dehors.md'), file);
    expect(todoView(agent, null).items).toEqual([]);
  });

  it('la racine un lien : aucun élément', () => {
    fs.mkdirSync(path.join(fake.userData, 'dehors'));
    fs.writeFileSync(path.join(fake.userData, 'dehors', 'a-faire.md'), LIST);
    fs.mkdirSync(path.dirname(root), { recursive: true });
    fs.symlinkSync(path.join(fake.userData, 'dehors'), root);
    expect(todoView(agent, null).items).toEqual([]);
  });

  it('un fichier illisible (un dossier) : aucun élément, sans lever', () => {
    fs.mkdirSync(file, { recursive: true });
    expect(todoView(agent, null).items).toEqual([]);
  });
});

describe('todoView : l’agent sur la base', () => {
  const here = (branch: string) => ({ branch, base: 'main' });

  it('l’agent sur la base : lui ; la base d’origin/ comprise', () => {
    setAgents(agent);
    expect(todoView(agent, here('main')).onBase).toBe('a1');
    expect(todoView(agent, { branch: 'main', base: 'origin/main' }).onBase).toBe('a1');
  });

  it('l’agent sur une branche, son parent sur la base (dernier relevé) : le parent', () => {
    const parent = mk('p', dir);
    const child = mk('a1', path.join(fake.userData, 'enfant'), 'p');
    setAgents(parent, child);
    fake.views.p = onBranch('main');
    expect(todoView(child, here('feat'))).toMatchObject({ onBase: 'p' });
  });

  it('l’agent sur la base et son parent aussi : l’agent', () => {
    const parent = mk('p', dir);
    const child = mk('a1', path.join(fake.userData, 'enfant'), 'p');
    setAgents(parent, child);
    fake.views.p = onBranch('main');
    expect(todoView(child, here('main')).onBase).toBe('a1');
  });

  it('depuis le parent : un enfant sur la base (son dernier relevé) est trouvé', () => {
    const parent = mk('a1', dir);
    const child = mk('c', path.join(fake.userData, 'enfant'), 'a1');
    setAgents(parent, child);
    fake.views.c = onBranch('main');
    expect(todoView(parent, here('feat')).onBase).toBe('c');
  });

  it('aucun sur la base : null ; une autre famille ne compte pas', () => {
    const other = mk('o', path.join(fake.userData, 'autre'));
    setAgents(agent, other);
    fake.views.o = onBranch('main');
    expect(todoView(agent, here('feat')).onBase).toBeNull();
    expect(todoView(agent, null).onBase).toBeNull();
  });

  it('un agent absent de la config : lui seul', () => {
    setAgents();
    expect(todoView(agent, here('main')).onBase).toBe('a1');
    expect(todoView(agent, here('feat')).onBase).toBeNull();
  });
});

describe('todoView : la racine de la famille', () => {
  const here = (branch: string) => ({ branch, base: 'main' });
  const child = (id = 'c', parent = 'a1') => mk(id, path.join(fake.userData, id), parent);

  it('l’agent racine affiché : root, lui', () => {
    setAgents(agent, child());
    expect(todoView(agent, here('feat')).root).toBe('a1');
  });

  it('un enfant affiché, sa racine présente : root, la racine', () => {
    setAgents(agent, child());
    expect(todoView(child(), here('feat')).root).toBe('a1');
  });

  it('la racine retirée, un enfant seul : root null', () => {
    setAgents(child());
    expect(todoView(child(), here('feat')).root).toBeNull();
  });

  it('un agent sur la base : onBase inchangé, root rempli aussi', () => {
    setAgents(agent, child());
    fake.views.a1 = onBranch('main');
    expect(todoView(child(), here('feat'))).toMatchObject({ onBase: 'a1', root: 'a1' });
  });

  it('deux enfants : root est la racine, pas l’autre enfant ; une autre famille ne compte pas', () => {
    setAgents(agent, child('c1'), child('c2'), mk('o', path.join(fake.userData, 'autre')));
    expect(todoView(child('c2'), here('feat')).root).toBe('a1');
  });
});

describe('markTodo', () => {
  it('la ligne Branche sous l’élément de ce titre', () => {
    put(LIST);
    markTodo(dir, 'Deux', 'feat/deux');
    expect(read()).toBe('## Un\nContexte un.\nSource : demande\n\n## Deux\nContexte deux.\nSource : défaut\nBranche : feat/deux\n');
  });

  it('le fichier changé entre le relevé et Créer : la ligne posée dans le texte relu, la retouche de l’autre gardée', () => {
    put(LIST);
    const seen = todoView(agent, null).items;   // le relevé
    put(`${LIST}\n## Trois\nAjouté entre-temps.\n`);   // un autre agent écrit
    markTodo(dir, seen[0].title, 'feat/un');
    expect(read()).toBe('## Un\nContexte un.\nSource : demande\nBranche : feat/un\n\n## Deux\nContexte deux.\nSource : défaut\n\n## Trois\nAjouté entre-temps.\n');
  });

  it('titre disparu : fichier inchangé', () => {
    put(LIST);
    markTodo(dir, 'Disparu', 'feat/x');
    expect(read()).toBe(LIST);
  });

  it('pas de fichier : rien de créé', () => {
    markTodo(dir, 'Un', 'feat/x');
    expect(fs.existsSync(root)).toBe(false);
  });

  it('le fichier un lien : rien d’écrit, la cible intacte', () => {
    fs.mkdirSync(root, { recursive: true });
    const target = path.join(fake.userData, 'dehors.md');
    fs.writeFileSync(target, LIST);
    fs.symlinkSync(target, file);
    markTodo(dir, 'Un', 'feat/x');
    expect(fs.readFileSync(target, 'utf8')).toBe(LIST);
  });

  it('la racine un lien : rien d’écrit dans la cible', () => {
    const outside = path.join(fake.userData, 'dehors');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'a-faire.md'), LIST);
    fs.mkdirSync(path.dirname(root), { recursive: true });
    fs.symlinkSync(outside, root);
    markTodo(dir, 'Un', 'feat/x');
    expect(fs.readFileSync(path.join(outside, 'a-faire.md'), 'utf8')).toBe(LIST);
  });

  it('une écriture qui échoue (fichier en lecture seule) : avalée, sans lever', () => {
    put(LIST);
    fs.chmodSync(file, 0o444);
    expect(() => markTodo(dir, 'Un', 'feat/x')).not.toThrow();
    expect(read()).toBe(LIST);
  });
});

describe('dropTodo', () => {
  const LAUNCHED = '## Un\nContexte un.\nSource : demande\nBranche : feat/un\n\n## Deux\nContexte deux.\nSource : défaut\n';

  it('l’élément de la branche retiré, les autres gardés', () => {
    put(LAUNCHED);
    dropTodo(dir, 'feat/un');
    expect(read()).toBe('## Deux\nContexte deux.\nSource : défaut\n');
  });

  it('la retouche d’un autre agent entre-temps gardée', () => {
    put(LAUNCHED);
    todoView(agent, null);
    put(`${LAUNCHED}\n## Trois\nAjouté entre-temps.\n`);
    dropTodo(dir, 'feat/un');
    expect(read()).toBe('## Deux\nContexte deux.\nSource : défaut\n\n## Trois\nAjouté entre-temps.\n');
  });

  it('aucun élément de cette branche : inchangé', () => {
    put(LAUNCHED);
    dropTodo(dir, 'feat/autre');
    expect(read()).toBe(LAUNCHED);
  });

  it('pas de fichier : rien de créé ; un lien : rien d’écrit', () => {
    dropTodo(dir, 'feat/un');
    expect(fs.existsSync(root)).toBe(false);
    const target = path.join(fake.userData, 'dehors.md');
    fs.writeFileSync(target, LAUNCHED);
    fs.mkdirSync(root, { recursive: true });
    fs.symlinkSync(target, file);
    dropTodo(dir, 'feat/un');
    expect(fs.readFileSync(target, 'utf8')).toBe(LAUNCHED);
  });
});

describe('openTodo', () => {
  const opened: string[] = [];
  const open = (f: string) => { opened.push(f); };
  beforeEach(() => { opened.length = 0; });

  it('le fichier présent : ouvert tel quel', () => {
    put(LIST);
    openTodo(agent, open);
    expect(opened).toEqual([file]);
    expect(read()).toBe(LIST);
  });

  it('absent : créé vide (le dossier du projet avec lui) puis ouvert', () => {
    expect(fs.existsSync(root)).toBe(false);
    openTodo(agent, open);
    expect(read()).toBe('');
    expect(opened).toEqual([file]);
  });

  it('le dossier du projet existe sans le fichier : créé vide puis ouvert', () => {
    fs.mkdirSync(root, { recursive: true });
    openTodo(agent, open);
    expect(read()).toBe('');
    expect(opened).toEqual([file]);
  });

  it('le fichier un lien : rien d’ouvert', () => {
    fs.mkdirSync(root, { recursive: true });
    const target = path.join(fake.userData, 'dehors.md');
    fs.writeFileSync(target, LIST);
    fs.symlinkSync(target, file);
    openTodo(agent, open);
    expect(opened).toEqual([]);
    expect(fs.readFileSync(target, 'utf8')).toBe(LIST);
  });

  it('la racine un lien : rien d’ouvert, rien de créé dans la cible', () => {
    const outside = path.join(fake.userData, 'dehors');
    fs.mkdirSync(outside);
    fs.mkdirSync(path.dirname(root), { recursive: true });
    fs.symlinkSync(outside, root);
    openTodo(agent, open);
    expect(opened).toEqual([]);
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it('la création échoue (le parent du dossier du projet est un fichier) : rien d’ouvert, sans lever', () => {
    fs.mkdirSync(path.dirname(path.dirname(root)), { recursive: true });
    fs.writeFileSync(path.dirname(root), 'x');
    expect(() => openTodo(agent, open)).not.toThrow();
    expect(opened).toEqual([]);
  });
});
