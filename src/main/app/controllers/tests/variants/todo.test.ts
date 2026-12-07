// Variants de la liste À faire côté appli (note 0.16.0-a-faire) : le fichier a-faire.md à la racine du dossier des
// artefacts du projet (le même pour un dépôt et son worktree), le relevé (éléments, agent sur la base), markTodo et
// dropTodo (relus à l'instant de l'écriture ; un groupe vidé part avec), l'état de chaque élément lancé (note
// 0.16.0-a-faire-groupes-etat), openTodo (créé vide au besoin), les liens refusés, les échecs avalés.
// Sur le vrai contrôleur et de vrais fichiers (userData temporaire, config.json réel) ; faux : Electron (userData),
// controllers/vibecoder (le dernier relevé de chaque agent, réglé par le cas ; fromGh : une réponse par clé, gardée
// jusqu'à `expire`, comme les 60 s), controllers/my-prs (les têtes de PR ouvertes gardées, par dossier de la tête de
// famille) et technicals/github (ghRun relève le dossier et le préfixe, openIssues rend la réponse du cas).
// Les issues GitHub (note 0.16.0-a-faire-issues-github) : le réglage `todo` du fichier du projet, la liste lue par gh,
// les issues lancées, l'état, les lignes des issues fermées retirées, markIssues.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentConfig } from 'core/agents';

const fake = vi.hoisted(() => ({
  userData: '', views: {} as Record<string, unknown>,
  heads: {} as Record<string, string[]>, asked: [] as string[],   // les têtes de PR ouvertes gardées, par dossier de la tête de famille
  cache: new Map<string, { value: unknown; stale?: boolean }>(), keys: [] as string[], asks: [] as Promise<unknown>[],   // fromGh
  answers: [] as unknown[], calls: 0, runs: [] as { dir: string; prefix: string[] }[],                    // gh
}));
vi.mock('electron', () => ({ app: { getPath: () => fake.userData }, dialog: {} }));
vi.mock('app/windows', () => ({ conversationNotice: () => {} }));
vi.mock('app/controllers/agents', () => ({ viewAgent: () => null }));
vi.mock('app/controllers/vibecoder', () => ({
  lastView: (id: string) => fake.views[id] ?? null,
  // une seule demande par clé tant que `expire` n'est pas passé ; jamais attendue (la valeur gardée, sinon null)
  fromGh: (key: string, ask: () => Promise<unknown>) => {
    fake.keys.push(key);
    const hit = fake.cache.get(key);
    if (!hit || hit.stale) {   // comme le vrai : la valeur gardée reste rendue pendant la nouvelle demande
      const entry = { value: hit?.value ?? null as unknown, stale: false };
      fake.cache.set(key, entry);
      fake.asks.push(ask().then((v) => { entry.value = v; }));
    }
    return hit?.value ?? null;
  },
}));
vi.mock('technicals/github', async (importOriginal) => ({
  ...await importOriginal<typeof import('technicals/github')>(),
  ghRun: (dir: string, prefix: string[]) => { fake.runs.push({ dir, prefix }); return () => Promise.resolve(null); },
  githubReader: () => ({ openIssues: () => { fake.calls++; return fake.answers.length ? Promise.resolve(fake.answers.shift()) : new Promise(() => {}); } }),
}));
vi.mock('app/controllers/my-prs', () => ({ prHeads: (dir: string) => { fake.asked.push(dir); return fake.heads[dir] ?? []; } }));

const { dropTodo, markIssues, markTodo, openTodo, todoFile, todoSourceOf, todoView: view } = await import('app/controllers/todo');
const { loadConfig } = await import('app/settings');
const { projectArtifactsPath } = await import('app/controllers/artifacts');

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'pipe' });
const mk = (id: string, dir: string, parent?: string): AgentConfig =>
  ({ id, dir, name: id, model: '', effort: '', mode: 'default', sessionId: null, ...(parent ? { parent: { id: parent } } : {}) });
const setAgents = (...agents: AgentConfig[]) => fs.writeFileSync(path.join(fake.userData, 'config.json'), JSON.stringify({ agents }));
const onBranch = (branch: string) => ({ repo: { branch, base: 'main', changed: 0 } });

// Le relevé donne la configuration et le dossier du projet (la racine, créée ou non par le cas).
const todoView = (a: AgentConfig, here: { branch: string; base: string; merged?: boolean } | null, branches?: string[] | null) =>
  view(a, here, loadConfig(), root, branches);

let dir = '';
let root = '';
let file = '';
let agent: AgentConfig;

beforeEach(() => {
  fake.userData = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-afaire-')));
  fake.views = {};
  fake.heads = {};
  fake.asked = [];
  fake.cache.clear();
  fake.keys = [];
  fake.asks = [];
  fake.answers = [];
  fake.calls = 0;
  fake.runs = [];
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

describe('todoView : l’état des éléments lancés', () => {
  const here = (branch: string, merged?: boolean) => ({ branch, base: 'main', ...(merged !== undefined && { merged }) });
  const states = (a: AgentConfig, h: ReturnType<typeof here> | null, branches?: string[] | null) =>
    todoView(a, h, branches).items.map((i) => i.state);
  const merged = (branch: string) => ({ repo: { branch, base: 'main', changed: 0 }, pr: { state: 'MERGED' } });
  beforeEach(() => put('## Un\nContexte un.\nBranche : feat/un\n'));

  it('un élément lancé, sa branche dans branches : doing', () => {
    setAgents(agent);
    expect(states(agent, here('main'), ['main', 'feat/un'])).toEqual(['doing']);
  });

  it('sa branche tête d’une PR ouverte gardée : testing, lue pour le dossier de la tête de la famille', () => {
    const child = mk('c', path.join(fake.userData, 'enfant'), 'a1');
    setAgents(agent, child);
    fake.heads[dir] = ['feat/un'];
    expect(states(child, here('feat/un'), ['feat/un'])).toEqual(['testing']);
    expect(fake.asked).toEqual([dir]);
  });

  it('l’agent sur sa branche voit sa PR fusionnée : done', () => {
    setAgents(agent);
    expect(states(agent, here('feat/un', true), ['feat/un'])).toEqual(['done']);
  });

  it('un autre agent de la famille, PR fusionnée (dernier relevé) : done', () => {
    const child = mk('c', path.join(fake.userData, 'enfant'), 'a1');
    setAgents(agent, child);
    fake.views.c = merged('feat/un');
    expect(states(agent, here('main'), ['main', 'feat/un'])).toEqual(['done']);
  });

  it('aucune source : launched', () => {
    setAgents(agent);
    expect(states(agent, here('main'), ['main'])).toEqual(['launched']);
  });

  it('branches null ou absent, pas de relevé : launched', () => {
    setAgents(agent);
    expect(states(agent, null, null)).toEqual(['launched']);
    expect(states(agent, null)).toEqual(['launched']);
  });

  it('l’agent sur sa branche, PR non fusionnée : doing, pas done', () => {
    setAgents(agent);
    expect(states(agent, here('feat/un', false), ['feat/un'])).toEqual(['doing']);
  });

  it('la PR d’un autre agent fusionnée mais une autre branche : l’élément n’est pas done', () => {
    const child = mk('c', path.join(fake.userData, 'enfant'), 'a1');
    setAgents(agent, child);
    fake.views.c = merged('feat/autre');
    expect(states(agent, here('main'), ['feat/un'])).toEqual(['doing']);
  });

  it('une autre famille ne compte pas', () => {
    const other = mk('o', path.join(fake.userData, 'autre'));
    setAgents(agent, other);
    fake.views.o = merged('feat/un');
    expect(states(agent, here('main'), [])).toEqual(['launched']);
  });

  it('fusionnée et ouverte à la fois : done', () => {
    setAgents(agent);
    fake.heads[dir] = ['feat/un'];
    expect(states(agent, here('feat/un', true), ['feat/un'])).toEqual(['done']);
  });

  it('un agent sans famille (absent de la config) : ses PR ouvertes d’après son dossier', () => {
    setAgents();
    fake.heads[dir] = ['feat/un'];
    expect(states(agent, here('main'), ['feat/un'])).toEqual(['testing']);
  });

  it('un élément sans branche : sans état', () => {
    put('## Un\nContexte un.\n');
    setAgents(agent);
    expect(states(agent, here('main'), ['feat/un'])).toEqual([undefined]);
  });
});

describe('markTodo', () => {
  it('avec group : la ligne sous la sous-tâche de ce groupe, pas sous celle de même titre d’un autre', () => {
    put('## Autre\nC.\n\n### Étape\nUne.\n\n## Groupe\nC.\n\n### Étape\nDeux.\n');
    markTodo(dir, 'Étape', 'feat/g', 'Groupe');
    expect(read()).toBe('## Autre\nC.\n\n### Étape\nUne.\n\n## Groupe\nC.\n\n### Étape\nDeux.\nBranche : feat/g\n');
  });

  it('un groupe lancé : un appel par sous-tâche libre', () => {
    put('## Groupe\nC.\n\n### A\nUne.\n\n### B\nDeux.\n');
    markTodo(dir, 'A', 'feat/g', 'Groupe');
    markTodo(dir, 'B', 'feat/g', 'Groupe');
    expect(read()).toBe('## Groupe\nC.\n\n### A\nUne.\nBranche : feat/g\n\n### B\nDeux.\nBranche : feat/g\n');
  });

  it('group inconnu : fichier inchangé', () => {
    put('## Groupe\nC.\n\n### A\nUne.\n');
    markTodo(dir, 'A', 'feat/g', 'Ailleurs');
    expect(read()).toBe('## Groupe\nC.\n\n### A\nUne.\n');
  });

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

  it('le groupe dont la dernière sous-tâche part : retiré avec elle', () => {
    put('## Groupe\nC.\n\n### A\nUne.\nBranche : feat/g\n\n### B\nDeux.\nBranche : feat/g\n\n## Deux\nD.\n');
    dropTodo(dir, 'feat/g');
    expect(read()).toBe('## Deux\nD.\n');
  });

  it('un groupe dont une sous-tâche n’est pas livrée, ou d’une autre branche : gardé', () => {
    put('## Groupe\nC.\n\n### A\nUne.\nBranche : feat/g\n\n### B\nDeux.\nBranche : feat/h\n\n### C\nTrois.\n');
    dropTodo(dir, 'feat/g');
    expect(read()).toBe('## Groupe\nC.\n\n### B\nDeux.\nBranche : feat/h\n\n### C\nTrois.\n');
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

// Les issues GitHub : le projet de `dir` porte "todo": "github" dans son fichier du projet.
describe('les issues GitHub', () => {
  const ISSUES = [{ number: 7, title: 'Sept', body: 'Texte sept.' }, { number: 9, title: 'Neuf', body: 'Texte neuf.' }];
  const here = (branch: string, merged?: boolean) => ({ branch, base: 'main', ...(merged !== undefined && { merged }) });
  const issuesFile = () => path.join(root, 'a-faire-issues.md');
  const setting = (home: string, json: string) => {
    fs.mkdirSync(path.join(home, '.vibecoder'), { recursive: true });
    fs.writeFileSync(path.join(home, '.vibecoder', 'project.json'), json);
  };
  const github = (home = dir) => setting(home, '{"todo":"github"}');
  const arrive = () => Promise.all(fake.asks);
  const expire = () => { for (const e of fake.cache.values()) e.stale = true; };   // les 60 s passées : fromGh redemande
  const titles = (a: AgentConfig = agent) => todoView(a, null).items.map((i) => i.title);

  describe('todoSourceOf', () => {
    it('un projet sans clé todo, sans fichier ou au fichier illisible : file', () => {
      setAgents(agent);
      expect(todoSourceOf(agent, loadConfig())).toBe('file');
      setting(dir, '{"commands":[]}');
      expect(todoSourceOf(agent, loadConfig())).toBe('file');
      setting(dir, 'pas du json');
      expect(todoSourceOf(agent, loadConfig())).toBe('file');
    });

    it('"todo": "github" : github', () => {
      setAgents(agent);
      github();
      expect(todoSourceOf(agent, loadConfig())).toBe('github');
    });

    it('un worktree prend le réglage de sa tête, pas celui de son propre dossier', () => {
      const child = mk('c', path.join(fake.userData, 'enfant'), 'a1');
      setAgents(agent, child);
      github();
      setting(child.dir, '{}');
      expect(todoSourceOf(child, loadConfig())).toBe('github');
      setting(dir, '{}');
      setting(child.dir, '{"todo":"github"}');
      expect(todoSourceOf(child, loadConfig())).toBe('file');
    });

    it('un enfant dont la tête est partie : file', () => {
      const child = mk('c', path.join(fake.userData, 'enfant'), 'a1');
      setAgents(child);
      github();
      setting(child.dir, '{"todo":"github"}');
      expect(todoSourceOf(child, loadConfig())).toBe('file');
    });
  });

  describe('todoView', () => {
    it('un projet sans clé todo : a-faire.md comme avant, sans source, gh jamais demandé', () => {
      setAgents(agent);
      put(LIST);
      const v = todoView(agent, null);
      expect(v.items.map((i) => i.title)).toEqual(['Un', 'Deux']);
      expect('source' in v).toBe(false);
      expect(fake.keys).toEqual([]);
      expect(fake.runs).toEqual([]);
    });

    it('projet sur GitHub : les issues en éléments, source github ; a-faire.md ni lu ni écrit', async () => {
      setAgents(agent);
      github();
      put(LIST);
      fake.answers = [ISSUES];
      todoView(agent, null);
      await arrive();
      const v = todoView(agent, null);
      expect(v.source).toBe('github');
      expect(v.items.map((i) => [i.issue, i.title, i.context])).toEqual([[7, 'Sept', 'Texte sept.'], [9, 'Neuf', 'Texte neuf.']]);
      expect(read()).toBe(LIST);
      expect(fs.readdirSync(root)).toEqual(['a-faire.md']);
    });

    it('gh : un seul issue list par tête, clé `issues <dossier de la tête>`, derrière le préfixe de la tête', async () => {
      const child = mk('c', path.join(fake.userData, 'enfant'), 'a1');
      setAgents(agent, child);
      github();
      fs.writeFileSync(path.join(dir, '.vibecoder', 'project.json'), '{"todo":"github","commands":[],"prefix":"distrobox enter dev --"}');
      fake.answers = [ISSUES];
      todoView(agent, null);
      todoView(child, null);
      todoView(agent, null);
      await arrive();
      expect(fake.calls).toBe(1);
      expect(new Set(fake.keys)).toEqual(new Set([`issues ${dir}`]));
      expect(fake.runs.every((r) => r.dir === dir && r.prefix.join(' ') === 'distrobox enter dev --')).toBe(true);
      expect(fake.runs).not.toEqual([]);
      expect(titles(child)).toEqual(['Sept', 'Neuf']);
    });

    it('pas encore de réponse : aucun élément, le relevé n’attend pas', () => {
      setAgents(agent);
      github();
      const v = todoView(agent, null);
      expect(v).toMatchObject({ items: [], source: 'github', onBase: null });
      expect('unavailable' in v).toBe(false);
      expect(fake.calls).toBe(1);
    });

    it('gh en échec : la dernière liste reste, sans unavailable ; en échec dès la première : aucune, unavailable', async () => {
      setAgents(agent);
      github();
      fake.answers = [null];
      todoView(agent, null);
      await arrive();
      expect(todoView(agent, null)).toMatchObject({ items: [], unavailable: true });
      expire();
      fake.answers = [ISSUES];
      todoView(agent, null);
      await arrive();
      expect(titles()).toEqual(['Sept', 'Neuf']);
      expect('unavailable' in todoView(agent, null)).toBe(false);
      expire();
      fake.answers = [null];
      todoView(agent, null);
      await arrive();
      expect(titles()).toEqual(['Sept', 'Neuf']);
      expect('unavailable' in todoView(agent, null)).toBe(false);
    });

    it('une liste vide arrivée remplace la précédente', async () => {
      setAgents(agent);
      github();
      fake.answers = [ISSUES];
      todoView(agent, null);
      await arrive();
      expire();
      fake.answers = [[]];
      todoView(agent, null);
      await arrive();
      expect(titles()).toEqual([]);
    });

    it('une issue lancée : sa branche, son état (launched, doing, testing, done)', async () => {
      setAgents(agent);
      github();
      fs.mkdirSync(root, { recursive: true });
      fs.writeFileSync(issuesFile(), '#7 → feat/sept\n#9 → feat/neuf\n');
      fake.answers = [[...ISSUES, { number: 11, title: 'Onze', body: '' }]];
      todoView(agent, null);
      await arrive();
      fake.heads[dir] = ['feat/sept'];
      const v = todoView(agent, here('feat/neuf', true), ['feat/sept', 'feat/neuf']);
      expect(v.items.map((i) => [i.issue, i.branch, i.state])).toEqual([[7, 'feat/sept', 'testing'], [9, 'feat/neuf', 'done'], [11, null, undefined]]);
      fake.heads[dir] = [];
      expect(todoView(agent, here('main'), ['feat/sept']).items.map((i) => i.state)).toEqual(['doing', 'launched', undefined]);
    });

    it('une liste arrivée : la ligne d’une issue fermée retirée, les autres et leurs retouches gardées', async () => {
      setAgents(agent);
      github();
      fs.mkdirSync(root, { recursive: true });
      fs.writeFileSync(issuesFile(), '#7 → feat/sept\n#8 → feat/huit\n#9 → feat/neuf\n');
      fake.answers = [ISSUES];
      todoView(agent, null);
      await arrive();
      expect(fs.readFileSync(issuesFile(), 'utf8')).toBe('#7 → feat/sept\n#9 → feat/neuf\n');
    });

    it('une liste qui échoue (null) : le fichier des issues lancées intact', async () => {
      setAgents(agent);
      github();
      fs.mkdirSync(root, { recursive: true });
      fs.writeFileSync(issuesFile(), '#8 → feat/huit\n');
      fake.answers = [null];
      todoView(agent, null);
      await arrive();
      expect(fs.readFileSync(issuesFile(), 'utf8')).toBe('#8 → feat/huit\n');
    });

    it('le fichier des issues lancées un lien ou absent : lu comme vide, rien de créé ni d’écrit', async () => {
      setAgents(agent);
      github();
      fs.mkdirSync(root, { recursive: true });
      const target = path.join(fake.userData, 'dehors.md');
      fs.writeFileSync(target, '#7 → feat/sept\n#8 → feat/huit\n');
      fs.symlinkSync(target, issuesFile());
      fake.answers = [ISSUES];
      todoView(agent, null);
      await arrive();
      expect(todoView(agent, null).items.map((i) => i.branch)).toEqual([null, null]);
      expect(fs.readFileSync(target, 'utf8')).toBe('#7 → feat/sept\n#8 → feat/huit\n');
      fs.rmSync(issuesFile());
      fs.rmSync(target);
      expect(todoView(agent, null).items).toHaveLength(2);
      expect(fs.existsSync(issuesFile())).toBe(false);
    });

    it('la liste arrivée sans dossier du projet : rien de créé', async () => {
      setAgents(agent);
      github();
      fake.answers = [ISSUES];
      todoView(agent, null);
      await arrive();
      expect(fs.existsSync(root)).toBe(false);
    });
  });

  describe('markIssues', () => {
    it('une ligne par numéro, le fichier et le dossier créés s’ils manquent', () => {
      markIssues(dir, [7, 9], 'feat/x');
      expect(fs.readFileSync(issuesFile(), 'utf8')).toBe('#7 → feat/x\n#9 → feat/x\n');
    });

    it('le fichier relu à cet instant : la retouche d’un autre gardée, un numéro déjà lancé pas répété', () => {
      markIssues(dir, [7], 'feat/x');
      fs.appendFileSync(issuesFile(), '#8 → feat/h\n');
      markIssues(dir, [7, 9], 'feat/y');
      expect(fs.readFileSync(issuesFile(), 'utf8')).toBe('#7 → feat/x\n#8 → feat/h\n#9 → feat/y\n');
    });

    it('une branche vide ou sur plusieurs lignes, aucun numéro : rien d’écrit', () => {
      markIssues(dir, [7], ' ');
      markIssues(dir, [7], 'a\nb');
      markIssues(dir, [], 'feat/x');
      expect(fs.existsSync(root)).toBe(false);
    });

    it('le fichier un lien : rien d’écrit, la cible intacte', () => {
      fs.mkdirSync(root, { recursive: true });
      const target = path.join(fake.userData, 'dehors.md');
      fs.writeFileSync(target, '');
      fs.symlinkSync(target, issuesFile());
      markIssues(dir, [7], 'feat/x');
      expect(fs.readFileSync(target, 'utf8')).toBe('');
    });

    it('la racine un lien : rien d’écrit dans la cible', () => {
      const outside = path.join(fake.userData, 'dehors');
      fs.mkdirSync(outside);
      fs.mkdirSync(path.dirname(root), { recursive: true });
      fs.symlinkSync(outside, root);
      markIssues(dir, [7], 'feat/x');
      expect(fs.readdirSync(outside)).toEqual([]);
    });

    it('une écriture qui échoue (fichier en lecture seule) : avalée, sans lever', () => {
      markIssues(dir, [7], 'feat/x');
      fs.chmodSync(issuesFile(), 0o444);
      expect(() => markIssues(dir, [9], 'feat/y')).not.toThrow();
      expect(fs.readFileSync(issuesFile(), 'utf8')).toBe('#7 → feat/x\n');
    });

    it('a-faire.md n’est ni lu ni écrit', () => {
      put(LIST);
      markIssues(dir, [7], 'feat/x');
      expect(read()).toBe(LIST);
    });
  });
});
