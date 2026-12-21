// Variants des actions qui courent à part (note 0.9.0) : l'avis de fin à
// l'orchestrateur (gardé tant que la conversation travaille), une course finie
// seulement quand ses tâches de fond le sont (sans limite de temps) et, tombées à 0 hors
// tour, après le délai de grâce ou le tour qu'elles réveillent (note fix/0.9.0-reveil-
// apres-tache-de-fond, F-115 ; horloge simulée), l'arrêt demandé au
// processus de la course, la boîte aux lettres retirée (0.15.0 : <sorties>/actions/ plus lu, actions.json plus écrit ; la
// demande en file part au relevé ou à la fin de la course qui retenait), answers qui reprend la session de la note, le module qu'une
// course retient (note 0.11.0), le signal des courses sur le robot, effacé par l'onglet
// Actions, vu d'office quand il est ouvert (note fix/0.11.0-vibecoder-invariants-existants-et-courses) ;
// le mode Vibe (note 0.12.0) : arrêté, la course finit, rien de nouveau ne part ; une question de
// questions.md le garde ; un relevé forcé avant de le quitter (les ✓) ; ⏹ le met au repos ; en mémoire.
// Deux avis d'un coup : le second attend que le premier soit parti.
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur
// disque, git réel sur un dépôt d'essai, les actions livrées dans resources/) ;
// faux : Electron et le SDK de Claude Code (chaque message reçu ouvre un tour,
// que le cas finit, ou qui finit à interrupt()).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  // Chaque tour : son message, les options de son processus, s'il est fini ; finish(texte) le finit ; emit(m)
  // fait sortir un message du flux de son processus (une tâche de fond…), pendant le tour ou après.
  type Turn = {
    text: string; options: Record<string, unknown>; done: boolean; interrupted: boolean;
    finish: (reply: string) => void; emit: (m: Record<string, unknown>) => void;
  };
  return { Win, userData: '', windows: [] as InstanceType<typeof Win>[], turns: [] as Turn[], session: 0 };
});

vi.mock('electron', () => ({
  app: { getPath: () => fake.userData, setBadgeCount: () => true },
  BrowserWindow: class extends fake.Win { constructor() { super(); fake.windows.push(this); } },
  screen: { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
  Notification: class { static isSupported() { return false; } on() {} show() {} },
  shell: {}, dialog: {}, clipboard: {}, nativeImage: {},
}));

// Le flux d'un processus : ce qui est mis dans sa boîte (null : son entrée fermée, il sort).
vi.mock('technicals/claude', () => ({
  launcher: () => ({ executable: 'claude' }),
  loadSdk: async () => ({
    getSessionInfo: async () => null,
    getSessionMessages: async () => [],
    query: ({ prompt, options }: { prompt: AsyncIterable<{ message: { content: unknown } }>; options: Record<string, unknown> }) => {
      const inbox: (Record<string, unknown> | null)[] = [];
      let wake = () => {};
      const push = (m: Record<string, unknown> | null) => { inbox.push(m); wake(); };
      let current: (typeof fake.turns)[number] | null = null;
      void (async () => {
        for await (const m of prompt) {
          current = {
            text: String(m.message.content), options, done: false, interrupted: false, emit: push,
            finish: (r) => push({ type: 'result', subtype: 'success', is_error: false, result: r }),
          };
          fake.turns.push(current);
        }
        push(null);
      })();
      return Object.assign((async function* run() {
        yield { type: 'system', subtype: 'init', session_id: `s${++fake.session}` };
        for (;;) {
          while (!inbox.length) await new Promise<void>((ok) => { wake = ok; });
          const m = inbox.shift()!;
          if (m === null) return;
          if (m.type === 'result') current!.done = true;
          yield m;
        }
      }()), {
        setPermissionMode: async () => {}, setModel: async () => {},
        interrupt: async () => {
          if (!current || current.done) return;
          current.interrupted = true;
          push({ type: 'result', subtype: 'error_during_execution', is_error: true });
        },
        rewindFiles: async () => ({ canRewind: true, filesChanged: [] }),
      });
    },
  }),
}));

vi.mock('technicals/paths', async (original) => ({
  ...await original<typeof import('technicals/paths')>(),
  resourcePath: (name: string) => `${process.cwd()}/resources/${name}`,
}));

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'pipe' });
const write = (file: string, content: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };
// Le vrai setTimeout, pris avant toute horloge simulée : attendre les fichiers même quand elle est posée.
const realSetTimeout = globalThis.setTimeout;
// Attendre que l'appli se taise (quiet : plus de processus enfant ni de relevé en cours), pas un délai fixe (T-38, T-45).
const settle = () => quiet();
const turn = (start: string) => fake.turns.find((t) => t.text.startsWith(start));
// Le tour d'une nouvelle demande (une action de la conversation qui lit {{text}}, sans étape) : son gabarit finit par le texte.
const request = (text: string) => fake.turns.find((t) => t.text.startsWith('/vibecoder:nouvelle-demande') && t.text.endsWith(` ${text}`));
// Les courses de l'agent, comme le relevé les montre (runsOf).
const runsNow = async () => (await import('app/controllers')).runsOf({ id: 'a1' });
let out = '';
const NOTE_TEXT = '# 0.9.0 — essai\n\n## Ce que ça fait\n\n- un essai\n';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  fake.windows = [];
  fake.turns = [];
  fake.session = 0;
  fake.userData = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-runs-v-')));
  const dir = path.join(fake.userData, 'projet');
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'commit', '-q', '--allow-empty', '-m', 'init');
  git(dir, 'checkout', '-q', '-b', 'feat/0.9.0-essai');
  write(path.join(dir, 'docs/tickets/feat/0.9.0-essai.md'), NOTE_TEXT);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'note');
  out = path.join(fake.userData, 'vibecoder-out', 'a1');
  write(path.join(fake.userData, 'config.json'), JSON.stringify({
    agents: [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null,
      vibe: { flow: 'create', autonomy: 'guide', pr: null } }],
  }));
});
// Chaque cas recharge les modules, mais le relevé retardé (THROTTLE_MS) des anciens resterait armé : il lirait la
// config du cas suivant (même fake.userData) et traiterait ses demandes, ses avis perdus dans l'ancienne
// conversation. Il est retiré ici, dans son cas (stopVibeSurvey), au lieu d'attendre 1,1 s qu'il tombe (T-45).
afterEach(async () => {
  closeSocket(); closeSocket = () => {};
  await (await import('app/controllers')).stopVibeSurvey();
  vi.useRealTimers();
});

// Les boutons de l'écran passent par le socket (0.15.0) : ouvert comme au lancement, sur la vraie porte de l'écran.
let closeSocket = () => {};
async function open() {
  const { openConversation } = await import('app/windows');
  const { panelReady, openSocket, commandFromSocket, closeSocket: close } = await import('app/controllers');
  await openSocket(commandFromSocket);
  closeSocket = close;
  openConversation('a1');
  fake.windows.at(-1)!.emit('ready-to-show');
  await panelReady();
  await settle();
  return import('app/controllers');
}

// La note validée par l'utilisateur (son ✓) : sans elle, la pause « note » arrête le moteur à peine lancé (0.16.0, holdsPause).
async function noteValidated() {
  const { saveVibeStore, vibeStore } = await import('app/settings');
  const { blobSha, noteDesign } = await import('core/vibecoder');
  const store = vibeStore();
  store.marks.a1 = { note: { hash: blobSha(noteDesign(NOTE_TEXT)), verdict: 'ok' } };
  saveVibeStore(store);
}

// L'orchestrateur demande par la porte de son robot (le jeton du robot a1 : l'appelant) ; rend la réponse de l'exécuteur.
async function ask(command: string, args: object = {}) {
  const { commandFromSocket } = await import('app/controllers');
  const res = await commandFromSocket({ cmd: command, args, token: '', target: '' }, 'a1');
  await settle();
  return res;
}

describe('la fin d’une course', () => {
  it('l’avis part à la conversation, gardé tant qu’elle travaille ; la course fermée, aucun actions.json écrit', async () => {
    const { runVibeAction, runsOf } = await open();
    runVibeAction('new-request', { text: 'une question' });
    runVibeAction('forme', {});
    await settle();

    turn('/vibecoder:forme')!.finish('Forme posée');
    await settle();
    // la conversation travaille : rien de plus ne lui est envoyé
    expect(fake.turns.filter((t) => t.text.startsWith('VibeCoder'))).toEqual([]);
    expect(runsOf({ id: 'a1' })).toMatchObject([{ id: 'forme', state: 'done', reply: 'Forme posée', reads: false }]);
    expect(fs.existsSync(path.join(out, 'actions.json'))).toBe(false);

    request('une question')!.finish('réponse');
    await settle();
    // libre : l'avis part, dans sa conversation (pas de suivi des fichiers : ce n'est pas une course)
    const notice = turn('VibeCoder');
    expect(notice?.text).toMatch(/^VibeCoder : « .+ » terminée — Forme posée\.$/);
    expect(notice?.options.enableFileCheckpointing).toBeUndefined();
  });

  it('deux fins d’un coup : le second avis attend que le premier soit parti, aucun perdu', async () => {
    const { startRun } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const defs = vibeActions(vibeLang(cfg));
    const agent = agentList(cfg)[0];
    for (const id of ['ponytail', 'ci']) startRun(agent, defs.find((d) => d.id === id)!, { text: `/vibecoder:${id}`, images: [] }, cfg);
    await settle();
    turn('/vibecoder:ponytail')!.finish('a');
    turn('/vibecoder:ci')!.finish('b');
    await settle();
    const notices = () => fake.turns.filter((t) => t.text.startsWith('VibeCoder'));
    expect(notices()).toHaveLength(1);

    notices()[0].finish('vu');
    await settle();
    expect(notices()).toHaveLength(2);
    expect(notices().map((t) => t.text).join('\n')).toMatch(/— a\.[\s\S]*— b\.|— b\.[\s\S]*— a\./);
  });

  it('sa course : un processus à part, suivi des fichiers, modèle et effort de son skill, sinon de l’agent', async () => {
    const { runVibeAction } = await open();
    runVibeAction('forme', {});
    await settle();
    expect(turn('/vibecoder:forme')!.options).toMatchObject({ enableFileCheckpointing: true, model: 'opus', effort: 'high' });
  });

  it('elle retient le module qu’elle génère (note 0.11.0), null par défaut', async () => {
    const { startRun, lockingRuns } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const defs = vibeActions(vibeLang(cfg));
    const agent = agentList(cfg)[0];
    expect(startRun(agent, defs.find((d) => d.id === 'module')!, { text: '/vibecoder:module src/a.ts', images: [] }, cfg, 'src/a.ts')).toEqual({ ok: true });
    expect(lockingRuns('a1')).toEqual([{ id: 'module', reads: false, module: 'src/a.ts' }]);
  });

  it('sans module donné : null', async () => {
    const { startRun, lockingRuns } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const def = vibeActions(vibeLang(cfg)).find((d) => d.id === 'forme')!;
    expect(startRun(agentList(cfg)[0], def, { text: '/vibecoder:forme', images: [] }, cfg)).toEqual({ ok: true });
    expect(lockingRuns('a1')).toEqual([{ id: 'forme', reads: false, module: null }]);
  });
});

// commit.md : effacé par l'appli à la fin d'une course Commit dont le commit est passé (HEAD a bougé), plus par une règle du skill.
describe('Commit : commit.md effacé par l’appli', () => {
  async function commitRun() {
    const { startRun } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const agent = agentList(cfg)[0];
    write(path.join(out, 'commit.md'), 'feat: x\n');
    startRun(agent, vibeActions(vibeLang(cfg)).find((d) => d.id === 'commit')!, { text: '/vibecoder:commit fr out', images: [] }, cfg);
    await settle();
    return agent.dir;
  }

  it('le commit est passé : commit.md effacé à la fin de la course', async () => {
    const dir = await commitRun();
    write(path.join(dir, 'x.txt'), 'x');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'feat: x');
    turn('/vibecoder:commit')!.finish('abc feat: x');
    await settle();
    expect(fs.existsSync(path.join(out, 'commit.md'))).toBe(false);
  });

  it('rien commité (un hook a refusé) : commit.md reste', async () => {
    await commitRun();
    turn('/vibecoder:commit')!.finish('hook refusé');
    await settle();
    expect(fs.readFileSync(path.join(out, 'commit.md'), 'utf8')).toBe('feat: x\n');
  });

  it('une autre course qui finit : commit.md reste, même si HEAD a bougé', async () => {
    const { runVibeAction } = await open();
    write(path.join(out, 'commit.md'), 'feat: x\n');
    runVibeAction('forme', {});
    await settle();
    git(path.join(fake.userData, 'projet'), 'commit', '-q', '--allow-empty', '-m', 'autre');
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(fs.existsSync(path.join(out, 'commit.md'))).toBe(true);
  });
});

// commit-message.txt : effacé par l'appli au départ de Commiter les modules (note 0.16.0-commit-message-du-ticket), une fois
// que rien ne la retient ; jamais le message d'un ticket ou d'un passage d'avant, aucune autre sortie touchée.
describe('Commiter les modules : commit-message.txt effacé au départ', () => {
  const msg = () => path.join(out, 'commit-message.txt');
  async function go(id: string, first?: string, left = true) {
    const { startRun } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const defs = vibeActions(vibeLang(cfg));
    const agent = agentList(cfg)[0];
    const start = (what: string) => startRun(agent, defs.find((d) => d.id === what)!, { text: `/vibecoder:${what === 'commit-modules' ? 'commiter-modules' : what} fr out`, images: [] }, cfg);
    if (first) expect(start(first)).toEqual({ ok: true });
    if (left) write(msg(), 'feat: un ticket d’avant\n');
    return start(id);
  }

  it('effacé avant que son message parte : déjà absent au retour de startRun, le faux SDK ne le voit plus', async () => {
    expect(await go('commit-modules')).toEqual({ ok: true });
    expect(fs.existsSync(msg())).toBe(false);   // synchrone : le message, lui, part après (agents.send, asynchrone)
    await settle();
    expect(turn('/vibecoder:commiter-modules')).toBeDefined();
    expect(fs.existsSync(msg())).toBe(false);
  });

  it('aucun fichier laissé : la course part, sans erreur', async () => {
    expect(await go('commit-modules', undefined, false)).toEqual({ ok: true });
    await settle();
    expect(turn('/vibecoder:commiter-modules')).toBeDefined();
  });

  it('les autres sorties (commit.md, questions.md) : intactes', async () => {
    write(path.join(out, 'commit.md'), 'feat: x\n');
    write(path.join(out, 'questions.md'), '1. q ?\n');
    expect(await go('commit-modules')).toEqual({ ok: true });
    await settle();
    expect(fs.readFileSync(path.join(out, 'commit.md'), 'utf8')).toBe('feat: x\n');
    expect(fs.readFileSync(path.join(out, 'questions.md'), 'utf8')).toBe('1. q ?\n');
  });

  it('une autre course qui part (commit, forme) : commit-message.txt reste', async () => {
    expect(await go('forme')).toEqual({ ok: true });
    await settle();
    expect(fs.existsSync(msg())).toBe(true);
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    await go('commit');
    await settle();
    expect(fs.existsSync(msg())).toBe(true);
  });

  it('commit-modules retenue par une course vivante : le fichier reste', async () => {
    const res = await go('commit-modules', 'forme');
    expect(res).toMatchObject({ ok: false, reason: 'busy', by: 'forme' });
    expect(fs.readFileSync(msg(), 'utf8')).toBe('feat: un ticket d’avant\n');
  });
});

// Une course refusée par une autre rend la clé de son refus (note 0.15.0) : reason (lockCode) et by, à côté de son texte.
describe('startRun retenue : reason et by', () => {
  const refused = async (first: string, second: string) => {
    const { startRun } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const defs = vibeActions(vibeLang(cfg));
    const agent = agentList(cfg)[0];
    const go = (id: string) => startRun(agent, defs.find((d) => d.id === id)!, { text: `/vibecoder:${id}`, images: [] }, cfg);
    expect(go(first)).toEqual({ ok: true });
    return go(second);
  };

  it.each([
    ['same : la même action ; by, elle', 'forme', 'forme', { ok: false, error: 'Cette action est déjà en cours', reason: 'same', by: 'forme' }],
    ['busy : une modification devant une course ; by, celle qui court', 'ponytail', 'forme', { ok: false, error: 'Une autre action est en cours', reason: 'busy', by: 'ponytail' }],
    ['changing : une lecture devant une modification ; by, la modification', 'forme', 'checks', { ok: false, error: 'Une action modifie la branche', reason: 'changing', by: 'forme' }],
    ['partie : ni reason ni by', 'ponytail', 'checks', { ok: true }],
  ])('%s', async (_name, first, second, expected) => {
    expect(await refused(first, second)).toEqual(expected);
  });
});

// La ponytail review part avec les vérifications (note 0.15.0-droits-souples) : c'est l'appli qui la lance, au départ de la
// course checks (même verrou de lecture, en même temps), pas le skill verifier par la CLI.
describe('checks lance aussi la ponytail review', () => {
  const ponytails = () => fake.turns.filter((t) => t.text.startsWith('/vibecoder:ponytail'));

  it('checks lancé (toutes les vérifications) : la ponytail review part aussi, en même temps', async () => {
    const { runVibeAction } = await open();
    expect(await runVibeAction('checks', {})).toEqual({ ok: true });
    await settle();
    expect(turn('/vibecoder:verifier')).toBeDefined();
    expect(ponytails()).toHaveLength(1);
    expect((await runsNow()).map((r) => r.id).sort()).toEqual(['checks', 'ponytail']);
  });

  it('la ponytail review déjà en cours : pas en double', async () => {
    const { startRun, runVibeAction } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const def = vibeActions(vibeLang(cfg)).find((d) => d.id === 'ponytail')!;
    expect(startRun(agentList(cfg)[0], def, { text: '/vibecoder:ponytail', images: [] }, cfg)).toEqual({ ok: true });
    await settle();
    expect(await runVibeAction('checks', {})).toEqual({ ok: true });
    await settle();
    expect(turn('/vibecoder:verifier')).toBeDefined();
    expect(ponytails()).toHaveLength(1);
  });
});

// Une course ne compense plus le fork (note 0.16.0-sans-context-fork) : un skill qui garde context: fork (le sien, F-107) part
// comme un autre ; ses commandes de fond sont permises, une arrêtée ne fait pas échouer la course. F-115 (en cours tant que le
// runtime lui voit des tâches) : « une course n'est finie que quand son travail l'est », plus bas.
describe('une course dont le skill a context: fork', () => {
  const start = async (id: string, head: string, name = id) => {
    const { startRun } = await open();
    const { loadConfig, vibeActions, vibePluginDir } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    write(path.join(vibePluginDir(), 'skills', name, 'SKILL.md'), `---\nname: ${name}\n${head}---\n`);
    const cfg = loadConfig();
    const def = vibeActions(vibeLang(cfg)).find((d) => d.id === id)!;
    expect(startRun(agentList(cfg)[0], def, { text: `/vibecoder:${name}`, images: [] }, cfg)).toEqual({ ok: true });
    await settle();
    return turn(`/vibecoder:${name}`)!;
  };

  it('l’environnement de la course sans CLAUDE_CODE_DISABLE_BACKGROUND_TASKS, le reste gardé', async () => {
    const env = (await start('ci', 'context: fork\n')).options.env as Record<string, string | undefined>;
    expect(env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS).toBe(process.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS);   // pas ajoutée (ces tests peuvent tourner dans un fork)
    expect(env.PATH).toBe(process.env.PATH);
    expect(env.VIBECODER_TOKEN).toBe((await import('app/controllers')).robotToken('a1'));   // le jeton de son robot, aussi
  });

  it('une commande de fond arrêtée (local_bash stopped) : la course finit, la réponse sans ligne en tête', async () => {
    const { GRACE_MS } = await import('core/vibecoder');
    const ci = await start('ci', 'context: fork\n');
    ci.emit({ type: 'system', subtype: 'task_started', task_id: 'b1', task_type: 'local_bash', description: 'les mutants' });
    ci.finish('Les mutants tournent encore');
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    ci.emit({ type: 'system', subtype: 'task_notification', task_id: 'b1', status: 'stopped' });
    await settle();
    vi.advanceTimersByTime(GRACE_MS + 1);
    vi.useRealTimers();
    await settle();
    expect(await runsNow()).toMatchObject([{ id: 'ci', state: 'done', reply: 'Les mutants tournent encore' }]);
  });

  it.each([
    ['le modèle et l’effort de l’en-tête du skill (F-99)', 'model: sonnet\neffort: low\n', undefined, { model: 'sonnet', effort: 'low' }],
    ['la variante <nom>--<modèle>--<effort> du skill : son modèle et son effort (F-99)', 'model: haiku\neffort: medium\n', 'ci--haiku--medium', { model: 'haiku', effort: 'medium' }],
  ])('%s', async (_name, head, skillName, expected) => {
    expect((await start('ci', head, skillName)).options).toMatchObject(expected);
  });
});

// Le dossier temporaire d'une course (décision du 13 novembre) : <sorties>/tmp/<clé>, donné par CLAUDE_CODE_TMPDIR, vide au
// départ, mesuré tant qu'elle court (au-delà de cfg.runTmpMax : arrêtée comme à la main), effacé à sa fin quelle qu'elle soit.
describe('le dossier temporaire d’une course', () => {
  const tmp = () => path.join(out, 'tmp', 'forme');
  const envOf = () => turn('/vibecoder:forme')!.options.env as Record<string, string | undefined>;
  // La Forme lancée par le bouton ; la borne (octets) posée dans config.json avant l'ouverture.
  async function startForme(runTmpMax?: number) {
    if (runTmpMax) {
      const file = path.join(fake.userData, 'config.json');
      write(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), runTmpMax }));
    }
    const ctl = await open();
    ctl.runVibeAction('forme', {});
    await settle();
    return ctl;
  }
  // L'horloge simulée (les mesures du dossier passent à la demande), puis `periods` mesures de 5 s, le disque relu après chacune.
  async function measures(periods = 3) {
    for (let i = 0; i < periods; i++) { await vi.advanceTimersByTimeAsync(5_000); await settle(); }
  }
  const clock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'], shouldAdvanceTime: true });

  it('une course part avec CLAUDE_CODE_TMPDIR sous les sorties de son agent, le jeton de son robot gardé', async () => {
    const { robotToken } = await startForme();
    expect(envOf().CLAUDE_CODE_TMPDIR).toBe(tmp());
    expect(fs.statSync(tmp()).isDirectory()).toBe(true);
    expect(envOf().VIBECODER_TOKEN).toBe(robotToken('a1'));
    expect(envOf().CLAUDE_CODE_DISABLE_BACKGROUND_TASKS).toBe(process.env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS);   // pas ajoutée (ces tests peuvent tourner dans un fork)
  });

  it('arrêtée : son dossier n’existe plus dès l’arrêt ; Garder ensuite, sans erreur', async () => {
    const { vibeRunOp } = await startForme();
    write(path.join(tmp(), 'fuite.log'), 'x');
    vibeRunOp('forme', 'stop');
    await settle();
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'stopped' }]);
    expect(fs.existsSync(tmp())).toBe(false);
    vibeRunOp('forme', 'keep');
    await settle();
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'kept' }]);
    expect(fs.existsSync(tmp())).toBe(false);
  });

  it('arrêtée puis Annuler : son dossier n’existe pas', async () => {
    const { vibeRunOp } = await startForme();
    vibeRunOp('forme', 'stop');
    await settle();
    vibeRunOp('forme', 'undo');
    await settle();
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'undone' }]);
    expect(fs.existsSync(tmp())).toBe(false);
  });

  it('parti en échec avant son tour : son dossier temporaire n’existe plus', async () => {
    const { startRun } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const forme = vibeActions(vibeLang(cfg)).find((d) => d.id === 'forme')!;
    const agents = (await import('app/controllers')).agents;
    vi.spyOn(agents, 'send').mockRejectedValueOnce(new Error('pas parti'));
    startRun(agentList(cfg)[0], forme, { text: '/vibecoder:forme', images: [] }, cfg);
    write(path.join(tmp(), 'fuite.log'), 'x');   // posé tout de suite, avant que le départ échoue
    await settle();
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'failed', reply: 'pas parti' }]);
    expect(fs.existsSync(tmp())).toBe(false);
  });

  it('un dossier laissé par une course précédente de même clé (l’appli tuée en route) : vide au départ', async () => {
    write(path.join(tmp(), 'vieux', 'reste.log'), 'reste');
    await startForme();
    expect(fs.readdirSync(tmp())).toEqual([]);
  });

  it('le dossier ne peut pas être créé : la course part quand même, sans la variable, le jeton gardé', async () => {
    write(path.join(out, 'tmp'), 'un fichier, pas un dossier');
    const { robotToken } = await startForme();
    expect(envOf().CLAUDE_CODE_TMPDIR).toBe(process.env.CLAUDE_CODE_TMPDIR);   // l'héritée (ces tests peuvent tourner dans une course)
    expect(envOf().VIBECODER_TOKEN).toBe(robotToken('a1'));
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'running' }]);
  });

  it('au-delà de la borne : arrêtée comme à la main (son processus interrompu), sa réponse commence par la ligne, son dossier effacé', async () => {
    clock();
    await startForme(16);
    const { tmpLine } = await import('core/vibecoder');
    await measures();
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'running' }]);   // sous la borne : elle court
    write(path.join(tmp(), 'fuite.log'), 'x'.repeat(64));
    await measures();
    expect(turn('/vibecoder:forme')!.interrupted).toBe(true);
    const [run] = await runsNow();
    expect(run.state).toBe('stopped');
    expect(run.reply.startsWith(`${tmpLine(16, 'fr')}\n`)).toBe(true);
    expect(fs.existsSync(tmp())).toBe(false);
    await measures(1);   // la surveillance est finie : rien de plus
    expect((await runsNow())[0].state).toBe('stopped');
  });

  it('la borne passée après la fin de la course : sans effet', async () => {
    clock();
    await startForme(16);
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    write(path.join(tmp(), 'fuite.log'), 'x'.repeat(64));   // le dossier recréé à la main : plus personne ne le mesure
    await measures();
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'done', reply: 'ok' }]);
  });
});

// Le flux d'une tâche de fond, comme le SDK l'émet.
const taskStarted = { type: 'system', subtype: 'task_started', task_id: 'k1', task_type: 'local_agent', description: 'sous-agent' };
const taskDone = { type: 'system', subtype: 'task_notification', task_id: 'k1', status: 'completed' };

describe('une course n’est finie que quand son travail l’est', () => {
  it('son tour fini, des tâches de fond encore en cours : en cours, sans limite de temps', async () => {
    const { runVibeAction, runsOf } = await open();
    runVibeAction('forme', {});
    await settle();
    const forme = turn('/vibecoder:forme')!;

    forme.emit(taskStarted);
    forme.finish('Wave 1 is running');
    await settle();
    // une heure passe : rien ne la coupe
    vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] });
    vi.advanceTimersByTime(60 * 60 * 1000);
    vi.useRealTimers();
    await settle();

    // toujours en cours : pas de fin, ni d'avis à la conversation (pourtant libre)
    expect(runsOf({ id: 'a1' })).toMatchObject([{ id: 'forme', state: 'running', end: null }]);
    expect(turn('VibeCoder')).toBeUndefined();
    // elle retient encore
    expect(await runVibeAction('invariants', {})).toMatchObject({ ok: false });
  });

  it('ses tâches de fond finies sans tour qui suive : en cours pendant le délai de grâce, finie après avec la réponse de son tour', async () => {
    const { GRACE_MS } = await import('core/vibecoder');
    const { runVibeAction } = await open();
    runVibeAction('forme', {});
    await settle();
    const forme = turn('/vibecoder:forme')!;
    forme.emit({ ...taskStarted, task_type: 'local_bash' });   // une commande de fond : un sous-agent fini sans tour qui le relise ferait échouer la course (unreadAgents)
    forme.finish('Wave 1 is running');
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

    forme.emit(taskDone);
    await settle();
    // l'agent ne repart pas : le délai de grâce s'écoule, à une milliseconde près
    vi.advanceTimersByTime(GRACE_MS - 1);
    await settle();

    // avant la fin du délai : toujours en cours, sans avis à la conversation
    expect((await runsNow())).toMatchObject([{ id: 'forme', state: 'running', end: null }]);
    expect(turn('VibeCoder')).toBeUndefined();

    vi.advanceTimersByTime(1);
    vi.useRealTimers();
    await settle();

    // le délai passé : finie, avec la réponse de son dernier tour
    expect((await runsNow())).toMatchObject([{ id: 'forme', state: 'done', reply: 'Wave 1 is running' }]);
    // l'avis de fin part à la conversation, avec cette réponse
    expect(turn('VibeCoder')?.text).toMatch(/terminée — Wave 1 is running\./);
  });

  it('ses tâches de fond finies, l’agent repart : en cours jusqu’à la fin de ce tour, puis finie avec sa réponse', async () => {
    const { GRACE_MS } = await import('core/vibecoder');
    const { runVibeAction } = await open();
    runVibeAction('forme', {});
    await settle();
    const forme = turn('/vibecoder:forme')!;
    forme.emit(taskStarted);
    forme.finish('Wave 1 is running');
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

    // la tâche finit et l'agent repart aussitôt de lui-même (un nouveau tour)
    forme.emit(taskDone);
    forme.emit({ type: 'assistant', message: { content: [{ type: 'text', text: 'Je regarde la CI' }] } });
    await settle();
    // le tour réveillé dure plus que le délai de grâce
    vi.advanceTimersByTime(GRACE_MS * 2);
    vi.useRealTimers();
    await settle();

    // pendant ce tour : toujours en cours, sans avis à la conversation
    expect((await runsNow())).toMatchObject([{ id: 'forme', state: 'running', end: null }]);
    expect(turn('VibeCoder')).toBeUndefined();

    forme.finish('La CI a échoué');
    await settle();

    // ce tour fini, sans tâche de fond : finie, avec la réponse de ce tour (son processus a vécu jusque-là)
    expect((await runsNow())).toMatchObject([{ id: 'forme', state: 'done', reply: 'La CI a échoué' }]);
    // l'avis de fin porte cette réponse
    expect(turn('VibeCoder')?.text).toMatch(/terminée — La CI a échoué\./);
  });

  it('une course ne demande rien, tâches de fond ou non : mode dontAsk, en cours, aucune demande dans le relevé', async () => {
    const { runVibeAction } = await open();
    runVibeAction('forme', {});
    await settle();
    const forme = turn('/vibecoder:forme')!;
    forme.emit(taskStarted);
    await settle();

    expect(forme.options.permissionMode).toBe('dontAsk');
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'running' }]);
  });
});

describe('l’avancement d’une course (note 0.13.0)', () => {
  it('modules : la vague, les sous-agents finis et le total d’au départ, gardés après sa fin ; une autre action : aucun', async () => {
    const { GRACE_MS } = await import('core/vibecoder');
    const { startRun, runsOf } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const defs = vibeActions(vibeLang(cfg));
    const agent = agentList(cfg)[0];
    expect(startRun(agent, defs.find((d) => d.id === 'modules')!, { text: '/vibecoder:modules', images: [] }, cfg)).toEqual({ ok: true });
    await settle();
    const modules = turn('/vibecoder:modules')!;

    modules.emit({ type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Agent', input: { model: 'opus' } }] } });
    modules.emit(taskStarted);
    modules.finish('fini');
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    modules.emit(taskDone);
    await settle();
    vi.advanceTimersByTime(GRACE_MS);
    vi.useRealTimers();
    await settle();

    // en échec : son sous-agent a fini sans qu'aucun tour relise sa réponse (unreadAgents)
    expect(runsOf(agent)).toMatchObject([{ id: 'modules', state: 'failed', total: 0, progress: { wave: 1, done: 1, total: 0, fixes: 0, opus: true } }]);

    expect(startRun(agent, defs.find((d) => d.id === 'forme')!, { text: '/vibecoder:forme', images: [] }, cfg)).toEqual({ ok: true });
    expect(runsOf(agent).find((r) => r.id === 'forme')?.progress).toBeUndefined();
  });

  it('une course modules finie sur une autre branche reste à l’onglet Actions : quitter la branche ne l’oublie pas (followBranch ; le parcours l’ignore, ofBranch)', async () => {
    const { startRun, runsOf, followBranch } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const agent = agentList(cfg)[0];
    write(path.join(out, '.branche'), 'feat/a');
    startRun(agent, vibeActions(vibeLang(cfg)).find((d) => d.id === 'modules')!, { text: '/vibecoder:modules', images: [] }, cfg);
    await settle();
    turn('/vibecoder:modules')!.finish('fini');
    await settle();
    expect(runsOf(agent).map((r) => [r.id, r.state])).toEqual([['modules', 'done']]);
    followBranch(out, 'feat/b', 'origin/main', agent.id);
    expect(runsOf(agent).map((r) => [r.id, r.state])).toEqual([['modules', 'done']]);
  });

  it('modules : le processus meurt en cours de course, l’avancement atteint reste', async () => {
    const { GRACE_MS } = await import('core/vibecoder');
    const { startRun, runsOf } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const agent = agentList(cfg)[0];
    expect(startRun(agent, vibeActions(vibeLang(cfg)).find((d) => d.id === 'modules')!, { text: '/vibecoder:modules', images: [] }, cfg)).toEqual({ ok: true });
    await settle();
    const modules = turn('/vibecoder:modules')!;
    modules.emit({ type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Agent', input: {} }] } });
    modules.emit(taskStarted);
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    modules.emit(null as never); // le flux se ferme : le processus est mort, ses tâches avec lui
    await settle();
    vi.advanceTimersByTime(GRACE_MS);
    vi.useRealTimers();
    await settle();
    expect(runsOf(agent)).toMatchObject([{ id: 'modules', state: 'failed', progress: { wave: 1, done: 0 } }]);
  });
});

describe('arrêter une course', () => {
  it('la demande d’arrêt part à son processus, pas à la conversation ; arrêtée, elle retient encore', async () => {
    const { runVibeAction, vibeRunOp } = await open();
    runVibeAction('new-request', { text: 'une question' });
    runVibeAction('forme', {});
    await settle();

    vibeRunOp('forme', 'stop');
    await settle();

    expect(turn('/vibecoder:forme')!.interrupted).toBe(true);
    expect(request('une question')!.done).toBe(false);
    expect((await runsNow())).toMatchObject([{ id: 'forme', state: 'stopped' }]);
    expect(await runVibeAction('invariants', {})).toMatchObject({ ok: false });
    expect(turn('VibeCoder')).toBeUndefined();   // arrêtée par l'utilisateur : pas une fin
  });

  it('une opération inconnue, ou une action sans course : rien', async () => {
    const { runVibeAction, vibeRunOp } = await open();
    runVibeAction('forme', {});
    await settle();
    vibeRunOp('forme', 'détruire');
    vibeRunOp('invariants', 'stop');
    await settle();
    expect(turn('/vibecoder:forme')!.interrupted).toBe(false);
  });
});

describe('la boîte aux lettres retirée', () => {
  it('un <out>/actions/forme.start posé : rien ne part, le fichier reste', async () => {
    const { refreshVibe } = await open();
    write(path.join(out, 'actions', 'forme.start'), '{}');
    await refreshVibe({ now: true });
    await settle();
    expect(turn('/vibecoder:forme')).toBeUndefined();
    expect(fs.existsSync(path.join(out, 'actions', 'forme.start'))).toBe(true);
  });

  it('une demande en file : partie au relevé qui suit la fin de la course qui retenait', async () => {
    const { runVibeAction } = await open();
    runVibeAction('forme', {});
    await settle();

    expect(await ask('run.start', { action: 'invariants', text: 'les cas' })).toEqual({ ok: true, result: { queued: true, by: 'forme' } });
    expect(turn('/vibecoder:invariants')).toBeUndefined();

    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(turn('/vibecoder:invariants')?.text).toMatch(/ les cas$/);
  });

  it('une demande en file, le mode Vibe arrêté après coup : elle ne part pas à la fin de la course', async () => {
    const { runVibeAction, queueStart, queuedOf, vibeStart, vibeStop, vibeHalted } = await open();
    await noteValidated();
    vibeStart({ id: 'a1' });
    runVibeAction('forme', {});
    await settle();
    vibeStop({ id: 'a1' });
    expect(vibeHalted('a1')).toBe(true);
    queueStart({ id: 'a1' }, 'invariants', {}, 'forme');   // glissée dans la file après l'arrêt

    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(turn('/vibecoder:invariants')).toBeUndefined();
    expect(queuedOf('a1')).toEqual([]);
  });

  it('une demande qui n’a pas à attendre (une action inconnue) : refusée tout de suite, jamais en file', async () => {
    const { queuedOf } = await open();
    expect(await ask('run.start', { action: 'rien' })).toMatchObject({ ok: false });
    expect(queuedOf('a1')).toEqual([]);
  });
});

it('answers reprend la session de la course de la note', async () => {
  const { runVibeAction } = await open();
  runVibeAction('note', { text: 'une note' });
  await settle();
  const session = `s${fake.session}`;
  turn('/vibecoder:note')!.finish('Note écrite, 1 question.');
  await settle();
  turn('VibeCoder')!.finish('vu');   // l'avis de fin, à la conversation
  write(path.join(out, 'questions.md'), '## 1. Une question ?\n');   // ce que la note a laissé ouvert
  await settle();

  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  expect(await runVibeAction('answers', { answers: ['oui'] })).toEqual({ ok: true });
  await settle();
  expect(turn('Réponses')?.options.resume).toBe(session);
});

// L'utilisateur est parti sur un autre écran : l'agent n'est plus l'affiché (ses courses finies ne sont plus vues d'office).
const away = async () => { (await import('app/state')).state.convView = null; };

describe('le signal des courses', () => {
  it('finie onglet fermé, agent pas affiché : signale, jusqu’à l’ouverture de l’onglet Actions', async () => {
    const { runVibeAction, runSignalOf, runsTab } = await open();
    runVibeAction('forme', {});
    await settle();
    expect(runSignalOf('a1')).toBe('working');   // en cours : travaille
    await away();
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(runSignalOf('a1')).toBe('done');
    runsTab('a1');
    expect(runSignalOf('a1')).toBeNull();
  });

  it('onglet ouvert sur l’agent : vue d’office, pas de signal ; arrêtée : pas de signal', async () => {
    const { runVibeAction, runSignalOf, runsTab, vibeRunOp } = await open();
    runsTab('a1');
    runVibeAction('forme', {});
    await settle();
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(runSignalOf('a1')).toBeNull();

    runsTab(null);
    runVibeAction('invariants', {});
    await settle();
    vibeRunOp('invariants', 'stop');
    await settle();
    expect(runSignalOf('a1')).toBeNull();
  });
});

// Le questionnaire sur le signal (note 0.15.0) : <sorties>/questions.md, lu à chaque appel, met le « ? » tant qu'il a une question.
describe('le signal des courses : le questionnaire', () => {
  const file = () => path.join(out, 'questions.md');

  it.each([['une question', '## 1. Une question ?\n'], ['plusieurs questions', '## 1. Une ?\n- oui\n\n## 2. Deux ?\n']])('%s dans questions.md, aucune course : asking', async (_name, questions) => {
    const { runSignalOf } = await open();
    expect(runSignalOf('a1')).toBeNull();
    write(file(), questions);
    expect(runSignalOf('a1')).toBe('asking');
  });

  it('une course qui écrit une question et finit terminée : asking, pas done', async () => {
    const { runVibeAction, runSignalOf } = await open();
    runVibeAction('forme', {});
    await settle();
    await away();
    write(file(), '## 1. Une question ?\n');
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(runSignalOf('a1')).toBe('asking');
  });

  it('questions.md vidé : le signal d’avant, done si la course finie n’est pas vue', async () => {
    const { runVibeAction, runSignalOf } = await open();
    runVibeAction('forme', {});
    await settle();
    await away();
    write(file(), '## 1. Une question ?\n');
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    write(file(), '');
    expect(runSignalOf('a1')).toBe('done');
  });

  it('questions.md vidé sans course : rien', async () => {
    const { runSignalOf } = await open();
    write(file(), '## 1. Une question ?\n');
    expect(runSignalOf('a1')).toBe('asking');
    write(file(), '');
    expect(runSignalOf('a1')).toBeNull();
  });

  it('absent, vide, sans titre de question, ou illisible (un dossier) : aucune question', async () => {
    const { runSignalOf } = await open();
    expect(runSignalOf('a1')).toBeNull();
    write(file(), '');
    expect(runSignalOf('a1')).toBeNull();
    write(file(), 'du texte sans question\n- une puce\n');
    expect(runSignalOf('a1')).toBeNull();
    fs.rmSync(file());
    fs.mkdirSync(file());
    expect(runSignalOf('a1')).toBeNull();
  });

  it('une course qui travaille : le « ? » prime sur elle', async () => {
    const { runVibeAction, runSignalOf } = await open();
    runVibeAction('forme', {});
    await settle();
    expect(runSignalOf('a1')).toBe('working');
    write(file(), '## 1. Une question ?\n');
    expect(runSignalOf('a1')).toBe('asking');
  });

  it('le robot suit : une question écrite pendant un tour de la conversation, il le dit à la fin du tour, et plus quand elle est vidée', async () => {
    const { runVibeAction } = await open();
    const activity = () => {   // ce que le robot dit attendre (sa phrase) : la question, ou autre chose (la réponse à lire)
      const sent = fake.windows.at(-1)!.sent.filter(([ch]) => ch === 'agents:state');
      return ((sent.at(-1)![1] as { agents: { id: string; detail: string | null }[] }).agents.find((a) => a.id === 'a1'))!.detail;
    };
    runVibeAction('new-request', { text: 'une question' });
    await settle();
    write(file(), '## 1. Une question ?\n');
    request('une question')!.finish('ok');
    await settle();
    expect(activity()).toBe("L'agent vous pose une question");

    turn('VibeCoder')?.finish('vu');
    runVibeAction('new-request', { text: 'encore' });
    await settle();
    write(file(), '');
    request('encore')!.finish('ok');
    await settle();
    expect(activity()).not.toBe("L'agent vous pose une question");
  });
});

describe('le signal des courses : T-18, une pastille que rien à l’écran n’efface', () => {
  it('l’agent affiché : une course qui finit sous ses yeux ne laisse pas de pastille verte, l’onglet Actions jamais ouvert', async () => {
    const { runVibeAction, runSignalOf } = await open();   // a1 est l'agent affiché
    runVibeAction('forme', {});
    await settle();
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(runSignalOf('a1')).toBeNull();
  });

  it('garde de non-régression : une course oubliée (closeRuns) puis finie : aucun signal, ni de course', async () => {
    const { runVibeAction, runSignalOf, runsOf, closeRuns } = await open();
    runVibeAction('forme', {});
    await settle();
    closeRuns({ id: 'a1' });
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(runsOf({ id: 'a1' })).toEqual([]);
    expect(runSignalOf('a1')).toBeNull();
  });
});

describe('afficher l’agent, lire sa conversation (runsShown)', () => {
  it('ses courses finies vues : la pastille verte s’efface ; une course en échec garde son signal', async () => {
    const { runVibeAction, runSignalOf, runsShown } = await open();
    runVibeAction('forme', {});
    await settle();
    await away();
    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(runSignalOf('a1')).toBe('done');
    runsShown('a1');
    expect(runSignalOf('a1')).toBeNull();

    (await import('app/state')).state.convView = { agentId: 'a1', sessionId: null };   // de retour : l'action part de l'agent affiché
    runVibeAction('forme', {});
    await settle();
    await away();
    const forme = fake.turns.filter((x) => x.text.startsWith('/vibecoder:forme')).at(-1)!;
    forme.emit({ type: 'result', subtype: 'error_during_execution', is_error: true });   // son tour échoue
    await settle();
    expect(runSignalOf('a1')).toBe('failed');
    runsShown('a1');
    expect(runSignalOf('a1')).toBe('failed');
  });

  it('une course qui attend ou qui travaille : inchangée', async () => {
    const { runVibeAction, runSignalOf, runsShown } = await open();
    runVibeAction('forme', {});
    await settle();
    runsShown('a1');
    expect(runSignalOf('a1')).toBe('working');
  });

  it('runsShown d’un agent sans course : rien', async () => {
    const { runsShown, runSignalOf } = await open();
    runsShown('inconnu');
    expect(runSignalOf('inconnu')).toBeNull();
  });
});

describe('runTasksOf : les tâches de fond de ses courses vivantes', () => {
  it('une course dont une tâche de fond court : 1 ; finie : 0 ; sans course : 0', async () => {
    const { runVibeAction, runTasksOf } = await open();
    expect(runTasksOf('a1')).toBe(0);
    runVibeAction('forme', {});
    await settle();
    const forme = turn('/vibecoder:forme')!;
    expect(runTasksOf('a1')).toBe(0);
    forme.emit(taskStarted);
    await settle();
    expect(runTasksOf('a1')).toBe(1);
    forme.emit(taskDone);
    forme.finish('ok');
    await settle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { GRACE_MS } = await import('core/vibecoder');
    vi.advanceTimersByTime(GRACE_MS + 1);
    vi.useRealTimers();
    await settle();
    expect(runTasksOf('a1')).toBe(0);
  });
});

// L'attente (note 0.15.0) : runEnd (run.wait) se résout à la fin de la course, en cours ou en attente puis partie ;
// queueStart met une demande en file, qui part seule quand la course qui retenait finit.
describe('l’attente : runEnd, queueStart', () => {
  const ready = async () => {
    const m = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const defs = vibeActions(vibeLang(cfg));
    const agent = agentList(cfg)[0];
    const go = (id: string) => m.startRun(agent, defs.find((d) => d.id === id)!, { text: `/vibecoder:${id}`, images: [] }, cfg);
    return { ...m, agent, go };
  };
  const pending = (p: Promise<unknown>) => Promise.race([p.then(() => false), new Promise((r) => realSetTimeout(() => r(true), slow(100)))]);

  it('une course en cours : résolu à sa fin, son état et sa réponse', async () => {
    const { runEnd, go } = await ready();
    go('forme');
    await settle();
    const ended = runEnd('a1', 'forme');
    expect(await pending(ended)).toBe(true);
    turn('/vibecoder:forme')!.finish('Forme posée');
    expect(await ended).toEqual({ action: 'forme', state: 'done', reply: 'Forme posée' });
  });

  it('une course arrêtée : résolu à l’arrêt, state stopped', async () => {
    const { runEnd, runOp, agent, go } = await ready();
    go('forme');
    await settle();
    const ended = runEnd('a1', 'forme');
    await runOp(agent, 'forme', 'stop');
    expect(await ended).toEqual({ action: 'forme', state: 'stopped', reply: '' });
  });

  it('ni en cours ni en attente : null', async () => {
    const { runEnd } = await ready();
    expect(await runEnd('a1', 'forme')).toBeNull();
  });

  it('en attente : résolu à la fin de la course partie ensuite, pas à celle qui retenait', async () => {
    const { runEnd, queueStart, queuedOf, agent, go } = await ready();
    go('ponytail');
    await settle();
    queueStart(agent, 'forme', {}, 'ponytail');
    expect(queuedOf('a1')).toEqual([{ action: 'forme', by: 'ponytail' }]);
    const ended = runEnd('a1', 'forme');

    turn('/vibecoder:ponytail')!.finish('a');
    await settle();
    // la demande est partie seule, a quitté la file ; l'attente continue jusqu'à la fin de SA course
    expect(turn('/vibecoder:forme')).toBeDefined();
    expect(queuedOf('a1')).toEqual([]);
    expect(await pending(ended)).toBe(true);
    turn('/vibecoder:forme')!.finish('fait');
    expect(await ended).toEqual({ action: 'forme', state: 'done', reply: 'fait' });
  });

  // T-31 : le relevé du panneau s'arrête panneau caché (écran verrouillé) ; une demande en file part quand sa cause tombe, sans lui.
  it('panneau caché : la demande en file part à la fin de la course qui retenait, d’après un relevé neuf', async () => {
    const { queueStart, queuedOf, agent, go } = await ready();
    const { conversationShown } = await import('app/windows');
    write(path.join(fake.userData, 'projet', 'src.ts'), 'x\n');   // de quoi commiter : Préparer le commit est offerte
    const { refreshVibe } = await import('app/controllers');
    await refreshVibe({ now: true });   // le dernier relevé du panneau : Commiter grisé, pas de commit.md
    fake.windows.at(-1)!.hide();
    expect(conversationShown()).toBe(false);
    go('commit-prepare');   // la course part panneau caché : aucun relevé n'en suit
    await settle();
    queueStart(agent, 'commit', {}, 'commit-prepare');
    write(path.join(out, 'commit.md'), 'feat: x\n');   // ce que la course laisse : Commiter n'est permis qu'au relevé suivant

    turn('/vibecoder:commit-prepare')!.finish('ok');
    await settle();

    expect(turn('/vibecoder:commit ')).toBeDefined();
    expect(queuedOf('a1')).toEqual([]);
  });

  // 0.16.0-moteur-panneau-cache : le moteur en route joue son geste à la fin d'une course ou d'un tour, panneau caché (écran
  // verrouillé) et agent affiché ou non, par le chemin de T-31 (retryWaits → surveyAgent, la file vide aussi) ; ni arrêté, ni à une pause.
  describe('le moteur en route, panneau caché', () => {
    const hide = () => fake.windows.at(-1)!.hide();
    const formes = () => fake.turns.filter((t) => t.text.startsWith('/vibecoder:forme'));
    // La note validée, le moteur en route : la course suivante est la Forme.
    async function engine() {
      const m = await ready();
      await noteValidated();
      m.vibeStart(m.agent);
      return m;
    }

    it('moteur en route, file vide : la course finie lance la suivante', async () => {
      const { go } = await engine();
      hide();
      go('ponytail');
      await settle();
      turn('/vibecoder:ponytail')!.finish('ok');
      await settle();
      expect(formes()).toHaveLength(1);
    });

    it('même cas, un agent non affiché : sa course suivante part aussi', async () => {
      const { go } = await engine();
      hide();
      go('ponytail');
      await settle();
      await away();
      turn('/vibecoder:ponytail')!.finish('ok');
      await settle();
      expect(formes()).toHaveLength(1);
    });

    it('un tour de la conversation fini, le moteur en route, agent non affiché : le geste suivant', async () => {
      const { runVibeAction, vibeOn } = await engine();
      runVibeAction('new-request', { text: 'une question' });
      await settle();
      hide();
      await away();
      request('une question')!.finish('ok');
      for (let i = 0; i < 30 && !formes().length; i++) await settle();
      expect(formes()).toHaveLength(1);
      expect(vibeOn('a1')).toBe(true);
    });

    it('moteur arrêté (Arrêter), panneau caché : la course finie ne lance rien', async () => {
      const { go, agent, vibeStop, vibeOn } = await engine();
      go('ponytail');
      await settle();
      vibeStop(agent);   // la course en cours finit : arrêté, pas au repos
      hide();
      turn('/vibecoder:ponytail')!.finish('ok');
      await settle();
      expect(vibeOn('a1')).toBe(false);
      expect(formes()).toEqual([]);
    });

    it('une pause tenue (la note pas validée), panneau caché : rien ne part, le moteur arrêté par le relevé', async () => {
      const { go, agent, vibeStart, vibeOn } = await ready();
      vibeStart(agent);
      hide();
      go('ponytail');
      await settle();
      turn('/vibecoder:ponytail')!.finish('ok');
      await settle();
      expect(vibeOn('a1')).toBe(false);   // pauseVibe l'a arrêté : le relevé a bien eu lieu
      expect(formes()).toEqual([]);
    });

    it('moteur pas en route, file vide : aucun relevé à la fin de la course', async () => {
      const { go, refreshVibe, lastView } = await ready();
      await refreshVibe({ now: true });
      const before = lastView('a1');
      hide();
      go('ponytail');
      await settle();
      turn('/vibecoder:ponytail')!.finish('ok');
      await settle();
      expect(lastView('a1')).toBe(before);
      expect(formes()).toEqual([]);
    });

    it('la fin d’une course et la file qui se croisent : un seul départ', async () => {
      const { go, queueStart, agent } = await engine();
      hide();
      go('ponytail');
      await settle();
      queueStart(agent, 'forme', {}, 'ponytail');   // la file et le moteur veulent la même course
      turn('/vibecoder:ponytail')!.finish('ok');
      await settle();
      expect(formes()).toHaveLength(1);
    });

    it.each([true, false])('deux relevés de fin qui se croisent (retryWaits deux fois d’un coup), affiché : %s : un seul départ', async (shown) => {
      const { go, retryWaits, agent } = await engine();
      hide();
      go('ponytail');
      await settle();
      if (!shown) await away();
      turn('/vibecoder:ponytail')!.finish('ok');
      await Promise.all([retryWaits(agent), retryWaits(agent)]);
      await settle();
      expect(formes()).toHaveLength(1);
    });

    it('la page ne reçoit que conv:vibe de plus (la liste des agents et le fil : ce que toute fin de course lui envoie déjà)', async () => {
      const { go } = await engine();
      hide();
      const win = fake.windows.at(-1)!;
      const from = win.sent.length;
      go('ponytail');
      await settle();
      turn('/vibecoder:ponytail')!.finish('ok');
      await settle();
      expect(formes()).toHaveLength(1);
      expect([...new Set(win.sent.slice(from).map(([ch]) => ch))].sort()).toEqual(['agents:state', 'conv:thread', 'conv:vibe']);
    });
  });

  it('une même demande deux fois en file : une seule, elle part une fois', async () => {
    const { queueStart, queuedOf, agent, go } = await ready();
    go('ponytail');
    await settle();
    queueStart(agent, 'forme', {}, 'ponytail');
    queueStart(agent, 'forme', {}, 'ponytail');
    expect(queuedOf('a1')).toEqual([{ action: 'forme', by: 'ponytail' }]);
  });

  it('une demande que le relevé grise (Commiter sans commit.md) : elle quitte la file à la fin de la course, rien ne part', async () => {
    const { queueStart, queuedOf, runEnd, agent, go } = await ready();
    go('forme');
    await settle();
    queueStart(agent, 'commit', {}, 'forme');
    const ended = runEnd('a1', 'commit');

    turn('/vibecoder:forme')!.finish('ok');
    await settle();

    expect(await ended).toBeNull();
    expect(queuedOf('a1')).toEqual([]);
    expect(turn('/vibecoder:commit ')).toBeUndefined();
  });

  it('vibeStop : la file vidée, ce qui l’attendait rendu à null', async () => {
    const { runEnd, queueStart, queuedOf, vibeStart, vibeStop, agent, go } = await ready();
    vibeStart(agent);
    go('ponytail');
    await settle();
    queueStart(agent, 'forme', {}, 'ponytail');
    const ended = runEnd('a1', 'forme');
    vibeStop(agent);
    expect(queuedOf('a1')).toEqual([]);
    expect(await ended).toBeNull();
    turn('/vibecoder:ponytail')!.finish('a');
    await settle();
    expect(turn('/vibecoder:forme')).toBeUndefined();
  });
});

describe('le mode Vibe', () => {

  it('arrêté : la course en cours finit, la demande en file jetée, rien de nouveau ne part ; au repos, hors Vibe', async () => {
    const { runVibeAction, queuedOf, takeNotices, vibeOn, vibeStart, vibeStop } = await open();
    await noteValidated();
    vibeStart({ id: 'a1' });
    runVibeAction('forme', {});
    await settle();
    await ask('run.start', { action: 'invariants', text: 'les cas' });   // en file derrière la Forme
    expect(queuedOf('a1')).toHaveLength(1);

    vibeStop({ id: 'a1' });
    // la bannière disparaît aussitôt ; la course n'est pas interrompue ; la demande en file jetée
    expect(vibeOn('a1')).toBe(false);
    expect(turn('/vibecoder:forme')!.interrupted).toBe(false);
    expect(queuedOf('a1')).toEqual([]);

    turn('/vibecoder:forme')!.finish('ok');
    await settle();
    expect(turn('/vibecoder:invariants')).toBeUndefined();
    // son avis est gardé (le moteur n'était pas au repos), aucun tour de conversation ; plus rien ne vit : hors Vibe
    expect(turn('VibeCoder : « Poser la forme » terminée')).toBeUndefined();
    expect(takeNotices('a1')).toHaveLength(1);
    // les demandes partent comme avant
    await ask('run.start', { action: 'invariants', text: 'les cas' });
    expect(turn('/vibecoder:invariants')).toBeDefined();
  });

  // La demande d'autorisation de la conversation, comme Claude Code la pose (canUseTool) : accordée sans qu'on réponde ?
  async function cliAsk(command: string) {
    const { runVibeAction } = await import('app/controllers');
    runVibeAction('new-request', { text: 'une question' });
    await settle();
    let granted = false;
    void (request('une question')!.options.canUseTool as (t: string, i: unknown, o: object) => Promise<unknown>)('Bash', { command }, {}).then(() => { granted = true; });
    await settle();
    return granted;
  }
  const cli = () => `node "${path.join(fake.userData, 'vibecoder', 'plugin')}/skills/vibe/../../bin/vibecoder.mjs" run list`;

  it('en cours : la conversation accepte d’elle-même la CLI de VibeCoder, pas une autre commande', async () => {
    const { vibeStart } = await open();
    await noteValidated();
    vibeStart({ id: 'a1' });
    expect(await cliAsk(cli())).toBe(true);
    expect(await cliAsk(`${cli()} ; rm -rf x`)).toBe(false);
    expect(await cliAsk('rm -rf build')).toBe(false);
  });

  it('arrêté ou jamais lancé : la CLI est demandée comme toute commande', async () => {
    const { vibeStart, vibeStop } = await open();
    expect(await cliAsk(cli())).toBe(false);
    vibeStart({ id: 'a1' });
    vibeStop({ id: 'a1' });
    expect(await cliAsk(cli())).toBe(false);
  });

  it('en cours : une question ouverte le garde, le moteur de l’appli reprend la main quand la conversation finit son tour sans rien d’ouvert', async () => {
    const { refreshVibe, runVibeAction, vibeOn, vibeStart } = await open();
    await noteValidated();
    runVibeAction('new-request', { text: 'une question' });
    vibeStart({ id: 'a1' });
    await settle();
    // écrite pendant le tour qui finit, sans relevé entre-temps : lue quand même
    write(path.join(out, 'questions.md'), '## 1. Une question ?\n');
    request('une question')!.finish('ok');
    await settle();
    expect(vibeOn('a1')).toBe(true);

    fs.rmSync(path.join(out, 'questions.md'));
    await refreshVibe({ now: true });
    runVibeAction('new-request', { text: 'encore' });
    await settle();
    expect(vibeOn('a1')).toBe(true);   // la conversation travaille
    request('encore')!.finish('ok');
    // le tour fini, plus rien d'ouvert : le relevé qui suit (ses lectures git, lentes sur un runner Windows) donne la main au moteur de
    // l'appli (controllers/engine), qui lance l'étape suivante (la Forme) : Vibe reste en route tant qu'elle travaille
    for (let i = 0; i < 30 && !fake.turns.some((t) => t.text.startsWith('/vibecoder:forme')); i++) await settle();
    expect(fake.turns.some((t) => t.text.startsWith('/vibecoder:forme'))).toBe(true);
    expect(vibeOn('a1')).toBe(true);
  });

  it('panneau caché tout du long : un relevé forcé avant de finir, la note jamais validée par le système', async () => {
    const { runVibeAction, vibeOn, vibeStart } = await open();
    const { state } = await import('app/state');
    const { vibeStore } = await import('app/settings');
    runVibeAction('new-request', { text: 'une question' });
    await settle();
    state.panel!.hide();
    vibeStart({ id: 'a1' });
    request('une question')!.finish('ok');
    // fini au relevé forcé qui suit le tour (ses lectures git, lentes sur un runner Windows)
    for (let i = 0; i < 30 && vibeOn('a1'); i++) await settle();
    expect(vibeOn('a1')).toBe(false);
    // 0.16.0 : la note n'est validée que par l'utilisateur, Vibe en cours ou non
    expect(vibeStore().marks.a1 ?? {}).not.toHaveProperty('note');
  });

  it('la course en cours arrêtée par ⏹ : au repos, hors Vibe', async () => {
    const { runVibeAction, vibeOn, vibeRunOp, vibeStart } = await open();
    await noteValidated();
    runVibeAction('forme', {});
    vibeStart({ id: 'a1' });
    await settle();
    vibeRunOp('forme', 'stop');
    // au repos au relevé qui suit l'arrêt (lent sur un runner Windows)
    for (let i = 0; i < 30 && vibeOn('a1'); i++) await settle();
    expect(turn('/vibecoder:forme')!.interrupted).toBe(true);
    expect(vibeOn('a1')).toBe(false);
  });

  it('arrêté au repos : hors Vibe aussitôt ; closeRuns l’oublie', async () => {
    const { closeRuns, vibeOn, vibeStart, vibeStop } = await open();
    vibeStart({ id: 'a1' });
    expect(vibeOn('a1')).toBe(true);
    vibeStop({ id: 'a1' });
    await ask('run.start', { action: 'forme' });
    expect(turn('/vibecoder:forme')).toBeDefined();   // pas halted : elle part

    vibeStart({ id: 'a1' });
    closeRuns({ id: 'a1' });
    expect(vibeOn('a1')).toBe(false);
  });
});

// Les droits d'une course (note 0.15.0, docs/tickets/feat/0.15.0-courses-droits.md) : ce que l'appli donne au processus
// (mode, liste, dossiers, contrôle des fichiers) et comment la course finit quand l'agent essuie des refus.
describe('les droits d’une course', () => {
  const project = () => path.join(fake.userData, 'projet');
  const skillsDir = async () => path.join((await import('app/settings')).vibePluginDir(), 'skills');
  // L'agent dans ce mode, le préfixe des actions posé : avant l'ouverture de l'appli.
  const configure = (mode: string) => {
    const file = path.join(fake.userData, 'config.json');
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    cfg.agents[0].mode = mode;
    write(file, JSON.stringify({ ...cfg, vibeCommandPrefix: 'distrobox enter dev --' }));
  };
  const skill = async (id: string, tools: string | null) =>
    write(path.join(await skillsDir(), id, 'SKILL.md'), `---\nname: ${id}\n${tools === null ? '' : `allowed-tools: "${tools}"\n`}---\n`);
  // La course de l'action `id`, lancée avec `text` : son tour.
  async function run(id: string, text = `/vibecoder:${id}`) {
    const { startRun } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const def = vibeActions(vibeLang(cfg)).find((d) => d.id === id)!;
    expect(startRun(agentList(cfg)[0], def, { text, images: [] }, cfg)).toEqual({ ok: true });
    await settle();
    return turn(text.split(' ')[0])!;
  }
  // Le contrôle des fichiers de la course, appelé comme le SDK l'appelle avant un outil.
  type Hook = (i: object, id: string, o: { signal: AbortSignal }) => Promise<Record<string, unknown> | undefined>;
  async function verdict(t: { options: Record<string, unknown> }, tool: string, input: object) {
    const hooks = (t.options.hooks as { PreToolUse: { hooks: Hook[] }[] }).PreToolUse.flatMap((g) => g.hooks);
    const out = await Promise.all(hooks.map((h) => h({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id: 't' }, 't', { signal: new AbortController().signal })));
    return out.some((a) => (a?.hookSpecificOutput as Record<string, unknown> | undefined)?.permissionDecision === 'deny') ? 'deny' : 'pass';
  }
  // Le flux d'un refus de `tool` : son appel (par un sous-agent si `sub`), puis son résultat en erreur.
  const denied = (id: string, tool: string, input: object, sub = false) => [
    { type: 'assistant', parent_tool_use_id: sub ? 'tu-agent' : null, message: { id: `m-${id}`, content: [{ type: 'tool_use', id, name: tool, input }] } },
    { type: 'user', parent_tool_use_id: sub ? 'tu-agent' : null, message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: true, content: `Permission to use ${tool} has been denied.` }] } },
  ];

  it.each(['default', 'auto'])('l’agent en %s : le processus reçoit dontAsk, les outils de son skill hors Bash(…) et Bash entier ; l’AGENTS.md n’ajoute rien', async (mode) => {
    configure(mode);
    write(path.join(project(), 'AGENTS.md'), '## Commandes\n\n- Tests : `npm test`\n- Lancer : `npm start`\n');
    await skill('ci', 'Read(${CLAUDE_SKILL_DIR}/**), Bash(gh pr view *)');
    const ci = await run('ci');
    expect(ci.options.permissionMode).toBe('dontAsk');
    expect(ci.options.allowedTools).toEqual([`Read(${path.join(await skillsDir(), 'ci')}/**)`, 'Bash']);
    expect(JSON.stringify(ci.options)).not.toContain('npm test');
  });

  it('la consigne d’outils : une course la reçoit en fin de prompt système, la conversation jamais', async () => {
    const { TOOL_RULE } = await import('core/agents');
    const { runVibeAction } = await open();
    runVibeAction('new-request', { text: 'une question' });
    runVibeAction('forme', {});
    await settle();
    const append = (t: { options: Record<string, unknown> }) => (t.options.systemPrompt as { append?: string }).append ?? '';
    expect(append(turn('/vibecoder:forme')!).endsWith(TOOL_RULE)).toBe(true);
    expect(append(request('une question')!)).not.toContain(TOOL_RULE);
  });

  it('answers : la liste de la note, ${VIBECODER_OUT} remplacé', async () => {
    await skill('note', 'Read, Write(${VIBECODER_OUT}/**)');
    const answers = await run('answers', 'Réponses : oui');
    expect(answers.options.allowedTools).toEqual(['Read', `Write(${out}/**)`, 'Bash']);
    expect(answers.options.disallowedTools).toEqual(expect.arrayContaining(['Bash(git push *)', 'Bash(git commit *)']));
  });

  it('une action en lecture : écrire dans le projet est refusé par le crochet, ses sorties et le projet en lecture passent', async () => {
    const ci = await run('ci');
    expect(await verdict(ci, 'Write', { file_path: path.join(project(), 'a.ts'), content: 'x' })).toBe('deny');
    expect(await verdict(ci, 'Write', { file_path: path.join(out, 'a.md'), content: 'x' })).toBe('pass');
    expect(await verdict(ci, 'Read', { file_path: path.join(project(), 'a.ts') })).toBe('pass');
  });

  it('une action qui modifie : écrire dans le projet passe, hors du projet et des sorties non', async () => {
    const forme = await run('forme');
    expect(await verdict(forme, 'Write', { file_path: path.join(project(), 'a.ts'), content: 'x' })).toBe('pass');
    expect(await verdict(forme, 'Write', { file_path: path.join(fake.userData, 'dehors.txt'), content: 'x' })).toBe('deny');
  });

  it('la course n’a que les sorties en dossier de travail ; la conversation garde le dossier des artefacts', async () => {
    const { runVibeAction, projectArtifactsPath } = await open();
    const forme = await run('forme');
    expect(forme.options.additionalDirectories).toEqual([out]);
    runVibeAction('new-request', { text: 'une question' });
    await settle();
    expect(request('une question')!.options.additionalDirectories).toEqual([out, projectArtifactsPath(project())]);
  });

  // Le dossier d'artefacts du projet (note fix/0.16.0-action-note-access-artefact) : lu par le contrôle, jamais écrit.
  it('un artefact du projet : Read, Glob et Grep passent, Write et Edit sont refusés, même pour une action qui modifie', async () => {
    const arts = (await import('app/controllers')).projectArtifactsPath(project());
    write(path.join(arts, 'plan.md'), '# plan');
    const forme = await run('forme');
    expect(await verdict(forme, 'Read', { file_path: path.join(arts, 'plan.md') })).toBe('pass');
    expect(await verdict(forme, 'Glob', { pattern: '*.md', path: arts })).toBe('pass');
    expect(await verdict(forme, 'Grep', { pattern: 'plan', path: arts })).toBe('pass');
    expect(await verdict(forme, 'Write', { file_path: path.join(arts, 'nouveau.md'), content: 'x' })).toBe('deny');
    expect(await verdict(forme, 'Edit', { file_path: path.join(arts, 'plan.md'), old_string: 'plan', new_string: 'x' })).toBe('deny');
  });

  it('un artefact rangé depuis le dépôt principal, la course dans un worktree : Read passe', async () => {
    const wt = path.join(fake.userData, 'wt');
    git(project(), 'worktree', 'add', '-q', '-b', 'feat/0.9.0-wt', wt);
    const file = path.join(fake.userData, 'config.json');
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    cfg.agents[0].dir = wt;
    write(file, JSON.stringify(cfg));
    const arts = (await import('app/controllers')).projectArtifactsPath(project());
    write(path.join(arts, 'plan.md'), '# plan');
    const forme = await run('forme');
    expect(await verdict(forme, 'Read', { file_path: path.join(arts, 'plan.md') })).toBe('pass');
  });

  it('un dossier d’artefacts devenu un lien : aucun pour la course', async () => {
    const arts = (await import('app/controllers')).projectArtifactsPath(project());
    write(path.join(fake.userData, 'dehors', 'secret.txt'), 'S');
    fs.mkdirSync(path.dirname(arts), { recursive: true });
    fs.symlinkSync(path.join(fake.userData, 'dehors'), arts);
    const forme = await run('forme');
    expect(await verdict(forme, 'Read', { file_path: path.join(arts, 'secret.txt') })).toBe('deny');
  });

  // Sans passer par open() : ouvrir la conversation crée ce dossier (ses dossiers de travail), pas les droits de la course.
  it('aucun dossier d’artefacts encore : runRights ne le crée pas, un Read dessous est refusé', async () => {
    const { runRights, projectArtifactsPath } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const arts = projectArtifactsPath(project());
    const rights = runRights(agentList(cfg)[0], vibeActions(vibeLang(cfg)).find((d) => d.id === 'forme')!, '/vibecoder:forme', null, cfg);
    expect(rights.check('Read', { file_path: path.join(arts, 'plan.md') })).toMatchObject({ allow: false });
    expect(rights.check('Read', { file_path: path.join(project(), 'a.ts') })).toEqual({ allow: true });
    expect(fs.existsSync(arts)).toBe(false);
  });

  it('un skill sans allowed-tools, aucun plugin : Bash seul, tout refusé sauf lui, la course part', async () => {
    const ci = await run('ci');
    expect(ci.options.permissionMode).toBe('dontAsk');
    expect(ci.options.allowedTools).toEqual(['Bash']);
    expect(ci.options.disallowedTools).toContain('Bash(git push *)');
  });

  it('un skill sans allowed-tools : Bash seul', async () => {
    await skill('ci', null);
    expect((await run('ci')).options.allowedTools).toEqual(['Bash']);
  });

  it('un refus de Bash d’un sous-agent, hors tour : terminée, sa ligne en tête de la réponse', async () => {
    const { denialLine } = await import('core/vibecoder');
    const forme = await run('forme');
    forme.emit({ type: 'system', subtype: 'task_started', task_id: 'k1', tool_use_id: 'tu-agent', task_type: 'local_agent', description: 'dev' });
    forme.finish('Vague lancée');
    await settle();
    for (const m of denied('tu-1', 'Bash', { command: 'rm -rf /' }, true)) forme.emit(m);
    forme.emit({ type: 'system', subtype: 'task_notification', task_id: 'k1', status: 'completed' });
    forme.emit({ type: 'assistant', parent_tool_use_id: null, message: { id: 'm-tour', content: [{ type: 'text', text: 'Je relis' }] } });
    await settle();
    forme.finish('Relu');
    await settle();

    const line = denialLine([{ toolUseId: 'tu-1', tool: 'Bash', target: 'rm -rf /' }], 'fr');
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'done', reply: `${line}\nRelu` }]);
  });

  it('un Read refusé seul : terminée, la lecture citée en tête', async () => {
    const { denialLine } = await import('core/vibecoder');
    const forme = await run('forme');
    for (const m of denied('tu-1', 'Read', { file_path: '/etc/passwd' })) forme.emit(m);
    forme.finish('Fait');
    await settle();

    const line = denialLine([{ toolUseId: 'tu-1', tool: 'Read', target: '/etc/passwd' }], 'fr');
    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'done', reply: `${line}\nFait` }]);
  });

  it('une course qui essuie un refus ne demande rien : elle reste en cours', async () => {
    const forme = await run('forme');
    for (const m of denied('tu-1', 'Bash', { command: 'ls' })) forme.emit(m);
    await settle();

    expect(await runsNow()).toMatchObject([{ id: 'forme', state: 'running' }]);
  });
});

// Les deux rythmes (note 0.16.0-controle-en-trois-points) : en mémoire avec le mode Vibe, la pause du relevé tenue arrête le
// moteur comme la bannière ; le rythme oublié avec l'agent. Le relevé de la pause : controllers/vibecoder (vibecoder-control.test.ts).
describe('les deux rythmes', () => {
  const agent = { id: 'a1' };
  const halted = async (...a: [] | [string]) => (await import('app/controllers')).vibeHalted(a[0] ?? 'a1');

  it('le rythme par défaut : pas d’express ; setExpress le règle, par agent', async () => {
    const { expressOn, setExpress } = await open();
    expect(expressOn('a1')).toBe(false);
    setExpress(agent, true);
    expect(expressOn('a1')).toBe(true);
    expect(expressOn('a2')).toBe(false);
    setExpress(agent, false);
    expect(expressOn('a1')).toBe(false);
  });

  it('closeRuns : le rythme oublié avec l’agent', async () => {
    const { closeRuns, expressOn, setExpress } = await open();
    setExpress(agent, true);
    closeRuns(agent);
    expect(expressOn('a1')).toBe(false);
  });

  it.each(['invariants', 'modules'] as const)('Vibe en cours, la pause « %s » au rythme par défaut : le moteur arrêté, hors Vibe aussitôt si rien ne travaille', async (pause) => {
    const { vibeOn, vibeStart, pauseVibe } = await open();
    vibeStart(agent);
    pauseVibe(agent, { pause });
    expect(vibeOn('a1')).toBe(false);
    expect(await halted()).toBe(false);   // la bannière : au repos, halted devient off
  });

  it('une pause tenue, le moteur au travail : halted (la porte agent refuse) ; la file jetée', async () => {
    const { vibeOn, vibeStart, pauseVibe, queueStart, queuedOf, runVibeAction } = await open();
    await noteValidated();
    vibeStart(agent);
    runVibeAction('new-request', { text: 'le moteur' });   // la conversation travaille : le repos n'arrive pas
    await settle();
    queueStart(agent, 'forme', {}, 'ponytail');

    pauseVibe(agent, { pause: 'invariants' });

    expect(vibeOn('a1')).toBe(false);
    expect(await halted()).toBe(true);
    expect(queuedOf('a1')).toEqual([]);
  });

  it('pas de pause, ou Vibe pas en cours : rien n’est arrêté', async () => {
    const { vibeOn, vibeStart, pauseVibe } = await open();
    vibeStart(agent);
    pauseVibe(agent, { pause: null });
    pauseVibe(agent, {});
    expect(vibeOn('a1')).toBe(true);

    const { vibeStop } = await import('app/controllers');
    vibeStop(agent);
    pauseVibe(agent, { pause: 'modules' });   // hors Vibe : rien à arrêter
    expect(await halted()).toBe(false);
    expect(vibeOn('a1')).toBe(false);
  });

  it('en express : les pauses invariants et modules ne sont pas tenues, celle de la note l’est', async () => {
    const { vibeOn, vibeStart, pauseVibe, setExpress, runVibeAction } = await open();
    runVibeAction('new-request', { text: 'le moteur' });
    await settle();
    vibeStart(agent);
    setExpress(agent, true);
    pauseVibe(agent, { pause: 'invariants' });
    pauseVibe(agent, { pause: 'modules' });
    expect(vibeOn('a1')).toBe(true);

    pauseVibe(agent, { pause: 'note' });
    expect(vibeOn('a1')).toBe(false);
    expect(await halted()).toBe(true);
  });

  it('relancé à une pause : elle n’est plus tenue, la suivante l’est ; la pause quittée est oubliée', async () => {
    const { vibeOn, vibeStart, pauseVibe, runVibeAction } = await open();
    runVibeAction('new-request', { text: 'le moteur' });
    await settle();

    vibeStart(agent, 'invariants');
    pauseVibe(agent, { pause: 'invariants' });
    expect(vibeOn('a1')).toBe(true);
    pauseVibe(agent, { pause: 'modules' });
    expect(vibeOn('a1')).toBe(false);

    // relancé après les invariants, le parcours quitte la pause (aucune), puis y revient : la pause est de nouveau tenue
    vibeStart(agent, 'invariants');
    pauseVibe(agent, { pause: null });
    pauseVibe(agent, { pause: 'invariants' });
    expect(vibeOn('a1')).toBe(false);
  });

  it('la pause d’un ✓ retiré, le moteur relancé d’une autre pause juste avant : tenue quand même, en express aussi', async () => {
    const { vibeOn, vibeStart, pauseVibe, setExpress, runVibeAction } = await open();
    runVibeAction('new-request', { text: 'le moteur' });
    await settle();
    vibeStart(agent, 'invariants');
    pauseVibe(agent, { pause: 'withdrawn:forme' });
    expect(vibeOn('a1')).toBe(false);
    expect(await halted()).toBe(true);

    setExpress(agent, true);
    vibeStart(agent, 'withdrawn:invariants');   // même relancé de cette pause-là
    pauseVibe(agent, { pause: 'withdrawn:invariants' });
    expect(vibeOn('a1')).toBe(false);
  });

  it('vibeStart sans pause (le moteur parti seul, une demande de l’orchestrateur) : aucune pause relancée', async () => {
    const { vibeOn, vibeStart, pauseVibe, runVibeAction } = await open();
    runVibeAction('new-request', { text: 'le moteur' });
    await settle();
    vibeStart(agent, 'modules');
    vibeStart(agent);
    pauseVibe(agent, { pause: 'modules' });
    expect(vibeOn('a1')).toBe(false);
  });
});

// Le correctif express (note 0.16.0-express-visible) : le contrôle de l'alignement (tests d'invariants du départ de la branche
// gelés, leur état comparé à la fin) et son avancement par l'étape de son fil (TodoWrite).
describe('le correctif express', () => {
  const OLD_INV = 'src/core/hello/tests/invariants/ancien.test.ts';
  const NEW_TEST = 'src/core/hello/tests/variants/nouveau.test.ts';
  const project = () => path.join(fake.userData, 'projet');
  // Un test d'invariant d'avant la branche (commité sur main, la branche rebasée dessus).
  const oldInvariant = () => {
    git(project(), 'checkout', '-q', 'main');
    write(path.join(project(), OLD_INV), "it('un ancien cas', () => {});\n");
    git(project(), 'add', '.');
    git(project(), 'commit', '-q', '-m', 'ancien invariant');
    git(project(), 'checkout', '-q', 'feat/0.9.0-essai');
    git(project(), 'rebase', '-q', 'main');
  };
  async function express() {
    oldInvariant();
    const { startRun } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const def = vibeActions(vibeLang(cfg)).find((d) => d.id === 'express-fix')!;
    expect(startRun(agentList(cfg)[0], def, { text: '/vibecoder:correctif fr out\nun petit changement', images: [] }, cfg)).toEqual({ ok: true });
    await settle();
    return turn('/vibecoder:correctif')!;
  }
  type Hook = (i: object, id: string, o: { signal: AbortSignal }) => Promise<Record<string, unknown> | undefined>;
  async function verdict(t: { options: Record<string, unknown> }, tool: string, input: object) {
    const hooks = (t.options.hooks as { PreToolUse: { hooks: Hook[] }[] }).PreToolUse.flatMap((g) => g.hooks);
    const out = await Promise.all(hooks.map((h) => h({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, tool_use_id: 't' }, 't', { signal: new AbortController().signal })));
    return out.some((a) => (a?.hookSpecificOutput as Record<string, unknown> | undefined)?.permissionDecision === 'deny') ? 'deny' : 'pass';
  }
  const expressRun = async () => (await runsNow()).find((r) => r.id === 'express-fix')!;
  const todo = (todos: { content: string; status: string }[], parent: string | null = null) =>
    ({ type: 'assistant', parent_tool_use_id: parent, message: { id: `td${Math.random()}`, content: [{ type: 'tool_use', id: `tu${Math.random()}`, name: 'TodoWrite', input: { todos } }] } });
  const item = (content: string, status: string) => ({ content, status });

  it('écrit dans un test d’invariant du départ : refusé ; un nouveau test : permis', async () => {
    const t = await express();
    expect(await verdict(t, 'Write', { file_path: path.join(project(), OLD_INV), content: 'x' })).toBe('deny');
    expect(await verdict(t, 'Edit', { file_path: path.join(project(), OLD_INV), old_string: 'a', new_string: 'b' })).toBe('deny');
    expect(await verdict(t, 'Write', { file_path: path.join(project(), NEW_TEST), content: 'x' })).toBe('pass');
    expect(await verdict(t, 'Write', { file_path: path.join(project(), 'src/core/hello/tests/invariants/nouveau.test.ts'), content: 'x' })).toBe('pass');
  });

  it('change un test d’invariant du départ par une commande : finie en échec, sa réponse nomme le fichier', async () => {
    const t = await express();
    write(path.join(project(), OLD_INV), "it('vert', () => {});\n");
    t.finish('PR ouverte');
    await settle();
    const run = await expressRun();
    expect(run.state).toBe('failed');
    expect(run.reply).toContain(OLD_INV);
    expect(run.reply).toContain('PR ouverte');
  });

  it('arrêtée après avoir changé un test d’invariant du départ : sa réponse nomme le fichier', async () => {
    const t = await express();
    write(path.join(project(), OLD_INV), "it('vert', () => {});\n");
    await (await import('app/controllers')).vibeRunOp('express-fix', 'stop');
    await settle();
    expect(t.interrupted).toBe(true);
    const run = await expressRun();
    expect(run.state).toBe('stopped');
    expect(run.reply).toContain(OLD_INV);
  });

  it('un nouveau test écrit par une commande, rien d’autre changé : faite', async () => {
    const t = await express();
    write(path.join(project(), NEW_TEST), "it('rouge', () => {});\n");
    t.finish('PR ouverte');
    await settle();
    expect(await expressRun()).toMatchObject({ state: 'done', reply: 'PR ouverte' });
  });

  it('un TodoWrite « Code » en cours : l’avancement de la course dit Code, sans vague ni total', async () => {
    const t = await express();
    expect((await expressRun()).progress).toBeUndefined();   // sans étape : aucun « vague 0 »
    t.emit(todo([item('Test', 'completed'), item('Code', 'in_progress'), item('PR', 'pending')]));
    await settle();
    expect((await expressRun()).progress).toEqual({ wave: 0, done: 0, total: 0, fixes: 0, opus: false, stage: 'Code' });
    t.emit(todo([item('Test', 'completed'), item('Code', 'completed'), item('Vérifications', 'in_progress')]));
    await settle();
    expect((await expressRun()).progress?.stage).toBe('Vérifications');
  });

  it('un TodoWrite sans tâche en cours après une étape : plus d’avancement', async () => {
    const t = await express();
    t.emit(todo([item('Test', 'in_progress')]));
    await settle();
    expect((await expressRun()).progress?.stage).toBe('Test');
    t.emit(todo([item('Test', 'completed')]));
    await settle();
    expect((await expressRun()).progress).toBeUndefined();
  });

  it('le TodoWrite d’un sous-agent : l’étape ne change pas', async () => {
    const t = await express();
    t.emit(todo([item('Test', 'in_progress')]));
    t.emit(todo([item('Code', 'in_progress')], 'tu-agent'));
    await settle();
    expect((await expressRun()).progress?.stage).toBe('Test');
  });

  it('arrêtée en route : l’étape atteinte reste', async () => {
    const t = await express();
    t.emit(todo([item('Code', 'in_progress')]));
    await settle();
    await (await import('app/controllers')).vibeRunOp('express-fix', 'stop');
    await settle();
    expect(await expressRun()).toMatchObject({ state: 'stopped', progress: { stage: 'Code' } });
  });

  it('l’action modules : son avancement comme avant (vague, total d’au départ), l’étape en plus si le fil la dit', async () => {
    const { startRun, runsOf } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const agent = agentList(cfg)[0];
    startRun(agent, vibeActions(vibeLang(cfg)).find((d) => d.id === 'modules')!, { text: '/vibecoder:modules', images: [] }, cfg);
    await settle();
    const modules = turn('/vibecoder:modules')!;
    modules.emit({ type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Agent', input: {} }] } });
    await settle();
    expect(runsOf(agent).find((r) => r.id === 'modules')?.progress).toEqual({ wave: 1, done: 0, total: 0, fixes: 0, opus: false });
    modules.emit(todo([item('Vague', 'in_progress')]));
    await settle();
    expect(runsOf(agent).find((r) => r.id === 'modules')?.progress).toEqual({ wave: 1, done: 0, total: 0, fixes: 0, opus: false, stage: 'Vague' });
  });

  it('une autre action sans étape : aucun avancement, même après un appel d’Agent', async () => {
    const { runVibeAction, runsOf } = await open();
    runVibeAction('forme', {});
    await settle();
    turn('/vibecoder:forme')!.emit({ type: 'assistant', message: { id: 'm1', content: [{ type: 'tool_use', id: 't1', name: 'Agent', input: {} }] } });
    await settle();
    expect(runsOf({ id: 'a1' }).find((r) => r.id === 'forme')?.progress).toBeUndefined();
  });
});

// Express+ (note 0.16.0-express-plus) : un troisième rythme, en mémoire, oublié avec l'agent ; la course de note, design-check et
// answers garde le modèle et l'effort du skill ou de l'agent, comme aux autres rythmes (note 0.16.0-express-plus-sans-opus-max).
describe('Express+', () => {
  const agent = { id: 'a1' };
  // Une course de l'action `id` ; `model` : celui de l'agent (opus, effort high, dans config.json, sinon).
  async function run(id: string, text: string, rhythm: boolean | 'plus', model?: string) {
    const { startRun, setExpress } = await open();
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const def = vibeActions(vibeLang(cfg)).find((d) => d.id === id)!;
    setExpress(agent, rhythm);
    expect(startRun({ ...agentList(cfg)[0], ...(model && { model }) }, def, { text, images: [] }, cfg)).toEqual({ ok: true });
    await settle();
    return turn(text.split(' ')[0])!.options;
  }

  it('setExpress « plus » : expressPlusOn et expressOn vrais', async () => {
    const { expressOn, expressPlusOn, setExpress } = await open();
    expect(expressPlusOn('a1')).toBe(false);
    setExpress(agent, 'plus');
    expect(expressPlusOn('a1')).toBe(true);
    expect(expressOn('a1')).toBe(true);
    expect(expressPlusOn('a2')).toBe(false);   // par agent
  });

  it.each([
    ['plus puis true : expressOn vrai, expressPlusOn faux', ['plus', true], true, false],
    ['plus puis false : les deux faux', ['plus', false], false, false],
    ['true seul : jamais Express+', [true], true, false],
  ] as const)('%s', async (_name, settings, express, plus) => {
    const { expressOn, expressPlusOn, setExpress } = await open();
    for (const s of settings) setExpress(agent, s);
    expect(expressOn('a1')).toBe(express);
    expect(expressPlusOn('a1')).toBe(plus);
  });

  it('closeRuns : Express+ oublié', async () => {
    const { closeRuns, expressOn, expressPlusOn, setExpress } = await open();
    setExpress(agent, 'plus');
    closeRuns(agent);
    expect(expressPlusOn('a1')).toBe(false);
    expect(expressOn('a1')).toBe(false);
  });

  it.each([['Express+', 'plus'], ['express seul', true], ['rythme par défaut', false]] as const)('%s : la course design-check garde son modèle et son effort', async (_name, rhythm) => {
    expect(await run('design-check', '/vibecoder:conception fr out', rhythm, 'sonnet')).toMatchObject({ model: 'sonnet', effort: 'high' });
  });

  it('Express+ : note garde son modèle et son effort', async () => {
    expect(await run('note', '/vibecoder:note fr out une note', 'plus', 'sonnet')).toMatchObject({ model: 'sonnet', effort: 'high' });
  });

  it('Express+, l’agent sur Fable (le choix de l’utilisateur) : note garde Fable, effort inchangé', async () => {
    expect(await run('note', '/vibecoder:note fr out une note', 'plus', 'fable')).toMatchObject({ model: 'fable', effort: 'high' });
  });

  it('Express+ : une autre course (forme) inchangée', async () => {
    expect(await run('forme', '/vibecoder:forme fr out', 'plus', 'sonnet')).toMatchObject({ model: 'sonnet', effort: 'high' });
  });
});

// L'appli enchaîne les étapes (note 0.16.0-appli-enchaine-etapes) : le moteur en route, l'avis de fin d'une course est gardé,
// jamais envoyé seul (chacun réveillerait la conversation) ; takeNotices les rend une fois, dans l'ordre. Une question ouverte
// au questionnaire garde le moteur en route sans qu'il lance rien (la note validée, le moteur attend).
describe('les avis de fin gardés, le moteur en route', () => {
  async function twoRuns() {
    const controllers = await open();
    await noteValidated();
    write(path.join(out, 'questions.md'), '## 1. Une question ?\n');
    controllers.vibeStart({ id: 'a1' });
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const defs = vibeActions(vibeLang(cfg));
    const agent = agentList(cfg)[0];
    for (const id of ['ponytail', 'ci']) controllers.startRun(agent, defs.find((d) => d.id === id)!, { text: `/vibecoder:${id}`, images: [] }, cfg);
    await settle();
    return controllers;
  }
  const notices = () => fake.turns.filter((t) => t.text.startsWith('VibeCoder'));

  it('une course finie, le moteur en route : aucun message à la conversation, même libre', async () => {
    const { vibeOn } = await twoRuns();
    turn('/vibecoder:ponytail')!.finish('a');
    await settle();
    expect(vibeOn('a1')).toBe(true);
    expect(notices()).toEqual([]);
  });

  it('takeNotices : les avis dans l’ordre, puis vide', async () => {
    const { takeNotices } = await twoRuns();
    turn('/vibecoder:ponytail')!.finish('a');
    await settle();
    turn('/vibecoder:ci')!.finish('b');
    await settle();
    const taken = takeNotices('a1');
    expect(taken).toHaveLength(2);
    expect(taken[0]).toMatch(/— a\.$/);
    expect(taken[1]).toMatch(/— b\.$/);
    expect(takeNotices('a1')).toEqual([]);
    expect(takeNotices('inconnu')).toEqual([]);
  });

  it('gardés, puis le moteur arrêté à une pause : toujours rien d’envoyé, les avis restent à prendre', async () => {
    const { takeNotices, vibeOn, vibeStop } = await twoRuns();
    turn('/vibecoder:ponytail')!.finish('a');
    await settle();
    vibeStop({ id: 'a1' });
    await settle();
    expect(vibeOn('a1')).toBe(false);
    expect(notices()).toEqual([]);
    expect(takeNotices('a1')).toHaveLength(1);
  });

  it('l’agent oublié (closeRuns) : ses avis gardés aussi', async () => {
    const { closeRuns, takeNotices } = await twoRuns();
    turn('/vibecoder:ponytail')!.finish('a');
    await settle();
    closeRuns({ id: 'a1' });
    expect(takeNotices('a1')).toEqual([]);
  });

  it('une course finie après Arrêter, une autre encore en cours (arrêté, pas au repos) : l’avis est gardé aussi, rien d’envoyé', async () => {
    const { takeNotices, vibeStop } = await twoRuns();
    vibeStop({ id: 'a1' });
    turn('/vibecoder:ponytail')!.finish('a');
    await settle();
    expect(notices()).toEqual([]);
    expect(takeNotices('a1')).toHaveLength(1);
  });

  it('le moteur pas en route : l’avis part comme avant, une fois la conversation libre (I-25)', async () => {
    const { runVibeAction } = await open();
    runVibeAction('new-request', { text: 'une question' });
    runVibeAction('forme', {});
    await settle();
    turn('/vibecoder:forme')!.finish('Forme posée');
    await settle();
    expect(notices()).toEqual([]);   // la conversation travaille encore
    request('une question')!.finish('réponse');
    await settle();
    expect(notices()).toHaveLength(1);
  });
});

// Les courses suivent leur branche (note fix/0.16.0-parcours-entre-tickets) : Run.branch, celle du dernier relevé de l'agent à
// son départ ; la base quittée pour la branche que Rédiger la note crée, ses courses la suivent ; une autre branche quittée,
// rien n'est oublié (le parcours ne compte que celles de sa branche : ofBranch).
describe('les courses suivent leur branche', () => {
  const A = 'feat/0.9.0-essai';
  let repoDir = '';
  const branchOf = async () => (await runsNow()).map((r) => [r.id, r.branch ?? null]);
  // Le dossier de l'agent sur `name` (créée si besoin), le relevé refait à neuf.
  async function checkout(name: string) {
    const { refreshVibe } = await import('app/controllers');
    try { git(repoDir, 'checkout', '-q', name); } catch { git(repoDir, 'checkout', '-q', '-b', name); }
    await refreshVibe({ now: true, fresh: true });
    await settle();
  }
  async function start(id: string) {
    const { startRun } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const def = vibeActions(vibeLang(cfg)).find((d) => d.id === id)!;
    expect(startRun(agentList(cfg)[0], def, { text: `/vibecoder:${id}`, images: [] }, cfg)).toEqual({ ok: true });
    await settle();
  }
  beforeEach(() => { repoDir = path.join(fake.userData, 'projet'); });

  it('une course retient la branche du dernier relevé de l’agent, une autre branche quittée ne l’oublie pas', async () => {
    await open();
    await start('modules');
    expect(await branchOf()).toEqual([['modules', A]]);
    await checkout('feat/b');
    turn('/vibecoder:modules')!.finish('fait');   // passée sur B, finie ensuite
    await settle();
    expect(await branchOf()).toEqual([['modules', A]]);
    const { ofBranch } = await import('core/vibecoder');
    expect(ofBranch(await runsNow(), 'feat/b')).toEqual([]);
  });

  it('partie de la base, la note crée feat/x : la course compte sur feat/x', async () => {
    await open();
    await checkout('main');
    await start('forme');
    expect(await branchOf()).toEqual([['forme', 'main']]);
    await checkout('feat/x');
    expect(await branchOf()).toEqual([['forme', 'feat/x']]);
  });

  it('A quittée puis reprise : ses courses comptent de nouveau sur A', async () => {
    await open();
    await start('modules');
    turn('/vibecoder:modules')!.finish('fait');   // finie sur A : forgetStepRuns l'oubliait en la quittant
    await settle();
    await checkout('feat/b');
    await checkout(A);
    const { ofBranch } = await import('core/vibecoder');
    expect(ofBranch(await runsNow(), A).map((r) => [r.id, r.branch])).toEqual([['modules', A]]);
  });

  it('une course d’une autre branche reste à l’onglet Actions (runsOf, VibeView.runs)', async () => {
    const { lastView } = await open();
    await start('ponytail');
    await checkout('feat/b');
    expect((await runsNow()).map((r) => r.id)).toEqual(['ponytail']);
    expect(lastView('a1')!.runs).toMatchObject([{ id: 'ponytail', branch: A }]);
  });

  it('la base quittée : seules les courses nées sur la base suivent, celles d’une autre branche gardent la leur', async () => {
    await open();
    await start('ponytail');          // née sur A
    turn('/vibecoder:ponytail')!.finish('a');
    await settle();
    await checkout('main');
    await start('ci');                // née sur la base
    await checkout('feat/x');
    expect((await branchOf()).sort()).toEqual([['ci', 'feat/x'], ['ponytail', A]]);
  });

  it('branche inconnue au départ (aucun relevé) : null, et la base quittée n’y touche pas', async () => {
    const { startRun, rebranchRuns } = await import('app/controllers');
    const { loadConfig, vibeActions } = await import('app/settings');
    const { agentList, vibeLang } = await import('core/config');
    const cfg = loadConfig();
    const def = vibeActions(vibeLang(cfg)).find((d) => d.id === 'ci')!;
    expect(startRun(agentList(cfg)[0], def, { text: '/vibecoder:ci', images: [] }, cfg)).toEqual({ ok: true });
    rebranchRuns('a1', 'main', 'feat/x');
    expect(await branchOf()).toEqual([['ci', null]]);
  });

  it('rebranchRuns ne touche que l’agent donné', async () => {
    const { rebranchRuns } = await open();
    await checkout('main');
    await start('ci');
    rebranchRuns('a2', 'main', 'feat/x');
    expect(await branchOf()).toEqual([['ci', 'main']]);
    rebranchRuns('a1', 'main', 'feat/x');
    expect(await branchOf()).toEqual([['ci', 'feat/x']]);
  });
});
