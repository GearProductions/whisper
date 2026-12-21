// Invariant de la preuve des invariants en Express+ sur un test protégé (note 0.16.0,
// docs/tickets/fix/0.16.0-parcours-entre-tickets.md, « Ce que ça ne doit pas faire » ; I-66 en Express+) :
//   - « Laisser passer seul, en Express+, une preuve bloquée qui demande de toucher un test protégé ».
// En Express+, l'orchestrateur ne valide pas les modules par sa CLI (step.validate) quand la rubrique [toi] de la ligne
// « → invariant » nomme, par sa ligne « vert : <fichier> », un test d'invariant qui existait à la base de la branche. Le
// témoin : la même demande, la rubrique nommant le test que la branche crée, valide les modules (c'est bien le fichier
// d'avant la branche qui retient).
// La porte, l'étape Modules et le moteur : core/vibecoder/tests/invariants/proof-protected.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices — chaque
// tour finit aussitôt, sans rien écrire —, git réel sur un dépôt d'essai). La base (main) a déjà un test d'invariant ; la
// branche ajoute sa note, un nouveau test d'invariant, puis le module. Le rythme se règle comme l'écran le règle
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
// Un module de la Forme ; le test d'invariant d'avant la branche (protégé) ; celui que la branche crée, un cas.
const MOD = 'src/core/hello/index.ts';
const OLD_INV = 'src/core/base/tests/invariants/base.test.ts';
const OLD_INV_TEXT = "import { it } from 'vitest';\nit('ne touche à rien', () => {});\n";
const INV = 'src/core/hello/tests/invariants/hello.test.ts';
const INV_TEXT = "import { it } from 'vitest';\nit('ne lit rien d’autre', () => {});\n";

let root = '';
let dir = '';
let line = '';   // la ligne « → invariant » de la note, telle que la note la donne

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  root = profile('whisper-proof-gate-protected-');
  dir = path.join(root, 'projet');
  // La base : un test d'invariant déjà là ; la branche repartie d'elle.
  repo(dir, { branch: BRANCH, note: NOTE_TEXT });
  git(dir, 'checkout', '-q', 'main');
  write(path.join(dir, OLD_INV), OLD_INV_TEXT);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'checkout', '-q', BRANCH);
  git(dir, 'rebase', '-q', 'main');
  // La branche : son test d'invariant (le premier commit), puis le module.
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
// La ligne laissée à l'utilisateur parce qu'un test reste vert, la ligne fixe « vert : <fichier> » du skill prouver.
const GREEN = (file: string) => `## [toi] ${line}\n\nLe test reste vert sur chaque mutant.\nvert : ${file}\n`;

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
// L'orchestrateur valide les modules par sa CLI : step.validate à la porte du robot a1 ; sa réponse.
async function cliValidateModules() {
  const { commandFromSocket } = await import('app/controllers');
  const res = await commandFromSocket({ cmd: 'step.validate', args: { step: 'modules', verdict: 'ok' }, token: '', target: '' }, 'a1');
  await settle();
  await survey();
  return res;
}
// La note, la Forme et les invariants validés à la main, puis Express+.
async function upToModulesPlus() {
  await mark('note');
  await survey();
  await mark('forme');
  await mark(`case:${INV}:ne lit rien d’autre`);
  await mark('invariants');
  const { setVibe } = await import('app/controllers');
  setVibe({ express: 'plus' });
  await settle();
  await survey();
}

describe('Express+ ne laisse jamais passer seul une preuve bloquée sur un test protégé', () => {
  it('Express+, la rubrique [toi] nomme un test d’invariant d’avant la branche : step.validate des modules refusé', async () => {
    await openPanel('a1');
    await upToModulesPlus();
    proof(GREEN(OLD_INV));
    await survey();

    const res = await cliValidateModules();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // la demande est refusée
    expect(res.ok).toBe(false);
    // les modules ne sont pas validés
    expect(checked('modules')).not.toBe('ok');

    // témoin : la même demande, la rubrique nommant le test que la branche crée, valide les modules
    proof(GREEN(INV));
    await survey();
    await cliValidateModules();
    expect(checked('modules')).toBe('ok');
  });
});
