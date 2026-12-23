// Variants des agents : removeAgent oublie l'agent et laisse leur parent aux enfants ; showAgent (id vérifié) ; l'agent
// affiché retiré ; la liste du panneau ; ce qui t'attend (0.16.0, note un-agent-t-attend : la notification du système,
// une par passage en attente, le bip, le compteur de l'icône) ; la question de confiance ; ce que reçoit Claude Code
// (launchOptions : la consigne, le plugin, les artefacts, le garde-fou, les outils de l'appli).
// Sur le vrai principal, par le décor commun (app/tests/harness) ; faux : Electron (la notification du système relevée,
// le compteur), le SDK de Claude Code (un tour dure jusqu'à end() ; sa demande d'autorisation passe par canUseTool).
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentsState } from 'shared/bridge';
import { writingRule } from 'core/agents';
import { closeAll, fakeClaude, fakeElectron, FakeWin, profile, quiet, repo as repoWithNote, repoResources, write, writeConfig } from 'app/tests/harness';

const fake = vi.hoisted(() => {
  class Notif {
    static shown: Notif[] = [];
    handlers: Record<string, () => void> = {};
    constructor(public opts: { title: string; body: string }) {}
    static isSupported() { return true; }
    on(ev: string, fn: () => void) { this.handlers[ev] = fn; }
    show() { Notif.shown.push(this); }
  }
  return { Notif, badge: [] as number[] };
});
const electron = fakeElectron({ Notification: fake.Notif, app: { setBadgeCount: (n: number) => { fake.badge.push(n); return true; } } });
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const AGENT = { model: '', effort: '', mode: 'default', sessionId: null };
let root = '';
let repo = '';
let wt = '';
let folders: { dir: string; color: string }[] = [];

beforeEach(() => {
  vi.resetModules();
  fake.badge = [];
  fake.Notif.shown = [];
  root = profile('whisper-agents-');
  repo = path.join(root, 'projet');
  wt = path.join(root, 'wt', 'essai');
  write(path.join(repo, '.git', 'HEAD'), 'ref: refs/heads/master\n');
  write(path.join(repo, '.git', 'worktrees', 'essai', 'HEAD'), 'ref: refs/heads/feat/essai\n');
  write(path.join(wt, '.git'), `gitdir: ${path.join(repo, '.git', 'worktrees', 'essai')}\n`);
  folders = [{ dir: repo, color: '#22c55e' }, { dir: wt, color: '#3b82f6' }];
  writeConfig(root, [
    { ...AGENT, id: 'a1', name: 'projet', dir: repo },
    { ...AGENT, id: 'a2', name: 'essai', dir: wt, parent: { id: 'a1' } },
  ], { agentSelected: 'a1', agentFolders: folders, agentCommand: process.execPath });
});
afterEach(closeAll);

const config = async () => (await import('app/settings')).loadConfig();

// La fenêtre du panneau (`focused` : sous les yeux), sur l'agent `shown`, et les listes qu'elle reçoit.
async function panel(shown: string | null = 'a1', focused = true) {
  const { state } = await import('app/state');
  const win = new FakeWin();
  win.visible = focused;
  state.panel = win as never;
  state.convView = shown ? { agentId: shown, sessionId: null } : null;
  const c = await import('app/controllers');
  const states = () => win.sent.filter(([ch]) => ch === 'agents:state').map(([, p]) => p as AgentsState);
  return { ...c, state, win, states, last: () => states().at(-1)! };
}

// Un tour de l'agent : finir (en échec ou non) ou demander une autorisation.
async function turn(id: string) {
  const { sendToAgent } = await import('app/controllers');
  const cfg = await config();
  const before = claude.turns.length;
  expect(sendToAgent(cfg.agents.find((a) => a.id === id)!, { text: 'vas-y' }, cfg)).toEqual({ ok: true });
  await vi.waitFor(() => expect(claude.turns.length).toBe(before + 1));
  const t = claude.turns.at(-1)!;
  return {
    end: async (ok: boolean) => { t.end(ok); await quiet(); },
    ask: async () => {
      void (t.options.canUseTool as (tool: string, input: unknown, o: object) => Promise<unknown>)('Bash', { command: 'ls' }, {});
      await quiet();
    },
  };
}

describe('removeAgent', () => {
  it('le parent retiré : la sélection part, son enfant garde son parent, les dossiers restent favoris', async () => {
    const { removeAgent } = await import('app/controllers');
    removeAgent('inconnu');
    expect((await config()).agents).toHaveLength(2);
    removeAgent('a1');
    const cfg = await config();
    expect(cfg.agentSelected).toBeNull();
    expect(cfg.agents.map((a) => [a.id, a.parent])).toEqual([['a2', { id: 'a1' }]]);
    expect(cfg.agentFolders).toEqual(folders);
  });

  it('l’agent affiché retiré : le premier qui reste prend sa place ; plus aucun : l’accueil, la fenêtre n’est pas réduite', async () => {
    const { state, win, showAgent, removeAgent, last } = await panel(null);
    const minimize = vi.spyOn(win, 'minimize');
    showAgent('a1');
    removeAgent('a1');
    await quiet();
    expect(state.convView?.agentId).toBe('a2');
    expect((await config()).agentSelected).toBe('a2');
    expect(last().shown).toBe('a2');
    removeAgent('a2');
    await quiet();
    expect(state.convView).toBeNull();
    expect(last()).toMatchObject({ shown: null, agents: [] });
    expect(minimize).not.toHaveBeenCalled();
  });
});

describe('showAgent', () => {
  it('montre l’agent ; un id inconnu (ou qui n’est pas un id) est ignoré', async () => {
    const { state, showAgent } = await panel(null);
    showAgent('inconnu'); showAgent({ dir: '/etc' }); showAgent(undefined);
    expect(state.convView).toBeFalsy();
    showAgent('a2');
    expect(state.convView?.agentId).toBe('a2');
    await quiet();
  });
});

describe('la liste du panneau et ce qui t’attend', () => {
  it('la liste : la famille, la branche, l’affiché', async () => {
    const { pushAgents, last } = await panel('a2');
    pushAgents();
    expect(last().shown).toBe('a2');
    expect(last().agents.map((a) => [a.id, a.title, a.branch, a.parent, a.activity])).toEqual([
      ['a1', 'main', 'master', null, 'idle'], ['a2', 'worktree', 'feat/essai', 'a1', 'idle'],
    ]);
  });

  it('un autre agent demande une autorisation : une notification, un beep, le compteur ; le clic le montre', async () => {
    const { pushAgents, state, states, last } = await panel();
    pushAgents();
    const t = await turn('a2');
    expect(fake.Notif.shown).toEqual([]);   // au travail : rien
    expect(last().agents[1].activity).toBe('working');
    await t.ask();
    pushAgents();   // le même passage : ni seconde notification ni second bip
    expect(fake.Notif.shown.map((n) => n.opts.title)).toEqual(['essai']);
    expect(states().filter((s) => s.beep)).toHaveLength(1);
    expect(last().agents[1]).toMatchObject({ activity: 'waiting', wait: 'permission', detail: expect.stringContaining('Autorisation demandée') });
    expect(fake.badge.at(-1)).toBe(1);
    fake.Notif.shown[0].handlers.click();
    expect(state.convView?.agentId).toBe('a2');
    await t.end(true);
  });

  it('un tour en échec d’un autre agent : il attend, notifié et compté', async () => {
    const { pushAgents, last } = await panel();
    pushAgents();
    await (await turn('a2')).end(false);
    expect(last().agents[1]).toMatchObject({ activity: 'waiting', wait: 'error' });
    expect(fake.Notif.shown).toHaveLength(1);
    expect(fake.badge.at(-1)).toBe(1);
  });

  it('l’affiché, fenêtre au focus : repère sans notification ni bip ; sans le focus : une', async () => {
    const seen = await panel('a1', true);
    seen.pushAgents();
    const t = await turn('a1');
    await t.ask();
    expect(seen.last().agents[0].activity).toBe('waiting');
    expect(fake.Notif.shown).toEqual([]);
    expect(seen.states().some((s) => s.beep)).toBe(false);
    await t.end(true);

    seen.win.visible = false;
    const again = await turn('a1');
    await again.ask();
    expect(fake.Notif.shown.map((n) => n.opts.title)).toEqual(['projet']);
    await again.end(true);
  });
});

describe('la confiance d’un dossier', () => {
  it('un favori : pas de question ; un autre : la question, Annuler refuse', async () => {
    const { trustFolder } = await import('app/controllers');
    expect(await trustFolder(repo)).toBe(true);
    expect(electron.dialog.asked).toEqual([]);
    expect(await trustFolder(path.join(root, 'ailleurs'))).toBe(false);
    electron.dialog.answer = () => 1;
    expect(await trustFolder(path.join(root, 'ailleurs'))).toBe(true);
    expect(electron.dialog.asked).toHaveLength(2);
  });
});

describe('ce que reçoit Claude Code (launchOptions)', () => {
  async function options() {
    const { launchOptions, projectArtifactsPath } = await import('app/controllers');
    const { pluginDir } = await import('app/settings');
    const cfg = await config();
    return { opts: launchOptions(cfg.agents[1], cfg), arts: projectArtifactsPath(wt), plugin: pluginDir() };
  }

  it('la consigne : celle de l’utilisateur, la règle d’écriture, puis ce qu’est VibeCoder ; son fichier reste inchangé', async () => {
    write(path.join(root, 'consigne-agents.md'), 'MA CONSIGNE\n');
    const { opts, arts } = await options();
    const { appRule } = await import('core/vibecoder');
    expect(opts.instructions).toBe(`MA CONSIGNE\n\n${writingRule()}\n\n${appRule(arts)}`);
    expect(fs.readFileSync(path.join(root, 'consigne-agents.md'), 'utf8')).toBe('MA CONSIGNE\n');
  });

  it('consigne vide : la règle d’écriture, puis ce qu’est VibeCoder', async () => {
    write(path.join(root, 'consigne-agents.md'), '');
    const { opts } = await options();
    expect(opts.instructions.startsWith(`${writingRule()}\n\n`)).toBe(true);
    expect(writingRule()).not.toContain('\n');
  });

  it('la langue des réponses : celle de l’écran, sinon celle choisie pour les agents', async () => {
    const { launchOptions } = await import('app/controllers');
    const cfg = await config();
    expect(launchOptions(cfg.agents[1], { ...cfg, vibeLang: 'fr' }).language).toBe('french');
    expect(launchOptions(cfg.agents[1], { ...cfg, vibeLang: 'fr', agentLang: 'en' }).language).toBe('english');
  });

  it('le dossier d’artefacts du projet, le plugin seulement s’il est là, le garde-fou', async () => {
    const without = await options();
    expect(without.opts.dirs).toEqual([without.arts]);
    expect(without.opts.plugins).toEqual([]);
    expect(without.opts.guard).toEqual(expect.any(Function));
    fs.mkdirSync(without.plugin, { recursive: true });
    expect((await options()).opts.plugins).toEqual([without.plugin]);
  });

  type Tool = { name: string; run(args: object): Promise<{ isError?: boolean; content: { text: string }[] }> };
  const sdk = {
    tool: (name: string, _what: string, _args: object, run: Tool['run']): Tool => ({ name, run }),
    createSdkMcpServer: (server: { tools: Tool[] }) => server,
  };
  const appTools = async () => (await options()).opts.tools(sdk as never) as { mcpServers: { vibecoder: { tools: Tool[] } }; allowedTools: string[] };

  it('les outils de l’appli : lire et montrer sont accordés d’office, lancer un processus ou créer un worktree non', async () => {
    const tools = await appTools();
    expect(tools.mcpServers.vibecoder.tools.map((t) => t.name)).toEqual(['screen', 'capture', 'guide', 'journal', 'log', 'process', 'worktree']);
    expect(tools.allowedTools).toEqual(['screen', 'capture', 'guide', 'journal', 'log'].map((t) => `mcp__vibecoder__${t}`));
  });

  it('guide : les étapes à la page quand l’utilisateur a cet agent sous les yeux ; un contrôle inconnu, un autre agent : la raison', async () => {
    const { win, state } = await panel('a2');
    const guide = (await appTools()).mcpServers.vibecoder.tools.find((t) => t.name === 'guide')!;
    const sent = () => win.sent.filter(([ch]) => ch === 'conv:guide').map(([, steps]) => steps);
    const steps = [{ target: 'branches.pull', text: 'Récupère ici.' }];
    expect((await guide.run({ steps })).isError).toBeUndefined();
    expect(sent()).toEqual([steps]);
    const wrong = await guide.run({ steps: [{ target: 'bouton', text: 'x' }] });
    expect(wrong).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('branches.pull') }] });
    state.convView = { agentId: 'a1', sessionId: null };
    expect(await guide.run({ steps })).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('another agent') }] });
    expect(sent()).toHaveLength(1);
  });

  it('guide : un passage de la note, cité mot pour mot ; absent, ou sans note : refusé, rien ne part', async () => {
    const quoted = async (quote: string, target = 'note') => (await appTools()).mcpServers.vibecoder.tools.find((t) => t.name === 'guide')!
      .run({ steps: [{ target, text: 'Ici.', quote }] });
    const why = (text: string) => ({ isError: true, content: [{ text: expect.stringContaining(text) }] });
    const { win, state } = await panel('a2');
    expect(await quoted('Un clic écrit le fichier')).toMatchObject(why('no note'));
    const real = path.join(root, 'vrai');
    repoWithNote(real, { note: '# Export\n\n- Un clic écrit **le fichier**.\n' });
    writeConfig(root, [{ ...AGENT, id: 'a1', name: 'projet', dir: repo }, { ...AGENT, id: 'a2', name: 'vrai', dir: real }], { agentSelected: 'a2' });
    expect(await quoted('Un clic écrit deux fichiers')).toMatchObject(why('word for word'));
    expect(await quoted('Un clic écrit le fichier', 'branch')).toMatchObject(why('"note" only'));
    const late = quoted('Un clic écrit le fichier');
    state.convView = { agentId: 'a1', sessionId: null };   // l'utilisateur change d'agent pendant le relevé
    expect(await late).toMatchObject(why('another agent'));
    state.convView = { agentId: 'a2', sessionId: null };
    expect((await quoted('Un clic écrit le fichier')).isError).toBeUndefined();
    expect(win.sent.filter(([ch]) => ch === 'conv:guide').map(([, steps]) => steps)).toEqual([[{ target: 'note', text: 'Ici.', quote: 'Un clic écrit le fichier' }]]);
  });
});

// Sa conversation effacée par Claude Code (30 jours) : le même message en ouvre une neuve, une seule fois.
it('conversation reprise introuvable : le message repart dans une neuve ; un autre échec, non', async () => {
  writeConfig(root, [{ ...AGENT, id: 'a1', name: 'projet', dir: repo, sessionId: 'vieille' }], { agentSelected: 'a1', agentCommand: process.execPath });
  const { sendToAgent } = await import('app/controllers/agents');
  const cfg = await config();
  expect(sendToAgent(cfg.agents[0], { text: 'on reprend' }, cfg)).toEqual({ ok: true });
  await vi.waitFor(() => expect(claude.turns).toHaveLength(1));
  expect(claude.turns[0].options.resume).toBe('vieille');
  claude.turns[0].end(false, ['No conversation found with session ID: vieille']);
  await vi.waitFor(() => expect(claude.turns).toHaveLength(2));
  expect(claude.turns[1]).toMatchObject({ text: 'on reprend' });
  expect(claude.turns[1].options.resume).toBeUndefined();
  expect((await config()).agents[0].sessionId).toBeNull();
  claude.turns[1].end(false, ['No conversation found']);
  await quiet();
  expect(claude.turns).toHaveLength(2);
});
