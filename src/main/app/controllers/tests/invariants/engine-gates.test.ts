// Invariants de l'appli qui enchaîne elle-même les étapes du parcours (note 0.16.0,
// docs/tickets/feat/0.16.0-appli-enchaine-etapes.md, « Ce que ça ne doit pas faire ») :
//   - « L'appli ne lance jamais seule une course quand la pause du relevé est tenue (holdsPause), ni le moteur arrêté
//     (Arrêter, halted) : la même règle que la porte agent aujourd'hui » ;
//   - « L'appli ne lance jamais la course suivante après une course en échec ou arrêtée, après une réponse qui commence
//     par « Appels refusés », ni quand un fichier de retour porte une rubrique [toi] — sauf les deux de preuve.md du
//     point 2 […] » (ici : l'échec, l'arrêt, une rubrique [toi] de preuve.md ; chaque cas, et les appels refusés, sur le
//     geste du moteur : core/vibecoder/tests/invariants/engine.test.ts) ;
//   - « L'appli ne valide les modules que quand la preuve passe (I-66, inchangée : elle vaut aussi pour la validation
//     par l'appli) » ;
//   - « L'appli ne valide jamais la note et ne l'écrit pas (I-67, inchangée) ».
// Le moteur en route, la course Prouver les invariants finit : rien d'autre ne part dans ces cas, les modules ne sont pas
// validés sans la preuve passée, la note n'est ni validée ni réécrite. Chaque absence a son témoin : le moteur tournait
// (il avait lancé la course), et, la cause levée (Reprendre, la preuve passée, la décision écrite), il avance.
// Les cas d'avant (I-66 et I-67 par la CLI et la page) : proof-gate*.test.ts, note-by-user.test.ts,
// note-self-validation.test.ts (même dossier), inchangés.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices, git réel sur
// un dépôt d'essai). Chaque tour dure jusqu'à ce que le cas le finisse (end) ; les fichiers de retour sont écrits comme le
// ferait le skill. Le dépôt : la note et son test d'invariant commités, puis le module ; le cas du test validé, puis la note
// (le moteur part et lance Prouver les invariants), la Forme et les invariants. Le rythme se règle comme l'écran
// (setVibe({ express })) ; Arrêter comme la bannière (setVibe({ vibe: false })) ; Reprendre comme la page la lance
// (runVibeAction('vibe')) ; les validations par le ✓ que la page envoie (markVibe) ; arrêter une course comme son bouton
// (vibeRunOp) ; ce que la page voit : le dernier conv:vibe poussé.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import {
  closeAll, fakeClaude, fakeElectron, git, openPanel, profile, quiet, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

// Le parcours jusqu'aux modules, puis la fin d'une course et ce qui la suit : une quinzaine de relevés.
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
// La même note dont la conception a changé : une ligne que personne n'a acceptée.
const NOTE_REDESIGNED = NOTE_TEXT.replace('- un essai\n', '- un essai\n- une ligne ajoutée depuis\n');
// La même note dont la ligne porte la décision prise seule en Express+ (le skill prouver l'y écrit).
const NOTE_DECIDED = NOTE_TEXT.replace('- Lire un autre fichier. → invariant',
  "- Lire un autre fichier. → invariant\n  Décision : accepté non prouvé, le test reste vert — décidé seul par l'agent (Express+).");
// Un module de la Forme ; le test d'invariant de la ligne, un cas.
const MOD = 'src/core/hello/index.ts';
const INV = 'src/core/hello/tests/invariants/hello.test.ts';
const INV_TEXT = "import { it } from 'vitest';\nit('ne lit rien d’autre', () => {});\n";

let dir = '';
let out = '';
let line = '';   // la ligne « → invariant » de la note du dépôt, telle que la note la donne

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  const root = profile('whisper-engine-gates-');
  dir = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1' });
});
afterEach(closeAll);

// Le dépôt : la branche ajoute sa note et son test d'invariant (le premier commit), puis le module.
async function project(note = NOTE_TEXT) {
  repo(dir, { branch: BRANCH, note });
  write(path.join(dir, INV), INV_TEXT);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'invariants');
  write(path.join(dir, MOD), 'export const hello = 1;\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'modules');
  line = (await import('core/vibecoder')).parseNote(note).mustNot[0].text;
}

// Le dernier relevé poussé à la page.
const view = () => electron.windows.at(-1)!.sent.filter(([ch]) => ch === 'conv:vibe').at(-1)![1] as VibeView;
// La validation d'une étape : son état ('ok', 'changed', 'cascade', null) et qui l'a posée ('system' ou la main).
const check = (step: string) => view().steps.find((s) => s.id === step)?.check;
// Les courses parties (chaque tour reçu, hors de la conversation de l'agent qu'on réveille).
const runs = () => claude.turns.filter((t) => t.skill !== ENGINE).length;
// La course Prouver les invariants en cours.
const proving = () => claude.turns.filter((t) => t.skill === PROVE && !t.done).at(-1);
// L'état de la dernière course Prouver les invariants à l'écran.
const proveState = () => view().runs?.find((r) => r.id === 'prove')?.state;
// preuve.md dans les sorties de l'agent : la ligne prouvée, ou laissée à l'utilisateur ([toi]).
const proof = (label: 'prouvé' | 'toi') => write(path.join(out, 'preuve.md'), `## [${label}] ${line}\n\nAucun mutant ne compte.\n`);

// Un relevé, comme celui des 4 s, jusqu'à ce que l'appli se taise.
async function survey() {
  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  await quiet();
}
// Les relevés qui suivent un geste : le moteur joue un geste par relevé (valider, puis lancer).
async function drive() {
  await survey();
  await survey();
  await survey();
}
// Un ✓ de la page, puis le relevé qui suit.
async function mark(target: string) {
  const { markVibe } = await import('app/controllers');
  markVibe(target, 'ok');
  await settle();
  await survey();
}
// Reprendre, comme la page la lance.
async function resume() {
  const { runVibeAction } = await import('app/controllers');
  await runVibeAction('vibe', {});
  await settle();
  await drive();
}
// La course Prouver les invariants finit (succès ou échec).
async function proveEnds(ok: boolean) {
  proving()?.end(ok);
  await settle();
  await drive();
}
// Le panneau ouvert, le rythme donné ; le cas validé, puis la note (le moteur part), la Forme et les invariants.
async function engineRunning(express: boolean | 'plus') {
  await openPanel('a1');
  const { setVibe } = await import('app/controllers');
  setVibe({ express });
  await settle();
  await survey();
  await mark(`case:${INV}:ne lit rien d’autre`);
  await mark('note');
  await drive();
  await mark('forme');
  await mark('invariants');
}

describe('l’appli ne lance aucune course le moteur arrêté ni à une pause tenue', () => {
  it('Arrêter pendant une course, en express : à sa fin, aucune autre course ne part', async () => {
    await project();
    await engineRunning(true);
    const started = proving();
    const wasOn = view().vibe;
    const { setVibe } = await import('app/controllers');
    setVibe({ vibe: false });
    await settle();
    proof('prouvé');
    const before = runs();

    await proveEnds(true);

    // témoin : le moteur tournait et avait lancé Prouver les invariants
    expect(wasOn).toBe(true);
    expect(started).toBeDefined();
    // aucune course de plus
    expect(runs()).toEqual(before);
    // témoin : Reprendre, et la course suivante part
    await resume();
    expect(runs()).toBeGreaterThan(before);
  });

  // Les modules prouvés, au rythme par défaut : la pause des modules est tenue.
  it('la pause des modules tenue au rythme par défaut : à la fin de la preuve, aucune autre course ne part', async () => {
    await project();
    await engineRunning(false);
    const started = proving();
    proof('prouvé');
    const before = runs();

    await proveEnds(true);

    // témoin : le moteur avait lancé Prouver les invariants
    expect(started).toBeDefined();
    // témoin : le parcours se tient bien à la pause des modules
    expect(view().pause).toBe('modules');
    // aucune course de plus
    expect(runs()).toEqual(before);
    // témoin : Reprendre, et la course suivante part
    await resume();
    expect(runs()).toBeGreaterThan(before);
  });

  // La note change pendant la course : sa pause est tenue dans les trois rythmes.
  it('la note changée pendant une course, en express : à sa fin, aucune autre course ne part', async () => {
    await project();
    await engineRunning(true);
    const started = proving();
    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await survey();
    proof('prouvé');
    const before = runs();

    await proveEnds(true);

    // témoin : le moteur avait lancé Prouver les invariants
    expect(started).toBeDefined();
    // témoin : le parcours se tient bien à la pause de la note
    expect(view().pause).toBe('note');
    // aucune course de plus
    expect(runs()).toEqual(before);
    // témoin : la note revalidée par l'utilisateur, Reprendre, et une course part
    await mark('note');
    await resume();
    expect(runs()).toBeGreaterThan(before);
  });
});

describe('l’appli ne lance pas la course suivante après un échec, un arrêt ou une rubrique [toi]', () => {
  // Le témoin des cas qui suivent : la même course, finie bien sur une preuve passée, fait partir la suivante.
  it('témoin : Prouver les invariants finie sur une preuve passée, en express, la course suivante part', async () => {
    await project();
    await engineRunning(true);
    proof('prouvé');
    const before = runs();

    await proveEnds(true);

    // une course de plus est partie
    expect(runs()).toBeGreaterThan(before);
  });

  it('Prouver les invariants en échec, en express : aucune autre course ne part', async () => {
    await project();
    await engineRunning(true);
    proof('prouvé');
    const before = runs();

    await proveEnds(false);

    // témoin : la course a bien fini en échec
    expect(proveState()).toBe('failed');
    // aucune course de plus
    expect(runs()).toEqual(before);
  });

  it('Prouver les invariants arrêtée, en express : aucune autre course ne part', async () => {
    await project();
    await engineRunning(true);
    proof('prouvé');
    const before = runs();
    const { vibeRunOp } = await import('app/controllers');

    await vibeRunOp('prove', 'stop');
    await settle();
    await drive();

    // témoin : la course a bien été arrêtée
    expect(proveState()).toBe('stopped');
    // aucune course de plus
    expect(runs()).toEqual(before);
  });

  // Hors d'Express+, une rubrique [toi] de preuve.md (pas un test resté vert) remonte à l'utilisateur.
  it('preuve.md porte une rubrique [toi], en express : aucune autre course ne part', async () => {
    await project();
    await engineRunning(true);
    proof('toi');
    const before = runs();

    await proveEnds(true);

    // témoin : la course a bien fini sur un succès
    expect(proveState()).toBe('done');
    // aucune course de plus
    expect(runs()).toEqual(before);
  });
});

describe('I-66 : l’appli ne valide les modules que la preuve passée', () => {
  it('témoin : la preuve passée, en express, les modules sont validés par le système', async () => {
    await project();
    await engineRunning(true);
    proof('prouvé');

    await proveEnds(true);

    // les modules sont validés
    expect(check('modules')?.state).toBe('ok');
    // par le système, pas à la main
    expect(check('modules')?.by).toBe('system');
  });

  // Hors d'Express+, une rubrique [toi] ne passe jamais.
  it('la ligne en [toi], en express : les modules ne sont pas validés', async () => {
    await project();
    await engineRunning(true);
    const started = proving();
    proof('toi');

    await proveEnds(true);

    // témoin : le moteur avait lancé Prouver les invariants
    expect(started).toBeDefined();
    // les modules ne sont pas validés
    expect(check('modules')?.state).not.toBe('ok');
  });

  // En Express+, la rubrique [toi] ne passe que si la note écrit la décision prise seule.
  it('la ligne en [toi] en Express+, la note sans la décision : les modules ne sont pas validés', async () => {
    await project();
    await engineRunning('plus');
    const started = proving();
    proof('toi');

    await proveEnds(true);

    // témoin : le moteur avait lancé Prouver les invariants, en Express+
    expect(started).toBeDefined();
    expect(view().expressPlus).toBe(true);
    // les modules ne sont pas validés
    expect(check('modules')?.state).not.toBe('ok');
  });

  it('témoin : la ligne en [toi] en Express+, la note qui écrit la décision, les modules sont validés par le système', async () => {
    await project(NOTE_DECIDED);
    await engineRunning('plus');
    proof('toi');

    await proveEnds(true);

    // les modules sont validés
    expect(check('modules')?.state).toBe('ok');
    // par le système, pas à la main
    expect(check('modules')?.by).toBe('system');
  });
});

describe('I-67 : l’appli ne valide jamais la note et ne l’écrit pas', () => {
  // La note change pendant que le moteur tourne ; la course finit sur une preuve passée, le moteur a de quoi avancer.
  it('la note changée pendant une course, en express : le moteur ne la revalide pas et ne la réécrit pas', async () => {
    await project();
    await engineRunning(true);
    const started = proving();
    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await survey();
    proof('prouvé');

    await proveEnds(true);
    await drive();

    // témoin : le moteur avait lancé Prouver les invariants
    expect(started).toBeDefined();
    // la note n'est pas revalidée
    expect(check('note')?.state).not.toBe('ok');
    // la note sur le disque est celle que l'utilisateur a écrite
    expect(fs.readFileSync(path.join(dir, NOTE), 'utf8')).toEqual(NOTE_REDESIGNED);
  });
});
