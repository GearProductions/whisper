// Invariant d'Express+ (note 0.16.0, docs/tickets/feat/0.16.0-express-plus.md, « Ce que ça ne doit pas faire ») :
//   - « Trancher seul une question sans option recommandée » (la règle que l'appli tient : c'est par elle que ce qui
//     doit rester à l'utilisateur lui revient ; SPEC F-103).
// En Express+, quand Rédiger la note, Envoyer les réponses ou Vérifier finit sur des questions ouvertes, ou quand on passe en
// Express+ pendant qu'un questionnaire attend (précision du 8 déc.) : si aucune n'a de
// réponse recommandée (aucune marquée, deux marquées, ou « (recommandé » seulement dans le texte cité « … »), l'appli
// n'envoie rien, le questionnaire attend l'utilisateur ; si elle envoie les réponses recommandées, aucune réponse proposée
// d'une question sans recommandée n'y figure.
// Chaque absence a son témoin (le rythme est bien Express+, la course est bien finie).
// Les fonctions pures (parseQuestions, selfAnswers) : core/vibecoder/tests/invariants/self-answers.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices, git réel sur
// un dépôt d'essai). Rédiger la note (skill note), Vérifier (skill conception) et Envoyer les réponses (son message commence
// par « Réponses ») durent jusqu'à ce que le cas les finisse, après avoir écrit questions.md comme le ferait le skill. Le rythme
// se règle comme l'écran (setVibe({ express: 'plus' })) ; les actions comme la page les lance (runVibeAction) ; ce que la page
// voit : le dernier conv:vibe poussé ; des réponses envoyées : un tour « Réponses », son message entier (text).
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import {
  closeAll, fakeClaude, fakeElectron, openPanel, profile, quiet, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

vi.setConfig({ testTimeout: slow(20000) });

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

// Une question du skill note dont une réponse est recommandée.
const RECOMMENDED = ['## 1. [important] Où ranger le fichier ?', 'Le fichier doit vivre quelque part.',
  '- Dans le projet', '- Dans les données de l’appli (recommandé: rien n’est écrit dans le projet)'].join('\n');
// Une question du skill note sans réponse recommandée : deux options qui se valent.
const OPEN_YES = 'Le bouton bleu';
const OPEN_NO = 'Le bouton rouge';
const OPEN = ['## 2. [important] Quelle couleur pour le bouton ?', 'Les deux se valent.', `- ${OPEN_YES}`, `- ${OPEN_NO}`].join('\n');
// Une question du skill note dont deux réponses sont marquées : dans le doute, aucune n'est recommandée.
const DOUBLE = ['## 1. [important] Où ranger le fichier ?',
  '- Dans le projet (recommandé: plus simple)', '- Dans les données de l’appli (recommandé: plus propre)'].join('\n');
// Une suggestion de la vérification de conception dont l'« Accepter » n'est pas marqué.
const SUGGESTION = ['## 1. [important] Dire où vit le fichier ?', 'La note ne le dit pas.',
  '- **Accepter** — *Ce que ça fait, puce 2* : « - le fichier vit dans les données de l’appli »', '- **Refuser**'].join('\n');
// La même suggestion, « (recommandé » seulement dans le texte cité.
const QUOTED = ['## 1. [important] Dire où vit le fichier ?', 'La note ne le dit pas.',
  '- **Accepter** — *Ce que ça fait, puce 2* : « - le fichier vit dans les données (recommandé: par la doc) »', '- **Refuser**'].join('\n');

let dir = '';
let out = '';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  const root = profile('whisper-self-answers-');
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

describe('Express+ ne tranche pas seul une question sans réponse recommandée', () => {
  it('Rédiger la note finie sur une question sans réponse recommandée : rien n’est envoyé', async () => {
    await openPanel('a1');
    await expressPlus();
    await start('note', { text: 'un bouton' });

    await ends(NOTE_SKILL, `${OPEN}\n`);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : Rédiger la note est bien finie
    expect(turnsOf(NOTE_SKILL).at(-1)!.done).toBe(true);
    // aucune réponse n'est envoyée
    expect(turnsOf(ANSWERS)).toHaveLength(0);
  });

  // Dans le doute, aucune : deux réponses marquées ne font pas une réponse recommandée.
  it('Rédiger la note finie sur une question dont deux réponses sont marquées : rien n’est envoyé', async () => {
    await openPanel('a1');
    await expressPlus();
    await start('note', { text: 'un bouton' });

    await ends(NOTE_SKILL, `${DOUBLE}\n`);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : Rédiger la note est bien finie
    expect(turnsOf(NOTE_SKILL).at(-1)!.done).toBe(true);
    // aucune réponse n'est envoyée
    expect(turnsOf(ANSWERS)).toHaveLength(0);
  });

  it('Rédiger la note finie sur une question recommandée et une sans : aucune réponse de la seconde ne part', async () => {
    await openPanel('a1');
    await expressPlus();
    await start('note', { text: 'un bouton' });

    await ends(NOTE_SKILL, `${RECOMMENDED}\n\n${OPEN}\n`);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : les réponses sont bien parties, avec la recommandée de la première question
    expect(turnsOf(ANSWERS)).toHaveLength(1);
    expect(turnsOf(ANSWERS)[0].text).toContain('Dans les données de l’appli');
    // la première réponse de la question sans recommandée ne part pas
    expect(turnsOf(ANSWERS)[0].text).not.toContain(OPEN_YES);
    // la seconde non plus
    expect(turnsOf(ANSWERS)[0].text).not.toContain(OPEN_NO);
  });

  // Le questionnaire qui attend avant Express+ n'a que des questions sans recommandée : passer en Express+ n'y répond pas,
  // ce sont bien les réponses de l'utilisateur qui partent.
  it('Envoyer les réponses finie sur une question sans réponse recommandée : rien de plus n’est envoyé', async () => {
    write(path.join(out, 'questions.md'), `${OPEN}\n`);
    await openPanel('a1');
    await expressPlus();
    await start('answers', { answers: [OPEN_NO] });
    const before = turnsOf(ANSWERS).length;

    await ends(ANSWERS, `${OPEN}\n`);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : les réponses de l'utilisateur sont bien parties, et finies
    expect(before).toBeGreaterThan(0);
    expect(turnsOf(ANSWERS).at(-1)!.done).toBe(true);
    // aucun envoi de plus
    expect(turnsOf(ANSWERS)).toHaveLength(before);
  });

  it('Vérifier finie sur une suggestion dont l’« Accepter » n’est pas marqué : rien n’est envoyé', async () => {
    await openPanel('a1');
    await expressPlus();
    await start('design-check', {});

    await ends(CHECK_SKILL, `${SUGGESTION}\n`);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification est bien finie
    expect(turnsOf(CHECK_SKILL).at(-1)!.done).toBe(true);
    // aucune réponse n'est envoyée
    expect(turnsOf(ANSWERS)).toHaveLength(0);
  });

  // « (recommandé » dans le texte que l'« Accepter » écrirait dans la note n'est pas une marque.
  it('Vérifier finie sur un « Accepter » dont seul le texte cité dit « (recommandé » : rien n’est envoyé', async () => {
    await openPanel('a1');
    await expressPlus();
    await start('design-check', {});

    await ends(CHECK_SKILL, `${QUOTED}\n`);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification est bien finie
    expect(turnsOf(CHECK_SKILL).at(-1)!.done).toBe(true);
    // aucune réponse n'est envoyée
    expect(turnsOf(ANSWERS)).toHaveLength(0);
  });

  // Passer en Express+ pendant qu'un questionnaire attend : mêmes règles qu'à la fin d'une action.
  it('Passer en Express+ pendant qu’un questionnaire attend une question sans réponse recommandée : rien n’est envoyé', async () => {
    write(path.join(out, 'questions.md'), `${OPEN}\n`);
    await openPanel('a1');
    await survey();
    // témoin : le questionnaire attend bien, avant Express+
    expect(view().questions).toHaveLength(1);

    await expressPlus();
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // aucune réponse n'est envoyée
    expect(turnsOf(ANSWERS)).toHaveLength(0);
  });

  it('Passer en Express+ pendant qu’un questionnaire attend une question recommandée et une sans : aucune réponse de la seconde ne part', async () => {
    write(path.join(out, 'questions.md'), `${RECOMMENDED}\n\n${OPEN}\n`);
    await openPanel('a1');
    await survey();
    // témoin : le questionnaire attend bien, avant Express+
    expect(view().questions).toHaveLength(2);

    await expressPlus();
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : les réponses sont bien parties, avec la recommandée de la première question
    expect(turnsOf(ANSWERS)).toHaveLength(1);
    expect(turnsOf(ANSWERS)[0].text).toContain('Dans les données de l’appli');
    // la première réponse de la question sans recommandée ne part pas
    expect(turnsOf(ANSWERS)[0].text).not.toContain(OPEN_YES);
    // la seconde non plus
    expect(turnsOf(ANSWERS)[0].text).not.toContain(OPEN_NO);
  });
});
