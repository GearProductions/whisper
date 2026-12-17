// Variants des agents : removeAgent (synchrone) oublie l'agent, le dossier d'un
// robot de PR, et laisse leur parent aux enfants. Le signal des courses
// (note fix/0.11.0-vibecoder-invariants-existants-et-courses) : l'état de
// l'agent par-dessus sa conversation au repos ; showAgent (id vérifié) ;
// la liste du sélecteur envoyée au panneau, et ce qui t'attend (0.16.0, note un-agent-t-attend) : la notification
// du système (une par passage en attente), le bip, le compteur de l'icône, le relevé des autres agents et celui du lancement ;
// et Mes PR dans la liste (0.16.0, note mes-pr) : les PR dans agents:state, la notification d'une PR sans agent qui attend,
// le compteur, showPrs au clic. Les listes de PR arrivent par surveyMyPrs, la réponse de gh réglée par le cas.
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur
// disque) ; faux : Electron (fenêtres qui relèvent ce qu'on leur envoie), gh (githubReader), le signal
// des courses de chaque agent (runSignalOf, variants dans runs.test.ts), le SDK (chaque processus lancé
// relève la consigne et l'env reçus, et finit chaque tour aussitôt), le dernier relevé de chaque agent (lastView) et
// les relevés des agents (surveyQuiet, surveyAgent : rendent ce que `survey` décide, à la main ou aussitôt, variants dans vibecoder.test.ts) ;
// le socket est le vrai (port 0), son serveur relevé pour comparer le jeton de l'écran.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentsState } from 'shared/bridge';
import type { GhMyPr } from 'technicals/github';
import { phrases } from 'shared/status-line';
import { quiet } from 'app/tests/harness';

const fake = vi.hoisted(() => {
  class Win {
    sent: [string, unknown][] = [];
    bounds = { x: 500, y: 500, width: 64, height: 64 };
    webContents = { send: (ch: string, payload?: unknown) => { this.sent.push([ch, payload]); }, on: () => {} };
    on() { return this; } once() { return this; }
    getBounds() { return this.bounds; } setBounds(b: typeof this.bounds) { this.bounds = b; }
    focused = false;
    isFocused() { return this.focused; }
    isVisible() { return false; } isDestroyed() { return false; } isMinimized() { return false; }
    minimized = false;
    minimize() { this.minimized = true; }
    setResizable() {} show() {} focus() {} hide() {} showInactive() {}
  }
  class Notif {
    static shown: Notif[] = [];
    handlers: Record<string, () => void> = {};
    constructor(public opts: { title: string; body: string }) {}
    static isSupported() { return true; }
    on(ev: string, fn: () => void) { this.handlers[ev] = fn; }
    show() { Notif.shown.push(this); }
  }
  return { Win, Notif, userData: '', signals: {} as Record<string, string>, shown: [] as string[], tasks: {} as Record<string, number>,
    views: {} as Record<string, { flow: string; steps: never[]; questions: never[] }>, launched: [] as string[],
    turnEnvs: [] as (Record<string, string | undefined> | undefined)[], servers: [] as { port: number; token: string }[],
    badge: [] as number[], surveyed: [] as string[],
    survey: (async () => null) as (id: string) => Promise<unknown> };
});

vi.mock('electron', () => ({
  app: { getPath: () => fake.userData, setBadgeCount: (n: number) => { fake.badge.push(n); return true; } },
  BrowserWindow: fake.Win,
  screen: { getDisplayMatching: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) },
  Notification: fake.Notif,
  shell: {}, dialog: {}, clipboard: {}, nativeImage: {},
}));

// Le SDK : un processus lancé relève la consigne ajoutée au prompt système, chaque message finit son tour.
vi.mock('technicals/socket', async (original) => {
  const real = await original<typeof import('technicals/socket')>();
  return { ...real, listen: async (...a: Parameters<typeof real.listen>) => { const s = await real.listen(...a); fake.servers.push(s); return s; } };
});

vi.mock('technicals/paths', async (original) => ({
  ...await original<typeof import('technicals/paths')>(),
  resourcePath: (name: string) => `${process.cwd()}/resources/${name}`,
}));

vi.mock('technicals/claude', () => ({
  launcher: () => ({ executable: 'claude' }),
  loadSdk: async () => ({
    getSessionInfo: async () => null, getSessionMessages: async () => [],
    query: ({ prompt, options }: { prompt: AsyncIterable<unknown>; options: { systemPrompt: { append?: string }; env?: Record<string, string | undefined> } }) => {
      fake.launched.push(options.systemPrompt.append ?? '');
      fake.turnEnvs.push(options.env);   // la sonde (/context) n'a jamais d'env : le tour est le premier
      return Object.assign((async function* run() {
        for await (const _ of prompt) yield { type: 'result', subtype: 'success', is_error: false, result: 'ok' };
      }()), { setPermissionMode: async () => {}, setModel: async () => {}, interrupt: async () => {}, rewindFiles: async () => ({}) });
    },
  }),
}));

// gh : la réponse de `gh pr list --author @me` (réglée par le cas ; null : gh en échec).
const gh = vi.hoisted(() => ({ reply: [] as unknown[] | null }));
vi.mock('technicals/github', async (original) => ({
  ...await original<typeof import('technicals/github')>(),
  ghRun: (dir: string) => dir,
  githubReader: () => ({
    myPrs: async () => gh.reply,
    prForBranch: async () => null, prState: async () => null, prPeople: async () => null, openPrs: async () => null, login: async () => null,
  }),
}));

vi.mock('app/controllers/vibecoder', async (orig) => ({
  ...(await orig<object>()), lastView: (id: string) => fake.views[id] ?? null,
  surveyQuiet: (a: { id: string }) => { fake.surveyed.push(a.id); return fake.survey(a.id); },
  surveyAgent: (a: { id: string }) => { fake.surveyed.push(a.id); return fake.survey(a.id); },
}));

vi.mock('app/controllers/runs', async (orig) => ({
  ...(await orig<object>()), runSignalOf: (id: string) => fake.signals[id] ?? null,
  runsShown: (id: string) => { fake.shown.push(id); }, runTasksOf: (id: string) => fake.tasks[id] ?? 0,
}));

const write = (file: string, content: string) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); };
const AGENT = { model: '', effort: '', mode: 'default', sessionId: null };
let repo = '';
let wt = '';
let pr = '';

beforeEach(() => {
  vi.resetModules();
  fake.signals = {};
  fake.shown = [];
  fake.tasks = {};
  fake.views = {};
  fake.launched = [];
  fake.turnEnvs = [];
  fake.servers = [];
  fake.badge = [];
  fake.surveyed = [];
  fake.survey = async (id) => fake.views[id] ?? null;
  fake.Notif.shown = [];
  fake.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-agents-'));
  repo = path.join(fake.userData, 'projet');
  wt = path.join(fake.userData, 'wt', 'essai');
  pr = path.join(fake.userData, 'wt', 'pr-12');
  write(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/master\n');
  write(path.join(repo, '.git', 'worktrees', 'essai', 'HEAD'), 'ref: refs/heads/feat/essai\n');
  write(path.join(wt, '.git'), `gitdir: ${path.join(repo, '.git', 'worktrees', 'essai')}\n`);
  write(path.join(fake.userData, 'config.json'), JSON.stringify({
    agentSelected: 'a1',
    agents: [
      { ...AGENT, id: 'a1', name: 'projet', dir: repo },
      { ...AGENT, id: 'a2', name: 'essai', dir: wt, parent: { id: 'a1' } },
      { ...AGENT, id: 'a3', name: 'PR #12', dir: pr, temp: { parent: 'a1', pr: 12 } }, // ancien format
    ],
    agentFolders: [{ dir: repo, color: '#22c55e' }, { dir: wt, color: '#3b82f6' }, { dir: pr, color: '#22c55e' }],
  }));
});

describe('removeAgent', () => {
  it('removeAgent du parent : la sélection part, ses enfants restent avec leur parent, en agents ordinaires', async () => {
    const { removeAgent } = await import('app/controllers');
    await removeAgent('a1');
    const { loadConfig } = await import('app/settings');
    const cfg = loadConfig();
    expect(cfg.agentSelected).toBeNull();
    expect(cfg.agents.map((a) => [a.id, a.parent ?? a.temp])).toEqual([['a2', { id: 'a1' }], ['a3', { parent: 'a1', pr: 12 }]]);
    expect(cfg.agentFolders).toEqual([{ dir: repo, color: '#22c55e' }, { dir: wt, color: '#3b82f6' }, { dir: pr, color: '#22c55e' }]);
  });

  it('removeAgent d’un enfant : le dossier d’un agent de PR quitte les favoris, celui d’un enfant sans PR reste', async () => {
    const { removeAgent } = await import('app/controllers');
    await removeAgent('a3');
    await removeAgent('a2');
    await removeAgent('inconnu');
    const { loadConfig } = await import('app/settings');
    expect(loadConfig().agents.map((a) => a.id)).toEqual(['a1']);
    expect(loadConfig().agentFolders).toEqual([{ dir: repo, color: '#22c55e' }, { dir: wt, color: '#3b82f6' }]);
  });
});

describe('showAgent', () => {
  it.each(['asking', 'done', 'failed'])('showAgent : une course %s, le panneau montre l’agent', async (signal) => {
    fake.signals = { a2: signal };
    const { state } = await import('app/state');
    state.panel = new fake.Win() as never;
    const { showAgent } = await import('app/controllers');
    showAgent('a2');
    expect(state.convView?.agentId).toBe('a2');
  });

  it('showAgent : un id inconnu (ou qui n’est pas un id) est ignoré', async () => {
    const { state } = await import('app/state');
    state.panel = new fake.Win() as never;
    const { showAgent } = await import('app/controllers');
    showAgent('inconnu'); showAgent({ dir: '/etc' }); showAgent(undefined);
    expect(state.convView).toBeFalsy();
  });
});

describe('l’agent affiché retiré', () => {
  it('le premier qui reste prend sa place et devient l’agent retenu ; plus aucun : l’accueil, la fenêtre n’est jamais réduite', async () => {
    const { state } = await import('app/state');
    const win = new fake.Win();
    state.panel = win as never;
    const { removeAgent, showAgent } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    const shown = () => win.sent.filter(([ch]) => ch === 'agents:state').at(-1)?.[1] as AgentsState;
    showAgent('a1');
    removeAgent('a1');
    expect(state.convView?.agentId).toBe('a2');
    expect(loadConfig().agentSelected).toBe('a2');
    expect(shown().shown).toBe('a2');
    removeAgent('a3');   // un autre : l’affiché ne bouge pas
    expect(state.convView?.agentId).toBe('a2');
    removeAgent('a2');
    expect(state.convView).toBeNull();
    expect(shown()).toMatchObject({ shown: null, agents: [] });
    expect(win.minimized).toBe(false);
  });
});

describe('la liste du panneau', () => {
  async function panel() {
    const { state } = await import('app/state');
    const win = new fake.Win();
    state.panel = win as never;
    const { pushAgents } = await import('app/controllers');
    return { state, win, pushAgents, last: () => win.sent.filter(([ch]) => ch === 'agents:state').at(-1)?.[1] as AgentsState };
  }

  it('pushAgents : le panneau reçoit la liste (famille) et l’affiché', async () => {
    const { win, pushAgents, last, state } = await panel();
    state.convView = { agentId: 'a2', sessionId: null };
    pushAgents();
    expect(last().shown).toBe('a2');
    expect(last().agents.map((a) => [a.id, a.title, a.branch, a.parent, a.activity])).toEqual([
      ['a1', 'main', 'master', null, 'idle'], ['a2', 'worktree', 'feat/essai', 'a1', 'idle'], ['a3', 'pr', null, 'a1', 'idle'],
    ]);
    expect(win.sent.some(([ch]) => ch === 'agents:state')).toBe(true);
  });

  it('un autre agent échoue, fenêtre sans le focus : notification du système ; le clic le montre', async () => {
    const { state, pushAgents } = await panel();
    state.convView = { agentId: 'a1', sessionId: null };
    pushAgents();
    fake.signals = { a2: 'failed' };
    pushAgents();
    expect(fake.Notif.shown.map((n) => n.opts)).toEqual([{ title: 'essai', body: phrases('fr').wait.failed }]);
    fake.Notif.shown[0].handlers.click();
    expect(state.convView?.agentId).toBe('a2');
  });

  it('l’agent affiché : ses courses passent par runsShown, pas celles des autres', async () => {
    const { state, pushAgents } = await panel();
    state.convView = { agentId: 'a2', sessionId: null };
    pushAgents();
    expect(new Set(fake.shown)).toEqual(new Set(['a2']));
  });

  it('sa conversation lue (une ancienne session aussi) : ses courses passent par runsShown ; rien d’affiché : aucune', async () => {
    const { state, pushAgents } = await panel();
    state.convView = { agentId: 'a1', sessionId: 's-ancienne' };
    pushAgents();
    expect(fake.shown).toContain('a1');
    fake.shown = [];
    state.convView = null;
    pushAgents();
    expect(fake.shown).toEqual([]);
  });

  it('tasks : celles de la conversation plus celles des courses (runTasksOf)', async () => {
    const { state, pushAgents, last } = await panel();
    state.convView = { agentId: 'a1', sessionId: null };
    fake.tasks = { a2: 2 };
    pushAgents();
    expect(last().agents.map((a) => [a.id, a.tasks ?? 0])).toEqual([['a1', 0], ['a2', 2], ['a3', 0]]);
  });

  it('une course qui travaille ne vaut pas de notification du système', async () => {
    const { state, pushAgents } = await panel();
    state.convView = { agentId: 'a1', sessionId: null };
    pushAgents();
    fake.signals = { a2: 'working' };
    pushAgents();
    expect(fake.Notif.shown).toEqual([]);
  });
});

describe('un agent t’attend (note 0.16.0-un-agent-t-attend)', () => {
  const WAIT = phrases('fr').wait.question;
  // Un relevé dont la ligne d'état attend l'utilisateur (une question ouverte), et un qui n'attend personne.
  const asks = { flow: 'create', lang: 'fr', steps: [], note: { filled: true }, questions: [{ n: 1, text: 'Quel nom ?', options: [] }] };
  const calm = { flow: 'create', lang: 'fr', steps: [], note: null, questions: [] };
  // Un relevé qui ne rend que quand le cas le décide : release(id, view) le pose (lastView) et le rend.
  const held: Record<string, (view: unknown) => void> = {};
  const hold = () => {
    const pending = new Map<string, Promise<unknown>>();   // un relevé par agent à la fois, comme surveyQuiet
    fake.survey = (id) => pending.get(id) ?? pending.set(id, new Promise((resolve) => {
      held[id] = (view) => { fake.views[id] = view as never; pending.delete(id); resolve(view); };
    })).get(id)!;
  };

  async function panel(shown: string | null = 'a1', focused = true) {
    const { state } = await import('app/state');
    const win = new fake.Win();
    win.focused = focused;
    state.panel = win as never;
    state.convView = shown ? { agentId: shown, sessionId: null } : null;
    const c = await import('app/controllers');
    const states = () => win.sent.filter(([ch]) => ch === 'agents:state').map(([, p]) => p as AgentsState);
    return { ...c, state, win, states, last: () => states().at(-1)! };
  }
  const titles = () => fake.Notif.shown.map((n) => [n.opts.title, n.opts.body]);

  it('un autre agent passe en attente, fenêtre au focus : une notification (son nom, sa phrase) ; beep dans agents:state', async () => {
    const { pushAgents, states } = await panel();
    pushAgents();
    fake.signals = { a2: 'asking' };
    pushAgents();
    expect(titles()).toEqual([['essai', WAIT]]);
    expect(states().map((s) => s.beep)).toEqual([undefined, true]);
    expect(states().at(-1)!.agents.map((a) => [a.id, a.activity])).toEqual([['a1', 'idle'], ['a2', 'waiting'], ['a3', 'idle']]);
  });

  it('le même passage, deux envois de la liste : une seule notification, un seul beep', async () => {
    const { pushAgents, states } = await panel();
    pushAgents();
    fake.signals = { a2: 'asking' };
    pushAgents();
    pushAgents();
    expect(fake.Notif.shown).toHaveLength(1);
    expect(states().map((s) => s.beep)).toEqual([undefined, true, undefined]);
  });

  it('l’affiché, fenêtre au focus : aucune notification, aucun beep ; sans le focus : une', async () => {
    const focus = await panel('a1', true);
    focus.pushAgents();
    fake.signals = { a1: 'asking' };
    focus.pushAgents();
    expect(fake.Notif.shown).toEqual([]);
    expect(focus.states().some((s) => s.beep)).toBe(false);
    expect(focus.last().agents[0].activity).toBe('waiting');   // il porte le repère, sans bruit

    vi.resetModules();
    const away = await panel('a1', false);
    fake.signals = {};
    away.pushAgents();
    fake.signals = { a1: 'asking' };
    away.pushAgents();
    expect(titles()).toEqual([['projet', WAIT]]);
    expect(away.last().beep).toBe(true);
  });

  it('le clic de la notification : l’agent est montré', async () => {
    const { pushAgents, state } = await panel();
    pushAgents();
    fake.signals = { a3: 'asking' };
    pushAgents();
    fake.Notif.shown[0].handlers.click();
    expect(state.convView?.agentId).toBe('a3');
  });

  it('le compteur : le nombre d’agents qui attendent, 0 quand plus aucun ; plus de repère sur un agent qui n’attend plus', async () => {
    const { pushAgents, last } = await panel();
    pushAgents();
    expect(fake.badge.at(-1)).toBe(0);
    fake.signals = { a2: 'asking', a3: 'failed' };
    pushAgents();
    expect(fake.badge.at(-1)).toBe(2);
    fake.signals = { a2: 'asking' };
    pushAgents();
    expect(fake.badge.at(-1)).toBe(1);
    expect(last().agents.map((a) => a.activity)).toEqual(['idle', 'waiting', 'idle']);
    fake.signals = {};
    pushAgents();
    expect(fake.badge.at(-1)).toBe(0);
    expect(last().agents.map((a) => a.activity)).toEqual(['idle', 'idle', 'idle']);
  });

  it('watchAgents : chaque agent relevé une fois ; un agent qui attendait porte son repère, compté, sans notification ni bip', async () => {
    fake.views = { a2: asks as never, a3: calm as never };
    const { watchAgents, pushAgents, states, last } = await panel();
    await watchAgents();
    expect([...new Set(fake.surveyed)].sort()).toEqual(['a1', 'a2', 'a3']);
    expect(fake.surveyed).toHaveLength(3);
    expect(last().agents.map((a) => [a.id, a.activity, a.detail])).toEqual([
      ['a1', 'idle', null], ['a2', 'waiting', phrases('fr').line.questions(1)], ['a3', 'idle', null]]);
    expect(fake.badge.at(-1)).toBe(1);
    expect(fake.Notif.shown).toEqual([]);
    expect(states().some((s) => s.beep)).toBe(false);
    pushAgents();   // la suite : ce qui attendait déjà n'est pas un passage
    expect(fake.Notif.shown).toEqual([]);
    fake.signals = { a3: 'asking' };   // un vrai passage, après le lancement : notifié
    pushAgents();
    expect(titles()).toEqual([['PR #12', WAIT]]);
    expect(last().beep).toBe(true);
  });

  it('watchAgents : avant sa fin, aucun événement, même si la liste repart et qu’un agent attend', async () => {
    hold();
    const { watchAgents, pushAgents, states } = await panel();
    const done = watchAgents();
    pushAgents();
    fake.signals = { a3: 'asking' };
    pushAgents();
    expect(fake.Notif.shown).toEqual([]);
    for (const id of ['a1', 'a2', 'a3']) held[id](calm);
    await done;
    expect(fake.Notif.shown).toEqual([]);
    expect(states().some((s) => s.beep)).toBe(false);
    expect(fake.badge.at(-1)).toBe(1);
  });

  it('le signal des courses seul : une course finie et lue, rien ; en échec, la phrase de l’échec ; qui travaille, rien à attendre', async () => {
    const { pushAgents, last } = await panel();
    pushAgents();
    fake.signals = { a2: 'done' };
    pushAgents();
    expect(last().agents[1]).toMatchObject({ activity: 'idle', detail: null });
    expect(fake.badge.at(-1)).toBe(0);
    expect(fake.Notif.shown).toEqual([]);
    expect(last().beep).toBeUndefined();
    fake.signals = { a2: 'failed' };
    pushAgents();
    expect(last().agents[1]).toMatchObject({ activity: 'waiting', detail: phrases('fr').wait.failed });
    expect(titles()).toEqual([['essai', phrases('fr').wait.failed]]);
    fake.signals = { a2: 'working' };
    pushAgents();
    expect(last().agents[1]).toMatchObject({ activity: 'working', detail: null });
    expect(fake.badge.at(-1)).toBe(0);
  });

  it('un tour fini d’un autre agent : il est relevé (pas l’affiché, pas ceux qui n’ont pas bougé) ; la liste repart dès maintenant, puis au retour du relevé', async () => {
    hold();
    const { pushAgents, states, last } = await panel();
    fake.signals = { a2: 'working' };   // sa course travaille ; elle finit : son robot bouge
    pushAgents();
    fake.signals = {};
    pushAgents();
    expect(fake.surveyed).toEqual(['a2']);
    expect(states()).toHaveLength(2);   // la liste n'attend pas le relevé
    expect(last().agents[1].activity).toBe('idle');
    held.a2(asks);
    await vi.waitFor(() => expect(states()).toHaveLength(3));
    expect(last().agents[1].activity).toBe('waiting');
    expect(titles()).toEqual([['essai', phrases('fr').line.questions(1)]]);
    expect(last().beep).toBe(true);
    expect(fake.surveyed).toEqual(['a2']);   // le retour du relevé ne relance pas de relevé
  });

  it('deux envois pendant un relevé : un seul relevé, une seule notification à son retour', async () => {
    hold();
    const { pushAgents } = await panel();
    fake.signals = { a2: 'working' };
    pushAgents();
    fake.signals = {};
    pushAgents();
    pushAgents();
    pushAgents();
    expect(fake.surveyed).toEqual(['a2']);
    held.a2(asks);
    await vi.waitFor(() => expect(fake.Notif.shown).toHaveLength(1));
    await Promise.resolve();
    expect(fake.Notif.shown).toHaveLength(1);
  });

  it('un relevé qui rend après que l’agent est devenu l’affiché : son repère, sans notification', async () => {
    hold();
    const { pushAgents, state, last, states } = await panel();
    fake.signals = { a2: 'working' };
    pushAgents();
    fake.signals = {};
    pushAgents();
    state.convView = { agentId: 'a2', sessionId: null };
    held.a2(asks);
    await vi.waitFor(() => expect(last().agents[1].activity).toBe('waiting'));
    expect(fake.Notif.shown).toEqual([]);
    expect(states().some((s) => s.beep)).toBe(false);
  });

  it('un relevé qui échoue (null) : la liste ne repart pas pour rien', async () => {
    const { pushAgents, states } = await panel();
    pushAgents();
    fake.signals = { a2: 'working' };
    pushAgents();
    await Promise.resolve();
    await Promise.resolve();
    expect(states()).toHaveLength(2);
  });

  it('l’affiché n’est jamais relevé par un événement (le panneau le relève) : seulement les autres', async () => {
    const { pushAgents } = await panel('a2');
    pushAgents();
    fake.signals = { a2: 'working' };
    pushAgents();
    expect(fake.surveyed).toEqual([]);
  });
});

describe('Mes PR dans la liste des agents (note 0.16.0-mes-pr)', () => {
  const pr = (number: number, o: Partial<GhMyPr> = {}): GhMyPr => ({
    number, title: `PR ${number}`, head: `feat/${number}`, draft: false, mergeable: 'MERGEABLE',
    ci: { state: 'pending', failed: [] }, reviews: { decision: null, items: [] }, ...o,
  });
  const ready = (number: number, o: Partial<GhMyPr> = {}) => pr(number, { ...o, ci: { state: 'ok', failed: [] } });
  const red = (number: number) => pr(number, { ci: { state: 'ko', failed: ['build'] } });
  const realNow = Date.now.bind(Date);
  let skew = 0;
  beforeEach(() => { skew = 0; gh.reply = []; vi.spyOn(Date, 'now').mockImplementation(() => realNow() + skew); });
  // La fiche du worktree de la PR #12 : sans elle, le relevé de VibeCoder retire le robot a3, et sa liste repart en plein cas.
  beforeEach(async () => {
    const { vibeOutDir } = await import('app/settings');
    write(path.join(vibeOutDir('a1'), 'pr-12-worktree.json'), '{}');
  });
  afterEach(() => { vi.mocked(Date.now).mockRestore(); });

  async function panel(withWindow = true) {
    const { state } = await import('app/state');
    const win = new fake.Win();
    win.focused = true;
    if (withWindow) state.panel = win as never;
    state.convView = { agentId: 'a1', sessionId: null };
    const c = await import('app/controllers');
    const { surveyMyPrs } = await import('app/controllers/my-prs');
    const states = () => win.sent.filter(([ch]) => ch === 'agents:state').map(([, p]) => p as AgentsState);
    // Une liste de gh qui arrive : 60 s de plus (gh n'est relancé qu'une fois par minute), puis l'attente que l'appli se taise (gh a répondu, la liste est repartie).
    const mine = async (list: GhMyPr[]) => {
      gh.reply = list;
      skew += 61_000;
      surveyMyPrs();
      await quiet();
    };
    return { ...c, state, win, states, last: () => states().at(-1)!, mine };
  }
  const titles = () => fake.Notif.shown.map((n) => [n.opts.title, n.opts.body]);

  it('agents:state porte les PR : aucune avant la première liste, puis chacune avec son projet et son attente', async () => {
    const { pushAgents, last, mine } = await panel();
    pushAgents();
    expect(last().prs ?? []).toEqual([]);
    await mine([pr(1), ready(2)]);
    expect(last().prs!.map((p) => [p.key, p.waiting])).toEqual([['projet#1', false], ['projet#2', true]]);
    expect(last().agents).toHaveLength(3);
  });

  it('une PR sans agent devient prête : une notification (son projet, son titre) et le bip, même fenêtre au focus', async () => {
    const { last, mine } = await panel();
    await mine([pr(1)]);
    await mine([ready(1)]);
    expect(titles()).toEqual([['projet', 'PR 1']]);
    expect(last().beep).toBe(true);
    expect(last().prs![0].ready).toBe(true);
    expect(fake.badge.at(-1)).toBe(1);
  });

  it('sa CI passe au rouge : une notification', async () => {
    const { last, mine } = await panel();
    await mine([pr(1)]);
    await mine([red(1)]);
    expect(titles()).toEqual([['projet', 'PR 1']]);
    expect(last().beep).toBe(true);
  });

  it('le même passage, deux envois : une seule notification, un seul beep', async () => {
    const { pushAgents, states, mine } = await panel();
    await mine([pr(1)]);
    await mine([ready(1)]);
    pushAgents();
    pushAgents();
    expect(fake.Notif.shown).toHaveLength(1);
    expect(states().filter((s) => s.beep)).toHaveLength(1);
  });

  it('une PR dont la branche a son agent : ni notification ni compte de plus, elle porte son agent', async () => {
    const { last, mine } = await panel();
    await mine([pr(1, { head: 'feat/essai' })]);
    await mine([ready(1, { head: 'feat/essai' })]);
    expect(fake.Notif.shown).toEqual([]);
    expect(fake.badge.at(-1)).toBe(0);
    expect(last().beep).toBeUndefined();
    expect(last().prs![0]).toMatchObject({ agentId: 'a2', waiting: false });
  });

  it('le compteur : agents qui attendent plus PR qui attendent, jamais deux fois une PR portée par son agent', async () => {
    const { pushAgents, mine } = await panel();
    await mine([ready(1), ready(2)]);
    expect(fake.badge.at(-1)).toBe(2);
    fake.signals = { a3: 'asking' };
    pushAgents();
    expect(fake.badge.at(-1)).toBe(3);
    fake.signals = { a2: 'asking' };   // a2 attend, et sa PR est prête : un seul repère
    await mine([ready(1), ready(2), ready(3, { head: 'feat/essai' })]);
    expect(fake.badge.at(-1)).toBe(3);
    await mine([]);
    expect(fake.badge.at(-1)).toBe(1);
  });

  it('le clic de la notification : le panneau montré, showPrs envoyé une fois', async () => {
    const { state, states, last, pushAgents, mine } = await panel();
    await mine([pr(1)]);
    await mine([ready(1)]);
    state.convView = null;
    fake.Notif.shown[0].handlers.click();
    expect(last().shown).toBe('a1');
    expect(states().filter((s) => s.showPrs)).toHaveLength(1);
    expect(last().showPrs).toBe(true);
    pushAgents();
    expect(last().showPrs).toBeUndefined();
  });

  it('fenêtre absente : rien d\'envoyé ni de notifié, le compteur posé quand même', async () => {
    const { pushAgents, states, mine } = await panel(false);
    pushAgents();
    await mine([pr(1)]);
    await mine([ready(1)]);
    expect(states()).toEqual([]);
    expect(fake.Notif.shown).toEqual([]);
    expect(fake.badge.at(-1)).toBe(1);
  });

  it('watchAgents : une PR qui attend au lancement, ou qui passe pendant le relevé, n\'est pas un passage ; la suivante, si', async () => {
    const frees: (() => void)[] = [];
    fake.survey = () => new Promise((resolve) => { frees.push(() => resolve(null)); });
    const { watchAgents, pushAgents, states, last, mine } = await panel();
    await mine([pr(1), pr(2)]);
    const done = watchAgents();
    await mine([ready(1), pr(2)]);   // pendant le relevé
    expect(fake.Notif.shown).toEqual([]);
    expect(fake.badge.at(-1)).toBe(1);
    frees.forEach((free) => free());
    await done;
    pushAgents();
    expect(fake.Notif.shown).toEqual([]);
    expect(states().some((s) => s.beep)).toBe(false);
    await mine([ready(1), ready(2)]);   // un vrai passage, après le lancement
    expect(titles()).toEqual([['projet', 'PR 2']]);
    expect(last().beep).toBe(true);
  });
});

describe('la consigne de la conversation', () => {
  it('launchOptions : la consigne audio, puis la ligne du questionnaire avec le dossier de sorties de l’agent', async () => {
    const { launchOptions } = await import('app/controllers');
    const { loadConfig, vibeOutDir } = await import('app/settings');
    const cfg = loadConfig();
    const { instructions } = launchOptions(cfg.agents![0] as never, cfg);
    expect(instructions).toContain('<audio>');
    expect(instructions).toContain(`${vibeOutDir('a1')}/questions.md`);
    expect(instructions.indexOf('<audio>')).toBeLessThan(instructions.indexOf('questions.md'));
  });

  // La règle d'écriture courte (note 0.16.0-liste-a-faire) : ajoutée par l'appli, jamais écrite dans le fichier de la consigne.
  const instructionsOf = async () => {
    const { launchOptions } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    const cfg = loadConfig();
    return launchOptions(cfg.agents![0] as never, cfg).instructions;
  };

  it('launchOptions : la consigne porte la règle d’écriture, après la consigne audio et avant le questionnaire', async () => {
    const { writingRule } = await import('core/agents');
    const instructions = await instructionsOf();
    expect(instructions).toContain(writingRule());
    expect(instructions.indexOf('<audio>')).toBeLessThan(instructions.indexOf(writingRule()));
    expect(instructions.indexOf(writingRule())).toBeLessThan(instructions.indexOf('questions.md'));
  });

  it('launchOptions : avec un consigne-agents.md déjà écrit, la règle suit sa consigne et le fichier reste inchangé', async () => {
    const { writingRule } = await import('core/agents');
    const file = path.join(fake.userData, 'consigne-agents.md');
    write(file, 'Ma consigne à moi.\n');
    const instructions = await instructionsOf();
    expect(instructions.startsWith(`Ma consigne à moi.\n\n${writingRule()}\n\n`)).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe('Ma consigne à moi.\n');
  });

  it('launchOptions : sans consigne (fichier vide), la règle puis les lignes de VibeCoder', async () => {
    const { writingRule } = await import('core/agents');
    write(path.join(fake.userData, 'consigne-agents.md'), '');
    const instructions = await instructionsOf();
    expect(instructions.startsWith(`${writingRule()}\n\n`)).toBe(true);
    expect(instructions).toContain('questions.md');
    expect(instructions).not.toContain('<audio>');
  });

  it('writingRule tient sur une ligne', async () => {
    const { writingRule } = await import('core/agents');
    expect(writingRule()).not.toMatch(/\n/);
    expect(writingRule().length).toBeGreaterThan(0);
  });

  it('launchOptions : les sorties de l’agent, puis le dossier d’artefacts de son projet', async () => {
    const { launchOptions, projectArtifactsPath } = await import('app/controllers');
    const { loadConfig, vibeOutDir } = await import('app/settings');
    const cfg = loadConfig();
    expect(launchOptions(cfg.agents![1] as never, cfg).dirs).toEqual([vibeOutDir('a2'), projectArtifactsPath(wt)]);
  });

  // La liste À faire (note 0.16.0-a-faire) : la ligne todoRule, avec le fichier a-faire.md du projet.
  const rule = async (index: number, flow: string) => {
    fake.views = { [`a${index + 1}`]: { flow, steps: [], questions: [] } };
    const { launchOptions } = await import('app/controllers');
    const { todoFile } = await import('app/controllers/todo');
    const { todoRule } = await import('core/vibecoder');
    const { loadConfig } = await import('app/settings');
    const cfg = loadConfig();
    const agent = cfg.agents![index];
    return { instructions: launchOptions(agent as never, cfg).instructions, line: todoRule(todoFile(agent.dir)), file: todoFile(agent.dir) };
  };

  it('launchOptions : la consigne d’un créateur porte la ligne de la liste À faire et le chemin du fichier', async () => {
    const { instructions, line, file } = await rule(0, 'create');
    expect(file.endsWith('a-faire.md')).toBe(true);
    expect(instructions).toContain(line);
    expect(instructions).toContain(file);
  });

  it('launchOptions : celle d’un relecteur aussi', async () => {
    const { instructions, line } = await rule(0, 'review');
    expect(instructions).toContain(line);
  });

  it('launchOptions : un worktree reçoit le chemin du fichier de son dépôt, le même que celui du dépôt', async () => {
    write(path.join(repo, '.git', 'worktrees', 'essai', 'commondir'), '../..\n');   // un vrai worktree : sans lui, un sous-module
    const { instructions, line, file } = await rule(1, 'create');
    const { todoFile } = await import('app/controllers/todo');
    expect(instructions).toContain(line);
    expect(file).toBe(todoFile(repo));
  });

  // 0.16.0-a-faire-issues-github : un projet dont la liste est dans les issues reçoit la ligne des issues, pas celle du fichier.
  it('launchOptions : un projet sur GitHub reçoit la ligne des issues, sans le fichier a-faire.md ; sur le fichier, comme avant', async () => {
    write(path.join(repo, '.vibecoder', 'project.json'), JSON.stringify({ todo: 'github' }));
    const { instructions, line, file } = await rule(0, 'create');
    const { todoRule } = await import('core/vibecoder');
    expect(instructions).not.toContain(line);
    expect(instructions).toContain(todoRule(file, 'github'));
    expect(instructions).not.toContain(file);
    write(path.join(repo, '.vibecoder', 'project.json'), JSON.stringify({ todo: 'file' }));
    expect((await rule(0, 'create')).instructions).toContain(line);
  });
});

describe('la consigne dit le rôle (T-19)', () => {
  const view = (flow: string) => ({ flow, steps: [], questions: [] });
  const REVIEWER = 'the user is a reviewer of this pull request';
  const CREATOR = 'the user is the creator of this branch';
  const FLOW = 'develop through VibeCoder by default';
  const turn = async () => {
    const { sendToAgent } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    const cfg = loadConfig();
    sendToAgent(cfg.agents![0] as never, { text: 'bonjour' }, cfg);
    await vi.waitFor(async () => {
      const { agents } = await import('app/controllers');
      expect(agents.state('a1').status).not.toBe('working');
      expect(agents.state('a1').status).not.toBe('starting');
    });
  };

  it('relecteur au relevé : la consigne reçue par le faux claude le dit', async () => {
    fake.views = { a1: view('review') };   // la config, elle, ne dit rien : créateur
    await turn();
    expect(fake.launched).toHaveLength(1);
    expect(fake.launched[0]).toContain(REVIEWER);
    expect(fake.launched[0]).toContain('<audio>');
  });

  it('sans relevé : le rôle de la config', async () => {
    const { saveConfig, loadConfig } = await import('app/settings');
    saveConfig({ agents: loadConfig().agents!.map((a) => (a.id === 'a1' ? { ...a, vibe: { flow: 'review', pr: 7 } } : a)) });
    await turn();
    expect(fake.launched[0]).toContain(REVIEWER);
  });

  it('le rôle change entre deux tours : le second part sur un processus neuf, avec la nouvelle consigne', async () => {
    fake.views = { a1: view('create') };
    await turn();
    fake.views = { a1: view('review') };
    await turn();
    expect(fake.launched).toHaveLength(2);
    expect(fake.launched[0]).toContain(CREATOR);
    expect(fake.launched[0]).not.toContain(REVIEWER);
    expect(fake.launched[1]).toContain(REVIEWER);
    expect(fake.launched[1]).not.toContain(CREATOR);
    // créateur : la consigne dit de développer par VibeCoder, d'office ; relecteur : pas cette ligne
    expect(fake.launched[0]).toContain(FLOW);
    expect(fake.launched[1]).not.toContain(FLOW);
  });
});

afterEach(async () => {
  (await import('app/controllers')).closeSocket();
  fs.rmSync(fake.userData, { recursive: true, force: true });
});

// L'environnement des robots (note 0.15.0, « Les jetons ») : le port et le jeton du robot, jamais ceux de l'écran ni de l'extérieur.
describe('l’environnement des robots', () => {
  const open = async () => {
    const c = await import('app/controllers');
    await c.openSocket(async () => ({ ok: true, result: '' }));
    return c;
  };
  const turn = async (c: Awaited<ReturnType<typeof open>>) => {
    const { loadConfig } = await import('app/settings');
    const cfg = loadConfig();
    c.sendToAgent(cfg.agents![0] as never, { text: 'bonjour' }, cfg);
    await vi.waitFor(() => expect(fake.turnEnvs.length).toBeGreaterThan(0));
    return fake.turnEnvs[0];
  };

  it('le faux claude reçoit VIBECODER_PORT et VIBECODER_TOKEN : ceux du socket et du robot, ni l’écran ni l’extérieur ; PATH hérité', async () => {
    const c = await open();
    c.writeLive({ outsideAgents: true } as never);
    const outside = JSON.parse(fs.readFileSync(path.join(fake.userData, 'live.json'), 'utf8')).token as string;

    const env = (await turn(c))!;

    expect(env.VIBECODER_PORT).toBe(String(fake.servers[0].port));
    expect(env.VIBECODER_TOKEN).toBe(c.robotToken('a1'));
    expect([fake.servers[0].token, outside]).not.toContain(env.VIBECODER_TOKEN);
    expect(env.PATH).toBe(process.env.PATH);
  });

  it('socket fermé : aucune des deux variables', async () => {
    const c = await import('app/controllers');
    const env = await turn(c as never);
    expect(env?.VIBECODER_PORT).toBeUndefined();
    expect(env?.VIBECODER_TOKEN).toBeUndefined();
  });

  it('removeAgent : le jeton du robot est oublié', async () => {
    const c = await open();
    const token = c.robotToken('a2');
    c.removeAgent('a2');
    expect(c.robotToken('a2')).not.toBe(token);
  });
});
