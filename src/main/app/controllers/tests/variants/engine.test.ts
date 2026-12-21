// L'appli enchaîne elle-même les étapes (note 0.16.0, docs/tickets/feat/0.16.0-appli-enchaine-etapes.md) : le moteur joué au
// relevé (controllers/engine) sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code
// factices, git réel sur un dépôt d'essai). Le dépôt est celui des invariants du moteur (engine-gates.test.ts) : la note et son
// test d'invariant commités, puis le module ; le cas du test validé, puis la note (le moteur part et lance Prouver les
// invariants). Chaque tour dure jusqu'à ce que le cas le finisse (end) ; les fichiers de retour sont écrits comme le ferait le
// skill ; le moteur joue un geste par relevé (drive : trois relevés).
// Les invariants (rien ne part arrêté, après un échec, sans preuve…) : engine-gates.test.ts, protégé ; ici ce que fait le
// moteur quand tout va bien et comment il réveille le modèle.
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import {
  closeAll, fakeClaude, fakeElectron, git, openPanel, profile, quiet, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

vi.setConfig({ testTimeout: slow(30000) });

const ENGINE = '/vibecoder:vibe';
const PROVE = '/vibecoder:prouver';
const electron = fakeElectron();
const claude = fakeClaude();
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const BRANCH = 'feat/0.16.0-essai';
const NOTE = `docs/tickets/${BRANCH}.md`;
const NOTE_TEXT = ['# 0.16.0 — essai', '', '## Ce que ça fait', '', '- un essai', '',
  '## Ce que ça ne doit pas faire', '', '- Lire un autre fichier. → invariant', '',
  '## Forme', '', '```', 'src/core/hello    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
// La même note dont seule la Forme a changé : sa conception, son ✓ ne bougent pas, mais elle n'est plus celle de son commit.
const NOTE_FORME_CHANGED = NOTE_TEXT.replace('hello() · ne connaît pas : le DOM', 'hello() · ne connaît pas : le DOM ni le disque');
const MOD = 'src/core/hello/index.ts';
const INV = 'src/core/hello/tests/invariants/hello.test.ts';
const INV_TEXT = "import { it } from 'vitest';\nit('ne lit rien d’autre', () => {});\n";

let dir = '';
let out = '';
let line = '';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const root = profile('whisper-engine-v-');
  dir = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  config({});
});
afterEach(closeAll);

// config.json : l'agent en VibeCoder, plus les réglages du cas (actionModels, actionEfforts…).
function config(extra: object) {
  const root = path.dirname(dir);
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1', ...extra });
}

// Le dépôt : la branche ajoute sa note et son test d'invariant (le premier commit), puis le module, commité (retouché ensuite, ou non).
// uncommitted : le module est un fichier (sa Forme : src/core/hello.ts), retouché sans être commité (un dossier de module ne le dit pas, journey).
async function project({ uncommitted = false }: { uncommitted?: boolean } = {}) {
  const noteText = uncommitted ? NOTE_TEXT.replace('src/core/hello ', 'src/core/hello.ts ') : NOTE_TEXT;
  const mod = uncommitted ? 'src/core/hello.ts' : MOD;
  repo(dir, { branch: BRANCH, note: noteText });
  write(path.join(dir, INV), INV_TEXT);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'invariants');
  write(path.join(dir, mod), 'export const hello = 1;\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'modules');
  if (uncommitted) write(path.join(dir, mod), 'export const hello = 2;\n');
  line = (await import('core/vibecoder')).parseNote(noteText).mustNot[0].text;
}

const view = () => electron.windows.at(-1)!.sent.filter(([ch]) => ch === 'conv:vibe').at(-1)![1] as VibeView;
const check = (step: string) => view().steps.find((s) => s.id === step)?.check;
const wakes = () => claude.turns.filter((t) => t.skill === ENGINE);
const turns = (skill: string) => claude.turns.filter((t) => t.skill === skill);
const proving = () => claude.turns.filter((t) => t.skill.startsWith(PROVE) && !t.done).at(-1);
const proof = (label: 'prouvé' | 'toi') => write(path.join(out, 'preuve.md'), `## [${label}] ${line}\n\nAucun mutant ne compte.\n`);

async function survey() {
  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  await quiet();
}
// Un geste par relevé : la preuve passée, les modules validés au troisième, la course suivante au quatrième.
async function drive() { for (let i = 0; i < 5; i++) await survey(); }
async function mark(target: string) {
  const { markVibe } = await import('app/controllers');
  markVibe(target, 'ok');
  await settle();
  await survey();
}
async function resume() {
  const { runVibeAction } = await import('app/controllers');
  await runVibeAction('vibe', {});
  await settle();
  await drive();
}
// Les avis de fin envoyés à la conversation (le moteur arrêté) : leur tour fini, elle est libre.
async function freeConversation() {
  for (const t of claude.turns.filter((x) => x.text.startsWith('VibeCoder') && !x.done)) t.end(true);
  await settle();
}
async function proveEnds(ok: boolean) {
  proving()?.end(ok);
  await settle();
  await drive();
}
// Le panneau ouvert, le rythme donné ; le cas validé, puis la note : le moteur part et lance Prouver les invariants.
async function engineRunning(express: boolean | 'plus') {
  await openPanel('a1');
  const { setVibe } = await import('app/controllers');
  setVibe({ express });
  await settle();
  await survey();
  await mark(`case:${INV}:ne lit rien d’autre`);
  await mark('note');
  await drive();
}
// La conversation de l'agent travaille (un tour de l'utilisateur), jusqu'à ce que le cas le finisse.
async function conversationWorks() {
  const { sendToAgent } = await import('app/controllers');
  const { loadConfig } = await import('app/settings');
  const { agentList } = await import('core/config');
  const cfg = loadConfig();
  sendToAgent(agentList(cfg)[0], { text: 'bonjour', images: [] }, cfg);
  await settle();
  return claude.turns.find((t) => t.skill === 'bonjour')!;
}

describe('l’appli lance elle-même la course suivante', () => {
  it('Reprendre : aucun message à la conversation, la course suivante part', async () => {
    await project();
    await engineRunning(false);
    proof('prouvé');
    await proveEnds(true);
    const { vibeOn } = await import('app/controllers');
    // la pause des modules tient : le moteur est arrêté, la fin de la course n'a rien envoyé
    expect(vibeOn('a1')).toBe(false);
    expect(turns('/vibecoder:verifier')).toEqual([]);
    const before = claude.turns.length;

    await resume();

    expect(vibeOn('a1')).toBe(true);
    expect(wakes()).toEqual([]);
    expect(claude.turns.slice(before).map((t) => t.skill)).toContain('/vibecoder:verifier');
  });

  it('une course finie : la suivante part seule, sans réveil', async () => {
    await project();
    await engineRunning(true);
    proof('prouvé');

    await proveEnds(true);

    // les modules validés par le système, puis la Revue : les vérifications partent d'elles-mêmes
    expect(check('modules')?.by).toBe('system');
    expect(turns('/vibecoder:verifier')).toHaveLength(1);
    expect(wakes()).toEqual([]);
  });

  it('chaque course part avec le modèle et l’effort de la configuration', async () => {
    config({ actionModels: { prove: 'sonnet' }, actionEfforts: { prove: 'low' } });
    // le skill fixe son modèle : seule une action à modèle fixé se choisit (le plugin installé de l'agent)
    write(path.join(path.dirname(dir), 'vibecoder', 'plugin', 'skills', 'prouver', 'SKILL.md'), '---\ncontext: fork\nmodel: opus\n---\n');
    await project();
    await engineRunning(true);

    expect(proving()!.skill).toBe(`${PROVE}--sonnet--low`);
  });

  it('pendant un tour de la conversation : rien ; le tour fini : la suite part', async () => {
    await project();
    await engineRunning(true);
    const talk = await conversationWorks();
    proof('prouvé');
    proving()!.end(true);
    await settle();

    await drive();
    // la conversation travaille : ni validation ni course
    expect(check('modules')?.by).not.toBe('system');
    expect(turns('/vibecoder:verifier')).toEqual([]);

    talk.end(true);
    await settle();
    await drive();
    expect(turns('/vibecoder:verifier')).toHaveLength(1);
  });

  it('preuve passée, le module pas encore commité : modules validés par le système, commit-modules part', async () => {
    await project({ uncommitted: true });
    await engineRunning(true);
    proof('prouvé');

    await proveEnds(true);

    expect(check('modules')).toMatchObject({ state: 'ok', by: 'system' });
    expect(turns('/vibecoder:commiter-modules')).toHaveLength(1);
    expect(wakes()).toEqual([]);
  });

  it('retenue par une course : en file', async () => {
    await project();
    await engineRunning(true);
    const { lastView, queuedOf } = await import('app/controllers');
    const { engineStep } = await import('app/controllers/engine');
    const { loadConfig } = await import('app/settings');
    const { agentList } = await import('core/config');
    const cfg = loadConfig();
    // Prouver les invariants court ; le relevé que le moteur lit est en retard sur elle : il demande la Génération des modules, qui écrit
    const late = lastView('a1')!;
    const stale = { ...late, runs: [], queued: [], pause: undefined, actions: late.actions.map((a) => ({ ...a, primary: a.id === 'modules', disabled: null })) };

    engineStep(agentList(cfg)[0], stale, cfg);

    expect(queuedOf('a1').map((q) => q.action)).toEqual(['modules']);
  });
});

// La PR sans modèle (note 0.16.0-ci-pr-sans-modele) : engineStep joué sur un relevé que le test écrit (en retard sur la course qui
// court), runDirect espionné (son corps n'est pas ce qui se teste ici : seulement qu'il est appelé, ou non).
describe('la PR et la CI sans modèle', () => {
  const ready = { ok: true } as const;
  // Le moteur en route à l'étape PR : la Revue faite (docs déjà réveillé), plus de module ni de course.
  async function atPr(runDirectResult: object = ready) {
    await project();
    await engineRunning(true);
    const { lastView } = await import('app/controllers');
    const vibecoder = await import('app/controllers/vibecoder');
    const { engineMemory } = await import('app/controllers/runs');
    const { engineStep } = await import('app/controllers/engine');
    const { loadConfig } = await import('app/settings');
    const { agentList } = await import('core/config');
    const cfg = loadConfig();
    const late = lastView('a1')!;
    const base = { ...late, runs: [], queued: [], pause: undefined, modules: [], invariants: [] };
    engineMemory.get('a1')!.docs = true;
    const runDirect = vi.spyOn(vibecoder, 'runDirect').mockReturnValue(runDirectResult as ReturnType<typeof vibecoder.runDirect>);
    const step = (v: object) => engineStep(agentList(cfg)[0], { ...base, ...v } as VibeView, cfg);
    return { base, step, runDirect, memory: () => engineMemory.get('a1')! };
  }
  const prStep = { actions: [{ id: 'pr', primary: true, disabled: null }] };

  it('start pr : runDirect, aucune course', async () => {
    const { step, runDirect } = await atPr();
    const before = claude.turns.length;

    step(prStep);

    expect(runDirect).toHaveBeenCalledTimes(1);
    expect(runDirect.mock.calls[0][1].id).toBe('pr');
    expect(claude.turns).toHaveLength(before);
  });

  it('start pr : aucun message à l’agent', async () => {
    const { step } = await atPr();

    step(prStep);
    await settle();

    expect(wakes()).toEqual([]);
    expect(claude.turns.filter((t) => t.text.startsWith('/vibecoder'))).not.toContainEqual(expect.objectContaining({ skill: '/vibecoder:pr' }));
  });

  it('start ci : memory.ciHead posé', async () => {
    const { step, memory } = await atPr();
    const pr = { number: 7, title: 't', url: 'u', state: 'OPEN', base: 'master', head: BRANCH, headOid: 'a'.repeat(40), ci: { state: 'ko' } };

    step({ pr, actions: [] });
    await settle();

    expect(memory().ciHead).toBe('a'.repeat(40));
    expect(turns('/vibecoder:ci')).toHaveLength(1);
  });

  it('pr refusée : le même refus, relevé après relevé (le tour du réveil en cours), un seul réveil daté par le commit de tête', async () => {
    const { base, step, runDirect, memory } = await atPr({ ok: false, error: 'base', reason: 'action' });

    step(prStep);
    await settle();
    step(prStep);
    step(prStep);
    await settle();

    expect(wakes()).toHaveLength(1);
    expect(runDirect).toHaveBeenCalledTimes(1);
    expect(memory().wakes).toContain(`refused:pr:${base.commits.at(-1)!.hash}`);
  });

  it('pr refusée, le tour du réveil fini, relevé de nouveau sur le même commit : pas de nouvel essai, pas de nouveau réveil', async () => {
    const { step, runDirect } = await atPr({ ok: false, error: 'base', reason: 'action' });

    step(prStep);
    await settle();
    wakes()[0].end(true);
    await settle();
    step(prStep);
    await settle();

    expect(runDirect).toHaveBeenCalledTimes(1);
    expect(wakes()).toHaveLength(1);
  });

  it('pr refusée, un nouveau commit, refusée de nouveau : un nouvel essai, un nouveau réveil', async () => {
    const { base, step, runDirect, memory } = await atPr({ ok: false, error: 'base', reason: 'action' });
    const next = { hash: 'f'.repeat(40), subject: 'correction', fixup: false, files: [] };

    step(prStep);
    await settle();
    wakes()[0].end(true);
    await settle();
    step({ ...prStep, commits: [...base.commits, next] });
    await settle();

    expect(runDirect).toHaveBeenCalledTimes(2);
    expect(wakes()).toHaveLength(2);
    expect(memory().wakes).toEqual(expect.arrayContaining([`refused:pr:${base.commits.at(-1)!.hash}`, `refused:pr:${next.hash}`]));
  });

  it('pr refusée « grisée » : retentée au relevé suivant, aucun réveil', async () => {
    const { step, runDirect } = await atPr({ ok: false, error: 'grisée', reason: 'disabled' });

    step(prStep);
    step(prStep);
    await settle();

    expect(runDirect).toHaveBeenCalledTimes(2);
    expect(wakes()).toEqual([]);
  });
});

describe('le modèle n’est réveillé que pour juger', () => {
  it('une course en échec : un réveil, le skill vibe, la situation et les avis gardés ; un seul, rendus une fois', async () => {
    await project();
    await engineRunning(true);

    await proveEnds(false);
    await drive();

    expect(wakes()).toHaveLength(1);
    const text = wakes()[0].text;
    expect(text).toMatch(/^\/vibecoder:vibe fr .*vibecoder-out\/a1 note=docs\/tickets\//);
    // la situation : la course en échec ; les avis gardés : sa fin, depuis le dernier tour
    expect(text).toContain('prove');
    expect(text).toMatch(/VibeCoder : « .+ » en échec/);
    // la course en échec n'est pas relancée
    expect(turns(PROVE)).toHaveLength(1);
    // les avis gardés sont rendus une fois : le réveil suivant n'y rejoint pas les mêmes
    const { takeNotices } = await import('app/controllers');
    expect(takeNotices('a1')).toEqual([]);   // pris par le réveil
  });

  it('réveil refusé, la conversation travaille : retenté au relevé suivant, rien de retenu', async () => {
    await project();
    await engineRunning(true);
    const talk = await conversationWorks();
    proving()!.end(false);
    await settle();

    await drive();
    expect(wakes()).toEqual([]);

    talk.end(true);
    await settle();
    await drive();
    expect(wakes()).toHaveLength(1);
    // le moteur est resté en route pendant que le réveil partait
    expect((await import('app/controllers')).vibeOn('a1')).toBe(true);
  });

  it('le tour du réveil fini sans course : Vibe s’éteint, pas de second réveil ; arrêté puis repris : la mémoire repart (since : l’échec d’avant ne compte plus), resumed (align si la note a changé)', async () => {
    await project();
    await engineRunning(true);
    await proveEnds(false);
    const { vibeOn } = await import('app/controllers');
    expect(wakes()).toHaveLength(1);
    expect(vibeOn('a1')).toBe(true);
    // le tour du réveil fini sans course, rien de neuf : Vibe s'éteint, pas de second réveil
    wakes()[0].end(true);
    await settle();
    await drive();
    expect(vibeOn('a1')).toBe(false);
    expect(wakes()).toHaveLength(1);
    expect(turns(PROVE)).toHaveLength(1);

    await resume();

    // l'échec d'avant le départ ne compte pas : Prouver les invariants repart, aucun second réveil
    expect(turns(PROVE)).toHaveLength(2);
    expect(wakes()).toHaveLength(1);

    // arrêté de nouveau, la note retouchée (sa Forme : son ✓ tient) puis reprise : align d'abord
    const { setVibe } = await import('app/controllers');
    setVibe({ vibe: false });
    await settle();
    proving()?.end(true);
    await settle();
    await freeConversation();
    write(path.join(dir, NOTE), NOTE_FORME_CHANGED);
    await survey();
    await resume();

    expect(turns('/vibecoder:aligner').length).toBeGreaterThan(0);
  });
});
