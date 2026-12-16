// Variants du contrôleur de VibeCoder (note 0.8.0) : ce que le relevé lit et
// envoie au panneau, et le chemin d'une action jusqu'à l'agent.
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur
// disque, core) ; faux : Electron (fenêtres qui relèvent ce qu'on leur
// envoie), le SDK de Claude Code (relève les messages), git (ses faits, réglés
// par le cas), gh (les PR ouvertes, réglées par le cas), les fichiers livrés (ceux du dépôt) et le parcours (vibeView
// rend ce qu'il reçoit, pour le regarder).
// Après chaque cas et à chaque relance de l'appli au milieu d'un cas (relaunch), le relevé de l'instance est arrêté
// (stopVibeSurvey) : aucun relevé retardé d'un cas ne lit les fichiers du suivant (0.16.0-test-blobs-intermittent).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import type { JourneyInput } from 'core/vibecoder';
import { slow } from '../slow';
import { quiet } from 'app/tests/harness';

const fake = vi.hoisted(() => {
  type Handler = (...a: unknown[]) => void;
  class Win {
    sent: [string, unknown][] = [];
    handlers = new Map<string, Handler[]>();
    visible = false;
    webContents = {
      send: (ch: string, payload?: unknown) => { this.sent.push([ch, payload]); },
      on: () => {}, setWindowOpenHandler: () => {},
    };
    on(ev: string, fn: Handler) { this.handlers.set(ev, [...(this.handlers.get(ev) || []), fn]); return this; }
    once(ev: string, fn: Handler) { return this.on(ev, fn); }
    emit(ev: string) { for (const fn of this.handlers.get(ev) || []) fn(); }
    loadFile() {} setAlwaysOnTop() {} setVisibleOnAllWorkspaces() {} setResizable() {} setBounds() {}
    getBounds() { return { x: 500, y: 500, width: 64, height: 64 }; }
    isVisible() { return this.visible; } isDestroyed() { return false; } isMinimized() { return false; }
    isFocused() { return false; }
    show() { this.visible = true; } showInactive() { this.visible = true; } hide() { this.visible = false; }
    focus() { this.emit('focus'); } restore() {} minimize() { this.visible = false; }
  }
  return {
    Win, userData: '', windows: [] as InstanceType<typeof Win>[], facts: null as unknown, messages: [] as unknown[],
    shown: null as string | null, diff: null as string | null, edited: [] as unknown[][], opened: [] as string[], revealed: [] as string[],
    tabs: [] as (string | null)[], steps: [] as { id: string; status: string }[],
    git: (() => null) as (args: string[]) => string | null, calls: [] as unknown[][], noChild: false,
    branches: null as string[] | null, synced: [] as string[], prs: null as unknown, login: 'moi' as string | null,
    found: null as unknown, people: null as unknown, factsCalls: 0, onFacts: null as null | (() => Promise<void>),   // factsCalls : un relevé de git par relevé de l'agent ; onFacts : le fait attendre ou échouer
    asked: [] as string[],   // asked : les branches dont gh a été interrogé (prForBranch)
    issues: null as { number: number; title: string; body: string }[] | null,   // les issues ouvertes que rend gh issue list (null : en échec)
    ignored: [] as string[] | null, ignoredDirs: [] as string[],   // git.ignored : les fichiers que git ignore (null : git en échec), les dossiers demandés
    real: false as boolean,   // le vrai parcours (vibeView), pour les cas qui lisent les validations ; sinon il rend ce qu'il reçoit
    dev: null as 'reload' | 'restart' | null, answer: 0, busy: false, release: (() => {}) as (v?: unknown) => void,
    fork: null as string | null, reads: [] as unknown[][], onFork: null as null | (() => Promise<void>),
    // Le socket de l'écran : les commandes envoyées [commande, arguments] ; la réponse du cas (null : celle de l'exécuteur, 'down' : socket indisponible).
    sent: [] as [string, unknown][], reply: null as null | 'down' | ((command: string, args: unknown) => unknown),
    exec: (async () => null) as (agent: unknown, command: string, args: unknown) => Promise<unknown>,
  };
});

vi.mock('electron', () => ({
  app: { getPath: () => fake.userData, quit: () => {}, setBadgeCount: () => true },
  BrowserWindow: class extends fake.Win { constructor() { super(); fake.windows.push(this); } },
  screen: { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
  Notification: class { static isSupported() { return false; } on() {} show() {} },
  shell: { openExternal: (url: string) => { fake.opened.push(url); }, showItemInFolder: (file: string) => { fake.revealed.push(file); } }, clipboard: {},
  // Le décodeur d'images d'Electron ne lit rien : un GIF part tel quel, un PNG est refusé.
  nativeImage: { createFromBuffer: () => ({ isEmpty: () => true }) },
  dialog: { showMessageBox: async (o: { message: string }) => { fake.calls.push(['dialog', o.message]); return { response: fake.answer }; } },
}));
// L'appli lancée depuis les sources (app/dev) : son état réglé par le cas, ses actions relevées.
vi.mock('app/dev', () => ({
  devState: () => fake.dev,
  reloadPages: () => { fake.calls.push(['reloadPages']); },
  restartApp: () => { fake.calls.push(['restartApp']); },
}));

// Claude Code : chaque message reçu est relevé, et le tour finit aussitôt.
vi.mock('technicals/claude', () => ({
  launcher: () => ({ executable: 'claude' }),
  loadSdk: async () => ({
    getSessionInfo: async () => null,
    getSessionMessages: async () => [],
    query: ({ prompt }: { prompt: AsyncIterable<{ message: { content: unknown } }> }) => Object.assign((async function* run() {
      for await (const m of prompt) {
        fake.messages.push(m.message.content);
        if (fake.busy) await new Promise((r) => { fake.release = r; });   // un tour qui dure : l'agent au travail
        yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
      }
    }()), { setPermissionMode: async () => {}, setModel: async () => {}, interrupt: async () => {} }),
  }),
}));

vi.mock('technicals/git', () => ({
  gitRun: () => async (args: string[]) => fake.git(args),
  gitReader: () => ({
    facts: async () => { fake.factsCalls++; if (fake.onFacts) await fake.onFacts(); return fake.facts; }, commit: async () => fake.diff,
    show: async (ref: string, p: string) => { fake.reads.push(['show', ref, p]); return fake.shown; },
    forkPoint: async (base: string) => { fake.reads.push(['forkPoint', base]); await fake.onFork?.(); return fake.fork; },
    ignored: async (d: string) => { fake.ignoredDirs.push(d); return fake.ignored; },
    branches: async () => fake.branches, sync: async (base: string) => { fake.synced.push(base); return { behind: 1, baseAhead: 2 }; },
  }),
  okRef: (ref: string) => /^(?!-)(?!.*\.\.)[A-Za-z0-9._/-]+$/.test(ref),
}));

// gh : les PR ouvertes du dépôt, réglées par le cas ; le reste sans réponse.
vi.mock('technicals/github', async (original) => ({
  ...await original<typeof import('technicals/github')>(),
  githubReader: () => ({
    prForBranch: async (branch: string) => { fake.asked.push(branch); return fake.found; }, prState: async () => null, prPeople: async () => fake.people,
    openPrs: async () => fake.prs, login: async () => fake.login, myPrs: async () => [], openIssues: async () => fake.issues,
  }),
}));

// L'éditeur : relève ce qu'on lui fait ouvrir.
vi.mock('technicals/editor', () => ({
  findEditor: () => ({ name: 'éditeur', open: () => {}, openFile: (file: string, line?: number) => { fake.edited.push([file, line]); } }),
}));

// Les fichiers livrés : ceux du dépôt (resources/).
vi.mock('technicals/paths', async (original) => ({
  ...await original<typeof import('technicals/paths')>(),
  resourcePath: (name: string) => `${process.cwd()}/resources/${name}`,
}));

vi.mock('core/vibecoder', async (original) => { const core = await original<typeof import('core/vibecoder')>(); return ({
  ...core,
  vibeView: (input: JourneyInput) => fake.real ? core.vibeView(input) : ({
    ...input, pr: input.pr && { number: input.pr }, prs: input.github?.prs ?? null, steps: fake.steps, commits: input.repo?.commits ?? [], invariants: [], variants: [], modules: [], questions: [],
    checklist: [{ text: 'Chaque diff a été relu', done: null, manual: true }, { text: 'La note est à jour', done: false }],
    actions: input.actions.map((a) => ({
      ...a, who: input.who[a.id], model: input.model[a.id], models: input.model[a.id] ? ['haiku', 'sonnet', 'opus'] : [], primary: false, disabled: null,
    })),
  }),
}); });

// Les actions directes, la recette et les worktrees : relevés (0.12.0-worktrees).
const OK = { ok: true, line: 'ok', detail: '' };
vi.mock('technicals/direct', async (original) => ({
  ...await original<typeof import('technicals/direct')>(),
  directRunner: ({ out: o }: { out: string }) => ({
    loadPr: async (n: number) => {
      fake.calls.push(['loadPr', n]);
      fs.writeFileSync(path.join(o, `pr-${n}.json`), JSON.stringify({ number: n, head: 'feat/x', base: 'main' }));
      return OK;
    },
    sameRepo: async (n: number) => { fake.calls.push(['sameRepo', n]); return OK; },
    fetchBranch: async (b: string) => { fake.calls.push(['fetch', b]); return OK; },
    pullBranch: async (b: string) => { fake.calls.push(['pull', b]); return OK; },
    switchTo: async (...b: string[]) => { fake.calls.push(['switch', ...b]); return OK; },
    stash: async () => { fake.calls.push(['stash']); return OK; },
    toBase: async (b: string, base: string) => { fake.calls.push(['toBase', b, base]); return OK; },
    fetchAll: async () => { fake.calls.push(['fetchAll']); if (fake.busy) await new Promise((r) => { fake.release = r; }); return OK; },
    pull: async () => { fake.calls.push(['pull']); return OK; },
    rebase: async (onto: string) => { fake.calls.push(['rebase', onto]); return OK; },
    push: async () => { fake.calls.push(['push']); return OK; },
    openPr: async (a: unknown) => { fake.calls.push(['openPr', a]); return { ok: true, line: '#7 https://github.com/o/d/pull/7', detail: '' }; },
    requestReview: async (n: number, login: string) => { fake.calls.push(['requestReview', n, login]); return OK; },
  }),
}));
vi.mock('app/controllers/recipe', async (original) => ({
  ...await original<typeof import('app/controllers/recipe')>(),
  createWorktree: async (home: { id: string }, w: unknown) => {
    fake.calls.push(['createWorktree', home.id, w]);
    return { ok: true, line: 'worktree créé', dir: '/wt' };
  },
}));
vi.mock('app/controllers/worktrees', async (original) => ({
  ...await original<typeof import('app/controllers/worktrees')>(),
  prWorktreeReady: async (a: { id: string }, ...rest: unknown[]) => { fake.calls.push(['prWorktreeReady', a.id, ...rest]); },
  removeWorktreeChild: async (a: { id: string }) => { fake.calls.push(['removeWorktreeChild', a.id]); return { ok: true, line: 'worktree retiré' }; },
  // L'enfant de la nouvelle demande : enregistré, en Créer.
  openChild: async (parent: { id: string }, dir: string, o: unknown) => {
    fake.calls.push(['openChild', parent.id, dir, o]);
    if (fake.noChild) return null;   // la question de confiance refusée
    const { loadConfig, saveConfig } = await import('app/settings');
    const child = { id: 'c1', dir, name: 'enfant', model: '', effort: '', mode: 'default', sessionId: null, parent: { id: parent.id },
      vibe: { flow: 'create' as const, pr: null } };
    saveConfig({ agents: [...loadConfig().agents, child] });
    return child;
  },
}));

// Copier un artefact : relevé, puis une erreur inattendue (un droit d'écriture manquant…) ; le reste, vrai.
// artifactFiles (runDirect copy-artifact : un id inconnu refusé avant la boîte) : un id du relevé est de la forme a<i>.
vi.mock('app/controllers/artifacts', async (original) => ({
  ...await original<typeof import('app/controllers/artifacts')>(),
  artifactFiles: (_a: unknown, ids: unknown) => (Array.isArray(ids) && ids.length && ids.every((i) => /^a\d+$/.test(String(i))) ? ids.map(String) : null),
  copyArtifact: async (a: { id: string }, ids: string[]) => { fake.calls.push(['copyArtifact', a.id, ids]); throw new Error('EACCES: permission denied'); },
  addArtifacts: async (a: { id: string }, paths: unknown, folder?: unknown) => { fake.calls.push(['addArtifacts', a.id, paths, folder]); if (fake.busy) await new Promise((r) => { fake.release = r; }); return { ok: true, line: 'Added by drop.', detail: '' }; },
}));

// Les courses : vraies ; runsTab relevé au passage.
// Le socket de l'écran : chaque commande est relevée après un aller-retour JSON (comme sur le fil), puis la réponse du cas
// (fake.reply) ; sans elle, celle de l'exécuteur, ce que le serveur appellera (runCommand, porte écran) ; 'down' : null, socket indisponible.
vi.mock('app/controllers/socket', async (original) => ({
  ...await original<typeof import('app/controllers/socket')>(),
  screenSend: async (agent: never, command: string, args?: unknown) => {
    const wire = args === undefined ? undefined : JSON.parse(JSON.stringify(args));
    fake.sent.push([command, wire]);
    if (fake.reply === 'down') return null;
    if (fake.reply) return fake.reply(command, wire);
    return JSON.parse(JSON.stringify(await fake.exec(agent, command, wire)));
  },
}));

vi.mock('app/controllers/artifact-ops', () => Object.fromEntries(
  ['renameArtifact', 'newArtifact', 'trashArtifacts', 'moveArtifacts', 'copyArtifacts', 'duplicateArtifacts'].map((fn) =>
    [fn, async (a: { id: string }, ...rest: unknown[]) => { fake.calls.push([fn, a.id, ...rest]); return { ok: true, line: `${fn} done.`, detail: '' }; }])));
vi.mock('app/controllers/runs', async (original) => {
  const runs = await original<typeof import('app/controllers/runs')>();
  return { ...runs, runsTab: (id: string | null) => { fake.tabs.push(id); runs.runsTab(id); } };
});

const NOTE = '# 0.8.0 — essai\n\n## Ce que ça fait\n\n- un essai\n';
const TEST = 'it(\'un cas\', () => {});\n';
// Attendre que l'appli se taise (quiet : plus de processus enfant ni de relevé en cours), pas un délai fixe (T-38, T-45).
const settle = () => quiet();
const write = (file: string, content: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };
// L'appli relancée au milieu d'un cas : le relevé de l'instance courante arrêté (stopVibeSurvey : ses minuteries retirées,
// le relevé en cours attendu), puis les modules rechargés (vi.resetModules) ; sans cet arrêt, son relevé retardé
// (THROTTLE_MS) tomberait dans la nouvelle instance et lirait ses fichiers, comme closeAll du décor. Les minuteries
// factices restent (le relevé des 4 s ne tourne toujours pas). Entre deux cas, l'afterEach arrête le relevé de même.
async function relaunch(): Promise<void> {
  await (await import('app/controllers')).stopVibeSurvey();
  vi.resetModules();
}
let dir = '';
let out = '';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  fake.windows = [];
  fake.messages = [];
  fake.edited = [];
  fake.shown = null;
  fake.fork = null;
  fake.onFork = null;
  fake.reads = [];
  fake.real = false;
  fake.diff = null;
  fake.opened = [];
  fake.tabs = [];
  fake.steps = [];
  fake.git = () => null;
  fake.calls = [];
  fake.sent = [];
  fake.reply = null;
  // L'exécuteur du graphe de modules courant (resetModules : un import dans le mock lirait l'ancien).
  fake.exec = async (agent, command, args) => (await import('app/controllers/commands')).runCommand(agent as never, { command, args, door: 'screen' });
  fake.branches = ['main', 'feat/x'];
  fake.synced = [];
  fake.prs = null;
  fake.login = 'moi';
  fake.found = null;
  fake.asked = [];
  fake.issues = null;
  fake.people = null;
  fake.ignored = [];
  fake.ignoredDirs = [];
  fake.dev = null;
  fake.answer = 0;
  fake.busy = false;
  fake.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-vibecoder-'));
  dir = path.join(fake.userData, 'projet');
  out = path.join(fake.userData, 'vibecoder-out', 'a1');   // les sorties de l'agent
  write(path.join(dir, 'docs/tickets/feat/0.8.0-essai.md'), NOTE);
  write(path.join(dir, 'src/x/tests/invariants/x.test.ts'), TEST);
  fake.facts = {
    branch: 'feat/0.8.0-essai', base: 'origin/main', head: 'h', commits: [], dirty: [],
    changed: ['docs/tickets/feat/0.8.0-essai.md', 'src/x/tests/invariants/x.test.ts'],
  };
  write(path.join(out, 'ponytail.md'), '- rien à redire\n');
  write(path.join(out, 'secret.txt'), 'pas une sortie');
  write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify([
    { id: 'checks', flow: 'create', step: 'revue', kind: 'send', label: 'Lancer les vérifications', text: '/vibecoder:verifier {{lang}} {{out}}' },
    { id: 'guide', flow: 'both', step: null, kind: 'send', needs: 'text', label: 'Demander', text: '{{text}}' },
  ]));
  write(path.join(fake.userData, 'config.json'), JSON.stringify({
    agents: [{ id: 'a1', dir, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null }],
  }));
});
// Le relevé retardé d'un cas ne doit pas lire les fichiers du suivant : retiré (stopVibeSurvey) avant les vraies minuteries.
afterEach(async () => { await (await import('app/controllers')).stopVibeSurvey(); vi.useRealTimers(); });

// Le panneau ouvert sur l'agent, la page prête : ses relevés reçus.
async function open() {
  const { openConversation } = await import('app/windows');
  const { panelReady } = await import('app/controllers');
  openConversation('a1');
  const panel = fake.windows.at(-1)!;
  panel.emit('ready-to-show');
  await panelReady();
  await settle();
  const vibes = () => panel.sent.filter(([ch]) => ch === 'conv:vibe').map(([, v]) => v as JourneyInput | null);
  const listed = () => panel.sent.filter(([ch]) => ch === 'agents:state').length;   // les envois de la liste des agents
  return { vibes, view: () => vibes().at(-1), listed };
}

// Le décor du fichier (0.16.0-test-blobs-intermittent) : le relevé retardé d'une instance ne tombe pas dans la suivante.
describe('relaunch : le relevé de l’instance arrêtée', () => {
  // Un relevé retardé armé (THROTTLE_MS) dans l'instance courante : un relevé à l'instant, puis un autre aussitôt, que le débit
  // retarde. L'horloge simulée (setTimeout et Date) pour l'avancer sans attendre ; l'horloge de quiet est la vraie.
  async function armed() {
    await open();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] });
    const { refreshVibe } = await import('app/controllers');
    await refreshVibe({ now: true });
    await refreshVibe();
  }
  // Une seconde de plus, puis l'horloge de chaque cas rendue ; l'appli se tait avant qu'on regarde ce qu'elle a lu.
  async function lapse() {
    await vi.advanceTimersByTimeAsync(1100);
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await settle();
  }

  it('relevé retardé armé, relaunch, minuterie avancée : plus aucun relevé', async () => {
    await armed();
    const surveys = fake.factsCalls;
    await relaunch();
    await lapse();
    expect(fake.factsCalls).toBe(surveys);
  });

  it('témoin, vi.resetModules seul : l’ancienne instance relit git (HEAD)', async () => {
    await armed();
    fake.reads = [];
    fake.facts = { ...fake.facts as object, head: 'h2' };   // un autre commit : le cache de l'ancienne instance ne le connaît pas
    const { stopVibeSurvey } = await import('app/controllers');   // l'ancienne instance, que l'afterEach n'atteint plus
    vi.resetModules();
    await lapse();
    await stopVibeSurvey();
    expect(fake.reads.filter((r) => r[1] === 'HEAD')).not.toEqual([]);
  });

  it('après l’arrêt (stopVibeSurvey), un relevé redemandé repart dans la même instance', async () => {
    await armed();
    const { stopVibeSurvey, refreshVibe } = await import('app/controllers');   // la même instance : aucun vi.resetModules
    await stopVibeSurvey();
    const surveys = fake.factsCalls;
    await refreshVibe({ now: true });
    expect(fake.factsCalls).toBeGreaterThan(surveys);
  });
});

describe('le relevé', () => {
  it('lit la note du ticket, les tests de la branche et leur lecture, les sorties sous leurs noms connus', async () => {
    const { blobSha } = await import('core/vibecoder');
    write(path.join(out, 'invariants', `${blobSha(TEST)}.md`), '# lecture\n');
    write(path.join(out, 'invariants', `${'f'.repeat(40)}.md`), '# une version précédente\n');   // toutes les lectures
    write(path.join(out, 'invariants', 'notes.md'), 'pas une lecture');                        // pas un nom connu
    const v = (await open()).view()!;
    expect(v.note).toMatchObject({ path: 'docs/tickets/feat/0.8.0-essai.md', text: NOTE, before: null });
    expect(v.tests).toEqual([{ path: 'src/x/tests/invariants/x.test.ts', blob: blobSha(TEST), text: TEST, base: undefined }]);
    expect(v.readings).toHaveLength(2);
    expect(v.readings).toEqual(expect.arrayContaining([
      { blob: blobSha(TEST), text: '# lecture\n', time: expect.any(Number), blocks: { 'un cas': expect.any(String) }, common: expect.any(String) },   // la lecture à jour : ses blocs et son code commun, rangés à côté
      { blob: 'f'.repeat(40), text: '# une version précédente\n', time: expect.any(Number) },
    ]));
    expect(Object.keys(v.outputs)).toEqual(['ponytail.md']); // secret.txt : pas un nom connu
  });

  // Le worktree d'une PR, sur une branche locale pr-<n> : la note se trouve d'après la branche de la PR (vu sur gt-plugins).
  it('un agent qui suit une PR sur une branche locale pr-12 : la note de la branche de la PR (head de sa fiche)', async () => {
    const { saveConfig, loadConfig } = await import('app/settings');
    saveConfig({ agents: loadConfig().agents!.map((a) => (a.id === 'a1' ? { ...a, vibe: { flow: 'create', pr: 12 } } : a)) });
    write(path.join(out, 'pr-12.json'), JSON.stringify({ number: 12, head: 'feat/0.8.0-essai', base: 'main' }));
    fake.facts = { ...fake.facts as object, branch: 'pr-12' };
    const v = (await open()).view()!;
    expect(v.note).toMatchObject({ path: 'docs/tickets/feat/0.8.0-essai.md' });
  });

  it('une PR gardée en mémoire, mais passé sur une autre branche : la note de cette branche, pas celle de la PR', async () => {
    const { saveConfig, loadConfig } = await import('app/settings');
    saveConfig({ agents: loadConfig().agents!.map((a) => (a.id === 'a1' ? { ...a, vibe: { flow: 'create', pr: 12 } } : a)) });
    write(path.join(out, 'pr-12.json'), JSON.stringify({ number: 12, head: 'feat/G2-1-autre', base: 'main' }));
    const v = (await open()).view()!;
    expect(v.note).toMatchObject({ path: 'docs/tickets/feat/0.8.0-essai.md' });
  });

  // Une note que git ignore (0.16.0-notes-hors-projet) : docs/tickets/ exclu du projet, la note reste sur le disque.
  describe('la note que git ignore', () => {
    const NOTE_PATH = 'docs/tickets/feat/0.8.0-essai.md';
    const INV = 'src/x/tests/invariants/x.test.ts';
    const notIn = (changed: string[]) => { fake.facts = { ...fake.facts as object, changed }; };

    it('docs/tickets/ exclu, la note sur le disque : le relevé la montre, ignorée', async () => {
      notIn([INV]);
      fake.ignored = [NOTE_PATH];
      const v = (await open()).view()!;
      expect(v.note).toMatchObject({ path: NOTE_PATH, text: NOTE, ignored: true });
      expect(fake.ignoredDirs).toContain('docs/tickets');
    });

    it('la même, rien de commité : l’étape PR ne coche pas « note commitée » ; un premier commit la coche', async () => {
      fake.real = true;
      notIn([INV]);
      fake.ignored = [NOTE_PATH];
      const done = async () => ((await open()).view() as unknown as VibeView).checklist[0];
      expect(await done()).toMatchObject({ text: 'La note est à jour', done: false });
      fake.facts = { ...fake.facts as object, commits: [{ hash: 'a'.repeat(40), subject: 'Squelettes', files: [INV] }] };
      await relaunch();
      expect((await done()).done).toBe(true);
    });

    it('un projet qui n’ignore rien : la note commitée, retrouvée comme avant, non ignorée', async () => {
      const v = (await open()).view()!;
      expect(v.note).toMatchObject({ path: NOTE_PATH, text: NOTE, ignored: false });
    });

    it('git.ignored en échec (null) : la note parmi les fichiers changés, comme avant', async () => {
      fake.ignored = null;
      expect((await open()).view()!.note).toMatchObject({ path: NOTE_PATH, text: NOTE, ignored: false });
    });

    it('une note ignorée et une note changée pour la même clé : la changée l’emporte', async () => {
      const OTHER = 'docs/tickets/feat/0.8.0-autre.md';
      write(path.join(dir, OTHER), '# 0.8.0 — autre\n');
      fake.ignored = [OTHER];
      expect((await open()).view()!.note).toMatchObject({ path: NOTE_PATH, text: NOTE, ignored: false });
    });

    it.skipIf(process.platform === 'win32')('une note ignorée qui est un lien hors du dossier : pas lue', async () => {
      write(path.join(fake.userData, 'dehors.md'), '# 0.8.0 — dehors\n');
      fs.symlinkSync(path.join(fake.userData, 'dehors.md'), path.join(dir, 'docs/tickets/feat/0.8.0-lien.md'));
      notIn([INV]);
      fake.ignored = ['docs/tickets/feat/0.8.0-lien.md'];
      expect((await open()).view()!.note).toBeNull();
    });
  });

  it.skipIf(process.platform === 'win32')('une sortie qui est un lien n’est pas lue', async () => {
    write(path.join(fake.userData, 'dehors.md'), 'hors du dossier de sorties');
    fs.symlinkSync(path.join(fake.userData, 'dehors.md'), path.join(out, 'review.md'));
    expect((await open()).view()!.outputs).not.toHaveProperty('review.md');
  });

  it('un fichier d’actions vide ([]) : aucun bouton, pas ceux livrés', async () => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), '[]');
    expect((await open()).view()!.actions).toEqual([]);
  });

  it('un fichier d’actions illisible : ceux livrés', async () => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), '[ pas du json');
    expect((await open()).view()!.actions.map((a) => a.id)).toContain('note');
  });

  it('git introuvable ou pas un dépôt : le relevé part quand même, et dit pourquoi', async () => {
    fake.facts = null;
    const v = (await open()).view()!;
    expect(v).toMatchObject({ repo: null, note: null, tests: [] });
    expect(v.error).toEqual(expect.any(String));
  });

  it('le texte d’un test à la base (0.13.0) : git show au forkPoint de repo.base, un forkPoint par relevé ; pas d’un variant', async () => {
    fake.fork = 'f0';
    fake.shown = 'BASE';
    fake.facts = { ...fake.facts as object, changed: [...(fake.facts as { changed: string[] }).changed, 'src/y/tests/invariants/y.test.ts', 'src/z/tests/variants/z.test.ts'] };
    write(path.join(dir, 'src/y/tests/invariants/y.test.ts'), TEST);
    write(path.join(dir, 'src/z/tests/variants/z.test.ts'), TEST);
    const { vibes, view } = await open();
    const v = view()!;
    expect(v.tests.map((t) => t.base)).toEqual(['BASE', 'BASE', null]);
    // par relevé envoyé : un forkPoint, puis un show par test d'invariants
    expect(fake.reads.filter((r) => r[1] !== 'HEAD')).toEqual(vibes().flatMap(() => [['forkPoint', 'origin/main'],
      ['show', 'f0', 'src/x/tests/invariants/x.test.ts'], ['show', 'f0', 'src/y/tests/invariants/y.test.ts']]));
    expect(v).not.toHaveProperty('list');
  });

  it('le texte d’un test à la base : null absent à la base, inconnu (absent) sans base ; sans test, aucun git', async () => {
    fake.fork = 'f0';
    fake.shown = null;   // absent à la base
    expect((await open()).view()!.tests[0].base).toBeNull();
    await relaunch();
    fake.fork = null;    // pas de base
    fake.reads = [];
    expect((await open()).view()!.tests[0].base).toBeUndefined();
    expect(fake.reads.filter(([c, ref]) => c === 'show' && ref !== 'HEAD')).toEqual([]);
    await relaunch();
    fake.facts = { ...fake.facts as object, changed: ['docs/tickets/feat/0.8.0-essai.md'] };
    fake.reads = [];
    expect((await open()).view()!.tests).toEqual([]);
    expect(fake.reads.filter((r) => r[1] !== 'HEAD')).toEqual([]);
  });

  it('lastView : le dernier relevé de l’agent, null pour un autre', async () => {
    await open();
    const { lastView } = await import('app/controllers');
    expect(lastView('a1')).toMatchObject({ agentId: 'a1' });
    expect(lastView('inconnu')).toBeNull();
  });

  it('surveyAgent : un robot non affiché est relevé, lastView le rend, rien n’est envoyé à la page', async () => {
    const { loadConfig, saveConfig } = await import('app/settings');
    saveConfig({ agents: [...loadConfig().agents, { id: 'a2', dir, name: 'robot', model: '', effort: '', mode: 'default', sessionId: null }] });
    const { vibes } = await open();
    const { surveyAgent, lastView } = await import('app/controllers');
    const view = await surveyAgent(loadConfig().agents.find((a) => a.id === 'a2')!);
    expect(view).toMatchObject({ agentId: 'a2' });
    expect(lastView('a2')).toBe(view);
    expect(lastView('a1')).toMatchObject({ agentId: 'a1' });
    expect(vibes().filter((v) => v?.agentId === 'a2')).toEqual([]);   // le relevé de l'affiché peut suivre (gh répond) : seul a2 ne part pas
  });

  it('surveyAgent : le robot affiché est relevé, la page suit comme avec refreshVibe', async () => {
    const { vibes } = await open();
    const sent = vibes().length;
    const { surveyAgent, lastView } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    const view = await surveyAgent(loadConfig().agents[0]);
    expect(view).toMatchObject({ agentId: 'a1' });
    expect(lastView('a1')).toBe(view);
    expect(vibes().length).toBeGreaterThan(sent);
    expect(vibes().at(-1)).toBe(view);
  });

  it('une action qui génère des modules : sa course retient le module (runModule → startRun)', async () => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify([
      { id: 'modules', flow: 'create', step: 'modules', kind: 'send', label: 'Générer les modules restants', text: '/vibecoder:modules {{lang}} {{out}}' },
    ]));
    await open();
    const { runVibeAction, lockingRuns } = await import('app/controllers');
    expect(await runVibeAction('modules', {})).toEqual({ ok: true });
    expect(lockingRuns('a1')).toEqual([expect.objectContaining({ id: 'modules', module: '*' })]);
    await settle();
  });

  it('refusée si la page passe autre chose que ses arguments, ou une action inconnue', async () => {
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('checks', { pr: '12; rm -rf ~' })).toMatchObject({ ok: false });
    expect(await runVibeAction('guide', { text: 'x'.repeat(20001) })).toMatchObject({ ok: false });
    expect(await runVibeAction('checks', 'pas un objet')).toMatchObject({ ok: false });
    expect(await runVibeAction('inconnue', {})).toMatchObject({ ok: false });
    await settle();
    expect(fake.messages).toEqual([]);
  });

  it('une action d’étape court à part : son gabarit rempli, rien d’autre ; à sa fin, l’avis à la conversation', async () => {
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('checks', {})).toEqual({ ok: true });
    await settle();
    expect(fake.messages).toEqual([`/vibecoder:verifier fr ${out}`, expect.stringMatching(/^VibeCoder : « Lancer les vérifications » terminée — ok\.$/)]);
  });

  it('{{prefix}} : le préfixe des commandes vu de l’agent qui reçoit le message (0.9.0)', async () => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify([
      { id: 'checks', flow: 'create', step: 'revue', kind: 'send', label: 'Lancer les vérifications', text: '/vibecoder:verifier {{lang}} {{out}} {{prefix}}' },
    ]));
    const cfgFile = path.join(fake.userData, 'config.json');
    write(cfgFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')), vibeCommandPrefix: 'distrobox enter dev --' }));
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('checks', {})).toEqual({ ok: true });
    await settle();
    expect(fake.messages[0]).toBe(`/vibecoder:verifier fr ${out} distrobox enter dev --`);
  });
});

describe('followBranch : les sorties de Créer suivent la branche', () => {
  const at = (...p: string[]) => path.join(out, ...p);
  const has = (...p: string[]) => fs.existsSync(at(...p));
  // Sur feat/a : ce que ses skills ont écrit, une lecture d'invariants et une fiche de PR (Relire).
  async function onA() {
    const { followBranch } = await import('app/controllers');
    write(at('.branche'), 'feat/a');
    write(at('questions.md'), '## 1. a ?\n');
    write(at('review.md'), 'relu sur a\n');
    write(at('invariants', `${'0'.repeat(40)}.md`), '# lecture\n');
    write(at('pr-3.json'), '{}');
    return followBranch;
  }

  it('d’une feature à une autre : les sorties de la première sont mises de côté, les lectures et les PR restent', async () => {
    (await onA())(out, 'feat/b', 'origin/main');
    expect([has('questions.md'), has('review.md'), has('branches', 'feat-a', 'questions.md'), has('branches', 'feat-a', 'review.md')])
      .toEqual([false, false, true, true]);
    expect([has('invariants', `${'0'.repeat(40)}.md`), has('pr-3.json'), fs.readFileSync(at('.branche'), 'utf8')]).toEqual([true, true, 'feat/b']);
  });

  it('d’une feature à la base : la base ne voit pas les sorties de la feature', async () => {
    (await onA())(out, 'main', 'origin/main');
    expect([has('questions.md'), has('branches', 'feat-a', 'questions.md')]).toEqual([false, true]);
  });

  it('de la base à une nouvelle branche : rien ne bouge (la feature garde ce que ses skills ont écrit)', async () => {
    const { followBranch } = await import('app/controllers');
    write(at('.branche'), 'main');
    write(at('questions.md'), '## 1. a ?\n');
    followBranch(out, 'feat/0.9.0-x', 'origin/main');
    expect([has('questions.md'), has('branches')]).toEqual([true, false]);
  });

  it('revenir sur une feature rend ses sorties, et met de côté celles de la branche quittée', async () => {
    const followBranch = await onA();
    followBranch(out, 'feat/b', 'origin/main');
    write(at('review.md'), 'relu sur b\n');
    followBranch(out, 'feat/a', 'origin/main');
    expect([fs.readFileSync(at('review.md'), 'utf8'), has('questions.md'), has('branches', 'feat-a')]).toEqual(['relu sur a\n', true, false]);
    expect(fs.readFileSync(at('branches', 'feat-b', 'review.md'), 'utf8')).toBe('relu sur b\n');
  });

  it('les validations de l’agent suivent la branche : une nouvelle feature n’hérite pas du ✓ de la note d’avant', async () => {
    const { vibeStore, saveVibeStore } = await import('app/settings');
    const marksOf = () => vibeStore().marks.a1;
    const followBranch = await onA();
    saveVibeStore({ marks: { a1: { note: { hash: 'h', verdict: 'ok' } }, a2: { note: { hash: 'x', verdict: 'ok' } } }, drafts: {} });
    followBranch(out, 'feat/b', 'origin/main', 'a1');
    expect([marksOf(), vibeStore().marks.a2]).toEqual([undefined, { note: { hash: 'x', verdict: 'ok' } }]);
    followBranch(out, 'feat/a', 'origin/main', 'a1');
    expect(marksOf()).toEqual({ note: { hash: 'h', verdict: 'ok' } });
  });

  it('de la base à une nouvelle branche : les validations restent', async () => {
    const { vibeStore, saveVibeStore } = await import('app/settings');
    const { followBranch } = await import('app/controllers');
    write(at('.branche'), 'main');
    saveVibeStore({ marks: { a1: { design: { hash: 'h', verdict: 'ok' } } }, drafts: {} });
    followBranch(out, 'feat/0.9.0-x', 'origin/main', 'a1');
    expect(vibeStore().marks.a1).toEqual({ design: { hash: 'h', verdict: 'ok' } });
  });
});

// L'agent en Relire, sur la PR 12.
// Relecteur : la PR 12 de la branche est ouverte, de bob ; je suis moi (le rôle, décidé par l'appli : core/vibecoder role).
function review() {
  fake.found = { number: 12, title: '', url: '', state: 'OPEN', base: 'main', head: 'feat/0.8.0-essai' };
  fake.people = { author: 'bob', assignees: [] };
  write(path.join(fake.userData, 'config.json'), JSON.stringify({
    agents: [{ id: 'a1', dir, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null,
      vibe: { flow: 'review', autonomy: 'guide', pr: 12 } }],
  }));
}
const HASH = 'a'.repeat(40);

describe('rc.2', () => {
  // checks : /vibecoder:verifier {{lang}} {{out}}, dont le skill fixe son modèle (haiku).
  async function checks(cfg: Record<string, unknown>, args: Record<string, unknown>) {
    write(path.join(fake.userData, 'vibecoder', 'plugin', 'skills', 'verifier', 'SKILL.md'), '---\ncontext: fork\nmodel: haiku\n---\n');
    await open();
    const { startAction, viewAgent, lastView } = await import('app/controllers');
    const { loadConfig, saveConfig, vibeActions } = await import('app/settings');
    saveConfig(cfg);
    const result = startAction(viewAgent()!, vibeActions('fr').find((a) => a.id === 'checks')!, args, lastView('a1')!, loadConfig());
    await settle();
    return { result, sent: fake.messages[0] };
  }

  it('le modèle d\u2019une action : celui de la configuration ; sans choix ou égal au conseillé, rien de différent (F-99) ; Fable écrit à la main, rien (I-36)', async () => {
    expect((await checks({ actionModels: { checks: 'sonnet' } }, {})).sent).toBe(`/vibecoder:verifier--sonnet fr ${out}`);
    fake.messages = [];
    expect((await checks({ actionModels: { checks: 'haiku' } }, {})).sent).toBe(`/vibecoder:verifier fr ${out}`);
  });

  it('un modèle de la configuration inconnu ou Fable : l\u2019action part avec son skill, rien de plus', async () => {
    expect((await checks({ actionModels: { checks: 'fable' } }, {})).sent).toBe(`/vibecoder:verifier fr ${out}`);
  });

  it('le modèle et l\u2019effort que la page envoie sont ignorés (dits dans ignored), la configuration décide', async () => {
    const r = await checks({ actionModels: { checks: 'sonnet' } }, { model: 'opus', effort: 'max' });
    expect(r.result).toEqual({ ok: true, ignored: ['model', 'effort'] });
    expect(r.sent).toBe(`/vibecoder:verifier--sonnet fr ${out}`);
  });

  it('{{lang}} : la langue des agents (agentLang), l\u2019écran garde la sienne', async () => {
    const r = await checks({ agentLang: 'en' }, {});
    expect(r.sent).toBe(`/vibecoder:verifier en ${out}`);
    const { vibeLang } = await import('core/config');
    const { loadConfig } = await import('app/settings');
    expect(vibeLang(loadConfig())).toBe('fr');
  });

  it('le who d\u2019une action suit le choix de la configuration', async () => {
    write(path.join(fake.userData, 'vibecoder', 'plugin', 'skills', 'verifier', 'SKILL.md'), '---\ncontext: fork\nmodel: haiku\n---\n');
    write(path.join(fake.userData, 'config.json'), JSON.stringify({
      actionModels: { checks: 'sonnet' }, actionEfforts: { checks: 'high' },
      agents: [{ id: 'a1', dir, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null }],
    }));
    const { view } = await open();
    expect((view() as { who: Record<string, string> }).who.checks).toBe('sonnet · élevé');
  });

  describe('les pièces du champ (I-2 élargi)', () => {
    const GIF = Buffer.from('GIF89a une image jointe au champ');
    const pieces = { selection: 'la sélection', files: ['/tmp/joint/doc.txt'], images: [{ name: 'i.gif', type: 'image/gif', data: new Uint8Array(GIF).buffer }] };
    const all = () => JSON.stringify(fake.messages);

    it('lues par un gabarit qui a {{text}} : la sélection et les chemins au texte, les images avec', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      expect(await runVibeAction('guide', { text: 'une question', pieces })).toEqual({ ok: true });
      await settle();
      expect(all()).toContain('une question');
      expect(all()).toContain('la sélection');
      expect(all()).toContain('/tmp/joint/doc.txt');
      expect(all()).toContain(GIF.toString('base64'));
    });

    it('une clé inconnue parmi elles : retirée par l’adaptateur, l’action part sans elle, jamais lue (comme avant, I-2)', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      expect(await runVibeAction('guide', { text: 'une question', pieces: { ...pieces, note: 'texte de la page' } })).toMatchObject({ ok: true });
      await settle();
      expect(fake.messages).toHaveLength(1);
      expect(JSON.stringify(fake.messages)).not.toContain('texte de la page');
    });

    it('un gabarit qui ne lit ni {{text}} ni {{answers}} : ni préparées ni envoyées, dites dans ignored', async () => {
      await open();
      const { startAction, viewAgent, lastView } = await import('app/controllers');
      const { loadConfig, vibeActions } = await import('app/settings');
      const def = vibeActions('fr').find((a) => a.id === 'checks')!;
      expect(startAction(viewAgent()!, def, { pieces }, lastView('a1')!, loadConfig())).toEqual({ ok: true, ignored: ['pieces'] });
      await settle();
      expect(fake.messages[0]).toBe(`/vibecoder:verifier fr ${out}`);
    });

    it('une pièce refusée : l\u2019erreur, rien d\u2019envoyé', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      const bad = { ...pieces, images: [{ name: 'abimee.png', type: 'image/png', data: new Uint8Array(GIF).buffer }] };
      expect(await runVibeAction('guide', { text: 'une question', pieces: bad })).toMatchObject({ ok: false, error: expect.stringContaining('abimee.png') });
      await settle();
      expect(fake.messages).toEqual([]);
    });

    it('sans pièces : le message part comme avant', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      await runVibeAction('guide', { text: 'une question' });
      await settle();
      expect(fake.messages).toEqual(['une question']);
    });
  });

  it('un texte que le gabarit ne lit pas : l’action part, text rendu dans ignored (0.13.0, 12) ; vide, rien', async () => {
    await open();
    const { startAction, viewAgent, lastView } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const agent = viewAgent()!;
    const def = vibeActions('fr').find((a) => a.id === 'checks')!;
    expect(startAction(agent, def, { text: 'une consigne' }, lastView('a1')!, loadConfig())).toEqual({ ok: true, ignored: ['text'] });
    await settle();
    fake.messages = [];
    expect(startAction(agent, def, { text: ' ' }, lastView('a1')!, loadConfig())).toEqual({ ok: true });
  });

  it('les variantes des skills : générées à côté, hors manifeste, réécrites à chaque démarrage', async () => {
    const { ensureVibeFiles } = await import('app/settings');
    const variant = path.join(fake.userData, 'vibecoder', 'plugin', 'skills', 'aligner--haiku', 'SKILL.md');
    ensureVibeFiles();
    expect(fs.readFileSync(variant, 'utf8')).toContain('\nmodel: haiku\neffort: low\n');
    expect(Object.keys(JSON.parse(fs.readFileSync(path.join(fake.userData, 'vibecoder', '.defaults.json'), 'utf8')))
      .filter((k) => k.includes('--'))).toEqual([]);
    fs.writeFileSync(variant, 'retouché');
    ensureVibeFiles();
    expect(fs.readFileSync(variant, 'utf8')).toContain('\nmodel: haiku\n');
  });

  it('le brouillon de revue : une remarque modifiée sur place ; un texte vide ne la change pas', async () => {
    review();
    await open();
    const { editDraft, viewAgent } = await import('app/controllers');
    const { vibeStore } = await import('app/settings');
    const agent = viewAgent()!;
    expect(editDraft(agent, { add: { target: 'note', text: 'trop vague' } })).toEqual({ ok: true });
    expect(editDraft(agent, { edit: { id: 1, text: 'la forme est trop vague' } })).toEqual({ ok: true });
    expect(editDraft(agent, { edit: { id: 1, text: '  ' } })).toMatchObject({ ok: false, reason: 'args' });
    expect(vibeStore().drafts.a1[12]).toEqual([{ id: 1, target: 'note', text: 'la forme est trop vague' }]);
  });

  it('un commit : son diff écrit sous files/ et ouvert ; gh: sa page GitHub, d\'après l\'origine du dépôt', async () => {
    write(path.join(dir, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:o/d.git\n');
    fake.facts = { ...fake.facts as object, commits: [{ hash: HASH, subject: 'core/x', files: [] }] };
    fake.diff = 'commit aaaa\n+x\n';
    await open();
    const { openVibeItem } = await import('app/controllers');
    await openVibeItem('c0');
    await openVibeItem('gh:c0');
    expect(fake.edited).toEqual([[fs.realpathSync.native(path.join(out, 'files', `${HASH}.diff`)), undefined]]);
    expect(fake.opened).toEqual([`https://github.com/o/d/commit/${HASH}`]);
  });

  it('un fichier d\'un commit ne s\'ouvre plus dans l\'éditeur ; un chemin à la place d\'un id : rien', async () => {
    write(path.join(dir, 'src', 'x.ts'), 'x');
    fake.facts = { ...fake.facts as object, commits: [{ hash: HASH, subject: 'core/x', files: ['src/x.ts'] }] };
    await open();
    const { openVibeItem } = await import('app/controllers');
    await openVibeItem('/etc/passwd', 1);
    await openVibeItem('gh:https://exemple.fr');
    await openVibeItem('c0/0', 3);
    expect(fake.edited).toEqual([]);
    expect(fake.opened).toEqual([]);
  });
});

describe('Montrer un artefact dans le dossier', () => {
  it('dir:<id d\'artefact> : le fichier montré dans le gestionnaire de fichiers, jamais ouvert ; un id inconnu, un chemin : rien', async () => {
    const { projectArtifactsPath } = await import('app/controllers');
    const root = projectArtifactsPath(dir);
    write(path.join(root, 'plan.md'), '# plan\n');
    const { view } = await open();
    const a = (view() as unknown as { artifacts: { id: string; name: string }[] }).artifacts.find((x) => x.name === 'plan.md')!;
    const { openVibeItem } = await import('app/controllers');
    fake.revealed.length = 0;
    await openVibeItem(`dir:${a.id}`);
    await openVibeItem('dir:a99');
    await openVibeItem('dir:/etc/passwd');
    expect(fake.revealed).toEqual([fs.realpathSync.native(path.join(root, 'plan.md'))]);
    expect(fake.edited).toEqual([]);
  });
});

describe('rc.7', () => {
  it('une case du § A.3 cochée à la main : validée pour le commit de tête ; une case calculée, ou sans commit : rien', async () => {
    await open();
    const { markVibe } = await import('app/controllers');
    const { vibeStore } = await import('app/settings');
    markVibe('a3:0', 'ok');
    expect(vibeStore().marks.a1 ?? {}).toEqual({});   // pas encore de commit sur la branche
    fake.facts = { ...fake.facts as object, commits: [{ hash: 'b'.repeat(40), subject: 'note', files: [] }, { hash: HASH, subject: 'core/x', files: [] }] };
    const { refreshVibe } = await import('app/controllers');
    await refreshVibe({ now: true });
    markVibe('a3:1', 'ok');   // calculée d'après le dépôt
    markVibe('a3:9', 'ok');   // hors de la liste
    markVibe('a3:0', 'ok');
    expect(vibeStore().marks.a1).toEqual({ 'a3:0': { hash: HASH, verdict: 'ok' } });
  });
});

describe('0.11.0 : invariants existants et courses', () => {
  it('runsSeen : true → les courses de l’agent affiché vues, false → aucun ; autre valeur : rien', async () => {
    await open();
    const { setVibe } = await import('app/controllers');
    setVibe({ runsSeen: true });
    setVibe({ runsSeen: false });
    setVibe({ runsSeen: 'a2' });
    expect(fake.tabs).toEqual(['a1', null]);
  });

  it('le panneau fermé : l’onglet Actions fermé', async () => {
    await open();
    const { setVibe } = await import('app/controllers');
    setVibe({ runsSeen: true });
    fake.windows.at(-1)!.emit('closed');
    expect(fake.tabs).toEqual(['a1', null]);
  });

  it('Vibe (0.12.0) : lancé par son action ; en cours ou arrêté, la note n’est jamais validée par le système (0.16.0)', async () => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify([
      { id: 'vibe', flow: 'create', step: null, kind: 'send', label: 'Vibe', text: '/vibecoder:vibe {{lang}} {{out}}' },
    ]));
    fake.steps = [{ id: 'note', status: 'done' }, { id: 'forme', status: 'todo' }];
    const { vibes } = await open();
    const { runVibeAction, setVibe } = await import('app/controllers');
    const { vibeStore } = await import('app/settings');
    expect(vibes().at(-1)).toMatchObject({ vibe: false });
    expect(vibeStore().marks.a1 ?? {}).toEqual({});   // hors Vibe : aucun ✓ donné
    expect(await runVibeAction('vibe', {})).toEqual({ ok: true });
    await settle();
    expect(fake.messages).toEqual([]);   // Reprendre n'envoie rien à la conversation : le mode passe en route, l'appli enchaîne au relevé
    // Aucun tour de conversation ne le signale plus : le relevé qui porte le mode Vibe est celui qu'on demande.
    await (await import('app/controllers')).refreshVibe({ now: true });
    await vi.waitFor(() => expect(vibes().some((v) => v?.vibe === true)).toBe(true), { timeout: slow(3000), interval: 50 });
    expect(vibeStore().marks.a1 ?? {}).toEqual({});   // en cours : la note faite n'est pas validée à la place de l'utilisateur
    setVibe({ vibe: false });
    fake.steps = [{ id: 'note', status: 'done' }, { id: 'forme', status: 'done' }];
    await settle();
    expect(vibes().at(-1)).toMatchObject({ vibe: false });
    expect(vibeStore().marks.a1 ?? {}).toEqual({});   // arrêté : rien non plus (la Forme attend la validation de la note)
  });

  it('le relevé passe repo.dirty au parcours (VibeModule.uncommitted)', async () => {
    fake.facts = { ...fake.facts as object, dirty: ['src/x/index.ts'] };
    expect((await open()).view()!.repo).toMatchObject({ dirty: ['src/x/index.ts'] });
  });

  it('✓ Rien à écrire : validé pour le texte de la note ; oublié par null', async () => {
    await open();
    const { markVibe } = await import('app/controllers');
    const { vibeStore } = await import('app/settings');
    const { blobSha } = await import('core/vibecoder');
    markVibe('nothing', 'ok');
    expect(vibeStore().marks.a1).toMatchObject({ nothing: { hash: blobSha(NOTE), verdict: 'ok' } });
    markVibe('nothing', null);
    expect(vibeStore().marks.a1).not.toHaveProperty('nothing');
  });
});

describe('0.12.0 : Créer et Relire sur le même dossier, chaque choix une action directe', () => {
  const ACTIONS = [
    { id: 'load-pr', flow: 'review', step: 'pr', kind: 'send', needs: 'none', reads: true, label: 'Charger', text: '/vibecoder:charger-pr {{lang}} {{out}} {{pr}}' },
    { id: 'pr-here', flow: 'review', step: 'pr', kind: 'send', needs: 'none', label: 'Changer de branche', text: 'ici {{pr}}' },
    { id: 'pr-worktree', flow: 'review', step: 'pr', kind: 'send', needs: 'none', label: 'Dans un nouveau worktree', text: 'worktree {{pr}}' },
    { id: 'unload-pr', flow: 'review', step: 'pr', kind: 'send', needs: 'none', label: 'Décharger', text: 'décharger' },
    { id: 'remove-worktree', flow: 'both', step: 'pr', kind: 'send', needs: 'none', label: 'Retirer', text: 'retirer' },
    { id: 'base', flow: 'create', step: 'pr', kind: 'send', needs: 'none', label: 'Base', text: 'base' },
    { id: 'note', flow: 'create', step: 'note', kind: 'send', needs: 'text', label: 'Rédiger la note', text: '/vibecoder:note {{lang}} {{out}} {{text}}' },
    { id: 'new-request', flow: 'both', step: null, kind: 'send', needs: 'text', reads: true, label: 'Nouvelle demande', text: '/vibecoder:nouvelle-demande {{lang}} {{out}} {{text}}' },
    { id: 'new-here', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Changer de branche', text: 'ici' },
    { id: 'new-worktree', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Dans un nouveau worktree', text: 'worktree' },
    { id: 'stash', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Mettre de côté', text: 'de côté' },
    ...['switch-branch', 'pull', 'rebase', 'push', 'fetch', 'request-review'].map((id) => ({ id, flow: 'both', step: null, kind: 'send', needs: 'none', label: id, text: id })),
  ];
  // git : la branche du dossier et son état (status, ou une fonction : à chaque appel), réglés par le cas.
  const gitWith = (status: string | null | (() => string | null), branch = 'main') => {
    fake.git = (args) => (args[0] === 'status' ? (typeof status === 'function' ? status() : status) : args[0] === 'rev-parse' ? `${branch}\n` : null);
  };
  // Le parcours est faux ici (vibeView rend son entrée) : direct, celui que le relevé lui donne.
  const directOf = async (id: string) => ((await import('app/controllers')).lastView('a1') as unknown as JourneyInput | null)?.direct?.[id];
  const done = async (id: string) => (await directOf(id))?.running === false;
  const until = async (ok: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 60 && !await ok(); i++) await settle();
  };
  const vibeOf = async () => (await import('app/settings')).loadConfig().agents[0].vibe;
  // Une nouvelle demande retenue, sa fiche relevée : request au relevé.
  async function requestPending() {
    const { refreshVibe, runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('new-request', { text: 'ajouter un bouton' })).toEqual({ ok: true });
    await until(() => fake.messages.length > 0);
    write(path.join(out, 'new-request.json'), JSON.stringify({ branch: 'feat/0.13.0-bouton' }));
    await refreshVibe({ now: true });
  }
  beforeEach(() => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify(ACTIONS));
    write(path.join(out, 'pr-12.json'), JSON.stringify({ number: 12, head: 'feat/x', base: 'main' }));
  });

  it('le relevé : child, recipe et checkout (le dossier lui-même, d’après facts) dans les deux parcours ; plus de place', async () => {
    review();
    fake.facts = { ...fake.facts as object, branch: 'main', dirty: ['a.txt'] };
    let v = (await open()).view()!;
    expect([v.child, v.recipe, v.checkout, v.request]).toEqual([false, null, { branch: 'main', dirty: true }, null]);
    expect(v).not.toHaveProperty('place');
    await relaunch();
    write(path.join(fake.userData, 'config.json'), JSON.stringify({ agents: [{ id: 'a1', dir, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null }] }));
    v = (await open()).view()!;
    expect(v.checkout).toEqual({ branch: 'main', dirty: true });
  });

  it('Relire lit la copie de travail : la note et les tests du dossier ; checkout d’après facts', async () => {
    review();
    write(path.join(out, 'pr-12.json'), JSON.stringify({ number: 12, head: 'feat/0.8.0-essai', base: 'main' }));
    const v = (await open()).view()!;
    expect(v.note).toMatchObject({ path: 'docs/tickets/feat/0.8.0-essai.md', text: NOTE });
    expect(v.tests).toEqual([expect.objectContaining({ path: 'src/x/tests/invariants/x.test.ts', text: TEST })]);
    expect(v.checkout).toEqual({ branch: 'feat/0.8.0-essai', dirty: false });
  });

  it('Changer de branche (pr-here), propre au clic : la tête de pr-12.json rapatriée, git switch, puis git pull --ff-only', async () => {
    review();
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('pr-here', { direct: true })).toEqual({ ok: true });
    await until(() => done('pr-here'));
    expect(fake.calls).toEqual([['fetch', 'feat/x'], ['switch', 'feat/x'], ['pull', 'feat/x']]);
    expect((await directOf('pr-here'))?.last).toMatchObject({ ok: true });
  });

  it('pr-here, unload-pr, new-here : des modifications au clic, ou git status sans réponse → refusé, pas de git switch', async () => {
    for (const id of ['pr-here', 'unload-pr', 'new-here']) {
      for (const status of [' M a.txt\n', null]) {
        await relaunch();
        fake.calls = [];
        fake.messages = [];
        review();
        gitWith(status);
        await open();
        if (id === 'new-here') await requestPending();
        const { runVibeAction } = await import('app/controllers');
        expect(await runVibeAction(id, { direct: true })).toEqual({ ok: true });
        await until(() => done(id));
        expect(fake.calls.filter(([c]) => c === 'switch')).toEqual([]);
        expect((await directOf(id))?.last).toMatchObject({ ok: false, line: expect.stringMatching(/^Refused/) });
      }
    }
    expect(await vibeOf()).toMatchObject({ flow: 'review', pr: 12 });   // rien n'a changé
  });

  // L'opération (runDirect) : le bouton direct de base, commit et publish passe par le socket depuis runVibeAction.
  it('base : des modifications au clic → refusé, rien lancé ; propre → toBase', async () => {
    gitWith(' M a.txt\n');
    await open();
    const { runDirect, lastView, viewAgent } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const def = vibeActions('fr').find((a) => a.id === 'base')!;
    const base = () => runDirect(viewAgent()!, def, { direct: true }, lastView('a1')!, loadConfig());
    expect(base()).toEqual({ ok: true });
    await until(() => done('base'));
    expect(fake.calls).toEqual([]);
    gitWith('');
    expect(base()).toEqual({ ok: true });
    await until(async () => fake.calls.length > 0);
    expect(fake.calls).toEqual([['toBase', 'feat/0.8.0-essai', 'main']]);
  });
  // Leur forme directe a sa commande du contrat (commit, publish, base) : par le socket, plus d'appel direct d'ici.
  it('base, commit, publish en direct, au clic : la commande par screenSend (direct retiré), runDirect n\'est pas appelé ici', async () => {
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    fake.reply = () => ({ ok: true, result: null });
    expect(await runVibeAction('base', { direct: true })).toEqual({ ok: true });
    expect(await runVibeAction('commit', { direct: true })).toEqual({ ok: true });
    expect(await runVibeAction('publish', { direct: true, verdict: 'approve' })).toEqual({ ok: true });
    expect(await runVibeAction('base', { direct: false })).toEqual({ ok: true });   // pas « direct » : run.start
    await settle();
    expect(fake.sent).toEqual([['base', {}], ['commit', {}], ['publish', { verdict: 'approve' }], ['run.start', { action: 'base' }]]);
    expect(fake.calls).toEqual([]);   // le vrai exécuteur n'a rien lancé : la réponse était réglée
  });

  it('pièces jointes : une clé que la page ajoute hors de images, files, selection est retirée avant le socket (comme avant)', async () => {
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    fake.reply = () => ({ ok: true, result: null });
    await runVibeAction('forme', { text: 'x', pieces: { selection: 's', note: 'hors du champ' } as never });
    expect(fake.sent).toEqual([['run.start', { action: 'forme', text: 'x', pieces: { selection: 's' } }]]);
  });

  it('base en direct par le vrai exécuteur : toBase comme avant ; publish : verdict absent, ou action hors du relevé : les textes d\'avant', async () => {
    gitWith('');
    review();
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('publish', { direct: true })).toEqual({ ok: false, error: 'Choisissez : approuver, commenter ou demander des changements.' });
    expect(await runVibeAction('publish', { direct: true, verdict: 'approve' })).toEqual({ ok: false, error: 'Action inconnue ou indisponible.' });   // pas au relevé de cette étape
    expect(fake.sent.map(([c]) => c)).toEqual(['publish', 'publish']);
    fake.sent = [];
    expect(await runVibeAction('base', { direct: true })).toEqual({ ok: true });
    await until(async () => fake.calls.length > 0);
    expect(fake.calls).toEqual([['toBase', 'feat/0.8.0-essai', 'main']]);
    expect(fake.sent).toEqual([['base', {}]]);
  });

  it('Dans un nouveau worktree : la tête rapatriée, la recette (pr-12, base la tête, départ origin/<tête>), puis le robot', async () => {
    review();
    await open();
    const { runVibeAction } = await import('app/controllers');
    await runVibeAction('pr-worktree', { direct: true });
    await until(() => done('pr-worktree'));
    expect(fake.calls).toEqual([
      ['fetch', 'feat/x'],
      ['createWorktree', 'a1', { branch: 'pr-12', base: 'feat/x', start: 'origin/feat/x' }],
      ['prWorktreeReady', 'a1', 12, '/wt', 'pr-12'],
    ]);
    expect((await directOf('pr-worktree'))?.last).toMatchObject({ ok: true, line: 'worktree créé' });
  });

  it('load-pr : pas d’un fork, loadPr, puis la base de la fiche rapatriée ; même avec un prWorktree d’avant (plus de suite)', async () => {
    review();
    gitWith('');
    write(path.join(dir, '.vibecoder', 'project.json'), JSON.stringify({ commands: [], prWorktree: 'here' }));
    await open();
    const { runVibeAction } = await import('app/controllers');
    await runVibeAction('load-pr', { direct: true, pr: 12 });
    await until(async () => fake.calls.length > 0 && await done('load-pr'));
    await settle();
    expect(fake.calls).toEqual([['sameRepo', 12], ['loadPr', 12], ['fetch', 'main']]);
  });

  it('Mettre de côté : git stash, puis le dossier relu ; propre → ok, encore des modifications → l’échec ; rien d’autre ne suit', async () => {
    review();
    let status = ' M a.txt\n';
    gitWith(() => status);
    await open();
    const { runVibeAction } = await import('app/controllers');
    status = '';
    await runVibeAction('stash', { direct: true });
    await until(() => done('stash'));
    expect((await directOf('stash'))?.last).toMatchObject({ ok: true });
    status = '?? reste.txt\n';
    await runVibeAction('stash', { direct: true });
    await until(async () => (await directOf('stash'))?.last?.ok === false);
    expect((await directOf('stash'))?.last).toMatchObject({ ok: false, line: expect.stringMatching(/still has changes/) });
    expect(fake.calls).toEqual([['stash'], ['stash']]);
  });

  it('Mettre de côté : jamais par l’agent (DIRECT_ONLY), ni sans le clic « direct »', async () => {
    review();
    gitWith(' M a.txt\n');
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('stash', {})).toMatchObject({ ok: false });
    await settle();
    expect([fake.calls, fake.messages]).toEqual([[], []]);
  });

  it('Décharger, propre : la base du dépôt (git), puis la PR plus suivie', async () => {
    review();
    gitWith('', 'feat/x');
    await open();
    const { runVibeAction } = await import('app/controllers');
    await runVibeAction('unload-pr', { direct: true });
    await until(() => done('unload-pr'));
    expect(fake.calls).toEqual([['switch', 'main']]);
    expect(await vibeOf()).toMatchObject({ flow: 'review', pr: null });
  });

  it('Retirer le worktree (direct) : removeWorktreeChild ; plus de message au parent', async () => {
    await open();
    const { runVibeAction } = await import('app/controllers');
    await runVibeAction('remove-worktree', { direct: true });
    await until(() => done('remove-worktree'));
    expect(fake.calls).toEqual([['removeWorktreeChild', 'a1']]);
    expect(fake.messages).toEqual([]);
  });

  it('Nouvelle demande : au relevé, la fiche supprimée et request donné ; rien de créé ni de lancé', async () => {
    gitWith('');
    await open();
    await requestPending();
    expect(fake.messages[0]).toBe(`/vibecoder:nouvelle-demande fr ${out} ajouter un bouton`);
    expect(fs.existsSync(path.join(out, 'new-request.json'))).toBe(false);
    const { lastView } = await import('app/controllers');
    expect((lastView('a1') as unknown as JourneyInput).request).toBe('feat/0.13.0-bouton');
    await settle();
    expect(fake.calls).toEqual([]);
  });

  it('new-here : la base rapatriée, git switch -c depuis origin/<base>, le dossier en Créer, puis sa note avec la demande', async () => {
    review();
    gitWith('');
    await open();
    await requestPending();
    const { refreshVibe, runVibeAction } = await import('app/controllers');
    await runVibeAction('new-here', { direct: true });
    await until(() => done('new-here'));
    expect(fake.calls).toEqual([['fetch', 'main'], ['switch', 'feat/0.13.0-bouton', 'origin/main']]);
    // la nouvelle branche n'a pas de PR : gh relu, le rôle redevient créateur
    fake.found = null;
    await refreshVibe({ now: true, fresh: true });
    await until(async () => (await vibeOf())?.flow === 'create');
    await refreshVibe({ now: true });
    await until(() => fake.messages.length > 1);
    expect(fake.messages[1]).toBe(`/vibecoder:note fr ${out} ajouter un bouton`);
    await refreshVibe({ now: true });
    await settle();
    expect(fake.messages.filter((m) => String(m).startsWith('/vibecoder:note'))).toHaveLength(1);   // une fois
  });

  it('new-worktree : la base rapatriée, le worktree depuis origin/<base>, l’enfant affiché, puis sa note avec la demande', async () => {
    gitWith('');
    await open();
    await requestPending();
    const { refreshVibe, runVibeAction, viewAgent } = await import('app/controllers');
    await runVibeAction('new-worktree', { direct: true });
    await until(() => viewAgent()?.id === 'c1');
    await refreshVibe({ now: true });
    await until(() => fake.messages.length > 1);
    expect(fake.calls).toEqual([
      ['fetch', 'main'],
      ['createWorktree', 'a1', { branch: 'feat/0.13.0-bouton', base: 'main', start: 'origin/main' }],
      ['openChild', 'a1', '/wt', { name: 'feat/0.13.0-bouton', create: true }],
    ]);
    expect(fake.messages[1]).toBe(`/vibecoder:note fr ${path.join(fake.userData, 'vibecoder-out', 'c1')} ajouter un bouton`);
  });

  it('new-worktree, la question de confiance refusée : l’échec le dit, la demande reste retenue', async () => {
    gitWith('');
    await open();
    await requestPending();
    fake.noChild = true;
    try {
      const { lastView, refreshVibe, runVibeAction } = await import('app/controllers');
      await runVibeAction('new-worktree', { direct: true });
      await until(() => done('new-worktree'));
      expect((await directOf('new-worktree'))?.last).toMatchObject({ ok: false, line: expect.stringMatching(/request stays here/) });
      await refreshVibe({ now: true });
      expect((lastView('a1') as unknown as JourneyInput).request).toBe('feat/0.13.0-bouton');
    } finally {
      fake.noChild = false;
    }
  });

  it('new-here, new-worktree sans demande retenue : refusés ; une fiche sans demande est supprimée, rien d’autre', async () => {
    write(path.join(out, 'new-request.json'), JSON.stringify({ branch: 'feat/0.13.0-bouton' }));
    const v = (await open()).view()!;
    await settle();
    expect(fs.existsSync(path.join(out, 'new-request.json'))).toBe(false);
    expect(v.request).toBeNull();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('new-here', { direct: true })).toMatchObject({ ok: false });
    expect(await runVibeAction('new-worktree', { direct: true })).toMatchObject({ ok: false });
    expect([fake.calls, fake.messages]).toEqual([[], []]);
  });

  // 0.13.0-fusionner-creer-relire : le rôle, décidé par l'appli
  const PR34 = { number: 34, title: 'Essai', url: 'u', state: 'OPEN', base: 'main', head: 'feat/0.8.0-essai' };
  const roleOf = async () => { await settle(); return vibeOf(); };

  it('créateur rangé, la PR ouverte de la branche est à bob : relecteur, sa fiche écrite et suivie (rien de chargé)', async () => {
    fake.found = PR34;
    fake.people = { author: 'bob', assignees: [] };
    const { view } = await open();
    await settle();
    expect(await vibeOf()).toMatchObject({ flow: 'review', pr: 34 });
    expect(JSON.parse(fs.readFileSync(path.join(out, 'pr-34.json'), 'utf8'))).toMatchObject({ number: 34, head: 'feat/0.8.0-essai', base: 'main', state: 'OPEN' });
    expect(view()!.flow).toBe('review');
    expect(fake.calls).toEqual([]);
  });

  it('relecteur rangé : assigné, ou auteur, la PR de la branche → créateur ; sans PR ouverte, créateur toujours', async () => {
    review();
    fake.people = { author: 'bob', assignees: ['Moi'] };   // les identifiants se comparent sans la casse
    await open();
    expect(await roleOf()).toMatchObject({ flow: 'create', pr: 12 });
    review();
    fake.found = { ...PR34, number: 12, state: 'MERGED' };
    const { refreshVibe } = await import('app/controllers');
    await refreshVibe({ now: true, fresh: true });
    expect(await roleOf()).toMatchObject({ flow: 'create' });
  });

  it('les personnes ou mon identifiant inconnus : le rôle rangé reste', async () => {
    review();
    fake.people = null;
    const { view } = await open();
    expect(await roleOf()).toMatchObject({ flow: 'review', pr: 12 });
    expect(view()!.flow).toBe('review');
  });

  it('setVibe({ flow }) : ignoré, le rôle ne se choisit pas', async () => {
    review();
    await open();
    const { setVibe } = await import('app/controllers');
    setVibe({ flow: 'create' });
    expect(await roleOf()).toMatchObject({ flow: 'review', pr: 12 });
  });

  it('setVibe({ modulesView }) : ide ou list rangé et rendu au relevé ; toute autre valeur ignorée', async () => {
    const { view } = await open();
    const { setVibe } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    expect(view()).toMatchObject({ modulesView: 'list' });
    setVibe({ modulesView: 'ide' });
    expect(loadConfig().vibeModulesView).toBe('ide');
    await settle();
    expect(view()).toMatchObject({ modulesView: 'ide' });
    setVibe({ modulesView: 'grille' });
    setVibe({ modulesView: 3 });
    expect(loadConfig().vibeModulesView).toBe('ide');
    setVibe({ modulesView: 'list' });
    expect(loadConfig().vibeModulesView).toBe('list');
  });

  it('en relecteur (le dernier relevé), une action create est refusée par startAction, même demandée par l\'orchestrateur', async () => {
    review();
    await open();
    const { startAction, viewAgent, lastView } = await import('app/controllers');
    const { vibeActions } = await import('app/settings');
    const agent = viewAgent()!;
    const note = vibeActions('fr').find((a) => a.id === 'note')!;
    expect(startAction(agent, note, { text: 'réécris' }, lastView('a1')!, (await import('app/settings')).loadConfig())).toMatchObject({ ok: false });
    expect(fake.messages).toEqual([]);
  });

  // 0.12.0-gestion-des-branches
  // 0.13.0-recharger-interface
  it('Recharger l\'interface : seulement les pages reconstruites ; l\'état au relevé', async () => {
    const { view } = await open();
    const { refreshVibe, setVibe } = await import('app/controllers');
    setVibe({ reloadUi: true });   // rien de reconstruit : rien
    fake.dev = 'restart';
    setVibe({ reloadUi: true });   // le principal reconstruit : recharger casserait, rien
    fake.dev = 'reload';
    await refreshVibe({ now: true });
    expect((view() as { dev?: string } | null)?.dev).toBe('reload');
    setVibe({ reloadUi: true });
    expect(fake.calls).toEqual([['reloadPages']]);
  });

  it('Redémarrer : seulement le principal reconstruit ; aucun agent au travail : aussitôt', async () => {
    await open();
    const { setVibe } = await import('app/controllers');
    fake.dev = 'reload';
    setVibe({ restartApp: true });
    fake.dev = 'restart';
    setVibe({ restartApp: true });
    await until(() => fake.calls.length > 0);
    expect(fake.calls).toEqual([['restartApp']]);
  });

  it('Redémarrer avec des agents au travail : la question d\'abord ; Non : rien ; Oui : relancée', async () => {
    await open();
    const { setVibe } = await import('app/controllers');
    const { sendToAgent, lastView } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    fake.dev = 'restart';
    fake.busy = true;
    const cfg = loadConfig();
    expect(sendToAgent(cfg.agents![0], { text: 'une question', images: [] }, cfg)).toEqual({ ok: true });   // un tour qui dure
    await until(() => fake.messages.length > 0);
    setVibe({ restartApp: true });
    await until(() => fake.calls.length > 0);
    await new Promise((r) => setTimeout(r, 50));
    expect(fake.calls).toEqual([['dialog', 'Des agents tournent : voulez-vous quand même redémarrer ?']]);
    fake.calls = [];
    fake.answer = 1;
    setVibe({ restartApp: true });
    await until(() => fake.calls.length > 1);
    expect(fake.calls).toEqual([['dialog', 'Des agents tournent : voulez-vous quand même redémarrer ?'], ['restartApp']]);
    expect(lastView('a1')).toBeTruthy();
    fake.busy = false;
    fake.release();
  });

  it('le relevé : branches locales et état distant (sync sur la base sans origin/), sans fetch ; les PR ouvertes en Créer aussi, false en échec', async () => {
    fake.prs = { mine: [{ number: 1 }], review: [], all: [{ number: 1 }, { number: 2 }] };
    const { view } = await open();
    expect(view()).toMatchObject({ branches: ['main', 'feat/x'], sync: { behind: 1, baseAhead: 2 } });
    expect(fake.synced.length > 0 && fake.synced.every((b) => b === 'main')).toBe(true);
    const { setVibe } = await import('app/controllers');
    setVibe({ prs: true });
    await until(() => !!view()?.github?.prs);
    expect(view()!.github!.prs).toEqual(fake.prs);
    fake.prs = null;   // gh en échec : false, affiché à la place de la liste
    setVibe({ prs: true });
    await until(() => view()?.github?.prs === false);
    expect(fake.calls).toEqual([]);   // aucun fetch au relevé
  });

  it('Actualiser, Pull, Pousser : fetchAll, pull, push, au clic', async () => {
    await open();
    const { runVibeAction } = await import('app/controllers');
    for (const id of ['fetch', 'pull', 'push']) {
      expect(await runVibeAction(id, { direct: true })).toEqual({ ok: true });
      await until(() => done(id));
    }
    expect(fake.calls).toEqual([['fetchAll'], ['pull'], ['push']]);
  });

  it('Me demander en relecture : une PR de Toutes les PR, ni des miennes ni à relire ; mon identifiant, puis les listes relues', async () => {
    fake.prs = { mine: [{ number: 1 }], review: [{ number: 2 }], all: [{ number: 1 }, { number: 2 }, { number: 3 }] };
    const { view } = await open();
    const { runVibeAction, setVibe } = await import('app/controllers');
    setVibe({ prs: true });
    await until(() => !!view()?.github?.prs);
    // la mienne, une déjà à relire, une hors de la liste, pas un numéro : refusées, rien de lancé
    for (const pr of [1, 2, 9, 'trois']) expect(await runVibeAction('request-review', { direct: true, pr: pr as number })).toMatchObject({ ok: false });
    expect(fake.calls).toEqual([]);
    fake.prs = { mine: [{ number: 1 }], review: [{ number: 2 }, { number: 3 }], all: [{ number: 1 }, { number: 2 }, { number: 3 }] };
    expect(await runVibeAction('request-review', { direct: true, pr: 3 })).toEqual({ ok: true });
    await until(() => done('request-review'));
    expect(fake.calls).toEqual([['requestReview', 3, 'moi']]);
    await until(() => (view()?.github?.prs as { review: unknown[] } | undefined)?.review.length === 2);   // la PR passe dans À relire
  });

  it('Me demander en relecture : sans identifiant (gh api user en échec), rien de lancé', async () => {
    fake.prs = { mine: [], review: [], all: [{ number: 3 }] };
    fake.login = null;
    const { view } = await open();
    const { runVibeAction, setVibe } = await import('app/controllers');
    setVibe({ prs: true });
    await until(() => !!view()?.github?.prs);
    await runVibeAction('request-review', { direct: true, pr: 3 });
    await until(() => done('request-review'));
    expect(fake.calls).toEqual([]);
  });

  it('Rebase : origin/<base> rapatriée par défaut, ou une branche locale ; une autre → refusé', async () => {
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('rebase', { direct: true, onto: 'origin/feat/x' })).toMatchObject({ ok: false });
    await runVibeAction('rebase', { direct: true });
    await until(() => done('rebase'));
    await runVibeAction('rebase', { direct: true, onto: 'feat/x' });
    await until(() => fake.calls.length === 4 && done('rebase'));
    expect(fake.calls).toEqual([['fetch', 'main'], ['rebase', 'origin/main'], ['fetch', 'main'], ['rebase', 'feat/x']]);
  });

  it('switch-branch : une branche du relevé, le dossier propre ; le changement oublie les derniers Rebase et Pousser', async () => {
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('switch-branch', { direct: true, branch: 'feat/inconnue' })).toMatchObject({ ok: false });
    expect(await runVibeAction('switch-branch', { direct: true })).toMatchObject({ ok: false });
    await runVibeAction('rebase', { direct: true });
    await until(() => done('rebase'));
    await runVibeAction('push', { direct: true });
    await until(() => done('push'));
    await runVibeAction('switch-branch', { direct: true, branch: 'feat/x' });
    await until(() => done('switch-branch'));
    expect(fake.calls.at(-1)).toEqual(['switch', 'feat/x']);
    expect([await directOf('rebase'), await directOf('push')]).toEqual([undefined, undefined]);
  });

  it('Créer une branche (new-here, sans demande) : le nom saisi, son départ ; rien ne suit (ni Créer, ni note)', async () => {
    review();
    gitWith('');
    await open();
    const { refreshVibe, runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('new-here', { direct: true, branch: 'feat/x' })).toMatchObject({ ok: false });       // déjà une branche locale
    expect(await runVibeAction('new-here', { direct: true, branch: '-x' })).toMatchObject({ ok: false });           // pas un ref sûr
    expect(await runVibeAction('new-here', { direct: true, branch: 'feat/y', start: 'origin/x' })).toMatchObject({ ok: false });
    await runVibeAction('new-here', { direct: true, branch: 'feat/y', start: 'feat/x' });
    await until(() => done('new-here'));
    expect(fake.calls).toEqual([['fetch', 'main'], ['switch', 'feat/y', 'feat/x']]);
    await refreshVibe({ now: true });
    await settle();
    expect(await vibeOf()).toMatchObject({ flow: 'review', pr: 12 });
    expect(fake.messages).toEqual([]);
  });

  it('Créer une branche dans un worktree (new-worktree, sans demande) : depuis origin/<base>, l’enfant ouvert, pas de note', async () => {
    gitWith('');
    await open();
    const { refreshVibe, runVibeAction, viewAgent } = await import('app/controllers');
    await runVibeAction('new-worktree', { direct: true, branch: 'feat/y' });
    await until(() => viewAgent()?.id === 'c1');
    await refreshVibe({ now: true });
    await settle();
    expect(fake.calls).toEqual([
      ['fetch', 'main'],
      ['createWorktree', 'a1', { branch: 'feat/y', base: 'main', start: 'origin/main' }],
      ['openChild', 'a1', '/wt', { name: 'feat/y', create: true }],
    ]);
    expect(fake.messages).toEqual([]);
  });

  // Note 0.16.0-a-faire-groupes-etat (décision du 3 déc.) : une donnée que la commande ne connaît pas refuse l'action
  // directe, elle n'est pas retirée en silence.
  it('new-worktree avec une donnée en trop venue de la page (un titre) : refusé, aucun worktree', async () => {
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('new-worktree', { direct: true, branch: 'feat/y', title: 'une tâche' })).toMatchObject({ ok: false });
    await settle();
    expect(fake.calls.filter(([c]) => c === 'createWorktree')).toEqual([]);
  });

  // Un autre dossier : rien de celui-ci ne bouge, une action qui modifie la branche ne la retient pas.
  it('Créer une branche dans un worktree pendant une action qui modifie la branche : le worktree est créé', async () => {
    gitWith('');
    await open();
    const { lockingRuns, runVibeAction, viewAgent } = await import('app/controllers');
    fake.busy = true;   // la course tient son tour
    expect(await runVibeAction('note', { text: 'une demande' })).toEqual({ ok: true });
    expect(lockingRuns('a1')).toEqual([expect.objectContaining({ id: 'note', reads: false })]);
    expect(await runVibeAction('new-worktree', { direct: true, branch: 'feat/y' })).toEqual({ ok: true });
    await until(() => viewAgent()?.id === 'c1');
    expect(fake.calls).toContainEqual(['createWorktree', 'a1', { branch: 'feat/y', base: 'main', start: 'origin/main' }]);
    fake.busy = false;
    fake.release();
  });

  it('Changer de branche (new-here) pendant une action qui modifie la branche : refusé', async () => {
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    fake.busy = true;   // la course tient son tour : elle retient encore quand l'autre part
    expect(await runVibeAction('note', { text: 'une demande' })).toEqual({ ok: true });
    expect(await runVibeAction('new-here', { direct: true, branch: 'feat/y' })).toMatchObject({ ok: false });
    fake.busy = false;
    fake.release();
  });

  it('load-pr réussi, en Créer : la PR suivie', async () => {
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    await runVibeAction('load-pr', { direct: true, pr: 12 });
    await until(() => done('load-pr'));
    expect(await vibeOf()).toMatchObject({ pr: 12 });
  });

  it('Rédiger la note sur la base, en Créer : la nouvelle demande (son message, la demande retenue)', async () => {
    fake.facts = { ...fake.facts as object, branch: 'main' };
    await open();
    const { refreshVibe, runVibeAction, lastView } = await import('app/controllers');
    expect(await runVibeAction('note', { text: 'ajouter un bouton' })).toEqual({ ok: true });
    await until(() => fake.messages.length > 0);
    expect(fake.messages[0]).toBe(`/vibecoder:nouvelle-demande fr ${out} ajouter un bouton`);
    write(path.join(out, 'new-request.json'), JSON.stringify({ branch: 'feat/0.13.0-bouton' }));
    await refreshVibe({ now: true });
    expect((lastView('a1') as unknown as JourneyInput).request).toBe('feat/0.13.0-bouton');
  });

  // Vu le 26 novembre 2026 : sur la base, l'agent demandait Rédiger la note par sa CLI pendant son propre tour ; la nouvelle
  // demande va à sa conversation, donc toujours refusée, avec « L'agent travaille » : un faux motif, rien ne tournait.
  it('Rédiger la note sur la base, l\'agent au travail : refusée, et le refus dit de créer d\'abord la branche (pas « L\'agent travaille »)', async () => {
    fake.facts = { ...fake.facts as object, branch: 'main' };
    await open();
    const { sendToAgent, runVibeAction, refreshVibe } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    fake.busy = true;
    const cfg = loadConfig();
    expect(sendToAgent(cfg.agents![0], { text: 'une question', images: [] }, cfg)).toEqual({ ok: true });   // son tour dure
    await until(() => fake.messages.length > 0);
    await refreshVibe({ now: true });
    const res = await runVibeAction('note', { text: 'ajouter un bouton' });
    expect(res).toMatchObject({ ok: false });
    const error = (res as { error?: string }).error ?? '';
    expect(error).toMatch(/branche/);
    expect(error).not.toMatch(/^L'agent travaille|travaille encore : message non/);   // ni le grisé du relevé, ni le refus d'envoi
    expect(fake.messages).toHaveLength(1);   // rien d'envoyé à sa conversation
    fake.busy = false;
    fake.release();
  });
});

describe('0.13.0 : les artefacts', () => {
  beforeEach(async () => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify([
      { id: 'copy-artifact', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Copier dans le projet', text: 'copier' },
      { id: 'add-artifact', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Ajouter', text: 'ajouter' },
    ]));
    // Les artefacts vivent dans le dossier du projet, pas dans les sorties de l'agent.
    write(path.join((await import('app/controllers/artifacts')).projectArtifactsDir(dir), 'notes.md'), '# notes\n');
  });
  const directOf = async (id = 'copy-artifact') => ((await import('app/controllers')).lastView('a1') as unknown as JourneyInput | null)?.direct?.[id];

  it('copy-artifact : jamais à l’agent, ni sans le clic, ni sans un id du relevé ; une erreur de la copie rendue au relevé', async () => {
    const { view } = await open();
    const { runVibeAction } = await import('app/controllers');
    const id = (view() as unknown as { artifacts: { id: string; name: string }[] }).artifacts.find((a) => a.name === 'notes.md')!.id;
    expect(await runVibeAction('copy-artifact', { artifacts: [id] })).toMatchObject({ ok: false });
    expect(await runVibeAction('copy-artifact', { direct: true })).toMatchObject({ ok: false });
    expect(await runVibeAction('copy-artifact', { direct: true, artifacts: [id] })).toEqual({ ok: true });
    for (let i = 0; i < 60 && (await directOf())?.running !== false; i++) await settle();
    expect((await directOf())?.last).toMatchObject({ ok: false, line: 'EACCES: permission denied' });
    expect([fake.calls, fake.messages]).toEqual([[['copyArtifact', 'a1', [id]]], []]);
  });

  it('add-artifact : refusé par vibeRun, avec ou sans le clic, avec un chemin ou non, rien d’envoyé : le dépôt seul', async () => {
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('add-artifact', { paths: ['/etc/passwd'] })).toMatchObject({ ok: false });
    expect(await runVibeAction('add-artifact', { direct: true, files: [{ path: '/etc/passwd' }] })).toMatchObject({ ok: false, error: 'Action inconnue ou indisponible.' });
    expect(await runVibeAction('add-artifact', { direct: true, paths: ['/etc/passwd'], dropped: ['/etc/passwd'] })).toMatchObject({ ok: false });
    await settle();
    expect([fake.sent, fake.calls, fake.messages]).toEqual([[], [], []]);
  });

  it('les six actions sur les artefacts : jamais à l’agent ; au clic, args.artifacts, folder, name et names passés tels quels', async () => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify(
      ['rename-artifact', 'new-artifact-file', 'new-artifact-folder', 'trash-artifacts', 'move-artifacts', 'copy-artifacts', 'duplicate-artifacts']
        .map((id) => ({ id, flow: 'both', step: null, kind: 'send', needs: 'none', label: id, text: id }))));
    await open();
    const { runVibeAction } = await import('app/controllers');
    const go = async (id: string, args: object) => {
      const r = await runVibeAction(id, { direct: true, ...args });
      for (let i = 0; r.ok && i < 60 && (await directOf(id))?.running !== false; i++) await settle();
      return r;
    };
    expect(await runVibeAction('trash-artifacts', { artifacts: ['a0'], names: ['x'] })).toMatchObject({ ok: false });
    expect(await go('rename-artifact', { artifacts: ['a0', 'a1'], name: 'n' })).toMatchObject({ ok: false });   // un seul id
    expect(await go('rename-artifact', { artifacts: ['a0'], name: 'n' })).toEqual({ ok: true });
    expect(await go('new-artifact-file', { folder: 'd0', name: 'f.md' })).toEqual({ ok: true });
    expect(await go('new-artifact-folder', { name: 'sous' })).toEqual({ ok: true });
    expect(await go('trash-artifacts', { artifacts: ['a0', 'd1'], names: ['x', 'y'] })).toEqual({ ok: true });
    expect(await go('move-artifacts', { artifacts: ['a0'], folder: 'd1' })).toEqual({ ok: true });
    expect(await go('copy-artifacts', { artifacts: ['a0'] })).toEqual({ ok: true });
    expect(await go('duplicate-artifacts', { artifacts: ['a0'] })).toEqual({ ok: true });
    expect(fake.calls).toEqual([
      ['renameArtifact', 'a1', 'a0', 'n'],
      ['newArtifact', 'a1', 'd0', 'f.md', false],
      ['newArtifact', 'a1', undefined, 'sous', true],
      ['trashArtifacts', 'a1', ['a0', 'd1'], ['x', 'y']],
      ['moveArtifacts', 'a1', ['a0'], 'd1'],
      ['copyArtifacts', 'a1', ['a0'], undefined],
      ['duplicateArtifacts', 'a1', ['a0']],
    ]);
    expect(fake.messages).toEqual([]);
  });

  // L'opération du dépôt (ce que l'exécuteur appelle) : runDirect add-artifact, en fond, sans la règle des courses.
  const drop = async (files: unknown = [{ path: '/tmp/a.md' }], folder?: string) => {
    const { lastView, viewAgent, runDirect } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const def = vibeActions('fr').find((a) => a.id === 'add-artifact')!;
    return runDirect(viewAgent()!, def, { files, folder } as never, lastView('a1')!, loadConfig());
  };

  it('un dépôt : l’action directe add-artifact, son résultat au relevé ; une seconde pendant la première refusée', async () => {
    await open();
    const files = [{ path: '/tmp/a.md' }];
    fake.busy = true;   // la copie tient jusqu'à fake.release : l'ajout reste « en cours »
    expect(await drop(files)).toMatchObject({ ok: true });   // + done : la fin, attendue par la commande
    await settle();
    expect((await directOf('add-artifact'))?.running).toBe(true);
    expect(await drop(files)).toMatchObject({ ok: false, reason: 'busy', by: 'add-artifact' });
    fake.busy = false;
    fake.release();
    for (let i = 0; i < 60 && (await directOf('add-artifact'))?.running !== false; i++) await settle();
    expect((await directOf('add-artifact'))?.last).toMatchObject({ ok: true, line: 'Added by drop.' });
    expect(fake.calls).toEqual([['addArtifacts', 'a1', files, undefined]]);
  });

  it('un dépôt : le dossier d’arrivée (un id) suit jusqu’à addArtifacts', async () => {
    await open();
    expect(await drop([{ path: '/tmp/a.md' }], 'd1')).toMatchObject({ ok: true });
    for (let i = 0; i < 60 && (await directOf('add-artifact'))?.running !== false; i++) await settle();
    expect(fake.calls).toEqual([['addArtifacts', 'a1', [{ path: '/tmp/a.md' }], 'd1']]);
  });

  it('un dépôt pendant une course : accepté comme aujourd’hui (pas la règle des courses)', async () => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify([
      { id: 'checks', flow: 'create', step: 'revue', kind: 'send', label: 'Lancer les vérifications', text: '/vibecoder:verifier {{lang}} {{out}}' },
      { id: 'add-artifact', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Ajouter', text: 'ajouter' },
    ]));
    await open();
    const { runVibeAction, lockingRuns } = await import('app/controllers');
    fake.busy = true;   // la course tient son tour
    expect(await runVibeAction('checks', {})).toEqual({ ok: true });
    await settle();
    expect(lockingRuns('a1')).toHaveLength(1);
    fake.busy = false;
    expect(await drop()).toMatchObject({ ok: true });
    for (let i = 0; i < 60 && (await directOf('add-artifact'))?.running !== false; i++) await settle();
    expect(fake.calls).toEqual([['addArtifacts', 'a1', [{ path: '/tmp/a.md' }], undefined]]);
    fake.release();
    await settle();
  });
});

describe("l'historique sans quitter VibeCoder", () => {
  it('une ancienne session affichée : l’agent reste en VibeCoder, son relevé vient, une action part à sa session en cours', async () => {
    const { viewAgent, runVibeAction, currentSession } = await import('app/controllers');
    const { state } = await import('app/state');
    const { openConversation } = await import('app/windows');
    const { vibes } = await open();
    openConversation('a1', { sessionId: 'ancienne' });
    expect(state.convView).toEqual({ agentId: 'a1', sessionId: 'ancienne' });
    expect(viewAgent()?.id).toBe('a1');                    // l'écran reste
    expect(await runVibeAction('checks', {})).toEqual({ ok: true });
    await settle();
    expect(fake.messages[0]).toBe(`/vibecoder:verifier fr ${out}`);   // à la session de l'agent (agent.sessionId)
    expect(vibes().at(-1)).not.toBeNull();                  // jamais de relevé nul : le panneau garde l'écran
    currentSession();                     // ← Conversation en cours
    expect(state.convView).toEqual({ agentId: 'a1', sessionId: null });
    expect(viewAgent()?.id).toBe('a1');
  });
});

// 0.15.0-executeur : startAction et runDirect rendent la clé de leur refus (reason) à côté du texte d'avant.
describe('0.15.0 : la clé du refus (reason)', () => {
  const ACTIONS = [
    { id: 'checks', flow: 'create', step: 'revue', kind: 'send', needs: 'none', label: 'Lancer les vérifications', text: '/vibecoder:verifier {{lang}} {{out}}' },
    { id: 'guide', flow: 'both', step: null, kind: 'send', needs: 'text', label: 'Demander', text: '{{text}}' },
    { id: 'answers', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Réponses', text: '{{answers}}' },
    { id: 'stash', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Mettre de côté', text: 'de côté' },
    { id: 'load-pr', flow: 'both', step: 'pr', kind: 'send', needs: 'none', reads: true, label: 'Charger', text: 'charger' },
    { id: 'switch-branch', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Aller', text: 'aller' },
    { id: 'add-artifact', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Ajouter', text: 'ajouter' },
    { id: 'fetch', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Actualiser', text: 'actualiser' },
    { id: 'pull', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Tirer', text: 'tirer' },
  ];
  const ERR = {
    text: 'Dictez ou écrivez d\'abord dans le champ (20 000 caractères au plus).',
    answers: 'Aucune réponse à envoyer (50 réponses de 2 000 caractères au plus).',
    worktree: 'Un worktree reste sur sa branche : ni changer de branche, ni charger une autre PR.',
  };
  beforeEach(() => { write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify(ACTIONS)); });

  // Tout ce qu'il faut pour appeler startAction / runDirect comme runs ou l'entrée : l'agent, le relevé, la configuration.
  async function ctx(asView?: (view: JourneyInput) => unknown) {
    await open();
    const ctrl = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const cfg = loadConfig();
    const view = ctrl.lastView('a1') as unknown as JourneyInput;
    const defOf = (id: string) => vibeActions('fr').find((a) => a.id === id)!;
    return { ...ctrl, cfg, defOf, agent: ctrl.viewAgent()!, view: (asView ? asView(view) : view) as never };
  }
  // Le relevé, une action grisée par le texte donné.
  const grey = (id: string, text: string) => (v: JourneyInput) => ({ ...v, actions: v.actions.map((a) => (a.id === id ? { ...a, disabled: text } : a)) });

  it('startAction grisée au relevé : reason disabled, le texte du relevé', async () => {
    const c = await ctx(grey('checks', 'Grisée : la note n’est pas validée.'));
    expect(c.startAction(c.agent, c.defOf('checks'), {}, c.view, c.cfg)).toEqual({ ok: false, error: 'Grisée : la note n’est pas validée.', reason: 'disabled' });
    await settle();
    expect(fake.messages).toEqual([]);
  });

  it('startAction, un worktree : reason worktree ; une erreur de buildMessage : reason sa clé', async () => {
    const c = await ctx();
    const child = { ...c.agent, parent: { id: 'a0' } };
    expect(c.startAction(child, c.defOf('load-pr'), {}, c.view, c.cfg)).toEqual({ ok: false, error: ERR.worktree, reason: 'worktree', invalid: true });
    expect(c.startAction(c.agent, c.defOf('guide'), {}, c.view, c.cfg)).toEqual({ ok: false, error: ERR.text, reason: 'text', invalid: true });
    expect(c.startAction(c.agent, c.defOf('answers'), {}, c.view, c.cfg)).toMatchObject({ ok: false, error: ERR.answers, reason: 'answers' });
  });

  it('startAction : un refus de DIRECT_ONLY ou d’une action inconnue du relevé : reason action', async () => {
    const c = await ctx();
    expect(c.startAction(c.agent, c.defOf('stash'), {}, c.view, c.cfg)).toMatchObject({ ok: false, reason: 'action' });
  });

  it('runDirect (exportée) : une autre action directe en cours → busy, by elle ; son texte d’avant', async () => {
    const c = await ctx();
    fake.busy = true;   // le dépôt tient jusqu’à fake.release : add-artifact reste « en cours »
    expect(c.runDirect(c.agent, c.defOf('add-artifact'), { files: [{ path: '/tmp/a.md' }] } as never, c.view, c.cfg)).toMatchObject({ ok: true });
    await settle();
    const refused = c.runDirect(c.agent, c.defOf('fetch'), { direct: true }, c.view, c.cfg);
    expect(refused).toEqual({ ok: false, error: 'Action inconnue ou indisponible.', reason: 'busy', by: 'add-artifact' });
    fake.busy = false;
    fake.release();
  });

  it('runDirect : une course qui retient → son lockCode et by ; son texte d’avant', async () => {
    const c = await ctx();
    fake.busy = true;   // la course tient son tour
    expect(await c.runVibeAction('checks', {})).toEqual({ ok: true });
    await settle();
    // checks écrit : stash (écrit) → busy ; load-pr (lit) → changing ; le texte, celui de blockedBy
    const { blockedBy } = await import('core/vibecoder');
    const lock = [{ id: 'checks', reads: false }];
    expect(c.runDirect(c.agent, c.defOf('stash'), { direct: true }, c.view, c.cfg))
      .toEqual({ ok: false, error: blockedBy(c.defOf('stash'), lock, 'fr'), reason: 'busy', by: 'checks' });
    expect(c.runDirect(c.agent, c.defOf('load-pr'), { direct: true }, c.view, c.cfg))
      .toEqual({ ok: false, error: blockedBy(c.defOf('load-pr'), lock, 'fr'), reason: 'changing', by: 'checks' });
    fake.busy = false;
    fake.release();
  });

  it('runDirect : un worktree → reason worktree ; une action grisée au relevé → reason disabled, rien lancé', async () => {
    const c = await ctx(grey('fetch', 'Grisée : rien à actualiser.'));
    expect(c.runDirect({ ...c.agent, parent: { id: 'a0' } }, c.defOf('switch-branch'), { direct: true }, c.view, c.cfg))
      .toEqual({ ok: false, error: ERR.worktree, reason: 'worktree' });
    expect(c.runDirect(c.agent, c.defOf('fetch'), { direct: true }, c.view, c.cfg))
      .toEqual({ ok: false, error: 'Grisée : rien à actualiser.', reason: 'disabled' });
    await settle();
    expect(fake.calls).toEqual([]);
  });

  // Le grisé attendu : une seule règle pour startAction et runDirect (une action d'étape : la course qui retient au relevé ; une autre, rien :
  // le relevé la grise par « L'agent travaille » ou « commande directe en cours », jamais par une course).
  it('greyed : une action d’étape, la course du relevé qui la retient ; une action sans étape, rien', async () => {
    const c = await ctx((v) => ({ ...v, actions: v.actions.map((a) => (a.id === 'fetch' ? { ...a, direct: { running: true, last: null } } : a)) }));
    const { blockedBy } = await import('core/vibecoder');
    const lock = [{ id: 'fetch', reads: false }];
    expect(c.greyed(c.defOf('checks'), c.view, 'fr')).toBe(blockedBy(c.defOf('checks'), lock, 'fr'));
    expect(c.greyed(c.defOf('pull'), c.view, 'fr')).toBeNull();
  });

  it('runDirect : pull demandé pendant que la conversation travaille, ou sur un relevé en retard après une action directe → disabled, le texte du relevé', async () => {
    const busy = await ctx(grey('pull', 'L\'agent travaille'));
    expect(busy.runDirect(busy.agent, busy.defOf('pull'), { direct: true }, busy.view, busy.cfg))
      .toEqual({ ok: false, error: 'L\'agent travaille', reason: 'disabled' });
    const late = await ctx((v) => ({ ...grey('pull', 'Une commande directe est en cours')(v),
      actions: grey('pull', 'Une commande directe est en cours')(v).actions.map((a) => (a.id === 'fetch' ? { ...a, direct: { running: true, last: null } } : a)) }));
    expect(late.runDirect(late.agent, late.defOf('pull'), { direct: true }, late.view, late.cfg))
      .toEqual({ ok: false, error: 'Une commande directe est en cours', reason: 'disabled' });
    await settle();
    expect(fake.calls).toEqual([]);
  });

  it('runVibeAction : les mêmes textes qu’avant, sans clé ajoutée', async () => {
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('guide', {})).toEqual({ ok: false, error: ERR.text });
    expect(await runVibeAction('inconnue', {})).toEqual({ ok: false, error: 'Action inconnue ou indisponible.' });
    expect(await runVibeAction('checks', 'pas un objet')).toEqual({ ok: false, error: 'Action refusée : arguments mal formés.' });
  });
});

// 0.15.0 : l'écran passe par le socket. Les adaptateurs (runVibeAction, vibeRunOp, draftVibe, dropOnArtifacts) envoient une
// commande du contrat par screenSend (mocké : fake.sent, une réponse au cas) et traduisent la réponse ; les gardes restent à
// l'exécuteur : sa réponse est celle du vrai runCommand (fake.reply null) ou une réponse de sa forme, réglée par le cas.
describe('0.15.0 : l’écran par le socket (les adaptateurs)', () => {
  const ACTIONS = [
    { id: 'checks', flow: 'create', step: 'revue', kind: 'send', needs: 'none', label: 'Lancer les vérifications', text: '/vibecoder:verifier {{lang}} {{out}}' },
    { id: 'guide', flow: 'both', step: null, kind: 'send', needs: 'text', label: 'Demander', text: '{{text}}' },
    { id: 'stash', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Mettre de côté', text: 'de côté' },
    { id: 'fetch', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Actualiser', text: 'actualiser' },
    { id: 'pull', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Tirer', text: 'tirer' },
  ];
  const ERR = {
    agent: 'Aucun agent en VibeCoder dans le panneau.',
    action: 'Action inconnue ou indisponible.',
    args: 'Action refusée : arguments mal formés.',
    text: 'Dictez ou écrivez d\'abord dans le champ (20 000 caractères au plus).',
    worktree: 'Un worktree reste sur sa branche : ni changer de branche, ni charger une autre PR.',
    socket: 'Socket indisponible : l\'action n\'est pas partie. Relancez l\'appli.',
    heavyPieces: 'Pièces jointes trop lourdes (64 Mio d\'images au plus).',
  };
  const answer = (value: unknown = null) => ({ ok: true, result: value });
  const refuse = (code: string, details: Record<string, unknown> = {}) => ({ ok: false, error: { code, details, message: `msg ${code}`, todo: '' } });
  // Toutes les commandes reçoivent cette réponse : rien de réel ne part.
  const only = (reply: unknown) => { fake.reply = () => reply; };
  beforeEach(() => { write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify(ACTIONS)); });

  describe('runVibeAction', () => {
    it('sans agent affiché, ou des arguments qui ne sont pas un objet : le texte d’avant, rien d’envoyé', async () => {
      const { runVibeAction } = await import('app/controllers');
      expect(await runVibeAction('checks', {})).toEqual({ ok: false, error: ERR.agent });
      await open();
      expect(await runVibeAction('checks', 'pas un objet')).toEqual({ ok: false, error: ERR.args });
      expect(await runVibeAction('checks', [])).toEqual({ ok: false, error: ERR.args });
      expect(fake.sent).toEqual([]);
    });

    it('les refus que l’exécuteur rend (le vrai) : action inconnue, texte manquant ou trop long, argument mal formé', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      expect(await runVibeAction('inconnue', {})).toEqual({ ok: false, error: ERR.action });
      expect(await runVibeAction('guide', {})).toEqual({ ok: false, error: ERR.text });
      expect(await runVibeAction('guide', { text: 'x'.repeat(20001) })).toEqual({ ok: false, error: ERR.text });
      expect(await runVibeAction('checks', { pr: '12; rm -rf ~' })).toEqual({ ok: false, error: expect.any(String) });
      expect(await runVibeAction('copy-artifact', { artifacts: ['a0'] })).toEqual({ ok: false, error: ERR.action });   // jamais à l'agent
      await settle();
      expect(fake.messages).toEqual([]);
    });

    it('chaque refus d’avant, le même texte : l’erreur de l’exécuteur traduite', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      const { lockText } = await import('core/vibecoder');
      const cases: [unknown, string][] = [
        [refuse('no-survey'), ERR.agent],
        [refuse('not-offered', { action: 'checks' }), ERR.action],
        [refuse('invalid-args', { arg: 'text' }), ERR.text],
        [refuse('invalid-args', { fault: 'text: at most 20000 characters' }), ERR.text],
        [refuse('invalid-args', { fault: '(root): object expected' }), ERR.args],
        [refuse('invalid-args'), ERR.args],
        [refuse('disabled', { reason: 'Grisée : la note n’est pas validée.' }), 'Grisée : la note n’est pas validée.'],
        [refuse('refused', { reason: 'Image illisible ou trop lourde : abimee.png.' }), 'Image illisible ou trop lourde : abimee.png.'],
        [refuse('worktree'), ERR.worktree],
        [refuse('same', { by: 'checks' }), lockText({ code: 'same' }, 'fr')],
        [refuse('changing', { by: 'checks' }), lockText({ code: 'changing' }, 'fr')],
        [refuse('busy', { by: 'checks' }), lockText({ code: 'busy' }, 'fr')],
        [refuse('failed', { message: 'ENOENT' }), 'ENOENT'],
      ];
      for (const [reply, error] of cases) {
        only(reply);
        expect(await runVibeAction('checks', {})).toEqual({ ok: false, error });
      }
    });

    it('une course qui retient : le texte de blockedBy, comme avant (le vrai exécuteur)', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      const { lockText } = await import('core/vibecoder');
      fake.busy = true;   // la course tient son tour
      expect(await runVibeAction('checks', {})).toEqual({ ok: true });
      await settle();
      expect(await runVibeAction('checks', {})).toEqual({ ok: false, error: lockText({ code: 'same' }, 'fr') });
      expect(await runVibeAction('stash', { direct: true })).toEqual({ ok: false, error: lockText({ code: 'busy' }, 'fr') });
      fake.busy = false;
      fake.release();
      await settle();
    });

    it('une action directe en cours : ERRORS.action pour l’autre action directe ; une action à course, le texte de la course', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      const { lockText } = await import('core/vibecoder');
      fake.busy = true;   // Actualiser tient jusqu'à fake.release
      expect(await runVibeAction('fetch', { direct: true })).toEqual({ ok: true });
      await settle();
      expect(await runVibeAction('pull', { direct: true })).toEqual({ ok: false, error: ERR.action });   // le vrai exécuteur
      only(refuse('busy', { by: 'fetch' }));   // la même retenue, vue par une action à course : son texte
      expect(await runVibeAction('pull', { direct: true })).toEqual({ ok: false, error: ERR.action });
      expect(await runVibeAction('checks', {})).toEqual({ ok: false, error: lockText({ code: 'busy' }, 'fr') });
      fake.busy = false;
      fake.release();
      await settle();
    });

    it('direct : la commande de l’action directe par screenSend, sans direct ni rien lancé ici', async () => {
      await open();
      const { runVibeAction, lockingRuns } = await import('app/controllers');
      only(answer());
      expect(await runVibeAction('stash', { direct: true })).toEqual({ ok: true });
      expect(await runVibeAction('rebase', { direct: true, onto: 'feat/x' })).toEqual({ ok: true });
      expect(await runVibeAction('load-pr', { direct: false, pr: 12 })).toEqual({ ok: true });   // pas « direct » : load-pr part par run.start
      expect(await runVibeAction('checks', { direct: true })).toEqual({ ok: true });             // pas une action directe : la course
      expect(fake.sent).toEqual([
        ['stash', {}], ['rebase', { onto: 'feat/x' }], ['run.start', { action: 'load-pr', pr: 12 }], ['run.start', { action: 'checks' }],
      ]);
      await settle();
      expect([fake.messages, fake.calls, lockingRuns('a1')]).toEqual([[], [], []]);   // ni startAction, ni runDirect appelés ici
    });

    it('à course : run.start et l’action ; vibe, guide, new-request, propose-run : leur commande', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      only(answer());
      await runVibeAction('checks', { model: 'haiku' });
      await runVibeAction('note', { text: 'une demande' });
      await runVibeAction('vibe', {});
      await runVibeAction('guide', { text: 'une question' });
      await runVibeAction('new-request', { text: 'un bouton' });
      await runVibeAction('propose-run', { text: 'une idée' });
      expect(fake.sent).toEqual([
        ['run.start', { action: 'checks', model: 'haiku' }], ['run.start', { action: 'note', text: 'une demande' }], ['vibe', {}],
        ['guide', { text: 'une question' }], ['new-request', { text: 'un bouton' }], ['propose-run', { text: 'une idée' }],
      ]);
    });

    it('les images des pièces : en base64 sur le fil (JSON), l’agent les reçoit', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      const GIF = Buffer.from('GIF89a une image jointe au champ');
      const pieces = { selection: 'la sélection', files: [], images: [{ name: 'i.gif', type: 'image/gif', data: new Uint8Array(GIF).buffer }] };
      expect(await runVibeAction('guide', { text: 'une question', pieces })).toEqual({ ok: true });   // le vrai exécuteur
      expect(fake.sent[0][1]).toMatchObject({ pieces: { images: [{ name: 'i.gif', type: 'image/gif', data: GIF.toString('base64') }] } });
      await settle();
      expect(JSON.stringify(fake.messages)).toContain(GIF.toString('base64'));
    });

    it('les images des pièces au-delà de 64 Mio au total : un vrai refus de l’écran (fr, en), rien ne part ; 64 Mio pile : part', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      only(answer());
      const image = (mio: number) => ({ name: 'i.png', type: 'image/png', data: new ArrayBuffer(mio * 2 ** 20) });
      expect(await runVibeAction('guide', { text: 'une question', pieces: { images: [image(33), image(33)] } })).toEqual({ ok: false, error: ERR.heavyPieces });
      expect(fake.sent).toEqual([]);
      const cfgFile = path.join(fake.userData, 'config.json');
      write(cfgFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')), vibeLang: 'en' }));
      expect(await runVibeAction('guide', { text: 'une question', pieces: { images: [image(65)] } })).toEqual({ ok: false, error: 'Attachments too heavy (64 MiB of images at most).' });
      expect(fake.sent).toEqual([]);
      expect(await runVibeAction('guide', { text: 'une question', pieces: { images: [image(32), image(32)] } })).toEqual({ ok: true });
      expect(fake.sent).toHaveLength(1);
    });

    it('socket indisponible : ERRORS.socket (fr, en), rien lancé', async () => {
      await open();
      const { runVibeAction } = await import('app/controllers');
      fake.reply = 'down';
      expect(await runVibeAction('checks', {})).toEqual({ ok: false, error: ERR.socket });
      expect(await runVibeAction('stash', { direct: true })).toEqual({ ok: false, error: ERR.socket });
      await settle();
      expect(fake.messages).toEqual([]);
      const cfgFile = path.join(fake.userData, 'config.json');
      write(cfgFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfgFile, 'utf8')), vibeLang: 'en' }));
      expect(await runVibeAction('checks', {})).toEqual({ ok: false, error: 'Socket unavailable: nothing was sent. Restart the app.' });
    });
  });

  describe('vibeRunOp', () => {
    it('chaque opération : run.<op> et l’id de l’action ; rien de réel hors de la réponse (runOp jamais appelé ici)', async () => {
      await open();
      const { runVibeAction, vibeRunOp, lockingRuns } = await import('app/controllers');
      fake.busy = true;   // une course vivante : runOp l'arrêterait
      expect(await runVibeAction('checks', {})).toEqual({ ok: true });
      await settle();
      fake.sent = [];
      only(answer());
      for (const op of ['stop', 'keep', 'undo', 'allow', 'always', 'deny']) await vibeRunOp('checks', op);
      expect(fake.sent.map(([c]) => c)).toEqual(['run.stop', 'run.keep', 'run.undo', 'run.allow', 'run.always', 'run.deny']);
      expect(fake.sent.every(([, a]) => JSON.stringify(a) === '{"action":"checks"}')).toBe(true);
      await settle();
      expect(lockingRuns('a1')).toHaveLength(1);   // jamais arrêtée : seul l'exécuteur le ferait
      fake.busy = false;
      fake.release();
      await settle();
    });

    it('une opération inconnue, un id qui n’est pas un texte, sans agent : rien d’envoyé', async () => {
      const { vibeRunOp } = await import('app/controllers');
      await vibeRunOp('checks', 'stop');
      await open();
      await vibeRunOp('checks', 'tout casser');
      await vibeRunOp(12, 'stop');
      expect(fake.sent).toEqual([]);
    });

    it('un refus : muet, comme avant ; socket indisponible : la boîte de message du principal', async () => {
      await open();
      const { vibeRunOp } = await import('app/controllers');
      only(refuse('no-run', { action: 'checks' }));
      expect(await vibeRunOp('checks', 'stop')).toBeUndefined();
      expect(fake.calls).toEqual([]);
      fake.reply = 'down';
      expect(await vibeRunOp('checks', 'stop')).toBeUndefined();
      expect(fake.calls).toEqual([['dialog', ERR.socket]]);
    });
  });

  describe('draftVibe', () => {
    it('add, edit, remove : draft.add, draft.edit, draft.remove ; le brouillon intact ici (editDraft est celui de l’exécuteur)', async () => {
      review();
      await open();
      const { draftVibe } = await import('app/controllers');
      const { vibeStore } = await import('app/settings');
      only(answer());
      await draftVibe({ add: { target: 'note', text: 'trop vague' } });
      await draftVibe({ edit: { id: 1, text: 'la forme est trop vague' } });
      await draftVibe({ remove: 1 });
      expect(fake.sent).toEqual([
        ['draft.add', { target: 'note', text: 'trop vague' }], ['draft.edit', { id: 1, text: 'la forme est trop vague' }], ['draft.remove', { id: 1 }],
      ]);
      expect(vibeStore().drafts.a1?.[12]).toBeUndefined();
    });

    it('rien d’exploitable ou sans agent : rien d’envoyé ; un refus : muet ; socket indisponible : la boîte', async () => {
      const { draftVibe } = await import('app/controllers');
      await draftVibe({ add: { target: 'a', text: 'b' } });
      await open();
      await draftVibe(null);
      await draftVibe({});
      expect(fake.sent).toEqual([]);
      only(refuse('no-pr'));
      expect(await draftVibe({ remove: 2 })).toBeUndefined();
      expect(fake.calls).toEqual([]);
      fake.reply = 'down';
      await draftVibe({ remove: 2 });
      expect(fake.calls).toEqual([['dialog', ERR.socket]]);
    });
  });

  describe('dropOnArtifacts', () => {
    it('add-artifact : les chemins lus par le pont (un { path } chacun) et le dossier ; ni addArtifacts ni runDirect appelés ici', async () => {
      await open();
      const { dropOnArtifacts } = await import('app/controllers');
      only(answer());
      expect(await dropOnArtifacts(['/tmp/a.md', '/tmp/b.md'], 'd1')).toEqual({ ok: true });
      expect(await dropOnArtifacts([''])).toEqual({ ok: true });   // un File sans chemin : l'exécuteur le dit
      expect(fake.sent).toEqual([
        ['add-artifact', { files: [{ path: '/tmp/a.md' }, { path: '/tmp/b.md' }], folder: 'd1' }],
        ['add-artifact', { files: [{ path: '' }] }],
      ]);
      await settle();
      expect(fake.calls).toEqual([]);
    });

    it('sans agent affiché : ERRORS.agent, rien d’envoyé ; les refus de l’exécuteur : leur texte d’avant', async () => {
      const { dropOnArtifacts } = await import('app/controllers');
      expect(await dropOnArtifacts(['/etc/passwd'])).toEqual({ ok: false, error: ERR.agent });
      await open();
      for (const [reply, error] of [[refuse('not-offered', { action: 'add-artifact' }), ERR.action], [refuse('no-survey'), ERR.agent]] as const) {
        only(reply);
        expect(await dropOnArtifacts(['/etc/passwd'])).toEqual({ ok: false, error });
      }
      expect(fake.calls).toEqual([]);
    });

    it('socket indisponible : ERRORS.socket', async () => {
      await open();
      const { dropOnArtifacts } = await import('app/controllers');
      fake.reply = 'down';
      expect(await dropOnArtifacts(['/tmp/a.md'])).toEqual({ ok: false, error: ERR.socket });
      expect(fake.calls).toEqual([]);
    });
  });

  describe('editDraft : le brouillon de la PR suivie (relecteur)', () => {
    const draft = async () => (await import('app/settings')).vibeStore().drafts.a1?.[12];
    it('add, edit, remove sur la PR suivie', async () => {
      review();
      await open();
      const { editDraft, viewAgent } = await import('app/controllers');
      const agent = viewAgent()!;
      expect(editDraft(agent, { add: { target: 'src/x.ts:3', text: 'ne gère pas le cas vide' } })).toEqual({ ok: true });
      expect(editDraft(agent, { add: { target: 'note', text: 'trop vague' } })).toEqual({ ok: true });
      expect(editDraft(agent, { edit: { id: 2, text: 'la forme est trop vague' } })).toEqual({ ok: true });
      expect(await draft()).toEqual([{ id: 1, target: 'src/x.ts:3', text: 'ne gère pas le cas vide' }, { id: 2, target: 'note', text: 'la forme est trop vague' }]);
      expect(editDraft(agent, { remove: 1 })).toEqual({ ok: true });
      expect(await draft()).toEqual([{ id: 2, target: 'note', text: 'la forme est trop vague' }]);
    });

    it('sans PR suivie, ou en créateur : no-pr, rien d’écrit', async () => {
      await open();   // créateur, sans PR
      const { editDraft, viewAgent } = await import('app/controllers');
      expect(editDraft(viewAgent()!, { add: { target: 'note', text: 'x' } })).toMatchObject({ ok: false, reason: 'no-pr' });
      review();
      const { loadConfig } = await import('app/settings');
      const reviewer = { ...viewAgent()!, vibe: { flow: 'review' as const, pr: null } };
      expect(editDraft(reviewer, { remove: 1 })).toMatchObject({ ok: false, reason: 'no-pr' });
      expect(loadConfig().agents).toHaveLength(1);
      expect(await draft()).toBeUndefined();
    });

    it('un texte ou une cible fautifs : args, rien d’écrit', async () => {
      review();
      await open();
      const { editDraft, viewAgent } = await import('app/controllers');
      const agent = viewAgent()!;
      const bad = [
        { add: { target: 'a\nb', text: 'x' } }, { add: { target: 'a\r', text: 'x' } }, { add: { target: 'a'.repeat(301), text: 'x' } },
        { add: { target: 'a', text: '  ' } }, { add: { target: 'a', text: 'x'.repeat(5001) } }, { add: { target: 7, text: 'x' } },
        { edit: { id: 1.5, text: 'x' } }, { edit: { id: 1, text: '' } }, { remove: 'un' }, { remove: 1.5 },
      ];
      for (const op of bad) expect(editDraft(agent, op as never)).toMatchObject({ ok: false, reason: 'args' });
      expect(await draft()).toBeUndefined();
    });
  });

  describe('refusalText : chaque code, fr et en', () => {
    const err = (code: string, details: Record<string, unknown> = {}) => ({ code, details, message: `msg ${code}`, todo: '' }) as never;
    it('les codes de l’exécuteur → le texte d’avant', async () => {
      const { refusalText } = await import('app/controllers');
      const { lockText } = await import('core/vibecoder');
      const EN = {
        agent: 'No agent in VibeCoder in the panel.', action: 'Unknown or unavailable action.', args: 'Action refused: malformed arguments.',
        text: 'Dictate or type in the field first (20,000 characters at most).', verdict: 'Choose: approve, comment or request changes.',
        worktree: 'A worktree stays on its branch: no branch switch, no other PR loaded.',
      };
      for (const [lang, T] of [['fr', { ...ERR, verdict: 'Choisissez : approuver, commenter ou demander des changements.' }], ['en', EN]] as const) {
        expect(refusalText(err('no-survey'), lang)).toBe(T.agent);
        expect(refusalText(err('not-offered'), lang)).toBe(T.action);
        expect(refusalText(err('unknown-command'), lang)).toBe(T.action);
        expect(refusalText(err('invalid-args', { arg: 'verdict' }), lang)).toBe(T.verdict);
        expect(refusalText(err('invalid-args', { fault: 'text: at most 20000 characters' }), lang)).toBe(T.text);
        expect(refusalText(err('invalid-args', { fault: 'args.text: at most 20000 characters' }), lang)).toBe(T.text);
        expect(refusalText(err('invalid-args', { fault: 'pieces.images[0].data: string expected' }), lang)).toBe(T.args);
        expect(refusalText(err('invalid-args'), lang)).toBe(T.args);
        expect(refusalText(err('disabled', { reason: 'grisée' }), lang)).toBe('grisée');
        expect(refusalText(err('refused', { reason: 'le refus' }), lang)).toBe('le refus');
        expect(refusalText(err('same', { by: 'checks' }), lang)).toBe(lockText({ code: 'same' }, lang));
        expect(refusalText(err('changing'), lang)).toBe(lockText({ code: 'changing' }, lang));
        expect(refusalText(err('busy', { by: 'checks' }), lang)).toBe(lockText({ code: 'busy' }, lang));
        expect(refusalText(err('worktree'), lang)).toBe(T.worktree);
        expect(refusalText(err('failed', { message: 'ENOENT' }), lang)).toBe('ENOENT');
      }
    });

    it('busy d’une action directe en cours : ERRORS.action ; en cours finie, le texte de la course', async () => {
      const { refusalText } = await import('app/controllers');
      const { lockText } = await import('core/vibecoder');
      const busy = err('busy', { by: 'fetch' });
      expect(refusalText(busy, 'fr', { fetch: { running: true } })).toBe(ERR.action);
      expect(refusalText(busy, 'fr', { fetch: { running: false } })).toBe(lockText({ code: 'busy' }, 'fr'));
      expect(refusalText(busy, 'fr')).toBe(lockText({ code: 'busy' }, 'fr'));
    });

    it('les autres codes (no-pr, closed, no-run…) : un texte, jamais vide', async () => {
      const { refusalText } = await import('app/controllers');
      for (const code of ['no-pr', 'closed', 'unknown-process', 'no-run', 'unknown-artifact', 'bad-token']) {
        expect(refusalText(err(code), 'fr').length).toBeGreaterThan(0);
      }
    });
  });
});

// Vérifier, puis valider la note (0.15.0-skills-humain-ia, 0.16.0 : deux gestes) : Vérifier lance la vérification de conception et ne
// valide jamais ; sa fin est rangée une fois au relevé (la conception d'où elle est partie) ; Valider la note valide aussitôt, sans course.
describe('0.16.0 : Vérifier, puis valider la note', () => {
  const ACTIONS = [
    { id: 'design-check', flow: 'create', step: 'note', kind: 'send', needs: 'none', reads: true, label: 'Vérifier la conception', text: '/vibecoder:conception {{lang}} {{out}}' },
    { id: 'forme', flow: 'create', step: 'forme', kind: 'send', needs: 'none', label: 'Forme', text: '/vibecoder:forme {{lang}} {{out}}' },
  ];
  const QUESTION = '## 1. Une question ?\n';
  const NOTE_FILE = 'docs/tickets/feat/0.8.0-essai.md';
  beforeEach(() => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify(ACTIONS));
    // Les courses de ce bloc sont celles de chaque cas : le faux de controllers/runs du haut du fichier garde les siennes d'un cas
    // à l'autre (vi.resetModules ne le refait pas).
    vi.doUnmock('app/controllers/runs');
  });

  const checks = () => fake.messages.filter((m) => JSON.stringify(m).includes('/vibecoder:conception')).length;
  const marks = async () => (await import('app/settings')).vibeStore().marks.a1 ?? {};
  const noteState = async (text: string) => {
    const { markState, blobSha, noteDesign } = await import('core/vibecoder');
    return markState(await marks(), 'note', blobSha(noteDesign(text)));
  };
  // L'état de la dernière vérification pour ce texte de note (designState) : 'clean', 'edited', null.
  const verified = async (text: string) => {
    const { designState, blobSha, noteDesign } = await import('core/vibecoder');
    return designState(await marks(), NOTE_FILE, blobSha(noteDesign(text)));
  };
  // Un relevé : la fin de la course est lue à chaque relevé.
  const survey = async () => { await (await import('app/controllers')).refreshVibe({ now: true }); await settle(); };
  const validate = async () => { (await import('app/controllers')).markVibe('note', 'ok'); await settle(); };
  const verify = async () => (await import('app/controllers')).runVibeAction('design-check', {});

  it('sa fin sans question : rangée au relevé, une fois ; la note pas validée', async () => {
    await open();
    await verify();
    await settle();
    await survey();
    await survey();
    expect(checks()).toBe(1);
    expect(await noteState(NOTE)).toBeNull();
    expect(await verified(NOTE)).toBe('clean');
    expect(Object.keys(await marks()).sort()).toEqual(['design', 'verified']);
  });

  it('sa fin sans question, la note réécrite pendant la course : rangée pour la conception du départ, « changée depuis »', async () => {
    const NEW = `${NOTE}\n- une ligne de plus\n`;
    fake.busy = true;
    await open();
    await verify();
    write(path.join(dir, NOTE_FILE), NEW);
    fake.busy = false;
    fake.release();
    await settle();
    await survey();
    expect(checks()).toBe(1);
    expect(await verified(NOTE)).toBe('clean');
    expect(await verified(NEW)).toBe('edited');
    expect(await noteState(NEW)).toBeNull();
  });

  it('la note changée avant le départ (pas encore relevée) : l’empreinte est celle de la note au départ (la commande relève d’abord)', async () => {
    const NEW = `${NOTE}\n- une ligne de plus\n`;
    await open();
    write(path.join(dir, NOTE_FILE), NEW);
    await verify();
    await settle();
    await survey();
    expect(await verified(NEW)).toBe('clean');
    expect(await verified(NOTE)).toBe('edited');
  });

  it('sa fin pendant le relevé : les questions de questions.md à sa fin, pas celles lues au début du relevé', async () => {
    fake.busy = true;
    await open();
    await verify();
    // Le relevé a lu les sorties (sans question) ; pendant qu'il attend git, la vérification écrit sa question et finit.
    fake.onFork = async () => {
      fake.onFork = null;
      write(path.join(out, 'questions.md'), QUESTION);
      fake.busy = false;
      fake.release();
      await settle();
    };
    await survey();
    await survey();
    expect(checks()).toBe(1);
    expect(await verified(NOTE)).toBeNull();
  });

  it('un second Vérifier pendant la course : refusé (same), sa fin rangée une fois pour la première empreinte', async () => {
    const NEW = `${NOTE}\n- une ligne de plus\n`;
    fake.busy = true;
    await open();
    await verify();
    await survey();
    write(path.join(dir, NOTE_FILE), NEW);
    await survey();
    expect(await verify()).toMatchObject({ ok: false });   // la vérification court déjà
    fake.busy = false;
    fake.release();
    await settle();
    await survey();
    expect(checks()).toBe(1);
    expect(await verified(NOTE)).toBe('clean');
  });

  it('sa fin avec une question : « rien trouvé » retiré ; relancée sans question : posée de nouveau ; jamais une validation', async () => {
    write(path.join(out, 'questions.md'), QUESTION);
    await open();
    await verify();
    await settle();
    await survey();
    expect(await verified(NOTE)).toBeNull();
    fs.rmSync(path.join(out, 'questions.md'));   // sans question, cette fois
    expect(await verify()).toEqual({ ok: true });
    await settle();
    await survey();
    expect(checks()).toBe(2);
    expect(await verified(NOTE)).toBe('clean');
    expect(await noteState(NOTE)).toBeNull();
    // et de nouveau avec une question : retirée
    write(path.join(out, 'questions.md'), QUESTION);
    await verify();
    await settle();
    await survey();
    expect(await verified(NOTE)).toBeNull();
  });

  it('en échec ou arrêtée : rien rangé', async () => {
    fake.busy = true;
    await open();
    await verify();
    const { runOp } = await import('app/controllers/runs');
    const { agentList } = await import('core/config');
    const { loadConfig } = await import('app/settings');
    await runOp(agentList(loadConfig())[0], 'design-check', 'stop');
    fake.busy = false;
    fake.release();
    await settle();
    await survey();
    expect(await marks()).toEqual({});
  });

  it('Vérifier depuis la file (retenue par une course qui modifie la branche) : part à la fin de la course, sa fin rangée, jamais une validation', async () => {
    fake.busy = true;
    await open();
    const { runVibeAction } = await import('app/controllers');
    const { queueStart, queuedOf } = await import('app/controllers/runs');
    await runVibeAction('forme', {});
    await settle();
    expect(await verify()).toMatchObject({ ok: false });   // « changing » : l'écran ne met pas en file
    queueStart({ id: 'a1' }, 'design-check', {}, 'forme');
    expect(checks()).toBe(0);
    fake.busy = false;
    fake.release();
    await settle();
    await survey();
    await survey();
    expect(checks()).toBe(1);
    expect(queuedOf('a1')).toEqual([]);
    expect(await verified(NOTE)).toBe('clean');
    expect(await noteState(NOTE)).toBeNull();
  });

  it('Valider la note après une vérification : la note validée, la vérification gardée, aucune autre ne part', async () => {
    await open();
    await verify();
    await settle();
    await survey();
    await validate();
    await survey();
    expect(checks()).toBe(1);
    expect(await noteState(NOTE)).toBe('ok');
    expect(await verified(NOTE)).toBe('clean');
  });

  it('une course qui modifie la branche en cours : Valider la note part aussitôt, rien en file', async () => {
    fake.busy = true;
    await open();
    const { runVibeAction } = await import('app/controllers');
    const { queuedOf } = await import('app/controllers/runs');
    await runVibeAction('forme', {});
    await settle();
    await validate();
    expect(checks()).toBe(0);
    expect(queuedOf('a1')).toEqual([]);
    expect(await noteState(NOTE)).toBe('ok');
  });

  it('relecteur : Valider la note, son verdict aussitôt, aucune course', async () => {
    review();
    await open();
    await survey();   // le rôle, d'après gh
    await validate();
    expect(checks()).toBe(0);
    expect(await noteState(NOTE)).toBe('ok');
  });
});

// 0.15.0 (ecran-humain-ia) : la note de référence du surlignage — posée au premier tour (ou course qui modifie la branche),
// remplacée par le seul geste de l'utilisateur (Vu, Valider la note) ; les actions en file au relevé (queued).
describe('0.15.0 : la note de référence du surlignage', () => {
  const ACTIONS = [
    { id: 'design-check', flow: 'create', step: 'note', kind: 'send', needs: 'none', reads: true, label: 'Vérifier la conception', text: '/vibecoder:conception {{lang}} {{out}}' },
    { id: 'forme', flow: 'create', step: 'forme', kind: 'send', needs: 'none', label: 'Forme', text: '/vibecoder:forme {{lang}} {{out}}' },
    { id: 'guide', flow: 'both', step: null, kind: 'send', needs: 'text', label: 'Demander', text: '{{text}}' },
  ];
  const NOTE_FILE = 'docs/tickets/feat/0.8.0-essai.md';
  const V2 = `${NOTE}\n- deux\n`;
  const V3 = `${V2}\n- trois\n`;
  beforeEach(() => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify(ACTIONS));
    vi.doUnmock('app/controllers/runs');
  });

  const survey = async () => { await (await import('app/controllers')).refreshVibe({ now: true }); await settle(); };
  const rewrite = (text: string) => write(path.join(dir, NOTE_FILE), text);
  // Un tour qui dure : le message part, l'agent travaille jusqu'à finish().
  const startTurn = async () => {
    fake.busy = true;
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('guide', { text: 'va' })).toEqual({ ok: true });
    await settle();
  };
  const finish = async () => { fake.busy = false; fake.release(); await settle(); };
  const before = (view: () => JourneyInput | null | undefined) => (view()!.note as { before: string | null }).before;

  it('au lancement, un tour qui change la note : before est la note du début', async () => {
    const { view } = await open();
    await startTurn();
    await survey();
    expect(before(view)).toBeNull();
    rewrite(V2);
    await survey();
    expect(before(view)).toBe(NOTE);
  });

  it('un message envoyé, un 2e tour qui change encore : before inchangé, les modifications s’accumulent', async () => {
    const { view } = await open();
    await startTurn();
    await survey();
    rewrite(V2);
    await survey();
    await finish();
    await startTurn();   // un autre tour : ne remplace plus la référence
    rewrite(V3);
    await survey();
    expect(before(view)).toBe(NOTE);
    await finish();
    await survey();
    expect(before(view)).toBe(NOTE);
  });

  it('Vu : before null, puis seulement les suivantes', async () => {
    const { view } = await open();
    await startTurn();
    await survey();
    rewrite(V2);
    await survey();
    await finish();
    (await import('app/controllers')).setVibe({ seen: true });
    await settle();
    expect(before(view)).toBeNull();
    await startTurn();
    rewrite(V3);
    await survey();
    expect(before(view)).toBe(V2);
  });

  it('Valider la note : la ref devient la note au clic', async () => {
    const { view } = await open();
    await startTurn();
    await survey();
    rewrite(V2);
    await survey();
    await finish();
    expect(before(view)).toBe(NOTE);
    (await import('app/controllers')).markVibe('note', 'ok');
    await settle();
    await survey();
    expect(before(view)).toBeNull();
    await startTurn();
    rewrite(V3);
    await survey();
    expect(before(view)).toBe(V2);
  });

  it('Valider la note, une vérification finie avec une question : la ref devient la note au clic', async () => {
    write(path.join(out, 'questions.md'), '## 1. Une question ?\n');
    const { view } = await open();
    await startTurn();
    await survey();
    rewrite(V2);
    await survey();
    await finish();
    await (await import('app/controllers')).runVibeAction('design-check', {});
    await settle();
    await survey();
    (await import('app/controllers')).markVibe('note', 'ok');
    await settle();
    await survey();
    expect(before(view)).toBeNull();
  });

  it('Valider la note pendant une course qui modifie la branche : la ref devient la note au clic, aussi', async () => {
    const { view } = await open();
    const { runVibeAction, markVibe } = await import('app/controllers');
    fake.busy = true;
    await runVibeAction('forme', {});   // une course qui modifie la branche, l'agent au repos
    await settle();
    await survey();
    rewrite(V2);
    await survey();
    expect(before(view)).toBe(NOTE);
    markVibe('note', 'ok');
    await settle();
    expect(before(view)).toBeNull();
    expect((view() as unknown as { queued: string[] }).queued).toEqual([]);
  });

  it('Revalider : la ref devient la note de l’instant', async () => {
    const { view } = await open();
    const { markVibe } = await import('app/controllers');
    markVibe('note', 'ok');
    await settle();
    await survey();
    await startTurn();
    await survey();
    rewrite(V2);
    await survey();
    await finish();
    expect(before(view)).toBe(NOTE);
    markVibe('note', 'ok');   // un Valider comme les autres
    await settle();
    expect(before(view)).toBeNull();
  });

  it('À revoir, Annuler, Valider la forme : la ref ne change pas', async () => {
    const { view } = await open();
    const { markVibe } = await import('app/controllers');
    await startTurn();
    await survey();
    rewrite(V2);
    await survey();
    await finish();
    markVibe('note', 'ko');
    await settle();
    markVibe('note', null);
    await settle();
    markVibe('forme', 'ok');
    await settle();
    expect(before(view)).toBe(NOTE);
  });

  it('une course qui modifie la branche, l’agent au repos : la note de ce moment est la référence', async () => {
    const { view } = await open();
    const { runVibeAction } = await import('app/controllers');
    fake.busy = true;
    await runVibeAction('forme', {});
    await settle();
    await survey();
    rewrite(V2);
    await survey();
    expect(before(view)).toBe(NOTE);
  });

  it('une autre branche, une autre note : rien de surligné jusqu’au premier tour', async () => {
    const { view } = await open();
    await startTurn();
    await survey();
    rewrite(V2);
    await survey();
    await finish();
    expect(before(view)).toBe(NOTE);
    const OTHER = '# 0.9.0 — autre\n';
    write(path.join(dir, 'docs/tickets/feat/0.9.0-autre.md'), OTHER);
    fake.facts = { ...(fake.facts as object), branch: 'feat/0.9.0-autre', changed: ['docs/tickets/feat/0.9.0-autre.md'] };
    await survey();
    expect((view()!.note as { path: string }).path).toBe('docs/tickets/feat/0.9.0-autre.md');
    expect(before(view)).toBeNull();
    write(path.join(dir, 'docs/tickets/feat/0.9.0-autre.md'), `${OTHER}\nplus\n`);
    await survey();
    expect(before(view)).toBeNull();   // personne n'a travaillé : rien de surligné
    await startTurn();
    await survey();   // le premier relevé du tour pose la référence
    write(path.join(dir, 'docs/tickets/feat/0.9.0-autre.md'), `${OTHER}\nplus\nencore\n`);
    await survey();
    expect(before(view)).toBe(`${OTHER}\nplus\n`);
  });

  it('la note qui disparaît du relevé puis revient : la référence est gardée', async () => {
    const { view } = await open();
    await startTurn();
    await survey();
    await finish();
    const facts = fake.facts as { changed: string[] };
    fake.facts = { ...facts, changed: ['src/x/tests/invariants/x.test.ts'] };
    await survey();
    expect(view()!.note).toBeNull();
    rewrite(V2);
    fake.facts = facts;
    await survey();
    expect(before(view)).toBe(NOTE);
  });

  it('design-check en file derrière une course : queued [design-check] ; partie : plus en file', async () => {
    const { view } = await open();
    const { runVibeAction } = await import('app/controllers');
    const { queueStart } = await import('app/controllers/runs');
    fake.busy = true;
    await runVibeAction('forme', {});
    await settle();
    queueStart({ id: 'a1' }, 'design-check', {}, 'forme');
    await survey();
    expect((view() as unknown as { queued: string[] }).queued).toEqual(['design-check']);
    await finish();
    await survey();
    expect((view() as unknown as { queued: string[] }).queued).toEqual([]);
  });
});

// Les validations d'étape (0.15.0-ecran-statuts) : le ✓ de la page (conv:vibeMark, markVibe) et la CLI (validateVibe) posent la
// marque de l'étape (validateStep) d'après le dernier relevé et retiennent sa liste et le texte de ses fichiers dans
// <sorties>/validated/ ; le relevé lit les empreintes (blobs) et les listes retenues (validated).
describe('0.15.0 : valider une étape, retenir sa liste et ses fichiers', () => {
  const NOTE_PATH = 'docs/tickets/feat/0.8.0-essai.md';
  const NOTE_F = `${NOTE}\n## Forme\n\n\`\`\`\nsrc/x/mod    mod() · ne connaît pas : le DOM\n\`\`\`\n`;
  const REDESIGNED = NOTE_F.replace('- un essai\n', '- un essai\n- une ligne de plus\n');
  const INV = 'src/x/tests/invariants/x.test.ts';
  const MOD = 'src/x/mod/index.ts';
  const MOD_TEXT = 'export const mod = 1;\n';
  const CASE = `case:${INV}:un cas`;
  const ACTIONS = [
    { id: 'design-check', flow: 'create', step: 'note', kind: 'send', needs: 'none', reads: true, label: 'Vérifier la conception', text: '/vibecoder:conception {{lang}} {{out}}' },
  ];
  beforeEach(() => {
    vi.doUnmock('app/controllers/runs');
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify(ACTIONS));
    write(path.join(dir, NOTE_PATH), NOTE_F);
    write(path.join(dir, MOD), MOD_TEXT);
    fake.facts = { ...fake.facts as object, changed: [NOTE_PATH, INV, MOD] };
    fake.real = true;
    fake.shown = 'AU COMMIT\n';
  });

  const controllers = () => import('app/controllers');
  const marks = async () => ((await import('app/settings')).vibeStore().marks.a1 ?? {}) as Record<string, { hash: string; verdict: string; after?: string; files?: string }>;
  const kept = () => (fs.existsSync(path.join(out, 'validated')) ? fs.readdirSync(path.join(out, 'validated')).sort() : []);
  const keptText = (hash: string) => fs.readFileSync(path.join(out, 'validated', hash), 'utf8');
  const survey = async () => { await (await controllers()).refreshVibe({ now: true }); await settle(); };
  const mark = async (target: string, verdict: 'ok' | null) => { (await controllers()).markVibe(target, verdict); await settle(); await survey(); };
  // L'état de la validation d'une étape au dernier relevé : 'ok', 'changed', 'cascade', null.
  const check = async (id: string) => (await controllers()).lastView('a1')!.steps.find((s) => s.id === id)?.check?.state;
  const states = async () => Promise.all(['note', 'forme', 'invariants', 'modules'].map(check));
  // Tout ce que contient le dossier du projet : chemin, texte.
  const tree = () => Object.fromEntries((fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }))
    .filter((r) => fs.statSync(path.join(dir, r)).isFile()).map((r) => [r, fs.readFileSync(path.join(dir, r), 'utf8')]));
  // La note validée (la vérification de conception, puis sa fin), puis la Forme, les invariants.
  const toNote = async () => { await mark('note', 'ok'); await survey(); };
  const toForme = async () => { await toNote(); await mark('forme', 'ok'); };
  const toInvariants = async () => { await toForme(); await mark(CASE, 'ok'); await mark('invariants', 'ok'); };
  const sha = async (text: string) => (await import('core/vibecoder')).blobSha(text);
  const agentOf = async () => (await import('app/settings')).loadConfig().agents[0] as never;

  it('le relevé : blobs = les fichiers que change la branche et ceux des listes retenues, validated = ces listes (null : illisible)', async () => {
    fake.real = false;
    const { blobSha, filesText } = await import('core/vibecoder');
    write(path.join(dir, 'README.md'), 'lisez-moi\n');
    const list = filesText({ 'README.md': blobSha('lisez-moi\n') });
    write(path.join(out, 'validated', blobSha(list)), list);
    const { saveVibeStore } = await import('app/settings');
    saveVibeStore({ marks: { a1: {
      modules: { hash: blobSha(list), verdict: 'ok', files: blobSha(list) },
      invariants: { hash: 'a'.repeat(40), verdict: 'ok', files: 'b'.repeat(40) },   // sa liste n'est pas retenue
    } }, drafts: {} } as never);
    const v = (await open()).view() as unknown as { blobs: { path: string; disk: string | null; head: string | null }[]; validated: unknown };
    const head = blobSha('AU COMMIT\n');
    expect(v.blobs).toEqual(expect.arrayContaining([
      { path: MOD, disk: blobSha(MOD_TEXT), head },
      { path: NOTE_PATH, disk: blobSha(NOTE_F), head },
      { path: 'README.md', disk: blobSha('lisez-moi\n'), head },
    ]));
    expect(v.blobs).toHaveLength(4);
    expect(v.validated).toEqual({ modules: { 'README.md': blobSha('lisez-moi\n') }, invariants: null });
    // le dernier commit, lu une fois par fichier et par commit : les relevés qui suivent ne redemandent rien à git
    fake.reads = [];
    await survey();
    await survey();
    expect(fake.reads.filter((r) => r[1] === 'HEAD')).toEqual([]);
    fake.shown = null;
    fs.rmSync(path.join(dir, MOD));
    await survey();
    const after = (await controllers()).lastView('a1') as unknown as typeof v;
    expect(after.blobs.find((b) => b.path === MOD)).toEqual({ path: MOD, disk: null, head });
  });

  it('Valider les modules : la marque, sa liste et ses textes dans validated/, git status et l’index inchangés', async () => {
    const { filesText } = await import('core/vibecoder');
    fake.git = (args) => { fake.calls.push(['git', ...args]); return null; };
    await open();
    await toInvariants();
    const before = tree();
    await mark('modules', 'ok');
    const list = filesText({ [MOD]: await sha(MOD_TEXT) });
    expect((await marks()).modules).toEqual({ hash: await sha(list), verdict: 'ok', after: expect.any(String), files: await sha(list) });
    expect(await check('modules')).toBe('ok');
    expect(keptText(await sha(list))).toBe(list);
    expect(keptText(await sha(MOD_TEXT))).toBe(MOD_TEXT);
    // rien dans le dépôt, aucune écriture git : seuls rev-parse et status (et git show, lecture, par technicals/git)
    expect(tree()).toEqual(before);
    expect(fs.existsSync(path.join(dir, '.git'))).toBe(false);
    expect(fake.calls.filter((c) => c[0] === 'git' && !['rev-parse', 'status'].includes(String(c[1])))).toEqual([]);
  });

  it('chaque étape retient sa liste et ses fichiers : la Forme la note et ceux des modules, les modules ceux des modules, les invariants ceux des tests', async () => {
    const { filesText, noteDesign } = await import('core/vibecoder');
    await open();
    await toInvariants();
    await mark('modules', 'ok');
    const forme = filesText({ [NOTE_PATH]: await sha(NOTE_F), [MOD]: await sha(MOD_TEXT) });
    const modules = filesText({ [MOD]: await sha(MOD_TEXT) });
    const tests = filesText({ [INV]: await sha(TEST) });
    // et la conception validée de la note (0.16.0 : de quoi garder son ✓ après un « Accepter »)
    expect(kept()).toEqual([await sha(forme), await sha(modules), await sha(tests), await sha(MOD_TEXT), await sha(TEST), await sha(NOTE_F), await sha(noteDesign(NOTE_F))].sort());
    expect(keptText(await sha(tests))).toBe(tests);
    expect(keptText(await sha(TEST))).toBe(TEST);
    expect(keptText(await sha(NOTE_F))).toBe(NOTE_F);
    expect((await marks()).forme?.files).toBe(await sha(forme));
    expect((await marks()).invariants?.files).toBe(await sha(tests));
  });

  it('la note modifiée puis revalidée : la Forme décochée au relevé suivant', async () => {
    await open();
    await toInvariants();
    expect(await states()).toEqual(['ok', 'ok', 'ok', null]);
    write(path.join(dir, NOTE_PATH), REDESIGNED);
    await survey();
    expect(await states()).toEqual(['changed', 'cascade', 'cascade', null]);
    await mark('note', 'ok');   // un Valider comme les autres ; au relevé, le système recoche la Forme et les invariants faits (0.16.0), pas les modules
    expect(await states()).toEqual(['ok', 'ok', 'ok', null]);
  });

  it('retirer la validation d’une étape décochée en cascade : oubliée', async () => {
    await open();
    await toForme();
    write(path.join(dir, NOTE_PATH), REDESIGNED);
    await survey();
    expect(await check('forme')).toBe('cascade');
    await mark('forme', null);
    expect(await check('forme')).toBeNull();
    expect(Object.keys(await marks())).not.toContain('forme');
  });

  it('validateVibe : la note refusée (invalid-args), un verdict inconnu aussi ; la Forme sans la note validée : refusée', async () => {
    const { validateVibe } = await controllers();
    await open();
    const agent = await agentOf();
    expect(validateVibe(agent, 'note', 'ok')).toMatchObject({ ok: false, reason: 'step' });
    expect(validateVibe(agent, 'forme', 'peut-être')).toMatchObject({ ok: false, reason: 'step' });
    expect(validateVibe(agent, 'forme', 'ok')).toMatchObject({ ok: false, reason: 'not-offered' });
    expect(await marks()).toEqual({});
    // la note validée puis décochée : la Forme encore refusée
    await toNote();
    write(path.join(dir, NOTE_PATH), REDESIGNED);
    await survey();
    expect(await check('note')).toBe('changed');
    expect(validateVibe(agent, 'forme', 'ok')).toMatchObject({ ok: false, reason: 'not-offered' });
    expect(await check('forme')).not.toBe('ok');   // celle que le système avait posée est décochée en cascade
  });

  it('validateVibe : le même geste que la page — la marque, ses textes ; retirer la validation', async () => {
    const { validateVibe } = await controllers();
    await open();
    await toNote();
    const agent = await agentOf();
    expect(validateVibe(agent, 'forme', 'ok')).toEqual({ ok: true });
    await settle();
    await survey();
    expect(await check('forme')).toBe('ok');
    expect(kept()).toContain(await sha(MOD_TEXT));
    expect(validateVibe(agent, 'forme', null)).toEqual({ ok: true });
    await settle();
    await survey();
    expect(await check('forme')).toBeNull();
  });

  it('validateVibe : un relecteur n’a pas d’étape à valider', async () => {
    review();
    const { validateVibe } = await controllers();
    await open();
    await survey();   // le rôle, d'après gh
    expect(validateVibe(await agentOf(), 'forme', 'ok')).toMatchObject({ ok: false, reason: 'flow' });
    expect(await marks()).toEqual({});
  });

  it('un git add puis un commit sans geste : aucune marque posée, rien retenu', async () => {
    await open();
    // le commit a pris le module (le dernier commit a son texte), sans geste Valider
    fake.facts = { ...fake.facts as object, head: 'h2' };
    fake.shown = MOD_TEXT;
    await survey();
    expect(await marks()).toEqual({});
    expect(kept()).toEqual([]);
  });

  it('un commit après la validation : rien ne change', async () => {
    await open();
    await toInvariants();
    await mark('modules', 'ok');
    const [before, files] = [await marks(), kept()];
    fake.facts = { ...fake.facts as object, head: 'h2' };
    fake.shown = MOD_TEXT;
    await survey();
    expect(await states()).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(await marks()).toEqual(before);
    expect(kept()).toEqual(files);
  });

  it('un refus (✗) sur une étape : ignoré, aucune marque ko', async () => {
    await open();
    await toNote();
    (await controllers()).markVibe('forme', 'ko');
    await settle();
    await survey();
    expect((await marks()).forme?.verdict).not.toBe('ko');
  });

  it('le ✗ de la note (À revoir) : sa marque ko, pas une validation', async () => {
    await open();
    await survey();
    (await controllers()).markVibe('note', 'ko');
    await settle();
    await survey();
    expect((await marks()).note?.verdict).toBe('ko');
  });

  it('valider deux fois le même contenu : la même marque, les mêmes textes', async () => {
    await open();
    await toInvariants();
    await mark('modules', 'ok');
    const [first, files] = [await marks(), kept()];
    await mark('modules', 'ok');
    expect(await marks()).toEqual(first);
    expect(kept()).toEqual(files);
  });

  it('retirer puis revalider : la même marque, les textes déjà retenus restent', async () => {
    await open();
    await toInvariants();
    await mark('modules', 'ok');
    const [first, files] = [await marks(), kept()];
    await mark('modules', null);
    expect(await check('modules')).toBeNull();
    expect(kept()).toEqual(files);
    await mark('modules', 'ok');
    expect(await marks()).toEqual(first);
    expect(await check('modules')).toBe('ok');
  });

  it('un module corrigé puis revalidé : la nouvelle version retenue, l’ancienne gardée', async () => {
    await open();
    await toInvariants();
    await mark('modules', 'ok');
    write(path.join(dir, MOD), 'export const mod = 2;\n');
    await survey();
    expect(await check('modules')).toBe('changed');
    await mark('modules', 'ok');
    expect(await check('modules')).toBe('ok');
    expect(kept()).toEqual(expect.arrayContaining([await sha(MOD_TEXT), await sha('export const mod = 2;\n')]));
  });

  it('un fichier changé depuis le relevé : la marque dit ce que le relevé a vu, la version qui a changé n’est pas retenue, le relevé suivant décoche', async () => {
    await open();
    await toInvariants();
    write(path.join(dir, MOD), 'export const mod = 3;\n');   // après le relevé, avant le clic
    (await controllers()).markVibe('modules', 'ok');
    await settle();
    expect(kept()).not.toContain(await sha('export const mod = 3;\n'));
    await survey();
    expect(await check('modules')).toBe('changed');
  });

  it('un dossier de sorties illisible (un fichier à la place de validated/) : la validation tient, rien ne casse', async () => {
    await open();
    await toNote();
    fs.rmSync(path.join(out, 'validated'), { recursive: true, force: true });   // la conception de la note validée y est retenue
    write(path.join(out, 'validated'), 'pas un dossier');
    await mark('forme', 'ok');
    expect(await check('forme')).toBe('ok');
    expect(fs.readFileSync(path.join(out, 'validated'), 'utf8')).toBe('pas un dossier');
  });

  it('des gestes qui se suivent sans relevé : chacun juge d’après les marques d’avant', async () => {
    await open();
    await toNote();
    const { markVibe } = await controllers();
    markVibe('forme', 'ok');
    markVibe(CASE, 'ok');
    markVibe('invariants', 'ok');
    markVibe('modules', 'ok');
    await settle();
    await survey();
    expect(await states()).toEqual(['ok', 'ok', 'ok', 'ok']);
  });

  it('les invariants faits (0.16.0) : le système donne son ✓ à l’étape, « système », jamais à un cas (les verdicts sont à l’utilisateur) ; un Valider à la main ne change rien', async () => {
    await open();
    await toForme();
    expect((await marks()).invariants).toMatchObject({ verdict: 'ok', by: 'system' });
    expect(Object.keys(await marks())).not.toContain(CASE);
    const before = await marks();
    (await controllers()).markVibe('invariants', 'ok');
    await settle();
    await survey();
    expect(await check('invariants')).toBe('ok');
    expect(Object.keys(await marks()).sort()).toEqual(Object.keys(before).sort());
  });

  it('une validation retirée à la main : le système ne la repose pas aux relevés qui suivent (0.16.0) ; la valider à la main, si', async () => {
    await open();
    await toForme();
    expect(await check('forme')).toBe('ok');
    await mark('forme', null);
    await survey();
    expect(await check('forme')).toBeNull();
    await survey();
    expect(await check('forme')).toBeNull();
    // le geste à la main la rend, et la validation tient comme avant
    await mark('forme', 'ok');
    expect(await check('forme')).toBe('ok');
  });
});

// Les cas des invariants, un par un (0.15.0-invariants-par-cas) : le ✓ d'un cas (markVibe « case:<chemin>:<clé> »), la
// conversion des validations d'avant au relevé, les blocs lus rangés à côté de la lecture (<blob>.json).
describe('0.15.0 : les invariants cas par cas', () => {
  const INV = 'src/x/tests/invariants/x.test.ts';
  const CASE_TEXT = "import { it } from 'vitest';\nconst un = 1;\nit('premier', () => {\n  void un;\n});\nit('second', () => {\n  void 2;\n});\n";
  const CASE_EDITED = CASE_TEXT.replace('void 2;', 'void 3;');
  const FIRST = `case:${INV}:premier`;
  const SECOND = `case:${INV}:second`;
  const stateFile = () => path.join(fake.userData, 'vibecoder-state.json');
  const inv = (name: string) => path.join(out, 'invariants', name);
  beforeEach(() => {
    write(path.join(dir, INV), CASE_TEXT);
    fake.real = true;
  });

  const controllers = () => import('app/controllers');
  const survey = async () => { await (await controllers()).refreshVibe({ now: true }); await settle(); };
  const mark = async (target: string, verdict: 'ok' | 'ko' | null) => { (await controllers()).markVibe(target, verdict); await settle(); await survey(); };
  const marks = async () => ((await import('app/settings')).vibeStore().marks.a1 ?? {}) as Record<string, { hash: string; verdict: string; common?: string }>;
  const file = async () => (await controllers()).lastView('a1')!.invariants.find((f) => f.path === INV)!;
  const blocks = async (text: string) => (await import('core/vibecoder')).caseBlocks(text);

  it('valider un cas puis retoucher un autre : le premier reste ✓, le second perd sa validation', async () => {
    await open();
    await mark(FIRST, 'ok');
    await mark(SECOND, 'ok');
    expect((await file()).marks).toEqual({ premier: 'ok', second: 'ok' });
    write(path.join(dir, INV), CASE_EDITED);
    await survey();
    expect((await file()).marks).toEqual({ premier: 'ok', second: 'changed' });
  });

  it('la marque d\'un cas : l\'empreinte de son bloc et celle du code commun ; ✗ de même ; null l\'oublie', async () => {
    await open();
    const { keys, blocks: hashes, common } = await blocks(CASE_TEXT);
    await mark(SECOND, 'ko');
    expect(await marks()).toEqual({ [SECOND]: { hash: hashes[keys.indexOf('second')], verdict: 'ko', common } });
    await mark(SECOND, null);
    expect(await marks()).toEqual({});
  });

  it('un cas inconnu (clé, fichier) : ignoré, aucune marque', async () => {
    await open();
    await mark(`case:${INV}:absent`, 'ok');
    await mark('case:src/y/tests/invariants/y.test.ts:premier', 'ok');
    await mark('case:', 'ok');
    expect(await marks()).toEqual({});
  });

  it('une marque d\'avant (sur le fichier entier), fichier inchangé : convertie au premier relevé, sans toucher au projet', async () => {
    const { blobSha } = await import('core/vibecoder');
    const { saveVibeStore } = await import('app/settings');
    saveVibeStore({ marks: { a1: { [FIRST]: { hash: blobSha(CASE_TEXT), verdict: 'ok' } } }, drafts: {} } as never);
    const before = fs.readFileSync(path.join(dir, INV), 'utf8');
    await open();
    const { keys, blocks: hashes, common } = await blocks(CASE_TEXT);
    expect(await marks()).toEqual({ [FIRST]: { hash: hashes[keys.indexOf('premier')], verdict: 'ok', common } });
    expect((await file()).marks).toEqual({ premier: 'ok', second: null });
    expect(fs.readFileSync(path.join(dir, INV), 'utf8')).toBe(before);
  });

  it('une marque d\'avant, fichier retouché depuis : laissée telle quelle, le cas à revoir', async () => {
    const { blobSha } = await import('core/vibecoder');
    const { saveVibeStore } = await import('app/settings');
    const old = { hash: blobSha('une version précédente'), verdict: 'ok' };
    saveVibeStore({ marks: { a1: { [FIRST]: old } }, drafts: {} } as never);
    await open();
    expect(await marks()).toEqual({ [FIRST]: old });
    expect((await file()).marks.premier).toBe('changed');
  });

  it('rien à convertir : le fichier d\'état n\'est pas réécrit par le relevé', async () => {
    await open();
    await mark(FIRST, 'ok');
    // Une seconde entière : utimes passe des secondes en flottant, le disque garde des nanosecondes ; une date à la
    // milliseconde peut revenir à un millième près (…908,999), et le test échouait selon l'heure.
    const past = new Date(Math.floor((Date.now() - 60_000) / 1000) * 1000);
    fs.utimesSync(stateFile(), past, past);
    await survey();
    await survey();
    expect(fs.statSync(stateFile()).mtimeMs).toBe(past.getTime());
  });

  it('la lecture à jour : son .json écrit à côté, une seule fois, lu avec elle (blocks, common) ; le .json n\'est pas une lecture', async () => {
    fake.real = false;   // le parcours rend ce qu'il reçoit : readings, tels que le relevé les lit
    const { blobSha } = await import('core/vibecoder');
    write(inv(`${blobSha(CASE_TEXT)}.md`), `# ${INV}\n`);
    const { view } = await open();
    const { keys, blocks: hashes, common } = await blocks(CASE_TEXT);
    const expected = { blocks: Object.fromEntries(keys.map((k, i) => [k, hashes[i]])), common };
    expect(JSON.parse(fs.readFileSync(inv(`${blobSha(CASE_TEXT)}.json`), 'utf8'))).toEqual(expected);
    expect(view()!.readings).toEqual([{ blob: blobSha(CASE_TEXT), text: `# ${INV}\n`, time: expect.any(Number), ...expected }]);
    // une seule fois : le test retouché (sa lecture périmée) ne réécrit pas le .json de l'ancienne empreinte
    write(path.join(dir, INV), CASE_EDITED);
    await survey();
    expect(JSON.parse(fs.readFileSync(inv(`${blobSha(CASE_TEXT)}.json`), 'utf8'))).toEqual(expected);
    expect(fs.readdirSync(inv('')).sort()).toEqual([`${blobSha(CASE_TEXT)}.json`, `${blobSha(CASE_TEXT)}.md`].sort());
  });

  it('la lecture dont un bloc a changé depuis : seul ce cas est périmé (les blocs lus par le .json)', async () => {
    const { blobSha } = await import('core/vibecoder');
    write(inv(`${blobSha(CASE_TEXT)}.md`), `# ${INV}\n`);
    await open();
    expect((await file()).staleCases ?? []).toEqual([]);
    write(path.join(dir, INV), CASE_EDITED);
    await survey();
    expect((await file()).staleCases).toEqual(['second']);
  });

  it('la lecture dont seul le code commun a changé depuis (en-tête, helpers) : tous les cas périmés, Lire en pseudo-code relançable', async () => {
    const { blobSha } = await import('core/vibecoder');
    write(inv(`${blobSha(CASE_TEXT)}.md`), `# ${INV}\n`);
    await open();
    write(path.join(dir, INV), CASE_TEXT.replace('const un = 1;', 'const un = 1;   // retouché'));
    await survey();
    expect((await file()).staleCases).toEqual(['premier', 'second']);
  });

  it('un .json de l\'ancien format ({ clé: empreinte } seul) : ses blocs lus, sans common', async () => {
    fake.real = false;   // le parcours rend ce qu'il reçoit : readings, tels que le relevé les lit
    write(inv(`${'c'.repeat(40)}.md`), '# autre\n');
    write(inv(`${'c'.repeat(40)}.json`), JSON.stringify({ premier: 'x'.repeat(40) }));
    const { view } = await open();
    const reading = (view()!.readings as unknown as { blob: string; blocks?: unknown; common?: unknown }[]).find((r) => r.blob === 'c'.repeat(40))!;
    expect([reading.blocks, reading.common]).toEqual([{ premier: 'x'.repeat(40) }, undefined]);
  });

  it('un .json déjà là (même fait à la main, illisible) : jamais réécrit', async () => {
    fake.real = false;   // le parcours rend ce qu'il reçoit : readings, tels que le relevé les lit
    const { blobSha } = await import('core/vibecoder');
    write(inv(`${blobSha(CASE_TEXT)}.md`), `# ${INV}\n`);
    write(inv(`${blobSha(CASE_TEXT)}.json`), '{ pas du json');
    const { view } = await open();
    expect(fs.readFileSync(inv(`${blobSha(CASE_TEXT)}.json`), 'utf8')).toBe('{ pas du json');
    expect(view()!.readings).toEqual([{ blob: blobSha(CASE_TEXT), text: `# ${INV}\n`, time: expect.any(Number) }]);   // sans blocs
  });

  it('un .json qui n\'est pas { clé: empreinte } : sans blocs, ou seules les empreintes en texte', async () => {
    fake.real = false;   // le parcours rend ce qu'il reçoit : readings, tels que le relevé les lit
    const { blobSha } = await import('core/vibecoder');
    write(inv(`${'a'.repeat(40)}.md`), '# autre\n');
    write(inv(`${'a'.repeat(40)}.json`), '[1, 2]');
    write(inv(`${'b'.repeat(40)}.md`), '# autre\n');
    write(inv(`${'b'.repeat(40)}.json`), JSON.stringify({ premier: 'x'.repeat(40), second: 3 }));
    const { view } = await open();
    const reading = (blob: string) => (view()!.readings as unknown as { blob: string; blocks?: unknown }[]).find((r) => r.blob === blob);
    expect(reading('a'.repeat(40))).not.toHaveProperty('blocks');
    expect(reading('b'.repeat(40))!.blocks).toEqual({ premier: 'x'.repeat(40) });
    void blobSha;
  });

  it('une lecture d\'une empreinte d\'avant : pas de .json écrit pour elle (le test d\'aujourd\'hui n\'a pas sa lecture)', async () => {
    write(inv(`${'f'.repeat(40)}.md`), `# ${INV}\n`);
    await open();
    expect(fs.existsSync(inv(`${'f'.repeat(40)}.json`))).toBe(false);
  });

  it('un variant (pas un invariant) lu : aucun .json', async () => {
    const { blobSha } = await import('core/vibecoder');
    const VARIANT = 'src/x/tests/variants/x.test.ts';
    const text = `${CASE_TEXT}// un variant\n`;   // son empreinte n'est pas celle du test d'invariants
    write(path.join(dir, VARIANT), text);
    fake.facts = { ...fake.facts as object, changed: [...(fake.facts as { changed: string[] }).changed, VARIANT] };
    write(inv(`${blobSha(text)}.md`), `# ${VARIANT}\n`);
    await open();
    expect(fs.existsSync(inv(`${blobSha(text)}.json`))).toBe(false);
  });
});

// 0.16.0-un-agent-t-attend : le relevé d'un autre agent (surveyQuiet), sans page, sans forcer gh, sans attendre.
describe('0.16.0 : surveyQuiet, le relevé d\'un autre agent', () => {
  const OPEN = { number: 12, title: '', url: '', state: 'OPEN', base: 'main', head: 'feat/0.8.0-essai' };
  const realNow = Date.now.bind(Date);
  let skew = 0;      // le temps avancé (Date.now seul : les minuteries et quiet() restent vraies)
  beforeEach(() => { skew = 0; vi.spyOn(Date, 'now').mockImplementation(() => realNow() + skew); fake.onFacts = null; });
  afterEach(() => { vi.mocked(Date.now).mockRestore(); });

  // Des agents de plus, chacun son dossier (le cache de gh est par dossier) ; à poser avant d'ouvrir le panneau.
  async function others(...ids: string[]) {
    const { loadConfig, saveConfig } = await import('app/settings');
    saveConfig({ agents: [...loadConfig().agents!, ...ids.map((id) => {
      const d = path.join(fake.userData, id); fs.mkdirSync(d);
      return { id, dir: d, name: id, model: '', effort: '', mode: 'default', sessionId: null };
    })] });
    return ids.map((id) => loadConfig().agents!.find((a) => a.id === id)!);
  }
  const forks = () => fake.factsCalls;   // les relevés faits

  it('un autre agent : relevé, retenu par lastView, rien envoyé à la page', async () => {
    const [a2] = await others('a2');
    const { vibes } = await open();
    const sent = vibes().length;
    const { surveyQuiet, lastView } = await import('app/controllers');
    const view = await surveyQuiet(a2);
    expect(view).toMatchObject({ agentId: 'a2' });
    expect(lastView('a2')).toBe(view);
    expect(vibes()).toHaveLength(sent);
    expect(vibes().filter((v) => v?.agentId === 'a2')).toEqual([]);
  });

  it('gh déjà demandé il y a moins de 60 s : pas redemandé ; passé 60 s : redemandé (le cache, jamais forcé)', async () => {
    const [a2] = await others('a2');
    await open();
    fake.asked = [];
    const { surveyQuiet } = await import('app/controllers');
    await surveyQuiet(a2); await settle();
    expect(fake.asked).toHaveLength(1);
    await surveyQuiet(a2); await settle();
    skew = 59_000;
    await surveyQuiet(a2); await settle();
    expect(fake.asked).toHaveLength(1);
    skew = 61_000;
    await surveyQuiet(a2); await settle();
    expect(fake.asked).toHaveLength(2);
  });

  it('pendant son relevé, celui de l\'affiché ne l\'attend pas', async () => {
    const [a2] = await others('a2');
    const { vibes } = await open();
    const { surveyQuiet, refreshVibe, lastView } = await import('app/controllers');
    let held = false;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    fake.onFacts = async () => { fake.onFacts = null; held = true; await gate; };   // le relevé de a2 reste en route
    const quietly = surveyQuiet(a2);
    await vi.waitFor(() => expect(held).toBe(true));
    const sent = vibes().length;
    await refreshVibe({ now: true });   // se résout alors que a2 attend toujours
    expect(vibes().length).toBeGreaterThan(sent);
    expect(lastView('a2')).toBeNull();
    release();
    expect(await quietly).toMatchObject({ agentId: 'a2' });
  });

  it('deux appels pour le même agent : un seul relevé, la même vue ; l\'appel d\'après en refait un', async () => {
    const [a2] = await others('a2');
    await open();
    const { surveyQuiet } = await import('app/controllers');
    const [one, two] = await Promise.all([surveyQuiet(a2), surveyQuiet(a2)]);
    expect(one).not.toBeNull();
    expect(two).toBe(one);   // une seule vue : un seul relevé
    expect(await surveyQuiet(a2)).not.toBe(one);   // le relevé fini, l'appel d'après en refait un
  });

  it('un relevé en échec : null, et l\'agent peut être relevé de nouveau', async () => {
    const [a2] = await others('a2');
    await open();
    const { surveyQuiet, lastView } = await import('app/controllers');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    fake.onFacts = async () => { fake.onFacts = null; throw new Error('git en panne'); };
    expect(await surveyQuiet(a2)).toBeNull();
    expect(lastView('a2')).toBeNull();
    error.mockRestore();
    expect(await surveyQuiet(a2)).toMatchObject({ agentId: 'a2' });
  });

  it('l\'affiché : null, aucun relevé', async () => {
    const [a1] = [(await import('app/settings')).loadConfig().agents![0]];
    await open();
    await settle();
    const { surveyQuiet } = await import('app/controllers');
    const before = forks();
    expect(await surveyQuiet(a1)).toBeNull();
    expect(forks()).toBe(before);
  });

  it('la minuterie : un autre agent à PR ouverte relevé (au plus toutes les 60 s), un sans PR non', async () => {
    const [a2, a3] = await others('a2', 'a3');
    const { listed } = await open();
    const { surveyQuiet, lastView } = await import('app/controllers');
    await surveyQuiet(a3); await settle();   // gh : aucune PR pour a3
    fake.found = OPEN;
    await surveyQuiet(a2); await settle();   // gh : une PR ouverte pour a2, connue du relevé suivant
    const [v2, v3] = [lastView('a2'), lastView('a3')];
    expect(v2).not.toBeNull();
    // moins de 60 s depuis son relevé : la minuterie n'y touche pas
    vi.advanceTimersByTime(4000); await settle();
    expect(lastView('a2')).toBe(v2);
    // passé 60 s : a2 relevé, pas a3
    skew = 61_000;
    const lists = listed();
    vi.advanceTimersByTime(4000);
    await vi.waitFor(() => expect(lastView('a2')).not.toBe(v2));
    await settle();
    expect(listed()).toBeGreaterThan(lists);   // la liste des agents repart : sa CI se voit sans attendre un autre événement
    expect(lastView('a3')).toBe(v3);
    expect(lastView('a1')).toMatchObject({ agentId: 'a1' });
  });
});

// 0.16.0-moteur-panneau-cache : panneau caché (écran verrouillé), la minuterie des 4 s relève chaque agent au moteur en route, affiché
// ou non (surveyEngines → surveyAgent : gh redemandé), au plus une fois par minute chacun ; panneau visible, rien de plus.
describe('0.16.0 : surveyEngines, la relève lente du moteur panneau caché', () => {
  const OPEN = { number: 12, title: '', url: '', state: 'OPEN', base: 'main', head: 'feat/0.8.0-essai' };
  const realNow = Date.now.bind(Date);
  let skew = 0;      // le temps avancé (Date.now seul : les minuteries et quiet() restent vraies)
  beforeEach(() => { skew = 0; vi.spyOn(Date, 'now').mockImplementation(() => realNow() + skew); fake.onFacts = null; });
  // Le mode Vibe vit dans runs, que le décor ne recharge pas entre deux cas (le mock de runs) : oublié ici, sinon il fuit au cas suivant.
  afterEach(async () => { const { closeRuns } = await import('app/controllers'); for (const id of ['a1', 'a2']) closeRuns({ id }); });

  async function others(...ids: string[]) {
    const { loadConfig, saveConfig } = await import('app/settings');
    saveConfig({ agents: [...loadConfig().agents!, ...ids.map((id) => {
      const d = path.join(fake.userData, id); fs.mkdirSync(d);
      return { id, dir: d, name: id, model: '', effort: '', mode: 'default', sessionId: null };
    })] });
    return ids.map((id) => loadConfig().agents!.find((a) => a.id === id)!);
  }
  // Un tour de la minuterie (4 s), puis l'appli se tait.
  const tick = async () => { vi.advanceTimersByTime(4000); await settle(); };
  const hide = async () => { (await import('app/state')).state.panel!.hide(); };
  const on = async (...ids: string[]) => { const { vibeStart } = await import('app/controllers'); for (const id of ids) vibeStart({ id }); };

  it('panneau caché, moteur en route : un relevé par minute, pas par 4 s ; gh redemandé', async () => {
    await open();
    await on('a1');
    await hide();
    const [surveys, asked] = [fake.factsCalls, fake.asked.length];
    await tick();
    expect([fake.factsCalls - surveys, fake.asked.length - asked]).toEqual([1, 1]);   // le premier tour : un relevé, gh redemandé
    for (let i = 0; i < 14; i++) await tick();   // 56 s de plus : rien
    expect(fake.factsCalls - surveys).toBe(1);
    skew = 61_000;
    await tick();
    expect([fake.factsCalls - surveys, fake.asked.length - asked]).toEqual([2, 2]);
    await tick();   // la minute repart de ce relevé
    expect(fake.factsCalls - surveys).toBe(2);
  });

  it('panneau caché, moteur pas en route (jamais lancé, ou arrêté) : aucun relevé de la minuterie', async () => {
    await open();
    await hide();
    const surveys = fake.factsCalls;
    await tick();
    skew = 61_000;
    await tick();
    expect(fake.factsCalls).toBe(surveys);
    const { vibeStart, vibeStop } = await import('app/controllers');
    vibeStart({ id: 'a1' });
    vibeStop({ id: 'a1' });
    await settle();
    const stopped = fake.factsCalls;   // le relevé du repos (rest) compte : il n'est pas de la minuterie
    skew = 122_000;
    await tick();
    expect(fake.factsCalls).toBe(stopped);
  });

  it('panneau visible : la relève de 4 s seule, rien de plus (un autre agent au moteur en route n’est pas relevé)', async () => {
    await others('a2');
    await open();
    await on('a1', 'a2');
    const { lastView } = await import('app/controllers');
    const surveys = fake.factsCalls;
    skew = 61_000;
    await tick();
    expect(fake.factsCalls - surveys).toBe(1);   // l'affiché, par refreshVibe
    expect(lastView('a2')).toBeNull();
  });

  it('un agent non affiché au moteur en route : relevé aussi, par minute ; chacun la sienne', async () => {
    await others('a2');
    await open();
    await on('a2');
    await hide();
    const { lastView } = await import('app/controllers');
    expect(lastView('a2')).toBeNull();
    await tick();
    const first = lastView('a2');
    expect(first).toMatchObject({ agentId: 'a2' });
    await tick();
    expect(lastView('a2')).toBe(first);
    skew = 61_000;
    await tick();
    expect(lastView('a2')).not.toBe(first);
  });

  it('un agent oublié ou dont le moteur s’arrête : plus relevé ; relancé, relevé aussitôt', async () => {
    await others('a2');
    await open();
    await on('a2');
    await hide();
    const { lastView, vibeStart, vibeStop, closeRuns } = await import('app/controllers');
    await tick();
    const first = lastView('a2');
    vibeStop({ id: 'a2' });
    skew = 61_000;
    await tick();
    expect(lastView('a2')).toBe(first);
    vibeStart({ id: 'a2' });
    await tick();   // la minute de l'ancien passage est oubliée
    expect(lastView('a2')).not.toBe(first);
    const second = lastView('a2');
    closeRuns({ id: 'a2' });
    skew = 122_000;
    await tick();
    expect(lastView('a2')).toBe(second);
  });

  it('la CI passée au vert sur gh, panneau caché : le geste suivant joué au relevé lent', async () => {
    fake.real = true;
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify([
      { id: 'vibe', flow: 'create', step: null, kind: 'send', needs: 'none', label: 'Reprendre', text: 'on reprend' },
    ]));
    const { saveVibeStore, vibeStore } = await import('app/settings');
    const { blobSha, noteDesign } = await import('core/vibecoder');
    const store = vibeStore();
    store.marks.a1 = { note: { hash: blobSha(noteDesign(NOTE)), verdict: 'ok' } };   // la note validée : aucune pause ne tient le moteur
    saveVibeStore(store);
    fake.found = { ...OPEN, ci: { state: 'pending', failed: [] }, headOid: 'a'.repeat(40) };
    await open();
    await on('a1');
    await hide();
    await tick();   // le premier relevé lent : la CI en cours, gh redemandé, rien à jouer
    await settle();
    fake.found = { ...OPEN, ci: { state: 'ok', failed: [] }, headOid: 'a'.repeat(40) };
    const sent = fake.messages.length;
    await tick();   // pas encore une minute : rien ne le voit
    expect(fake.messages).toHaveLength(sent);
    skew = 61_000;
    await tick();   // le relevé lent : gh redemandé, la CI au vert, le moteur réveille le modèle (réponse finale)
    await vi.waitFor(() => expect(fake.messages.length).toBeGreaterThan(sent));
    expect(String(fake.messages.at(-1))).toMatch(/au vert|green/);
  });
});

// 0.16.0-a-faire : la liste du projet au relevé, le titre d'un élément retenu avec la demande, Créer qui écrit
// `Branche : …` sous lui, la fusion qui le retire (le fichier : controllers/todo, ses propres variants).
describe('0.16.0 : À faire, du clic à Créer et à la fusion', () => {
  const ACTIONS = [
    { id: 'remove-worktree', flow: 'both', step: 'pr', kind: 'send', needs: 'none', label: 'Retirer', text: 'retirer' },
    { id: 'base', flow: 'create', step: 'pr', kind: 'send', needs: 'none', label: 'Base', text: 'base' },
    { id: 'note', flow: 'create', step: 'note', kind: 'send', needs: 'text', label: 'Rédiger la note', text: '/vibecoder:note {{lang}} {{out}} {{text}}' },
    { id: 'new-request', flow: 'both', step: null, kind: 'send', needs: 'text', reads: true, label: 'Nouvelle demande', text: '/vibecoder:nouvelle-demande {{lang}} {{out}} {{text}}' },
    { id: 'new-here', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Changer de branche', text: 'ici' },
    { id: 'new-worktree', flow: 'both', step: null, kind: 'send', needs: 'none', label: 'Dans un nouveau worktree', text: 'worktree' },
  ];
  // Rang 0 : à lancer ; rang 1 : déjà lancé (Branche : …).
  const LIST = '## Un\nContexte un.\nSource : demande\n\n## Deux\nContexte deux.\nSource : défaut\nBranche : feat/deux\n';
  const MARKED = '## Un\nContexte un.\nSource : demande\nBranche : feat/0.13.0-bouton\n\n## Deux\nContexte deux.\nSource : défaut\nBranche : feat/deux\n';
  const gitWith = (status: string | null) => {
    fake.git = (args) => (args[0] === 'status' ? status : args[0] === 'rev-parse' ? 'main\n' : null);
  };
  const until = async (ok: () => boolean | Promise<boolean>) => { for (let i = 0; i < 60 && !await ok(); i++) await settle(); };
  const doneDirect = async (id: string) =>
    ((await import('app/controllers')).lastView('a1') as unknown as JourneyInput | null)?.direct?.[id]?.running === false;
  const listFile = async () => (await import('app/controllers/todo')).todoFile(dir);
  const put = async (text: string) => write(await listFile(), text);
  const read = async () => fs.readFileSync(await listFile(), 'utf8');
  // Une demande (new-request ou note) partie, sa fiche relevée : request au relevé.
  async function request(args: Record<string, unknown> = {}, id = 'new-request') {
    const { refreshVibe, runVibeAction } = await import('app/controllers');
    const sent = fake.messages.length;
    expect(await runVibeAction(id, { text: 'ajouter un bouton', ...args })).toEqual({ ok: true });
    await until(() => fake.messages.length > sent);
    write(path.join(out, 'new-request.json'), JSON.stringify({ branch: 'feat/0.13.0-bouton' }));
    await refreshVibe({ now: true });
  }
  async function create(id: 'new-here' | 'new-worktree') {
    const { runVibeAction, viewAgent } = await import('app/controllers');
    await runVibeAction(id, { direct: true });
    await until(async () => (id === 'new-here' ? await doneDirect(id) : viewAgent()?.id === 'c1' || await doneDirect(id)));
    await settle();
  }
  beforeEach(() => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify(ACTIONS));
    fake.facts = { ...fake.facts as object, branch: 'main' };   // sur la base : la nouvelle demande est permise
    gitWith('');
  });

  it('le relevé porte la liste du projet, et onBase : null hors de la base, l’agent sur elle', async () => {
    await put(LIST);
    fake.facts = { ...fake.facts as object, branch: 'feat/0.8.0-essai' };
    const { view: shownView } = await open();
    const view = () => shownView() as unknown as VibeView;
    expect(view()).toMatchObject({ todo: { onBase: null, items: [{ title: 'Un', branch: null }, { title: 'Deux', branch: 'feat/deux' }] } });
    fake.facts = { ...fake.facts as object, branch: 'main' };
    const { refreshVibe } = await import('app/controllers');
    await refreshVibe({ now: true });
    expect(view()!.todo).toMatchObject({ onBase: 'a1' });
  });

  it('new-request avec todo puis new-here : Branche sous cet élément', async () => {
    await put(LIST);
    await open();
    await request({ todo: 0 });
    await create('new-here');
    expect(await read()).toBe(MARKED);
  });

  it('new-request avec todo puis new-worktree : Branche sous cet élément, écrite une fois l’enfant ouvert', async () => {
    await put(LIST);
    await open();
    await request({ todo: 0 });
    fake.noChild = true;   // la question de confiance refusée : rien d'écrit
    try {
      await create('new-worktree');
      expect(await read()).toBe(LIST);
    } finally { fake.noChild = false; }
    await create('new-worktree');
    expect(await read()).toBe(MARKED);
  });

  it('Rédiger la note sur la base avec todo : comme new-request', async () => {
    await put(LIST);
    await open();
    await request({ todo: 0 }, 'note');
    expect(fake.messages[0]).toBe(`/vibecoder:nouvelle-demande fr ${out} ajouter un bouton`);
    await create('new-here');
    expect(await read()).toBe(MARKED);
  });

  it('Rédiger la note hors de la base avec todo : la note part, todo retiré (pas d’invalid-args)', async () => {
    await put(LIST);
    fake.facts = { ...fake.facts as object, branch: 'feat/0.8.0-essai' };
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('note', { text: 'ajouter un bouton', todo: 0 })).toEqual({ ok: true });
    await until(() => fake.messages.length > 0);
    expect(fake.messages[0]).toBe(`/vibecoder:note fr ${out} ajouter un bouton`);
  });

  it('le texte envoyé à l’agent : sans le rang ; todo pas dit ignoré', async () => {
    await put(LIST);
    await open();
    const { startAction, lastView, viewAgent } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const def = vibeActions('fr').find((a) => a.id === 'new-request')!;
    expect(startAction(viewAgent()!, def, { text: 'ajouter un bouton', todo: 0 }, lastView('a1')!, loadConfig())).toEqual({ ok: true });
    await until(() => fake.messages.length > 0);
    expect(fake.messages).toEqual([`/vibecoder:nouvelle-demande fr ${out} ajouter un bouton`]);
  });

  it('new-request sans todo, puis Créer : fichier inchangé', async () => {
    await put(LIST);
    await open();
    await request();
    await create('new-here');
    expect(await read()).toBe(LIST);
  });

  it('deux demandes de suite : le titre de la dernière seul ; sans todo la seconde, plus rien', async () => {
    await put('## Un\nA.\nSource : demande\n\n## Trois\nC.\nSource : défaut\n');
    await open();
    await request({ todo: 0 });
    await request({ todo: 1 });
    await create('new-here');
    expect(await read()).toBe('## Un\nA.\nSource : demande\n\n## Trois\nC.\nSource : défaut\nBranche : feat/0.13.0-bouton\n');
  });

  it('todo d’un élément lancé, ou d’un rang inconnu : la demande part, Créer n’écrit rien', async () => {
    for (const todo of [1, 7]) {
      await relaunch();
      fake.messages = [];
      await put(LIST);
      await open();
      await request({ todo });
      await create('new-here');
      expect(await read()).toBe(LIST);
    }
  });

  it('le dossier modifié, Créer refusé : fichier inchangé ; l’appli relancée entre la demande et Créer : rien d’écrit', async () => {
    await put(LIST);
    await open();
    await request({ todo: 0 });
    gitWith(' M a.txt\n');
    await create('new-here');
    expect(await read()).toBe(LIST);
    await relaunch();   // l'appli relancée : la demande retenue en mémoire est perdue
    gitWith('');
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('new-here', { direct: true })).toMatchObject({ ok: false });
    expect(await read()).toBe(LIST);
  });

  it.each([['new-request', { text: 'ajouter un bouton' }, 'messages'], ['new-worktree', { branch: 'feat/un' }, 'calls']] as const)(
    '%s, todo négatif ou pas un entier : refusé (invalid-args), rien envoyé ni créé', async (command, args, effect) => {
      await put(LIST);
      await open();
      const { viewAgent } = await import('app/controllers');
      const { runCommand } = await import('app/controllers/commands');
      for (const todo of [-1, 1.5, 'x']) {
        expect(await runCommand(viewAgent()!, { command, args: { ...args, todo }, door: 'screen' }))
          .toMatchObject({ ok: false, error: { code: 'invalid-args' } });
      }
      await settle();
      expect(fake[effect]).toEqual([]);
    });

  // 0.16.0-a-faire-worktree-dependances : Nouveau worktree d'un élément (aucun agent du projet sur la base, la carte Créer
  // tenue par la page) : le rang revu, le nom saisi, rien envoyé à l'enfant, rien changé à la racine.
  describe('Nouveau worktree d’un élément (new-worktree avec todo)', () => {
    // rang 0 : à lancer ; 1 : lancé ; 2 : attend le rang 3 ; 3 : à lancer
    const LIST4 = '## Un\nContexte un.\nSource : demande\n\n## Deux\nContexte deux.\nSource : défaut\nBranche : feat/deux\n\n'
      + '## Trois\nContexte trois.\nDépend de : Quatre\n\n## Quatre\nContexte quatre.\n';
    const WITH_UN = LIST4.replace('Source : demande\n', 'Source : demande\nBranche : feat/un\n');
    const onBranch = () => { fake.facts = { ...fake.facts as object, branch: 'feat/0.8.0-essai' }; };   // la racine sur une branche en cours
    async function launch(args: Record<string, unknown>) {
      const { runVibeAction, viewAgent } = await import('app/controllers');
      const r = await runVibeAction('new-worktree', { direct: true, ...args });
      if (r.ok) await until(async () => viewAgent()?.id === 'c1' || await doneDirect('new-worktree'));
      await settle();
      return r;
    }

    it('la racine sur une branche : worktree depuis origin/<base>, l’enfant ouvert, Branche sous l’élément, rien envoyé', async () => {

      await put(LIST4);
      await open();
      expect(await launch({ branch: 'feat/un', todo: 0 })).toEqual({ ok: true });
      expect(fake.calls).toEqual([
        ['fetch', 'main'],
        ['createWorktree', 'a1', { branch: 'feat/un', base: 'main', start: 'origin/main' }],
        ['openChild', 'a1', '/wt', { name: 'feat/un', create: true }],
      ]);
      expect(await read()).toBe(WITH_UN);
      expect(fake.messages).toEqual([]);   // aucun texte, ni à la racine ni à l'enfant
    });

    it('une demande retenue par la racine : toujours retenue, pas envoyée', async () => {
      await put(LIST4);
      await open();
      await request();
      const sent = fake.messages.length;
      expect(await launch({ branch: 'feat/un', todo: 0 })).toEqual({ ok: true });
      const { lastView, refreshVibe } = await import('app/controllers');
      await refreshVibe({ now: true });
      expect((lastView('a1') as unknown as JourneyInput).request).toBe('feat/0.13.0-bouton');
      expect(fake.messages).toHaveLength(sent);   // seule la demande d'avant est partie
      expect(await read()).toBe(WITH_UN);
      // et Créer la prend encore, sans élément : la ligne Branche n'est pas écrite deux fois
      await create('new-here');
      expect(await read()).toBe(WITH_UN);
    });

    it('un élément lancé, qui attend ou d’un rang inconnu : refusé, rien de créé, fichier inchangé', async () => {
      onBranch();
      await put(LIST4);
      await open();
      for (const todo of [1, 2, 7]) expect(await launch({ branch: 'feat/y', todo })).toMatchObject({ ok: false });
      await until(() => false);   // laisse partir ce qui partirait
      expect(fake.calls).toEqual([]);
      expect(await read()).toBe(LIST4);
    });

    it('sans nom saisi : refusé, même avec une demande retenue', async () => {
      await put(LIST4);
      await open();
      await request();
      const sent = fake.calls.length;
      expect(await launch({ todo: 0 })).toMatchObject({ ok: false });
      expect(fake.calls).toHaveLength(sent);
      expect(await read()).toBe(LIST4);
    });

    it('un nom déjà branche locale : refusé, fichier inchangé', async () => {
      onBranch();
      await put(LIST4);
      await open();
      expect(await launch({ branch: 'feat/x', todo: 0 })).toMatchObject({ ok: false });   // feat/x : déjà une branche du relevé
      expect(await read()).toBe(LIST4);
    });

    it('new-request avec todo d’un élément qui attend : la demande part, Créer n’écrit rien', async () => {
      await put(LIST4);
      await open();
      await request({ todo: 2 });
      expect(fake.messages).toHaveLength(1);
      await create('new-here');
      expect(await read()).toBe(LIST4);
    });

    it('un worktree enfant : refusé (worktree), rien de créé', async () => {
      onBranch();
      await put(LIST4);
      await open();
      const { runDirect, lastView, viewAgent } = await import('app/controllers');
      const { loadConfig, vibeActions } = await import('app/settings');
      const child = { ...viewAgent()!, id: 'c9', parent: { id: 'a1' } };
      const def = vibeActions('fr').find((a) => a.id === 'new-worktree')!;
      expect(runDirect(child, def, { direct: true, branch: 'feat/un', todo: 0 }, lastView('a1')!, loadConfig())).toMatchObject({ ok: false });
      await settle();
      expect(fake.calls).toEqual([]);
      expect(await read()).toBe(LIST4);
    });
  });

  // 0.16.0-a-faire-groupes-etat : lancer un groupe ou une sous-tâche. La cible revue sur le dernier relevé (todoTarget),
  // retenue avec la demande ; Créer marque chacun de ses titres ; rien n'est envoyé à l'enfant ; aucun gh de plus.
  describe('Groupes : lancer un groupe ou une sous-tâche', () => {
    // rang 0 : le groupe ; 1 : A (libre) ; 2 : B (attend A) ; 3 : C (libre) ; 4 : une tâche simple
    const GROUP = '## Groupe\nContexte du groupe.\n\n### A\nContexte A.\n\n### B\nContexte B.\nDépend de : A\n\n### C\nContexte C.\n\n## Seul\nContexte seul.\n';
    const BR = 'Branche : feat/0.13.0-bouton';
    const view = (shown: () => unknown) => shown() as unknown as VibeView;
    const onBranch = () => { fake.facts = { ...fake.facts as object, branch: 'feat/0.8.0-essai' }; };
    async function launch(args: Record<string, unknown>) {
      const { runVibeAction, viewAgent } = await import('app/controllers');
      const r = await runVibeAction('new-worktree', { direct: true, ...args });
      if (r.ok) await until(async () => viewAgent()?.id === 'c1' || await doneDirect('new-worktree'));
      await settle();
      return r;
    }

    it('new-request avec le rang d’un groupe, puis Créer : Branche sous chaque sous-tâche libre, pas sous celle qui attend ni sous le titre', async () => {
      await put(GROUP);
      await open();
      await request({ todo: 0 });
      await create('new-here');
      expect(await read()).toBe(GROUP.replace('Contexte A.\n', `Contexte A.\n${BR}\n`).replace('Contexte C.\n', `Contexte C.\n${BR}\n`));
    });

    it('new-worktree avec le rang d’un groupe : même chose, rien envoyé', async () => {
      onBranch();
      await put(GROUP);
      await open();
      expect(await launch({ branch: 'feat/0.13.0-bouton', todo: 0 })).toEqual({ ok: true });
      expect(await read()).toBe(GROUP.replace('Contexte A.\n', `Contexte A.\n${BR}\n`).replace('Contexte C.\n', `Contexte C.\n${BR}\n`));
      expect(fake.messages).toEqual([]);
    });

    it('une sous-tâche seule : sa ligne seulement, le groupe lançable', async () => {
      const { todoTarget } = await import('core/vibecoder');
      await put(GROUP);
      const { view: shown } = await open();
      await request({ todo: 3 });
      await create('new-here');
      expect(await read()).toBe(GROUP.replace('Contexte C.\n', `Contexte C.\n${BR}\n`));
      const { refreshVibe } = await import('app/controllers');
      await refreshVibe({ now: true });
      expect(todoTarget(view(shown).todo!.items, 0)).toEqual({ group: 'Groupe', titles: ['A'] });
    });

    it('un groupe sans sous-tâche libre : new-worktree refusé, fichier inchangé ; new-request part sans lien', async () => {
      const NONE = '## Groupe\nContexte.\n\n### A\nContexte A.\nBranche : feat/a\n\n### B\nContexte B.\nDépend de : A\n';
      onBranch();
      await put(NONE);
      await open();
      expect(await launch({ branch: 'feat/y', todo: 0 })).toMatchObject({ ok: false });
      expect(fake.calls).toEqual([]);
      expect(await read()).toBe(NONE);
      fake.facts = { ...fake.facts as object, branch: 'main' };
      const { refreshVibe } = await import('app/controllers');
      await refreshVibe({ now: true });
      await request({ todo: 0 });
      expect(fake.messages).toHaveLength(1);
      await create('new-here');
      expect(await read()).toBe(NONE);
    });

    it('aucun appel à gh de plus au relevé : pas un par élément lancé', async () => {
      const LAUNCHED = '## Groupe\nContexte.\n\n### A\nContexte A.\nBranche : feat/a\n\n### B\nContexte B.\nBranche : feat/b\n';
      await put(LAUNCHED);
      const { view: shown } = await open();
      const { refreshVibe } = await import('app/controllers');
      await refreshVibe({ now: true });
      expect(view(shown).todo!.items.map((i) => i.state)).toEqual([undefined, 'launched', 'launched']);
      expect(fake.asked.filter((b) => b === 'feat/a' || b === 'feat/b')).toEqual([]);
    });
  });

  // La fusion : base ne réussit que sur une PR fusionnée (toBase) ; remove-worktree d'un enfant dont la PR du relevé l'est.
  const DELIVERED = '## Un\nContexte un.\nSource : demande\nBranche : feat/0.8.0-essai\n\n## Deux\nContexte deux.\nSource : défaut\n';
  const KEPT = '## Deux\nContexte deux.\nSource : défaut\n';
  const delivered = () => { fake.facts = { ...fake.facts as object, branch: 'feat/0.8.0-essai' }; };   // sur la branche livrée

  it('base réussi après la fusion : l’élément de la branche retirée', async () => {
    delivered();
    await put(DELIVERED);
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('base', { direct: true })).toEqual({ ok: true });
    await until(() => doneDirect('base'));
    expect(fake.calls).toEqual([['toBase', 'feat/0.8.0-essai', 'main']]);
    expect(await read()).toBe(KEPT);
  });

  it('base refusé (dossier modifié) : l’élément reste', async () => {
    delivered();
    await put(DELIVERED);
    gitWith(' M a.txt\n');
    await open();
    const { runVibeAction } = await import('app/controllers');
    await runVibeAction('base', { direct: true });
    await until(() => doneDirect('base'));
    expect(fake.calls).toEqual([]);
    expect(await read()).toBe(DELIVERED);
  });

  it('remove-worktree de la PR fusionnée : l’élément retiré ; PR ouverte : il reste', async () => {
    delivered();
    await put(DELIVERED);
    await open();
    const { runDirect, lastView, viewAgent } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const child = { ...viewAgent()!, id: 'c9', parent: { id: 'a1' } };
    const def = vibeActions('fr').find((a) => a.id === 'remove-worktree')!;
    const remove = async (state: string) => {
      fake.calls = [];
      const view = { ...lastView('a1')!, pr: { number: 12, state } } as never;
      expect(runDirect(child, def, { direct: true }, view, loadConfig())).toEqual({ ok: true });
      await until(() => fake.calls.length > 0);
      await settle();
    };
    await remove('OPEN');
    expect(await read()).toBe(DELIVERED);
    await remove('MERGED');
    expect(await read()).toBe(KEPT);
  });

  it('openVibeItem(todo) : le fichier ouvert dans l’éditeur, créé vide s’il manque', async () => {
    await open();
    const { openVibeItem } = await import('app/controllers');
    await openVibeItem('todo');
    expect(fake.edited).toEqual([[await listFile(), undefined]]);
    expect(await read()).toBe('');
  });

  it('openVibeItem(todo), projet sur le fichier avec une origine GitHub : l’éditeur, pas le navigateur', async () => {
    write(path.join(dir, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:o/d.git\n');
    await open();
    const { openVibeItem } = await import('app/controllers');
    await openVibeItem('todo');
    expect(fake.edited).toEqual([[await listFile(), undefined]]);
    expect(fake.opened).toEqual([]);
  });

  // 0.16.0-a-faire-issues-github : la liste du projet est les issues ouvertes ; Créer note « #n → branche » dans
  // a-faire-issues.md, a-faire.md n'est jamais touché, gh n'est jamais appelé pour lancer.
  describe('Issues GitHub (projet "todo": "github")', () => {
    // rang 0 : #42 ; 1 : le groupe #57 ; 2 : #61 ; 3 : #62 (ses sous-issues) ; 4 : #70, qui attend #42
    const ISSUES = [
      { number: 42, title: 'Une', body: 'Texte une.' },
      { number: 57, title: 'Groupe', body: 'Texte du groupe.\n- [ ] #61\n- [ ] #62' },
      { number: 61, title: 'Sous un', body: 'Texte.' },
      { number: 62, title: 'Sous deux', body: 'Texte.' },
      { number: 70, title: 'Attend', body: 'Texte.\nDépend de : #42' },
    ];
    const FILE = DELIVERED;   // l'élément de la branche quittée, qu'une liste sur le fichier retirerait
    const items = async () => (await import('app/controllers')).lastView('a1')?.todo?.items ?? [];
    const launchedFile = async () => path.join((await import('app/controllers')).projectArtifactsPath(dir), 'a-faire-issues.md');
    const launched = async () => { const f = await launchedFile(); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
    const noTodoFile = async () => expect(fs.existsSync(await listFile())).toBe(false);
    const github = () => write(path.join(dir, '.vibecoder', 'project.json'), JSON.stringify({ todo: 'github' }));
    const onBranch = () => { fake.facts = { ...fake.facts as object, branch: 'feat/0.8.0-essai' }; };
    // Le panneau ouvert, la liste des issues arrivée dans le relevé (lue en fond : on relève jusqu'à la voir).
    async function openIssues() {
      github();
      fake.issues = ISSUES;
      await open();
      const { refreshVibe } = await import('app/controllers');
      await until(async () => { await refreshVibe({ now: true }); return (await items()).length > 0; });
    }
    async function launch(args: Record<string, unknown>) {
      const { runVibeAction, viewAgent } = await import('app/controllers');
      const r = await runVibeAction('new-worktree', { direct: true, ...args });
      if (r.ok) await until(async () => viewAgent()?.id === 'c1' || await doneDirect('new-worktree'));
      await settle();
      return r;
    }

    it('le relevé porte les issues (source github)', async () => {
      await openIssues();
      expect((await items()).map((i) => i.issue)).toEqual([42, 57, 61, 62, 70]);
      expect((await import('app/controllers')).lastView('a1')?.todo?.source).toBe('github');
    });

    it('new-request avec le rang d’une issue, puis Créer : « #n → branche » écrit, a-faire.md inchangé, aucun appel à gh', async () => {
      await openIssues();
      await request({ todo: 0 });
      await create('new-here');
      expect(await launched()).toBe('#42 → feat/0.13.0-bouton\n');
      await noTodoFile();
      expect(fake.asked).toEqual([]);
    });

    it('new-request d’une issue sans Créer (dossier modifié) : rien d’écrit', async () => {
      await openIssues();
      await request({ todo: 0 });
      gitWith(' M a.txt\n');
      await create('new-here');
      expect(await launched()).toBe('');
    });

    it('new-request sans todo, puis Créer : rien d’écrit', async () => {
      await openIssues();
      await request();
      await create('new-here');
      expect(await launched()).toBe('');
    });

    it('new-worktree avec le rang d’un groupe : une ligne par sous-issue libre, pas le numéro du groupe, rien envoyé', async () => {
      onBranch();
      await openIssues();
      expect(await launch({ branch: 'feat/groupe', todo: 1 })).toEqual({ ok: true });
      expect(await launched()).toBe('#61 → feat/groupe\n#62 → feat/groupe\n');
      expect(fake.messages).toEqual([]);
      await noTodoFile();
    });

    it('new-worktree d’une issue seule : sa ligne, après l’enfant ouvert seulement', async () => {
      onBranch();
      await openIssues();
      fake.noChild = true;
      try {
        expect(await launch({ branch: 'feat/une', todo: 0 })).toEqual({ ok: true });
        expect(await launched()).toBe('');
      } finally { fake.noChild = false; }
      expect(await launch({ branch: 'feat/une', todo: 0 })).toEqual({ ok: true });
      expect(await launched()).toBe('#42 → feat/une\n');
    });

    it('une issue lancée ou en attente : new-worktree refusé, rien d’écrit', async () => {
      onBranch();
      await openIssues();
      expect(await launch({ branch: 'feat/une', todo: 0 })).toEqual({ ok: true });
      const { refreshVibe } = await import('app/controllers');
      await refreshVibe({ now: true });
      fake.calls = [];
      expect(await launch({ branch: 'feat/autre', todo: 0 })).toMatchObject({ ok: false });   // #42, lancée
      expect(await launch({ branch: 'feat/autre', todo: 4 })).toMatchObject({ ok: false });   // #70, attend #42 : encore ouverte
      expect(fake.calls).toEqual([]);
      expect(await launched()).toBe('#42 → feat/une\n');
    });

    it('base réussi après la fusion, projet sur GitHub : a-faire.md inchangé', async () => {
      await openIssues();
      await put(FILE);
      onBranch();
      const { refreshVibe, runVibeAction } = await import('app/controllers');
      await refreshVibe({ now: true });
      expect(await runVibeAction('base', { direct: true })).toEqual({ ok: true });
      await until(() => doneDirect('base'));
      expect(fake.calls).toEqual([['toBase', 'feat/0.8.0-essai', 'main']]);
      expect(await read()).toBe(FILE);
    });

    it('remove-worktree de la PR fusionnée, projet sur GitHub : a-faire.md inchangé', async () => {
      await openIssues();
      await put(FILE);
      onBranch();
      const { refreshVibe, runDirect, lastView, viewAgent } = await import('app/controllers');
      await refreshVibe({ now: true });
      const { loadConfig, vibeActions } = await import('app/settings');
      const child = { ...viewAgent()!, id: 'c9', parent: { id: 'a1' } };
      const def = vibeActions('fr').find((a) => a.id === 'remove-worktree')!;
      const view = { ...lastView('a1')!, pr: { number: 12, state: 'MERGED' } } as never;
      expect(runDirect(child, def, { direct: true }, view, loadConfig())).toEqual({ ok: true });
      await until(() => fake.calls.length > 0);
      await settle();
      expect(fake.calls).toContainEqual(['removeWorktreeChild', 'c9']);
      expect(await read()).toBe(FILE);
    });

    it('openVibeItem(todo) : la page des issues du dépôt dans le navigateur, rien dans l’éditeur', async () => {
      write(path.join(dir, '.git', 'config'), '[remote "origin"]\n\turl = git@github.com:o/d.git\n');
      await openIssues();
      const { openVibeItem } = await import('app/controllers');
      await openVibeItem('todo');
      expect(fake.opened).toEqual(['https://github.com/o/d/issues']);
      expect(fake.edited).toEqual([]);
      await noTodoFile();
    });

    it('openVibeItem(todo) sans origine GitHub : rien', async () => {
      await openIssues();
      const { openVibeItem } = await import('app/controllers');
      await openVibeItem('todo');
      expect(fake.opened).toEqual([]);
      expect(fake.edited).toEqual([]);
      await noTodoFile();
    });
  });
});

describe('0.16.0 : pr, la PR ouverte sans modèle', () => {
  const PR_NOTE = '# 0.8.0 — essai\n\nIssues : #7\n\n## Ce que ça fait\n\n- un essai\n\n## Forme\n\n```\nsrc/x.ts\n```\n\n## Ce que ça ne doit pas faire\n\n- fuir → invariant\n';
  const NOTE_FILE = 'docs/tickets/feat/0.8.0-essai.md';
  // git, réglé par le cas : la branche, les fichiers suivis modifiés, AGENTS.md et CLAUDE.md à HEAD (null : absent).
  const gitFor = ({ branch = 'feat/0.8.0-essai', tracked = '', agents = null, claude = null }: { branch?: string; tracked?: string; agents?: string | null; claude?: string | null } = {}) => {
    fake.git = (args) => args[0] === 'rev-parse' ? `${branch}\n`
      : args[0] === 'status' ? (args.includes('--untracked-files=no') ? tracked : '')
        : args[0] === 'show' ? (args[1] === 'HEAD:AGENTS.md' ? agents : args[1] === 'HEAD:CLAUDE.md' ? claude : null) : null;
    fake.facts = { ...fake.facts as object, branch };
  };
  const fixups = (n: number) => { fake.facts = { ...fake.facts as object, commits: Array.from({ length: n }, (_, i) => ({ hash: `${i}`.padEnd(40, 'a'), subject: `fixup! x${i}`, fixup: true, files: [] })) }; };
  const directOf = async () => ((await import('app/controllers')).lastView('a1') as unknown as JourneyInput | null)?.direct?.pr;
  const until = async (ok: () => boolean | Promise<boolean>) => { for (let i = 0; i < 60 && !await ok(); i++) await settle(); };
  // runDirect sur le dernier relevé ; rend le refus immédiat, ou attend la fin de l'action (direct.pr.last).
  async function pr() {
    await open();
    const { runDirect, lastView, viewAgent } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const def = vibeActions('fr').find((a) => a.id === 'pr')!;
    const sent = runDirect(viewAgent()!, def, { direct: true }, lastView('a1')!, loadConfig());
    if (sent.ok) await until(async () => (await directOf())?.running === false);
    return { sent, last: (await directOf())?.last, opened: fake.calls.filter(([c]) => c === 'openPr') };
  }
  beforeEach(() => {
    write(path.join(fake.userData, 'vibecoder', 'actions.fr.json'), JSON.stringify([
      { id: 'pr', flow: 'create', step: 'pr', kind: 'send', needs: 'none', label: 'Ouvrir la PR', text: 'pr' },
    ]));
    write(path.join(dir, NOTE_FILE), PR_NOTE);
    gitFor();
  });

  it('ouverte : le titre et le corps de la note (Closes, sans lien vers la note) passés à openPr, avec la base et la branche', async () => {
    const { sent, last, opened } = await pr();
    expect(sent).toEqual({ ok: true });
    expect(opened).toEqual([['openPr', {
      title: '0.8.0 : essai',
      body: '## Ce que ça fait\n\n- un essai\n\n## Forme\n\n```\nsrc/x.ts\n```\n\n## Ce que ça ne doit pas faire\n\n- fuir → invariant\n\nCloses #7',
      base: 'main', branch: 'feat/0.8.0-essai',
    }]]);
    expect(last).toMatchObject({ ok: true, line: '#7 https://github.com/o/d/pull/7' });
    expect(JSON.stringify(opened)).not.toContain('docs/tickets');
  });

  // Sur la base, le relevé ne trouve pas de note : refusée à ce premier garde ; prBlocker (core) tient l'autre.
  it('sur la base : refusée, rien poussé', async () => {
    gitFor({ branch: 'main' });
    const { sent, last, opened } = await pr();
    expect(opened).toEqual([]);
    expect(sent.ok && last?.ok).toBeFalsy();
  });

  it('base inconnue : refusée, rien poussé', async () => {
    fake.facts = { ...fake.facts as object, base: '' };
    const { last, opened } = await pr();
    expect(opened).toEqual([]);
    expect(last).toMatchObject({ ok: false, line: expect.stringMatching(/unknown/) });
  });

  it('un fixup : refusée ; AGENTS.md (ou CLAUDE.md) à « Historique simple » à HEAD : ouverte', async () => {
    fixups(1);
    let r = await pr();
    expect(r.opened).toEqual([]);
    expect(r.last).toMatchObject({ ok: false, line: expect.stringMatching(/Fixup/) });
    for (const conv of [{ agents: '- Historique simple : un commit.' }, { claude: 'Simple history.' }]) {
      await relaunch();
      fake.calls = [];
      write(path.join(fake.userData, 'config.json'), JSON.stringify({ agents: [{ id: 'a1', dir, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null }] }));
      gitFor(conv);
      fixups(1);
      r = await pr();
      expect(r.opened).toHaveLength(1);
      expect(r.last).toMatchObject({ ok: true });
    }
  });

  it('AGENTS.md absent à HEAD (git show sans réponse), aucun fixup : ouverte', async () => {
    gitFor({ agents: null, claude: null });
    const { opened } = await pr();
    expect(opened).toHaveLength(1);
  });

  it('un fichier suivi modifié (ou git status sans réponse) : refusée, rien poussé', async () => {
    for (const tracked of [' M src/x.ts\n', null]) {
      await relaunch();
      fake.calls = [];
      write(path.join(fake.userData, 'config.json'), JSON.stringify({ agents: [{ id: 'a1', dir, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null }] }));
      gitFor({ tracked: tracked as string });
      const { opened, last } = await pr();
      expect(opened).toEqual([]);
      expect(last).toMatchObject({ ok: false });
    }
  });

  it('sans note, ou une note sans titre : refusée tout de suite (note), rien « en cours »', async () => {
    for (const text of [null, '## Ce que ça fait\n\n- un essai\n']) {
      await relaunch();
      fake.calls = [];
      write(path.join(fake.userData, 'config.json'), JSON.stringify({ agents: [{ id: 'a1', dir, name: 'essai', model: '', effort: '', mode: 'default', sessionId: null }] }));
      if (text === null) { fs.rmSync(path.join(dir, NOTE_FILE)); fake.facts = { ...fake.facts as object, changed: [] }; } else write(path.join(dir, NOTE_FILE), text);
      const { sent, last, opened } = await pr();
      expect(sent).toMatchObject({ ok: false, reason: 'note' });
      expect(last).toBeUndefined();
      expect(opened).toEqual([]);
    }
  });

  it('par la commande pr (l\'écran, la CLI) : le même chemin, le résultat au relevé', async () => {
    await open();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('pr', { direct: true })).toEqual({ ok: true });
    await until(async () => (await directOf())?.running === false);
    expect(fake.sent).toEqual([['pr', {}]]);
    expect(fake.calls.filter(([c]) => c === 'openPr')).toHaveLength(1);
    expect((await directOf())?.last).toMatchObject({ ok: true });
  });
});
