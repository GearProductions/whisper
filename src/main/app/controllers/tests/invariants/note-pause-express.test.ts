// Invariant de la pause de la note en express (note 0.16.0, docs/tickets/fix/0.16.0-forme-garde-la-note.md,
// « Ce que ça ne doit pas faire ») :
//   - « Lever la pause `note` en express pour que Vibe continue sur une note changée » (I-67, SPEC « Dans les deux
//     rythmes » : la note qui perd son ✓ est une pause toujours tenue, en express aussi).
// En express, le moteur en marche, la note validée puis changée autrement que par un « Accepter » : le moteur est arrêté
// à la pause de la note, l'orchestrateur, dont le tour court encore, ne lance plus aucune action, et aucun relevé ne relance
// le moteur tant que la note n'est pas revalidée.
// Chaque absence a son témoin (le rythme est bien l'express, le moteur tournait bien avant le changement).
// Le ✓ qui tombe et la note validée par l'utilisateur seul : note-by-user.test.ts (même dossier).
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices, git réel sur
// un dépôt d'essai). Le tour du moteur (vibe) dure jusqu'à ce que le cas le finisse ; les autres finissent aussitôt. Le rythme
// se règle comme l'écran (setVibe({ express })) ; Valider la note par le ✓ que la page envoie (markVibe) ; le moteur arrêté
// tel que la porte de l'orchestrateur le voit (vibeHalted) ; ce que la page voit : le dernier conv:vibe poussé ; l'orchestrateur
// demande une action comme sa CLI, run.start à la porte de son robot (orchestratorAsks).
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import {
  closeAll, fakeClaude, fakeElectron, openPanel, orchestratorAsks, profile, quiet, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

vi.setConfig({ testTimeout: slow(20000) });

const ENGINE = '/vibecoder:vibe';
const electron = fakeElectron();
const claude = fakeClaude({ finish: (skill) => skill !== ENGINE });
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const BRANCH = 'feat/0.16.0-essai';
const NOTE = `docs/tickets/${BRANCH}.md`;
const NOTE_TEXT = ['# 0.16.0 — essai', '', '## Ce que ça fait', '', '- un essai', '',
  '## Forme', '', '```', 'src/core/hello    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
// La même note dont la conception a changé : une ligne que personne n'a acceptée.
const NOTE_REDESIGNED = NOTE_TEXT.replace('- un essai\n', '- un essai\n- une ligne ajoutée depuis\n');

// Une lecture que l'orchestrateur peut lancer (resources/vibecoder/actions.fr.json).
const PONYTAIL = '/vibecoder:ponytail';

let dir = '';
let out = '';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  const root = profile('whisper-note-pause-');
  dir = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  repo(dir, { branch: BRANCH, note: NOTE_TEXT });
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1' });
});
afterEach(closeAll);

// Le dernier relevé poussé à la page.
const view = () => electron.windows.at(-1)!.sent.filter(([ch]) => ch === 'conv:vibe').at(-1)![1] as VibeView;
// Les tours du moteur lancés.
const engineTurns = () => claude.turns.filter((t) => t.skill === ENGINE);
// Le moteur arrêté, tel que la porte de l'orchestrateur le voit.
const halted = async () => (await import('app/controllers')).vibeHalted('a1');

// Un relevé, comme celui des 4 s, jusqu'à ce que l'appli se taise.
async function survey() {
  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  await quiet();
}
// Le rythme express, réglé par l'écran.
async function express() {
  const { setVibe } = await import('app/controllers');
  setVibe({ express: true });
  await settle();
  await survey();
}
// Valider la note par le ✓ que la page envoie, puis deux relevés (le moteur part au relevé qui suit).
async function validateNote() {
  const { markVibe } = await import('app/controllers');
  markVibe('note', 'ok');
  await settle();
  await survey();
  await survey();
}
// La note changée sur le disque pendant que le moteur enchaîne, puis deux relevés.
async function redesignNote() {
  write(path.join(dir, NOTE), NOTE_REDESIGNED);
  await survey();
  await survey();
}

describe('I-67 : en express, la pause de la note est tenue', () => {
  it('en express, le moteur en marche, la note changée : le moteur est arrêté', async () => {
    await openPanel('a1');
    await express();
    await validateNote();
    // témoin : le moteur tourne avant le changement
    expect(await halted()).toBe(false);

    await redesignNote();

    // témoin : le rythme est bien l'express
    expect(view().express).toBe(true);
    // le parcours se tient à la pause de la note
    expect(view().pause).toBe('note');
    // le moteur est arrêté
    expect(await halted()).toBe(true);
  });

  // Le tour du moteur court encore : c'est l'orchestrateur qui ferait continuer Vibe, action après action.
  it('en express, la note changée, le tour du moteur en cours : l’orchestrateur ne lance plus aucune action', async () => {
    await openPanel('a1');
    await express();
    await validateNote();
    // témoin : avant le changement, la même demande de l'orchestrateur part
    await orchestratorAsks(out, 'ponytail');
    const before = claude.turns.filter((t) => t.skill === PONYTAIL).length;
    expect(before).toBeGreaterThan(0);

    await redesignNote();
    await orchestratorAsks(out, 'ponytail');

    // témoin : le tour du moteur court toujours
    expect(engineTurns().at(-1)!.done).toBe(false);
    // témoin : le rythme est bien l'express
    expect(view().express).toBe(true);
    // la demande de l'orchestrateur n'a rien lancé
    expect(claude.turns.filter((t) => t.skill === PONYTAIL)).toHaveLength(before);
  });

  // Le tour du moteur fini après l'arrêt : c'est là qu'un relevé pourrait le relancer.
  it('en express, arrêté par la note changée : aucun relevé ne relance le moteur', async () => {
    await openPanel('a1');
    await express();
    await validateNote();
    await redesignNote();
    engineTurns().at(-1)!.end(true);
    await settle();
    const before = engineTurns().length;

    await survey();
    await survey();
    await survey();

    // témoin : le rythme est bien l'express
    expect(view().express).toBe(true);
    // témoin : le moteur avait bien été lancé
    expect(before).toBeGreaterThan(0);
    // aucun nouveau tour du moteur
    expect(engineTurns()).toHaveLength(before);
  });
});
