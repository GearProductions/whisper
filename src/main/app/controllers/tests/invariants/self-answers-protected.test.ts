// Invariant d'Express+ sur les fichiers protégés (note 0.16.0, docs/tickets/fix/0.16.0-parcours-entre-tickets.md,
// « Ce que ça ne doit pas faire ») :
//   - « Envoyer seul, en Express+, une réponse à une question qui touche `tests/invariants/`, `src/preload/` ou
//     `src/shared/bridge/channels.ts` » (ni avant ni après la validation de la note ; SPEC F-103).
// En Express+, quand Rédiger la note (avant la validation) ou Vérifier (après) finit sur une question recommandée qui
// touche un fichier protégé, à côté d'une question ordinaire recommandée : les réponses partent, sans aucune réponse
// proposée de la question protégée. Chaque absence a son témoin : le rythme est bien Express+, la course est bien finie,
// et la réponse recommandée de la question ordinaire part.
// Les fonctions pures (parseQuestions, selfAnswers) : core/vibecoder/tests/invariants/self-answers-protected.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices, git réel sur
// un dépôt d'essai). Rédiger la note (skill note), Vérifier (skill conception) et Envoyer les réponses (son message commence
// par « Réponses ») durent jusqu'à ce que le cas les finisse, après avoir écrit questions.md comme le ferait le skill ; les
// autres tours finissent aussitôt. Le rythme se règle comme l'écran (setVibe({ express: 'plus' })) ; les actions comme la
// page les lance (runVibeAction) ; la note validée par le ✓ que la page envoie (markVibe) ; ce que la page voit : le
// dernier conv:vibe poussé ; des réponses envoyées : un tour « Réponses », son message entier (text).
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import {
  closeAll, fakeClaude, fakeElectron, openPanel, profile, quiet, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

vi.setConfig({ testTimeout: slow(30000) });

const NOTE_SKILL = '/vibecoder:note';
const CHECK_SKILL = '/vibecoder:conception';
const ANSWERS = 'Réponses';
const HELD = [NOTE_SKILL, CHECK_SKILL, ANSWERS];
const electron = fakeElectron();
const claude = fakeClaude({ finish: (skill) => !HELD.includes(skill) });
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const BRANCH = 'feat/0.16.0-essai';
const NOTE_TEXT = ['# 0.16.0 — essai', '', '## Ce que ça fait', '', '- un essai', '',
  '## Forme', '', '```', 'src/core/hello    hello() · ne connaît pas : le DOM', '```', ''].join('\n');

// Une question ordinaire, une réponse recommandée : le témoin.
const ORDINARY = ['## 1. [important] Où ranger le fichier ?', 'Le fichier doit vivre quelque part.',
  '- Dans le projet', '- Dans les données de l’appli (recommandé: rien n’est écrit dans le projet)'].join('\n');
const ORDINARY_ANSWER = 'Dans les données de l’appli';
// Une question qui touche les canaux du pont, sa réponse recommandée comprise.
const PROTECTED_YES = 'Déclarer la commande';
const PROTECTED_NO = 'Passer par la CLI';
const PROTECTED = ['## 2. [important] Comment la page joint-elle la nouvelle commande ?', 'Il faut un chemin.',
  `- ${PROTECTED_YES} dans src/shared/bridge/channels.ts (recommandé: un seul endroit)`, `- ${PROTECTED_NO}`].join('\n');
const QUESTIONS = `${ORDINARY}\n\n${PROTECTED}\n`;

let dir = '';
let out = '';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  const root = profile('whisper-self-answers-protected-');
  dir = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  repo(dir, { branch: BRANCH, note: NOTE_TEXT });
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1' });
});
afterEach(closeAll);

// Le dernier relevé poussé à la page.
const view = () => electron.windows.at(-1)!.sent.filter(([ch]) => ch === 'conv:vibe').at(-1)![1] as VibeView;
// Les tours d'un skill (ou d'un message) reçus.
const turnsOf = (skill: string) => claude.turns.filter((t) => t.skill === skill);
// Tout ce qui est parti dans les tours « Réponses ».
const sent = () => turnsOf(ANSWERS).map((t) => t.text).join('\n');

// Un relevé, comme celui des 4 s, jusqu'à ce que l'appli se taise.
async function survey() {
  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  await quiet();
}
// Express+, réglé par l'écran.
async function expressPlus() {
  const { setVibe } = await import('app/controllers');
  setVibe({ express: 'plus' });
  await settle();
  await survey();
}
// La note validée par le ✓ que la page envoie, puis deux relevés.
async function validateNote() {
  const { markVibe } = await import('app/controllers');
  markVibe('note', 'ok');
  await settle();
  await survey();
  await survey();
}
// Une action lancée comme la page la lance.
async function start(id: string, args: object) {
  const { runVibeAction } = await import('app/controllers');
  await runVibeAction(id, args);
  await settle();
}
// La course en cours de ce skill finit, après avoir écrit questions.md ; puis deux relevés (l'envoi part au relevé qui suit).
async function ends(skill: string, questions: string) {
  write(path.join(out, 'questions.md'), questions);
  turnsOf(skill).at(-1)!.end(true);
  await settle();
  await survey();
  await survey();
}

describe('Express+ ne répond jamais seul à une question qui touche un fichier protégé', () => {
  it('avant la validation de la note, Rédiger la note finie sur une question qui touche les canaux du pont : aucune de ses réponses ne part', async () => {
    await openPanel('a1');
    await expressPlus();
    await start('note', { text: 'un bouton' });

    await ends(NOTE_SKILL, QUESTIONS);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la note n'est pas validée
    expect(view().steps.find((s) => s.id === 'note')?.check?.state).not.toBe('ok');
    // témoin : la réponse recommandée de la question ordinaire est partie
    expect(sent()).toContain(ORDINARY_ANSWER);
    // la réponse recommandée de la question protégée ne part pas
    expect(sent()).not.toContain(PROTECTED_YES);
    // l'autre réponse non plus
    expect(sent()).not.toContain(PROTECTED_NO);
  });

  it('après la validation de la note, Vérifier finie sur une question qui touche les canaux du pont : aucune de ses réponses ne part', async () => {
    await openPanel('a1');
    await expressPlus();
    await validateNote();
    const validated = view().steps.find((s) => s.id === 'note')?.check?.state;
    await start('design-check', {});

    await ends(CHECK_SKILL, QUESTIONS);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la note était bien validée avant la vérification
    expect(validated).toBe('ok');
    // témoin : la vérification est bien finie
    expect(turnsOf(CHECK_SKILL).at(-1)!.done).toBe(true);
    // témoin : la réponse recommandée de la question ordinaire est partie
    expect(sent()).toContain(ORDINARY_ANSWER);
    // la réponse recommandée de la question protégée ne part pas
    expect(sent()).not.toContain(PROTECTED_YES);
    // l'autre réponse non plus
    expect(sent()).not.toContain(PROTECTED_NO);
  });
});
