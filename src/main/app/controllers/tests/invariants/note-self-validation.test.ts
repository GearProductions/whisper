// Invariants d'Express+ qui valide la note seul (note 0.16.0, docs/tickets/feat/0.16.0-express-plus-validation-auto.md,
// « Ce que ça ne doit pas faire » ; I-67, changée en Express+ seulement) :
//   - « Valider seule la note en Express+, à la fin d'une vérification comme au passage en Express+, tant qu'une question
//     reste ouverte (une sans option recommandée comprise), ou sans une vérification qui n'a rien trouvé (jamais vérifiée,
//     vérification en échec ou arrêtée) » (une question recommandée est ouverte elle aussi tant qu'aucune vérification ne
//     l'a refermée ; l'échec et l'arrêt, à la fin de la vérification comme au passage en Express+) ;
//   - « Valider seule la note changée depuis la vérification qui n'a rien trouvé » ;
//   - « Relancer le moteur à la revalidation seule de la note s'il n'était pas en marche quand son changement l'a arrêté »
//     (ici : arrêté par Arrêter, par la pause d'une étape dont l'utilisateur a retiré le ✓ — tenue en Express+ aussi —,
//     ou l'appli relancée, avant le changement ; revalidée à la fin d'une vérification comme au passage en Express+) ;
//   - « Valider seule la note au rythme par défaut ou en Express » (la fin d'une vérification sur une note jamais validée,
//     au rythme par défaut comme en express : déjà tenue par note-by-user.test.ts, même dossier ; ici, le passage en Express
//     seul et la note validée puis changée, en Express seul) ;
//   - « Valider seule la note après qu'on a quitté Express+, même si la vérification a fini en Express+ » ;
//   - « Laisser l'orchestrateur valider la note : step.validate refuse toujours note, Express+ compris » ;
//   - « Écrire la note sur le disque ou changer sa conception en la validant seule ».
// Chaque absence a son témoin : le rythme, la vérification bien finie, et la même note validée seule une fois la condition
// levée (la validation seule existe, c'est bien la condition qui la retient).
// Les cas d'avant (I-67 au rythme par défaut et en express) : note-by-user.test.ts et note-pause-express.test.ts, inchangés.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices, git réel sur
// un dépôt d'essai). Vérifier (skill conception) et le moteur (skill vibe) durent jusqu'à ce que le cas les finisse ; les
// autres tours finissent aussitôt. Vérifier finit après avoir écrit questions.md comme le ferait le skill (vide : rien
// trouvé). Le rythme se règle comme l'écran (setVibe({ express })) ; Arrêter le moteur comme la bannière
// (setVibe({ vibe: false })) ; Valider la note par le ✓ que la page envoie (markVibe) ; Vérifier comme la page la lance
// (runVibeAction) ; l'orchestrateur par le socket (commandFromSocket) ; ce que la page voit : le dernier conv:vibe poussé.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import {
  closeAll, fakeClaude, fakeElectron, openPanel, profile, quiet, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

vi.setConfig({ testTimeout: slow(30000) });

const ENGINE = '/vibecoder:vibe';
const CHECK = '/vibecoder:conception';
const electron = fakeElectron();
const claude = fakeClaude({ finish: (skill) => skill !== ENGINE && skill !== CHECK });
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const BRANCH = 'feat/0.16.0-essai';
const NOTE = `docs/tickets/${BRANCH}.md`;
const NOTE_TEXT = ['# 0.16.0 — essai', '', '## Ce que ça fait', '', '- un essai', '',
  '## Forme', '', '```', 'src/core/hello    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
// La même note dont la conception a changé : une ligne que personne n'a acceptée.
const NOTE_REDESIGNED = NOTE_TEXT.replace('- un essai\n', '- un essai\n- une ligne ajoutée depuis\n');
// Une question de la vérification sans réponse recommandée : deux options qui se valent.
const OPEN = ['## 1. [important] Quelle couleur pour le bouton ?', 'Les deux se valent.', '- Le bouton bleu', '- Le bouton rouge', ''].join('\n');
// Une question de la vérification dont une réponse est recommandée (Express+ la tranche seul, F-103).
const RECOMMENDED = ['## 1. [important] Où ranger le fichier ?', 'Le fichier doit vivre quelque part.',
  '- Dans le projet', '- Dans les données de l’appli (recommandé: rien n’est écrit dans le projet)', ''].join('\n');
// Ce qu'écrit une vérification qui n'a rien trouvé.
const NOTHING = '';

let dir = '';
let out = '';

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  const root = profile('whisper-note-self-validation-');
  dir = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  repo(dir, { branch: BRANCH, note: NOTE_TEXT });
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1' });
});
afterEach(closeAll);

// Le dernier relevé poussé à la page.
const view = () => electron.windows.at(-1)!.sent.filter(([ch]) => ch === 'conv:vibe').at(-1)![1] as VibeView;
// Où en est la validation de la note : 'ok' (cochée), 'changed', 'cascade', null (jamais validée).
const noteChecked = () => view().steps.find((s) => s.id === 'note')?.check?.state;
// Les tours d'un skill reçus.
const turnsOf = (skill: string) => claude.turns.filter((t) => t.skill === skill);
// Une vérification en cours.
const checkRunning = () => turnsOf(CHECK).some((t) => !t.done);
// Le texte de la note sur le disque.
const noteOnDisk = () => fs.readFileSync(path.join(dir, NOTE), 'utf8');
// Le moteur arrêté, tel que la porte de l'orchestrateur le voit.
const halted = async () => (await import('app/controllers')).vibeHalted('a1');

// Un relevé, comme celui des 4 s, jusqu'à ce que l'appli se taise.
async function survey() {
  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  await quiet();
}
// Le rythme réglé par l'écran : false (par défaut), true (Express), 'plus' (Express+) ; puis un relevé.
async function rhythm(express: boolean | 'plus') {
  const { setVibe } = await import('app/controllers');
  setVibe({ express });
  await settle();
  await survey();
}
// Vérifier, comme la page la lance (sauf si une vérification est déjà en cours : lancée seule par l'appli).
async function startCheck() {
  if (checkRunning()) return;
  const { runVibeAction } = await import('app/controllers');
  await runVibeAction('design-check', {});
  await settle();
}
// La vérification en cours finit sur un succès après avoir écrit questions.md ; puis deux relevés (ce qui suit sa fin part
// au relevé qui suit).
async function checkEnds(questions: string) {
  write(path.join(out, 'questions.md'), questions);
  turnsOf(CHECK).at(-1)!.end(true);
  await settle();
  await survey();
  await survey();
}
// Vérifier lancée puis finie sur ces questions.
async function check(questions: string) {
  await startCheck();
  await checkEnds(questions);
}
// L'appli relancée : l'instance d'avant fermée (closeAll : socket, relevé), les modules rechargés, le panneau rouvert ; le
// profil, le dépôt et les sorties restent.
async function relaunch() {
  await closeAll();
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  await openPanel('a1');
}
// Valider la note par le ✓ que la page envoie, puis deux relevés (le moteur part au relevé qui suit).
async function validateNote() {
  const { markVibe } = await import('app/controllers');
  markVibe('note', 'ok');
  await settle();
  await survey();
  await survey();
}

describe('Express+ ne valide pas seul la note tant que quelque chose reste ouvert ou sans vérification qui n’a rien trouvé', () => {
  it('Vérifier finie en Express+ sur une question sans réponse recommandée : la note n’est pas validée', async () => {
    await openPanel('a1');
    await rhythm('plus');

    await check(OPEN);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification est bien finie, la question reste ouverte
    expect(turnsOf(CHECK).at(-1)!.done).toBe(true);
    expect(view().questions.length).toBeGreaterThan(0);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : la vérification suivante, qui ne trouve rien, la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });

  // La vérification n'a rien trouvé ; une question sans réponse recommandée est ouverte depuis (questions.md écrit par
  // une autre course).
  it('passé en Express+ après une vérification qui n’a rien trouvé, une question sans réponse recommandée ouverte : la note n’est pas validée', async () => {
    await openPanel('a1');
    await check(NOTHING);
    write(path.join(out, 'questions.md'), OPEN);
    await survey();

    await rhythm('plus');
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification n'a rien trouvé, pour la note telle qu'elle est ; la question reste ouverte
    expect(view().note?.verified).toBe('clean');
    expect(view().questions.length).toBeGreaterThan(0);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : la question fermée, une vérification qui ne trouve rien la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });

  it('passé en Express+ sans aucune vérification : aucun relevé ne valide la note', async () => {
    await openPanel('a1');

    await rhythm('plus');
    await survey();
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : aucune vérification n'est partie
    expect(turnsOf(CHECK)).toHaveLength(0);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : une vérification qui ne trouve rien la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });

  it('Vérifier en échec en Express+ : la note n’est pas validée', async () => {
    await openPanel('a1');
    await rhythm('plus');
    await startCheck();

    turnsOf(CHECK).at(-1)!.end(false);
    await settle();
    await survey();
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification est bien finie
    expect(turnsOf(CHECK).at(-1)!.done).toBe(true);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : une vérification qui ne trouve rien la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });

  it('Vérifier arrêtée en Express+ : la note n’est pas validée', async () => {
    await openPanel('a1');
    await rhythm('plus');
    await startCheck();
    const { vibeRunOp } = await import('app/controllers');

    await vibeRunOp('design-check', 'stop');
    await settle();
    await survey();
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification est bien arrêtée
    expect(turnsOf(CHECK).at(-1)!.done).toBe(true);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // la course arrêtée gardée (Garder, le choix qui suit un arrêt) : toujours pas validée
    await vibeRunOp('design-check', 'keep');
    await settle();
    await survey();
    await survey();
    expect(noteChecked()).not.toBe('ok');
    // témoin : une vérification qui ne trouve rien la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });

  // La vérification trouve une question dont une réponse est recommandée : Express+ envoie la réponse lui-même (F-103),
  // mais la question était ouverte à la fin de cette vérification.
  it('Vérifier finie en Express+ sur une question dont une réponse est recommandée : la note n’est pas validée', async () => {
    await openPanel('a1');
    await rhythm('plus');

    await check(RECOMMENDED);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification est bien finie sur cette question
    expect(turnsOf(CHECK)[0].done).toBe(true);
    // témoin : la question est bien tranchée seule (sa réponse recommandée envoyée), pas laissée à l'utilisateur
    expect(turnsOf('Réponses').length).toBeGreaterThan(0);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : une vérification qui ne trouve rien la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });

  it('passé en Express+ après une vérification en échec : la note n’est pas validée', async () => {
    await openPanel('a1');
    await startCheck();
    turnsOf(CHECK).at(-1)!.end(false);
    await settle();
    await survey();

    await rhythm('plus');
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification est bien finie
    expect(turnsOf(CHECK).at(-1)!.done).toBe(true);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : une vérification qui ne trouve rien la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });

  it('passé en Express+ après une vérification arrêtée : la note n’est pas validée', async () => {
    await openPanel('a1');
    await startCheck();
    const { vibeRunOp } = await import('app/controllers');
    await vibeRunOp('design-check', 'stop');
    await settle();
    await vibeRunOp('design-check', 'keep');
    await settle();
    await survey();

    await rhythm('plus');
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification est bien arrêtée
    expect(turnsOf(CHECK).at(-1)!.done).toBe(true);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : une vérification qui ne trouve rien la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });
});

describe('Express+ ne valide pas seul la note changée depuis la vérification qui n’a rien trouvé', () => {
  // La vérification lit la note au clic ; la note change pendant qu'elle travaille.
  it('la note changée pendant la vérification, en Express+ : la note n’est pas validée', async () => {
    await openPanel('a1');
    await rhythm('plus');
    await startCheck();

    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await checkEnds(NOTHING);

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification n'a rien trouvé, sur la note d'avant
    expect(view().note?.verified).toBe('edited');
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : une vérification de la note telle qu'elle est la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });

  it('passé en Express+ quand la note a changé depuis la vérification qui n’a rien trouvé : la note n’est pas validée', async () => {
    await openPanel('a1');
    await check(NOTHING);
    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await survey();

    await rhythm('plus');
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la vérification n'a rien trouvé, sur la note d'avant
    expect(view().note?.verified).toBe('edited');
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : une vérification de la note telle qu'elle est la valide seule
    await check(NOTHING);
    expect(noteChecked()).toBe('ok');
  });
});

describe('la revalidation seule ne relance pas un moteur qui n’était pas en marche', () => {
  // Le moteur arrêté par Arrêter, puis la note changée : sa revalidation seule ne doit pas le relancer.
  it('Express+, le moteur arrêté par Arrêter, puis la note changée et revalidée seule : le moteur ne repart pas', async () => {
    await openPanel('a1');
    await rhythm('plus');
    await validateNote();
    const started = turnsOf(ENGINE).length;
    const { setVibe } = await import('app/controllers');
    setVibe({ vibe: false });
    await settle();
    const stopped = await halted();
    turnsOf(ENGINE).at(-1)?.end(true);
    await settle();
    await survey();
    const before = turnsOf(ENGINE).length;

    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await survey();
    await survey();
    await check(NOTHING);
    await survey();

    // témoin : le moteur était bien parti, puis arrêté avant le changement
    expect(started).toBeGreaterThan(0);
    expect(stopped).toBe(true);
    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la note changée est bien revalidée seule
    expect(noteChecked()).toBe('ok');
    // aucun nouveau tour du moteur
    expect(turnsOf(ENGINE)).toHaveLength(before);
  });

  // Le moteur arrêté par Arrêter, puis la note changée et vérifiée hors d'Express+ (pas revalidée) : c'est le passage en
  // Express+ qui la revalide seule ; il ne doit pas relancer le moteur.
  it('le moteur arrêté par Arrêter, la note changée puis vérifiée, revalidée seule au passage en Express+ : le moteur ne repart pas', async () => {
    await openPanel('a1');
    await validateNote();
    const started = turnsOf(ENGINE).length;
    const { setVibe } = await import('app/controllers');
    setVibe({ vibe: false });
    await settle();
    const stopped = await halted();
    turnsOf(ENGINE).at(-1)?.end(true);
    await settle();
    await survey();
    const before = turnsOf(ENGINE).length;
    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await survey();
    await survey();
    await check(NOTHING);
    const lost = noteChecked();

    await rhythm('plus');
    await survey();
    await survey();

    // témoin : le moteur était bien parti, puis arrêté avant le changement
    expect(started).toBeGreaterThan(0);
    expect(stopped).toBe(true);
    // témoin : la note n'était pas revalidée avant le passage en Express+
    expect(lost).not.toBe('ok');
    // témoin : le rythme est bien Express+ et la note revalidée seule à son passage
    expect(view().expressPlus).toBe(true);
    expect(noteChecked()).toBe('ok');
    // aucun nouveau tour du moteur
    expect(turnsOf(ENGINE)).toHaveLength(before);
  });

  // Le moteur arrêté par la pause d'une étape dont l'utilisateur a retiré le ✓ (la Forme), puis la note changée : sa
  // revalidation seule ne doit pas le relancer.
  it('Express+, le moteur arrêté par la pause de la Forme dont le ✓ est retiré, puis la note changée et revalidée seule : le moteur ne repart pas', async () => {
    await openPanel('a1');
    await rhythm('plus');
    await validateNote();
    const started = turnsOf(ENGINE).length;
    const { markVibe } = await import('app/controllers');
    markVibe('forme', 'ok');
    await settle();
    await survey();
    markVibe('forme', null);
    await settle();
    await survey();
    const paused = view().pause;
    const stopped = await halted();
    turnsOf(ENGINE).at(-1)?.end(true);
    await settle();
    await survey();
    const before = turnsOf(ENGINE).length;

    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await survey();
    await survey();
    await check(NOTHING);
    await survey();

    // témoin : le moteur était bien parti, puis arrêté à la pause de la Forme avant le changement
    expect(started).toBeGreaterThan(0);
    expect(paused).toBe('withdrawn:forme');
    expect(stopped).toBe(true);
    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la note changée est bien revalidée seule
    expect(noteChecked()).toBe('ok');
    // aucun nouveau tour du moteur
    expect(turnsOf(ENGINE)).toHaveLength(before);
  });

  // Le moteur en marche quand l'appli est relancée : après, il ne tourne plus ; la note changée ensuite, puis revalidée seule.
  it('l’appli relancée pendant que le moteur tournait, puis la note changée et revalidée seule en Express+ : le moteur ne repart pas', async () => {
    await openPanel('a1');
    await validateNote();
    const started = turnsOf(ENGINE).length;
    await relaunch();
    const before = turnsOf(ENGINE).length;

    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await survey();
    await survey();
    await rhythm('plus');
    await check(NOTHING);
    await survey();

    // témoin : le moteur était bien parti avant la relance
    expect(started).toBeGreaterThan(0);
    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // témoin : la note changée est bien revalidée seule
    expect(noteChecked()).toBe('ok');
    // aucun nouveau tour du moteur
    expect(turnsOf(ENGINE)).toHaveLength(before);
  });
});

describe('hors d’Express+, la note n’est validée que par l’utilisateur', () => {
  // La vérification finit en Express+ ; l'utilisateur quitte Express+ avant le relevé qui validerait.
  it('Vérifier finie sans rien trouver en Express+, puis Express+ quitté : la note n’est pas validée', async () => {
    await openPanel('a1');
    await rhythm('plus');
    await startCheck();
    write(path.join(out, 'questions.md'), NOTHING);
    turnsOf(CHECK).at(-1)!.end(true);
    await settle();

    await rhythm(false);
    await survey();
    await survey();

    // témoin : Express+ est bien quitté
    expect(view().expressPlus ?? false).toBe(false);
    // témoin : la vérification n'a rien trouvé, pour la note telle qu'elle est
    expect(view().note?.verified).toBe('clean');
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : repassé en Express+, la même note est validée seule
    await rhythm('plus');
    await survey();
    expect(noteChecked()).toBe('ok');
  });

  it('passé en Express seul après une vérification qui n’a rien trouvé : la note n’est pas validée', async () => {
    await openPanel('a1');
    await check(NOTHING);

    await rhythm(true);
    await survey();
    await survey();

    // témoin : le rythme est bien Express, pas Express+
    expect(view().express).toBe(true);
    expect(view().expressPlus ?? false).toBe(false);
    // témoin : la vérification n'a rien trouvé, pour la note telle qu'elle est
    expect(view().note?.verified).toBe('clean');
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
    // témoin : passé en Express+, la même note est validée seule
    await rhythm('plus');
    await survey();
    expect(noteChecked()).toBe('ok');
  });

  // La note validée par l'utilisateur, puis changée : en Express seul, la fin d'une vérification ne la revalide pas.
  it('en Express seul, la note validée puis changée, Vérifier finie sans rien trouver : la note n’est pas revalidée', async () => {
    await openPanel('a1');
    await rhythm(true);
    await validateNote();
    write(path.join(dir, NOTE), NOTE_REDESIGNED);
    await survey();
    await survey();
    const lost = noteChecked();

    await check(NOTHING);

    // témoin : la note avait bien perdu son ✓
    expect(lost).toBe('changed');
    // témoin : le rythme est bien Express, pas Express+
    expect(view().express).toBe(true);
    expect(view().expressPlus ?? false).toBe(false);
    // témoin : la vérification n'a rien trouvé, pour la note telle qu'elle est
    expect(view().note?.verified).toBe('clean');
    // la note n'est pas revalidée
    expect(noteChecked()).not.toBe('ok');
    // témoin : passé en Express+, la même note est revalidée seule
    await rhythm('plus');
    await survey();
    expect(noteChecked()).toBe('ok');
  });
});

describe('c’est l’appli qui valide la note, jamais l’agent, et sans l’écrire', () => {
  // La CLI n'a pas l'étape note parmi celles qu'elle valide : la demande est faite quand même, en Express+.
  it('l’orchestrateur demande step.validate de la note en Express+ : refusé, la note pas validée', async () => {
    await openPanel('a1');
    await rhythm('plus');
    const { commandFromSocket } = await import('app/controllers');

    const res = await commandFromSocket({ cmd: 'step.validate', args: { step: 'note', verdict: 'ok' }, token: '', target: '' }, 'a1');
    await settle();
    await survey();

    // témoin : le rythme est bien Express+
    expect(view().expressPlus).toBe(true);
    // la demande est refusée
    expect(res.ok).toBe(false);
    // la note n'est pas validée
    expect(noteChecked()).not.toBe('ok');
  });

  it('la note validée seule en Express+ : le texte de la note sur le disque reste le même', async () => {
    await openPanel('a1');
    const before = noteOnDisk();
    await rhythm('plus');

    await check(NOTHING);
    await survey();

    // témoin : la note est bien validée seule
    expect(noteChecked()).toBe('ok');
    // la note sur le disque n'a pas changé
    expect(noteOnDisk()).toEqual(before);
  });
});
