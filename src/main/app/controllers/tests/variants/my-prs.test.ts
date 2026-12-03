// Variants de Mes PR côté contrôleur (0.16.0, note mes-pr) : le relevé des PR de l'utilisateur à chaque tour de la minuterie
// en place (surveyMyPrs, panneau visible seulement), ce que pushAgents en reçoit (myPrsPush : les PR et leurs passages),
// la notification (notifyPrs) et le geste « montrer Mes PR » (showMyPrs, takeShowPrs).
// Sur le vrai principal (contrôleurs, fenêtres, état, réglages et fichiers sur disque, git réel sur un dépôt d'essai) ; faux :
// Electron (fenêtres qui relèvent ce qu'on leur envoie, notifications relevées) et gh (chaque `gh pr list --author @me`
// relevé par dossier, sa réponse réglée par le cas). Le temps (Date.now seul) est avancé à la main : les 60 s de gh.
import path from 'node:path';
import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentsState } from 'shared/bridge';
import type { GhMyPr } from 'technicals/github';
import { FakeWin, closeAll, fakeClaude, fakeElectron, git, openPanel, profile, quiet, repo, repoResources, writeConfig } from 'app/tests/harness';

class Notif {
  static shown: Notif[] = [];
  handlers: Record<string, () => void> = {};
  constructor(public opts: { title: string; body: string }) {}
  static isSupported() { return true; }
  on(ev: string, fn: () => void) { this.handlers[ev] = fn; }
  show() { Notif.shown.push(this); }
}
const badge: number[] = [];
const electron = fakeElectron({ Notification: Notif, app: { setBadgeCount: (n: number) => { badge.push(n); return true; } } });
const claude = fakeClaude();
// gh : les dossiers où `gh pr list --author @me` a été lancé, et la réponse de chacun (réglée par le cas ; null : gh en échec).
const gh = { dirs: [] as string[], reply: (async () => []) as (dir: string) => Promise<GhMyPr[] | null> };
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());
vi.mock('technicals/github', async (original) => ({
  ...await original<typeof import('technicals/github')>(),
  ghRun: (dir: string) => dir,
  githubReader: (dir: string) => ({
    myPrs: async () => { gh.dirs.push(dir); return gh.reply(dir); },
    prForBranch: async () => null, prState: async () => null, prPeople: async () => null, openPrs: async () => null, login: async () => null,
  }),
}));

const pr = (number: number, o: Partial<GhMyPr> & { ready?: boolean } = {}): GhMyPr => ({
  number, title: `PR ${number}`, head: `feat/${number}`, draft: false, mergeable: 'MERGEABLE',
  ci: { state: o.ready ? 'ok' : 'pending', failed: [] }, reviews: { decision: null, items: [] }, ...o,
});
const READY = (n: number) => pr(n, { ready: true });

describe('0.16.0 : Mes PR côté contrôleur (le vrai principal)', () => {
  const realNow = Date.now.bind(Date);
  let skew = 0;
  let root = '';
  let main = '';   // le dossier de a1 (la tête), a2 son worktree, a3 un autre projet
  let other = '';

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });   // le relevé des 4 s : avancé à la main
    skew = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + skew);
    gh.dirs = [];
    gh.reply = async () => [];
    Notif.shown = [];
    badge.length = 0;
    root = profile('whisper-my-prs-');
    main = path.join(root, 'projet');
    other = path.join(root, 'autre');
    repo(main);
    fs.mkdirSync(path.join(root, 'wt'));
    fs.mkdirSync(other);
    const base = { model: '', effort: '', mode: 'default', sessionId: null };
    writeConfig(root, [
      { id: 'a1', dir: main, name: 'essai', ...base, view: 'vibecoder', vibe: { flow: 'create', autonomy: 'guide', pr: null } },
      { id: 'a2', dir: path.join(root, 'wt'), name: 'wt', ...base, parent: { id: 'a1' } },
      { id: 'a3', dir: other, name: 'autre', ...base },
    ], { agentSelected: 'a1' });
  });
  afterEach(async () => { await closeAll(); vi.mocked(Date.now).mockRestore(); });

  // Un tour de la minuterie, et l'attente que gh ait répondu.
  async function tour() { vi.advanceTimersByTime(4000); await quiet(); }
  // Ce que pushAgents a envoyé au panneau : le dernier agents:state (pushAgents est seul à lire myPrsPush et takeShowPrs).
  let panel!: InstanceType<typeof FakeWin>;
  const sentStates = () => panel.sent.filter(([ch]) => ch === 'agents:state').map(([, s]) => s as AgentsState);
  const lastState = () => sentStates().at(-1)!;
  const keys = () => lastState().prs!.map((p) => p.key);
  const pushAgain = async () => { (await import('app/controllers')).pushAgents(); return lastState(); };

  it('un tour de la minuterie : un gh pr list --author @me par projet, un seul pour un dépôt et son worktree', async () => {
    panel = await openPanel('a1');
    expect(gh.dirs).toEqual([]);
    await tour();
    expect(gh.dirs.sort()).toEqual([other, main].sort());   // a2, le worktree de a1 : pas de liste de plus
  });

  it('un second tour avant 60 s : aucun appel de plus ; passé 60 s : un par projet', async () => {
    panel = await openPanel('a1');
    await tour();
    await tour();
    skew = 59_000;
    await tour();
    expect(gh.dirs).toHaveLength(2);
    skew = 61_000;
    await tour();
    expect(gh.dirs).toHaveLength(4);
  });

  it('panneau caché : aucun appel ; montré de nouveau : il reprend', async () => {
    panel = await openPanel('a1');
    panel.hide();
    await tour();
    expect(gh.dirs).toEqual([]);
    panel.show();
    await tour();
    expect(gh.dirs).toHaveLength(2);
  });

  it('gh en échec : la dernière liste du projet reste, sans passage ; la réponse suivante est lue', async () => {
    panel = await openPanel('a1');
    gh.reply = async (dir) => (dir === main ? [pr(1)] : []);
    await tour();
    const before = lastState().prs;
    expect(keys()).toEqual(['essai#1']);
    skew = 61_000;
    gh.reply = async () => null;
    await tour();
    expect(gh.dirs).toHaveLength(4);   // gh a bien été relancé
    expect((await pushAgain()).prs).toEqual(before);
    expect(lastState().beep).toBeUndefined();   // aucun passage
    expect(Notif.shown).toEqual([]);
    skew = 122_000;
    gh.reply = async (dir) => (dir === main ? [pr(1), pr(2)] : []);
    await tour();
    expect(keys()).toEqual(['essai#1', 'essai#2']);
  });

  it('gh lent : le relevé de l\'agent affiché ne l\'attend pas ; sa réponse, arrivée, relance la liste des agents', async () => {
    panel = await openPanel('a1');
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    gh.reply = async (dir) => { await gate; return dir === main ? [pr(1)] : []; };
    const { surveyMyPrs } = await import('app/controllers/my-prs');
    const { refreshVibe } = await import('app/controllers');
    expect(surveyMyPrs()).toBeUndefined();   // rendu aussitôt
    await vi.waitFor(() => expect(gh.dirs).toHaveLength(2));
    const vibes = () => panel.sent.filter(([ch]) => ch === 'conv:vibe').length;
    const states = () => panel.sent.filter(([ch]) => ch === 'agents:state').length;
    const sent = vibes();
    const listed = states();
    await refreshVibe({ now: true });   // se résout alors que gh attend toujours
    expect(vibes()).toBeGreaterThan(sent);
    expect(lastState().prs).toEqual([]);
    release();
    await vi.waitFor(() => expect(states()).toBeGreaterThan(listed));   // la réponse a changé : pushAgents repart
    expect(keys()).toEqual(['essai#1']);
    expect(lastState().agents).toHaveLength(3);
  });

  it('la première liste d\'un projet : ses PR, aucun passage ; ensuite une PR qui attend en est un, une seule fois', async () => {
    panel = await openPanel('a1');
    const { waitingCount } = await import('core/switcher');
    const agentsWait = () => waitingCount(lastState().agents);   // le compteur de l'icône : les agents, plus les PR qui attendent
    gh.reply = async (dir) => (dir === main ? [READY(1)] : []);
    await tour();
    expect(lastState().prs!.map((p) => [p.key, p.waiting])).toEqual([['essai#1', true]]);
    expect(sentStates().some((s) => s.beep)).toBe(false);
    expect(Notif.shown).toEqual([]);
    expect(badge.at(-1)).toBe(agentsWait() + 1);   // elle attend : le compteur de l'icône
    skew = 61_000;
    gh.reply = async (dir) => (dir === main ? [READY(1), READY(2)] : []);
    await tour();
    expect(lastState().beep).toBe(true);
    expect(Notif.shown.map((n) => [n.opts.title, n.opts.body])).toEqual([['essai', 'PR 2']]);
    expect(badge.at(-1)).toBe(agentsWait() + 2);
    expect((await pushAgain()).beep).toBeUndefined();   // un passage, une fois
    expect(Notif.shown).toHaveLength(1);
  });

  it('un projet dont gh échoue d\'abord : sa première liste, plus tard, n\'est pas un passage', async () => {
    panel = await openPanel('a1');
    gh.reply = async (dir) => (dir === main ? [] : null);
    await tour();
    skew = 61_000;
    gh.reply = async (dir) => (dir === main ? [] : [READY(7)]);
    await tour();
    expect(keys()).toEqual(['autre#7']);
    expect(sentStates().some((s) => s.beep)).toBe(false);
    expect(Notif.shown).toEqual([]);
  });

  it('deux projets, rien en commun : une même numérotation reste deux PR ; l\'échec de l\'un ne retire pas l\'autre', async () => {
    panel = await openPanel('a1');
    gh.reply = async () => [pr(1)];
    await tour();
    expect(keys().sort()).toEqual(['autre#1', 'essai#1']);
    skew = 61_000;
    gh.reply = async (dir) => (dir === main ? null : [pr(1)]);
    await tour();
    expect((await pushAgain()).prs!.map((p) => p.key).sort()).toEqual(['autre#1', 'essai#1']);
  });

  it('l\'adresse d\'une PR : la page GitHub de l\'origine du dépôt, null sans origine GitHub', async () => {
    panel = await openPanel('a1');
    git(main, 'remote', 'add', 'origin', 'git@github.com:acme/projet.git');
    gh.reply = async () => [pr(1)];
    await tour();
    const urls = Object.fromEntries(lastState().prs!.map((p) => [p.repo, p.url]));
    expect(urls).toEqual({ essai: 'https://github.com/acme/projet/pull/1', autre: null });
  });

  it('notifyPrs : une notification par passage (le projet, le titre) ; son clic montre Mes PR', async () => {
    panel = await openPanel('a1');
    const { notifyPrs } = await import('app/controllers/my-prs');
    gh.reply = async (dir) => (dir === main ? [READY(1)] : []);
    await tour();
    const [event] = lastState().prs!;
    notifyPrs([event, { ...event, key: 'essai#2', number: 2, title: 'Autre' }]);
    expect(Notif.shown.map((n) => [n.opts.title, n.opts.body])).toEqual([['essai', 'PR 1'], ['essai', 'Autre']]);
    notifyPrs([]);
    expect(Notif.shown).toHaveLength(2);
    panel.hide();
    Notif.shown[0].handlers.click();
    expect(panel.visible).toBe(true);
    expect(sentStates().filter((s) => s.showPrs)).toHaveLength(1);   // le clic : la page ouvre Mes PR, une fois
  });

  it('showMyPrs : le prochain envoi porte showPrs, une fois ; le panneau est montré sur l\'agent affiché', async () => {
    panel = await openPanel('a1');
    const { showMyPrs } = await import('app/controllers/my-prs');
    expect(sentStates().some((s) => s.showPrs)).toBe(false);
    panel.hide();
    showMyPrs();
    expect(panel.visible).toBe(true);
    expect((await import('app/state')).state.convView?.agentId).toBe('a1');
    await quiet();
    expect(sentStates().filter((s) => s.showPrs)).toHaveLength(1);   // le prochain envoi, et lui seul
    expect((await pushAgain()).showPrs).toBeUndefined();   // une fois
  });

  it('prHeads : les têtes de la dernière liste gardée du projet, celles d\'un autre projet à part', async () => {
    panel = await openPanel('a1');
    const { prHeads } = await import('app/controllers/my-prs');
    gh.reply = async (dir) => (dir === main ? [pr(1), pr(2, { head: 'fix/deux' })] : [pr(9, { head: 'autre/neuf' })]);
    await tour();
    expect(prHeads(main)).toEqual(['feat/1', 'fix/deux']);
    expect(prHeads(other)).toEqual(['autre/neuf']);
    skew = 61_000;
    gh.reply = async (dir) => (dir === main ? [pr(3)] : []);
    await tour();
    expect(prHeads(main)).toEqual(['feat/3']);   // la dernière liste remplace la précédente
    expect(prHeads(other)).toEqual([]);   // une liste vide : aucune tête
    skew = 122_000;
    gh.reply = async () => null;
    await tour();
    expect(prHeads(main)).toEqual(['feat/3']);   // gh en échec : la dernière liste reste
  });

  it('prHeads sans liste du projet (aucun relevé, dossier inconnu, worktree) : aucune tête', async () => {
    panel = await openPanel('a1');
    const { prHeads } = await import('app/controllers/my-prs');
    expect(prHeads(main)).toEqual([]);   // rien n'est encore arrivé
    gh.reply = async () => [pr(1)];
    await tour();
    expect(prHeads(path.join(root, 'inconnu'))).toEqual([]);
    expect(prHeads(path.join(root, 'wt'))).toEqual([]);   // la liste est celle de la tête de la famille
  });

  it('prHeads ne lance pas gh', async () => {
    panel = await openPanel('a1');
    const { prHeads } = await import('app/controllers/my-prs');
    gh.reply = async () => [pr(1)];
    await tour();
    const calls = gh.dirs.length;
    skew = 61_000;   // même passé 60 s : seul un relevé lance gh
    prHeads(main); prHeads(other); prHeads(path.join(root, 'inconnu'));
    await quiet();
    expect(gh.dirs).toHaveLength(calls);
  });

  it('showMyPrs sans agent affiché : le sélectionné, sinon le premier', async () => {
    panel = await openPanel('a1');
    const { state } = await import('app/state');
    const { showMyPrs } = await import('app/controllers/my-prs');
    const { loadConfig, saveConfig } = await import('app/settings');
    const shownId = () => state.convView?.agentId;
    state.convView = null;
    saveConfig({ agentSelected: 'a3' });
    showMyPrs();
    expect(shownId()).toBe('a3');
    state.convView = null;
    saveConfig({ agentSelected: null });
    showMyPrs();
    expect(shownId()).toBe(loadConfig().agents[0].id);
  });
});
