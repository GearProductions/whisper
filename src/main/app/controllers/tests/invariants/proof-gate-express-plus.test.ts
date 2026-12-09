// Invariant de la preuve des invariants à la validation des modules en Express+ (note 0.16.0,
// docs/tickets/feat/0.16.0-express-plus-validation-auto.md, « Ce que ça ne doit pas faire » ; I-66, changée en Express+
// seulement) :
//   - « […] la validation des modules admet en Express+ seulement une ligne dont la rubrique de preuve est [toi], jamais une
//     rubrique absente ni une étiquette inconnue (I-66 changée en Express+ […] ; inchangée en express et au rythme par
//     défaut) ».
// En Express+, l'orchestrateur ne valide pas les modules par sa CLI (step.validate) quand une ligne « → invariant » n'a
// pas de rubrique (pas de preuve.md, ou une rubrique pour une autre ligne) ou que sa rubrique est sous une étiquette
// inconnue ; au rythme par défaut, une rubrique [toi] est toujours refusée. Chaque refus a son témoin : la même demande, la
// ligne en [toi] en Express+, valide les modules (c'est bien la rubrique ou le rythme qui retient).
// Les cas d'avant (I-66 en express) : proof-gate.test.ts (même dossier), inchangés. La porte et l'étape Modules :
// core/vibecoder/tests/invariants/proof-express-plus.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices — chaque
// tour finit aussitôt, sans rien écrire —, git réel sur un dépôt d'essai). Le rythme se règle comme l'écran le règle
// (setVibe({ express })) ; les validations à la main par le ✓ que la page envoie (markVibe) ; celle de l'orchestrateur
// par le socket, à la porte du robot (commandFromSocket, step.validate) ; ce que la page voit : le dernier conv:vibe poussé.
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import {
  closeAll, fakeClaude, fakeElectron, git, openPanel, profile, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

// La note, la Forme et les invariants validés enchaînent une dizaine de relevés.
vi.setConfig({ testTimeout: slow(20000) });

const electron = fakeElectron();
const claude = fakeClaude({ finish: true });
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const BRANCH = 'feat/0.16.0-essai';
const NOTE_TEXT = ['# 0.16.0 — essai', '', '## Ce que ça fait', '', '- un essai', '',
  '## Ce que ça ne doit pas faire', '', '- Lire un autre fichier. → invariant', '',
  '## Forme', '', '```', 'src/core/hello    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
// Un module de la Forme ; le test d'invariant de la ligne, un cas.
const MOD = 'src/core/hello/index.ts';
const INV = 'src/core/hello/tests/invariants/hello.test.ts';
const INV_TEXT = "import { it } from 'vitest';\nit('ne lit rien d’autre', () => {});\n";

let root = '';
let dir = '';
let line = '';   // la ligne « → invariant » de la note, telle que la note la donne

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  root = profile('whisper-proof-gate-plus-');
  // Le dépôt : la branche ajoute sa note et son test d'invariant (le premier commit), puis le module.
  dir = path.join(root, 'projet');
  repo(dir, { branch: BRANCH, note: NOTE_TEXT });
  write(path.join(dir, INV), INV_TEXT);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'invariants');
  write(path.join(dir, MOD), 'export const hello = 1;\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'modules');
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1' });
  line = (await import('core/vibecoder')).parseNote(NOTE_TEXT).mustNot[0].text;
});
afterEach(closeAll);

// Le dernier relevé poussé à la page.
const view = () => electron.windows.at(-1)!.sent.filter(([ch]) => ch === 'conv:vibe').at(-1)![1] as VibeView;
// Où en est la validation d'une étape : 'ok' (cochée), 'changed', 'cascade', null (jamais validée).
const checked = (step: string) => view().steps.find((s) => s.id === step)?.check?.state;
// preuve.md dans les sorties de l'agent.
const proof = (text: string) => write(path.join(root, 'vibecoder-out', 'a1', 'preuve.md'), text);
// La ligne laissée à l'utilisateur, ce que l'IA accepte non prouvé en Express+.
const TOI = () => `## [toi] ${line}\n\nLe test reste vert sur chaque mutant essayé.\n`;
// Une étiquette que le skill n'écrit pas.
const UNKNOWN = () => `## [vert] ${line}\n\nLe test passe.\n`;
// Une rubrique [toi] pour une ligne qui n'est pas dans la note : la ligne de la note n'a pas de rubrique.
const OTHER_LINE = '## [toi] Une ligne qui n’est pas dans la note.\n\nLe test reste vert.\n';

// Un relevé, comme celui des 4 s.
async function survey() {
  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  await settle();
}
// Un ✓ de la page, puis le relevé qui suit.
async function mark(target: string) {
  const { markVibe } = await import('app/controllers');
  markVibe(target, 'ok');
  await settle();
  await survey();
}
// Le rythme réglé par l'écran : false (par défaut), 'plus' (Express+).
async function rhythm(express: false | 'plus') {
  const { setVibe } = await import('app/controllers');
  setVibe({ express });
  await settle();
  await survey();
}
// L'orchestrateur valide les modules par sa CLI : step.validate à la porte du robot a1 ; sa réponse.
async function cliValidateModules() {
  const { commandFromSocket } = await import('app/controllers');
  const res = await commandFromSocket({ cmd: 'step.validate', args: { step: 'modules', verdict: 'ok' }, token: '', target: '' }, 'a1');
  await settle();
  await survey();
  return res;
}
// La note, la Forme et les invariants validés à la main, puis le rythme donné.
async function upToModules(express: false | 'plus') {
  await mark('note');
  await survey();
  await mark('forme');
  await mark(`case:${INV}:ne lit rien d’autre`);
  await mark('invariants');
  await rhythm(express);
}

describe('I-66 en Express+ : les modules ne sont validés qu’avec chaque ligne en [prouvé] ou [toi]', () => {
  it('Express+, pas de preuve.md : step.validate des modules refusé', async () => {
    await openPanel('a1');
    await upToModules('plus');

    const res = await cliValidateModules();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // la demande est refusée
    expect(res.ok).toBe(false);
    // les modules ne sont pas validés
    expect(checked('modules')).not.toBe('ok');

    // témoin : la même demande, la ligne en [toi], valide les modules en Express+
    proof(TOI());
    await survey();
    await cliValidateModules();
    expect(checked('modules')).toBe('ok');
  });

  // preuve.md existe, mais sa seule rubrique est celle d'une autre ligne.
  it('Express+, la ligne de la note sans rubrique dans preuve.md : step.validate des modules refusé', async () => {
    await openPanel('a1');
    await upToModules('plus');
    proof(OTHER_LINE);
    await survey();

    const res = await cliValidateModules();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // la demande est refusée
    expect(res.ok).toBe(false);
    // les modules ne sont pas validés
    expect(checked('modules')).not.toBe('ok');

    // témoin : la même demande, la ligne en [toi], valide les modules en Express+
    proof(TOI());
    await survey();
    await cliValidateModules();
    expect(checked('modules')).toBe('ok');
  });

  it('Express+, la rubrique de la ligne sous une étiquette inconnue : step.validate des modules refusé', async () => {
    await openPanel('a1');
    await upToModules('plus');
    proof(UNKNOWN());
    await survey();

    const res = await cliValidateModules();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // la demande est refusée
    expect(res.ok).toBe(false);
    // les modules ne sont pas validés
    expect(checked('modules')).not.toBe('ok');

    // témoin : la même demande, la ligne en [toi], valide les modules en Express+
    proof(TOI());
    await survey();
    await cliValidateModules();
    expect(checked('modules')).toBe('ok');
  });
});

describe('I-66 inchangée au rythme par défaut : une rubrique [toi] retient les modules', () => {
  it('au rythme par défaut, la ligne en [toi] : step.validate des modules refusé', async () => {
    await openPanel('a1');
    await upToModules(false);
    proof(TOI());
    await survey();

    const res = await cliValidateModules();

    // témoin : le rythme est bien celui par défaut
    expect(view().express ?? false).toBe(false);
    expect(view().expressPlus ?? false).toBe(false);
    // la demande est refusée
    expect(res.ok).toBe(false);
    // les modules ne sont pas validés
    expect(checked('modules')).not.toBe('ok');

    // témoin : passé en Express+, la même demande sur la même preuve valide les modules
    await rhythm('plus');
    await cliValidateModules();
    expect(checked('modules')).toBe('ok');
  });
});
