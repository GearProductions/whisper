// Variants du contrôle en trois points, côté contrôleurs (note 0.16.0, docs/tickets/feat/0.16.0-controle-en-trois-points.md,
// entrée « app/controllers runs + vibecoder ») : le moteur qui part seul quand la note est validée (la première fois ; revalidée
// en cours de parcours, il ne repart que s'il enchaînait quand elle a changé : note 0.16.0-ecran-essentiel), ses deux rythmes (les
// pauses du rythme par défaut, l'express qui n'en tient aucune), le ✓ de la note gardé ou tombé, les validations du système,
// la validation des modules par la CLI qui attend la preuve, preuve.md rangée avec les sorties de sa branche, les deux
// contrôles de l'appli (l'alignement n'écrit pas dans un test d'invariant d'avant la branche, la preuve ne change ni le
// dossier de travail ni l'index), leurs échecs (état illisible, fichier supprimé, course arrêtée).
// Les invariants de ces règles : app/controllers/tests/invariants (note-by-user, proof-gate, prove-rights) ; ici le reste.
// Dans un fichier à part de vibecoder.test.ts : celui-ci fausse git et le parcours pour tout le fichier (vi.mock), et ces
// cas ont besoin du vrai git et du vrai parcours.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices, git réel sur
// un dépôt d'essai). Les courses du moteur (modules, première préparation du commit, preuve), l'alignement et la preuve durent jusqu'à ce que le cas finisse leur tour ; les autres
// courses (la vérification de conception…) finissent aussitôt. Ce que fait une course dans le projet est joué par le cas,
// qui écrit sur le disque et lance git comme le ferait une commande de son terminal.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VibeView } from 'shared/bridge';
import {
  click, closeAll, fakeClaude, fakeElectron, git, openPanel, profile, quiet, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

vi.setConfig({ testTimeout: slow(20000) });

const LONG = ['/vibecoder:vibe', '/vibecoder:aligner', '/vibecoder:prouver', '/vibecoder:invariants', '/vibecoder:commit-preparer'];
const electron = fakeElectron();
const claude = fakeClaude({ finish: (skill) => !LONG.includes(skill) });
vi.mock('electron', () => electron.module);
vi.mock('technicals/claude', () => claude.module);
vi.mock('technicals/paths', () => repoResources());

const BRANCH = 'feat/0.16.0-essai';
const NOTE_FILE = `docs/tickets/${BRANCH}.md`;
const NOTE_TEXT = ['# 0.16.0 — essai', '', '## Ce que ça fait', '', '- un essai', '',
  '## Forme', '', '```', 'src/core/hello    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
const NOTE_INV = NOTE_TEXT.replace('## Forme', '## Ce que ça ne doit pas faire\n\n- Lire un autre fichier. → invariant\n\n## Forme');
const MOD = 'src/core/hello/index.ts';
const INV = 'src/core/hello/tests/invariants/hello.test.ts';
const INV_TEXT = "import { it } from 'vitest';\nit('ne lit rien d’autre', () => {});\n";
const OLD_INV = 'src/core/hello/tests/invariants/ancien.test.ts';   // d'avant la branche, sur main
const PREFIX = 'distrobox enter dev --';
const ACCEPT_LINE = '- une ligne acceptée';
const ACCEPT = `**Accepter** — *Ce que ça fait* : « ${ACCEPT_LINE} »`;

let root = '';
let dir = '';
let out = '';

// Un dépôt d'essai (la note commitée, rien d'autre) : pour les cas du moteur et des rythmes.
function setup(note = NOTE_TEXT) {
  root = profile('whisper-control-');
  dir = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  repo(dir, { branch: BRANCH, note });
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1', vibeCommandPrefix: PREFIX });
}

// Un dépôt où main porte un test d'invariant (d'avant la branche), la branche sa note, son test d'invariant et (module) son module.
function setupWithProof(module = true) {
  root = profile('whisper-control-');
  dir = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  repo(dir, { branch: BRANCH, note: NOTE_INV });
  git(dir, 'checkout', '-q', 'main');
  write(path.join(dir, OLD_INV), "import { it } from 'vitest';\nit('un ancien cas', () => {});\n");
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'ancien invariant');
  git(dir, 'checkout', '-q', BRANCH);
  git(dir, 'rebase', '-q', 'main');
  write(path.join(dir, INV), INV_TEXT);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'invariants');
  if (module) commitModule();
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1', vibeCommandPrefix: PREFIX });
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
});
afterEach(closeAll);

// Le dernier relevé poussé à la page, la validation d'une étape (state, by), les tours du moteur.
const view = () => electron.windows.at(-1)!.sent.filter(([ch]) => ch === 'conv:vibe').at(-1)![1] as VibeView;
const checkOf = (step: string) => view().steps.find((s) => s.id === step)?.check;
// Les réveils du modèle (le skill vibe) : l'appli enchaîne seule, rien ne part vers la conversation sans un jugement à rendre.
const vibeTurns = () => claude.turns.filter((t) => t.skill === '/vibecoder:vibe');
// Ce que le moteur de l'appli lance seul dans ces cas (la première course de l'étape en cours) ; modules finit aussitôt (le moteur n'a plus rien à faire
// que juger : il réveille le modèle), les deux autres durent jusqu'à ce que le cas les finisse.
const ENGINE_RUNS = ['/vibecoder:modules', '/vibecoder:commit-preparer', '/vibecoder:prouver'];
const engineTurns = () => claude.turns.filter((t) => ENGINE_RUNS.includes(t.skill));

async function survey() {
  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  await quiet();   // ce que le relevé déclenche (une course, ses git) : jusqu'à ce que l'appli se taise, pas un délai fixe
}
// Le moteur arrêté (halted) ou non, comme la porte de l'orchestrateur le voit.
async function halted() {
  return (await import('app/controllers')).vibeHalted('a1');
}
// Valider la note : une validation d'étape aussitôt, sans vérification ; deux relevés (le moteur part au relevé qui suit).
async function validateNote() {
  const { markVibe } = await import('app/controllers');
  markVibe('note', 'ok');
  await settle();
  await survey();
  await survey();
}
// Vérifier : l'action design-check, comme la page la lance ; elle finit aussitôt (sans question : rien n'est écrit), puis deux relevés.
async function check() {
  const { runVibeAction } = await import('app/controllers');
  expect(await runVibeAction('design-check', {})).toEqual({ ok: true });
  await settle();
  await survey();
  await survey();
}
const conceptions = () => claude.turns.filter((t) => t.skill === '/vibecoder:conception').length;
const REDESIGNED = NOTE_TEXT.replace('- un essai\n', '- un essai\n- une ligne ajoutée depuis\n');
// Le rythme réglé par l'écran, puis un relevé.
async function setExpress(on: boolean) {
  const { setVibe } = await import('app/controllers');
  setVibe({ express: on });
  await settle();
  await survey();
}
// L'orchestrateur demande par la porte de son robot ; sa réponse.
async function ask(cmd: string, args: object = {}) {
  const { commandFromSocket } = await import('app/controllers');
  const res = await commandFromSocket({ cmd, args, token: '', target: '' }, 'a1');
  await settle();
  return res;
}
// Ce que le moteur faisait finit (ses courses, un réveil) : sa conversation au repos.
async function endEngine() {
  for (const t of claude.turns.filter((x) => !x.done)) t.end(true);
  await settle();
  await survey();
}
// Un module commité : le parcours passe après les modules.
function commitModule() {
  write(path.join(dir, MOD), 'export const hello = 1;\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'modules');
}

// Le même dépôt, la note pas encore commitée, un test d'invariant écrit par la branche : le parcours se tient à la pause après
// les invariants, qui précède le premier commit (sans test d'invariant de la branche, pas de pause : note 0.16.0-pause-sans-nouveau-test) ;
// commitNote : le premier commit, une fois repris.
const WRITTEN = 'src/core/ecrit/tests/invariants/ecrit.test.ts';   // hors du module de la Forme : il n'est pas un module commencé
function setupAtPause() {
  setup();
  git(dir, 'reset', '-q', 'HEAD~1');
  write(path.join(dir, WRITTEN), INV_TEXT);
}
function commitNote() {
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'note');
}

// Demandé le 27 novembre 2026 : recliquer sur Vérifier après chaque réponse n'apporte rien ; la vérification s'enchaîne seule
// jusqu'à ce qu'elle ne trouve plus rien (Valider la note s'affiche alors), sans plafond, tant que la note n'est pas validée.
describe('Vérifier en chaîne', () => {
  // Rédiger la note (le skill note) ou Envoyer les réponses (son message commence par « Réponses ») tiennent leur tour jusqu'à ce
  // que le cas le finisse.
  const HELD = ['/vibecoder:note', 'Réponses'];
  beforeEach(() => { LONG.push(...HELD); });
  afterEach(() => { LONG.splice(LONG.length - HELD.length, HELD.length); });
  const noteTurn = () => claude.turns.filter((t) => HELD.includes(t.skill)).at(-1)!;
  // L'action finit, ce qu'elle a laissé dans questions.md.
  async function ends(questions: string) {
    write(path.join(out, 'questions.md'), questions);
    noteTurn().end(true);
    await settle();
    await survey();
    await survey();
  }
  async function answering() {
    setup();
    write(path.join(out, 'questions.md'), '## 1. Une question ?\n- **Oui**\n- **Non**\n');
    await openPanel('a1');
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('answers', { answers: ['Oui'] })).toEqual({ ok: true });
    await settle();
  }

  it('Envoyer les réponses finie, plus aucune question : la vérification part seule', async () => {
    await answering();
    expect(conceptions()).toBe(0);   // témoin : rien avant la fin des réponses
    await ends('');
    expect(conceptions()).toBe(1);
  });

  it('Envoyer les réponses finie, une question laissée sans réponse : rien ne part', async () => {
    await answering();
    await ends('## 2. Une autre question ?\n');
    expect(conceptions()).toBe(0);
  });

  it('Rédiger la note finie sans question : la première vérification part seule ; avec des questions : rien', async () => {
    setup();
    await openPanel('a1');
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('note', { text: 'un bouton' })).toEqual({ ok: true });
    await settle();
    await ends('## 1. Une question ?\n');
    expect(conceptions()).toBe(0);
    expect(await runVibeAction('answers', { answers: ['Oui'] })).toEqual({ ok: true });
    await settle();
    await ends('');
    expect(conceptions()).toBe(1);
  });

  it('une vérification qui finit ne relance rien d’elle-même ; un relevé de plus non plus', async () => {
    await answering();
    await ends('');
    expect(conceptions()).toBe(1);
    await survey();
    await survey();
    expect(conceptions()).toBe(1);
  });

  it('Envoyer les réponses arrêtée ou en échec : rien ne part', async () => {
    await answering();
    write(path.join(out, 'questions.md'), '');
    noteTurn().end(false);
    await settle();
    await survey();
    await survey();
    expect(conceptions()).toBe(0);
  });

  it('l’appli fermée puis rouverte : rien ne repart tout seul, ni d’une boucle passée ni d’une course finie avant', async () => {
    await answering();
    await ends('');
    expect(conceptions()).toBe(1);   // témoin : la boucle a tourné, appli ouverte
    closeAll();
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await openPanel('a1');
    await survey();
    await survey();
    expect(conceptions()).toBe(1);
  });

  it('la note déjà validée : rien ne part à la fin des réponses', async () => {
    await answering();
    await validateNote();
    await ends('');
    expect(conceptions()).toBe(0);
  });
});

describe('Vérifier, puis valider la note : deux gestes', () => {
  it('Vérifier finie sans question : la note pas validée, rien ne part ; le relevé dit « rien trouvé »', async () => {
    setup();
    await openPanel('a1');

    await check();

    // témoin : la vérification a bien tourné
    expect(conceptions()).toBe(1);
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
    expect(view().note?.verified).toBe('clean');
  });

  it('Vérifier finie avec une question : le relevé ne le dit pas, rien ne part', async () => {
    setup();
    write(path.join(out, 'questions.md'), '## 1. Une question ?\n');
    await openPanel('a1');

    await check();

    expect(conceptions()).toBe(1);
    expect(view().note?.verified ?? null).toBeNull();
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
  });

  it('Valider la note après une vérification qui n’a rien trouvé : la note validée, le moteur de l’appli part sans autre clic (sa première course, aucun message), aucune vérification ne part', async () => {
    setup();
    await openPanel('a1');
    await check();
    expect(engineTurns()).toHaveLength(0);

    await validateNote();

    expect(checkOf('note')?.state).toBe('ok');
    expect(engineTurns()).toHaveLength(1);
    expect(conceptions()).toBe(1);
  });

  it('Valider la note sans vérification : validée aussitôt, le moteur part, aucune vérification (le principal ne refuse pas)', async () => {
    setup();
    await openPanel('a1');

    await validateNote();

    expect(checkOf('note')?.state).toBe('ok');
    expect(engineTurns()).toHaveLength(1);
    expect(conceptions()).toBe(0);
  });

  it('la note modifiée après cette vérification : le relevé dit « changée depuis » ; Valider la note : validée pour la note d’aujourd’hui, le moteur part', async () => {
    setup();
    await openPanel('a1');
    await check();
    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();

    expect(view().note?.verified).toBe('edited');
    expect(engineTurns()).toHaveLength(0);

    await validateNote();

    expect(checkOf('note')?.state).toBe('ok');
    expect(engineTurns()).toHaveLength(1);
    expect(conceptions()).toBe(1);
  });

  it('la conception validée est retenue dans les sorties (de quoi garder son ✓ après un « Accepter »)', async () => {
    setup();
    await openPanel('a1');
    await validateNote();
    const { blobSha, noteDesign } = await import('core/vibecoder');
    expect(fs.readFileSync(path.join(out, 'validated', blobSha(noteDesign(NOTE_TEXT))), 'utf8')).toBe(noteDesign(NOTE_TEXT));
  });

  it('Vérifier lancée par l’orchestrateur : sa fin rangée de même, jamais une validation', async () => {
    setup();
    await openPanel('a1');

    expect(await ask('run.start', { action: 'design-check' })).toMatchObject({ ok: true });
    await survey();
    await survey();

    expect(conceptions()).toBe(1);
    expect(view().note?.verified).toBe('clean');
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
  });

  it('Vérifier relancée (la note changée entre-temps) : l’empreinte de la dernière course', async () => {
    setup();
    await openPanel('a1');
    await check();
    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();
    expect(view().note?.verified).toBe('edited');

    await check();

    expect(conceptions()).toBe(2);
    expect(view().note?.verified).toBe('clean');
    expect(engineTurns()).toHaveLength(0);
  });

  it('Vérifier relancée avec une question, après une qui n’avait rien trouvé : « rien trouvé » retiré', async () => {
    setup();
    await openPanel('a1');
    await check();
    write(path.join(out, 'questions.md'), '## 1. Une question ?\n');

    await check();

    expect(view().note?.verified ?? null).toBeNull();
  });

  it('le moteur parti une fois : un relevé de plus ne le relance pas', async () => {
    setup();
    await openPanel('a1');
    await validateNote();
    await survey();
    await survey();

    expect(engineTurns()).toHaveLength(1);
  });
});

describe('les deux rythmes', () => {
  it('le rythme par défaut, rien de commité : le moteur est arrêté au relevé (hors Vibe, rien ne part), ce qui bâtit sur les tests est refusé (halted)', async () => {
    setupAtPause();
    await openPanel('a1');
    await validateNote();
    await survey();

    // témoin : le parcours se tient après les invariants, avant le premier commit, au rythme par défaut
    expect(view().pause).toBe('invariants');
    expect(view().express).toBeFalsy();
    // le moteur arrêté, rien ne vivait : hors Vibe (off), aucune course n'est partie ; la pause refuse ce qui bâtit sur les tests
    expect(await halted()).toBe(false);
    expect((await import('app/controllers')).vibeOn('a1')).toBe(false);
    expect(claude.turns).toEqual([]);
    const res = await ask('run.start', { action: 'ponytail' });
    expect(res).toMatchObject({ ok: false, error: { code: 'halted' } });
    expect(claude.turns.map((t) => t.skill)).not.toContain('/vibecoder:ponytail');
  });

  it('le rythme par défaut, aucun test d’invariant de la branche, rien de commité : pas de pause, le moteur n’est pas arrêté, la demande passe', async () => {
    setup();
    git(dir, 'reset', '-q', 'HEAD~1');
    await openPanel('a1');
    await validateNote();
    await survey();

    expect(view().pause ?? null).toBeNull();
    expect(await halted()).toBe(false);
    expect(await ask('run.start', { action: 'ponytail' })).toMatchObject({ ok: true });
  });

  it('Reprendre à cette pause : le moteur repart seul (aucun message), la demande passe ; à la pause suivante il est arrêté de nouveau', async () => {
    setupAtPause();
    await openPanel('a1');
    await validateNote();
    await survey();
    expect(await halted()).toBe(false);   // au repos : hors Vibe
    expect(claude.turns).toEqual([]);

    await click('vibe');
    await settle();
    await survey();
    await survey();

    // le moteur est reparti sans un mot à la conversation : le premier commit (sa préparation) part, la pause d'où l'on part n'est plus tenue
    expect(vibeTurns()).toHaveLength(0);
    expect(claude.turns.map((t) => t.skill)).toEqual(['/vibecoder:commit-preparer']);
    expect((await import('app/controllers')).vibeOn('a1')).toBe(true);
    expect(view().pause).toBe('invariants');
    expect(await halted()).toBe(false);
    expect(await ask('run.start', { action: 'ponytail' })).toMatchObject({ ok: true });

    // la pause suivante est tenue
    commitNote();
    commitModule();
    await survey();
    await survey();
    expect(view().pause).toBe('modules');
    expect(await halted()).toBe(true);
    expect(await ask('run.start', { action: 'ci' })).toMatchObject({ ok: false, error: { code: 'halted' } });
  });

  // La note revalidée en cours de parcours : seule la première validation lance le moteur ; ensuite Valider la note rend son ✓
  // et remet les choses comme avant le changement (correction du 25 novembre, note 0.16.0-ecran-essentiel).
  for (const express of [false, true]) {
    it(`la note changée pendant l’essai, après les modules, le moteur arrêté${express ? ', en express' : ''} : Valider la note rend son ✓, rien ne part ; Reprendre : il repart`, async () => {
      setupAtPause();
      await openPanel('a1');
      if (express) await setExpress(true);
      await validateNote();
      await survey();
      // le moteur arrêté (la pause des invariants, ou Arrêter en express) : ce qui vivait finit, rien ne repart
      const { setVibe, vibeOn } = await import('app/controllers');
      setVibe({ vibe: false });
      await settle();
      await endEngine();
      commitNote();
      commitModule();
      await survey();
      await survey();
      const before = claude.turns.length;
      expect(vibeOn('a1')).toBe(false);   // témoin : le moteur ne tourne pas

      write(path.join(dir, NOTE_FILE), REDESIGNED);   // l'agent y écrit une décision, pendant l'essai
      await survey();
      await survey();
      expect(checkOf('note')?.state).not.toBe('ok');   // témoin : la note « modifiée depuis », son ✓ à reposer

      await validateNote();
      await survey();

      expect(checkOf('note')?.state).toBe('ok');
      expect(claude.turns).toHaveLength(before);   // rien n'est parti
      expect(vibeOn('a1')).toBe(false);
      expect(view().actions.find((x) => x.id === 'vibe')).toMatchObject({ hidden: false });   // Reprendre reste proposé

      await click('vibe');
      await settle();
      await survey();
      expect(vibeOn('a1')).toBe(true);
      expect(claude.turns.length).toBeGreaterThan(before);
      expect(vibeTurns()).toHaveLength(0);   // aucun message à la conversation
    });
  }

  it('le moteur tournait quand la note a changé (la pause de la note l’a arrêté) : Valider la note le relance, sans autre clic', async () => {
    setup();
    await openPanel('a1');
    await validateNote();
    expect(await halted()).toBe(false);   // témoin : le moteur tourne
    write(path.join(dir, NOTE_FILE), REDESIGNED);   // une décision écrite dans la note pendant qu'il enchaîne
    await survey();
    await survey();
    expect(view().pause).toBe('note');
    expect(await halted()).toBe(true);
    await endEngine();

    await validateNote();

    expect(checkOf('note')?.state).toBe('ok');
    expect(engineTurns()).toHaveLength(2);
  });

  it('arrêté par la note, puis la note revenue à son texte validé (plus de pause) : une revalidation plus tard ne relance rien', async () => {
    setup();
    await openPanel('a1');
    await validateNote();
    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();
    await survey();
    expect(await halted()).toBe(true);
    await endEngine();
    write(path.join(dir, NOTE_FILE), NOTE_TEXT);   // revenue : son ✓ avec elle, la pause levée, le moteur toujours arrêté
    await survey();
    await survey();
    expect(checkOf('note')?.state).toBe('ok');
    expect(engineTurns()).toHaveLength(1);

    write(path.join(dir, NOTE_FILE), REDESIGNED);   // changée de nouveau, le moteur arrêté cette fois
    await survey();
    await survey();
    await validateNote();

    expect(checkOf('note')?.state).toBe('ok');
    expect(engineTurns()).toHaveLength(1);
  });

  it('en express : aucune pause tenue, les demandes passent', async () => {
    setupAtPause();
    await openPanel('a1');
    await setExpress(true);
    await validateNote();
    await survey();

    expect(view().express).toBe(true);
    expect(view().pause).toBe('invariants');
    expect(await halted()).toBe(false);
    expect(await ask('run.start', { action: 'ponytail' })).toMatchObject({ ok: true });
    commitNote();
    commitModule();
    await survey();
    expect(view().pause).toBe('modules');
    expect(await halted()).toBe(false);
  });

  it('passé en express à une pause : le moteur repart sans autre clic', async () => {
    setupAtPause();
    await openPanel('a1');
    await validateNote();
    await survey();
    expect(claude.turns).toEqual([]);   // la pause tenue : le moteur arrêté, rien n'est parti

    await setExpress(true);
    await survey();

    // le moteur repart seul, sans un mot à la conversation : le premier commit (sa préparation)
    expect(claude.turns.map((t) => t.skill)).toEqual(['/vibecoder:commit-preparer']);
    expect((await import('app/controllers')).vibeOn('a1')).toBe(true);
    expect(await halted()).toBe(false);
  });

  it('passé en Express+ à une pause : le moteur repart sans autre clic, comme en express', async () => {
    setupAtPause();
    await openPanel('a1');
    await validateNote();
    await survey();
    expect(claude.turns).toEqual([]);   // la pause tenue : le moteur arrêté, rien n'est parti

    const { setVibe } = await import('app/controllers');
    setVibe({ express: 'plus' });
    await settle();
    await survey();
    await survey();

    expect(view().expressPlus).toBe(true);
    expect(claude.turns.map((t) => t.skill)).toEqual(['/vibecoder:commit-preparer']);
    expect(await halted()).toBe(false);
  });

  it('passé en express avant de valider la note : rien ne part avant sa validation', async () => {
    setup();   // la note commitée, sans son ✓ : la pause de la note
    await openPanel('a1');

    await setExpress(true);
    await survey();
    await survey();

    // témoin : la note attend, c'est sa pause
    expect(view().pause).toBe('note');
    expect(engineTurns()).toHaveLength(0);

    await validateNote();
    expect(engineTurns()).toHaveLength(1);
  });

  it('passé en express à une pause, la note changée entre-temps : rien ne repart', async () => {
    setupAtPause();
    await openPanel('a1');
    await validateNote();
    await survey();
    write(path.join(dir, NOTE_FILE), NOTE_TEXT.replace('- un essai\n', '- un essai\n- une ligne ajoutée depuis\n'));

    await setExpress(true);
    await survey();

    expect(claude.turns).toEqual([]);   // la note changée : sa pause tient, même en express, rien ne repart
  });

  it('revenu au rythme par défaut en route : la pause suivante est tenue', async () => {
    setupAtPause();
    await openPanel('a1');
    await setExpress(true);
    await validateNote();
    await survey();
    expect(await halted()).toBe(false);
    commitNote();
    commitModule();
    await survey();
    expect(view().pause).toBe('modules');
    expect(await halted()).toBe(false);

    await setExpress(false);
    await survey();

    expect(view().express).toBeFalsy();
    expect(await halted()).toBe(true);
  });

  it('passé en express : rien d’écrit dans les réglages de l’agent ; l’appli relancée, le rythme par défaut, la pause tenue', async () => {
    setupAtPause();
    await openPanel('a1');
    await validateNote();
    await setExpress(true);
    const config = fs.readFileSync(path.join(root, 'config.json'), 'utf8');

    // rien d'écrit dans les réglages
    expect(config).not.toContain('express');
    expect((await import('app/controllers')).expressOn('a1')).toBe(true);

    // l'appli relancée : le rythme par défaut ; le moteur relancé tient la pause (arrêté, hors Vibe : rien ne travaille)
    closeAll();
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await openPanel('a1');
    const controllers = await import('app/controllers');
    expect(controllers.expressOn('a1')).toBe(false);
    controllers.vibeStart({ id: 'a1' });
    expect(controllers.vibeOn('a1')).toBe(true);
    await survey();
    await survey();
    expect(view().express).toBeFalsy();
    expect(view().pause).toBe('invariants');
    expect(controllers.vibeOn('a1')).toBe(false);
  });
});

describe('le ✓ de la note', () => {
  it('la note validée puis un « Accepter » envoyé et écrit tel quel : son ✓ reste', async () => {
    setup();
    await openPanel('a1');
    await validateNote();
    expect(checkOf('note')?.state).toBe('ok');
    // une nouvelle question, et la réponse « Accepter » choisie telle quelle
    write(path.join(out, 'questions.md'), `## 1. Une question ?\n- ${ACCEPT}\n- **Refuser** — *Ce que ça fait* : « ${ACCEPT_LINE} »\n`);
    await survey();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('answers', { answers: [ACCEPT] })).toEqual({ ok: true });
    await settle();

    // l'agent écrit le texte accepté dans la note, à sa place
    write(path.join(dir, NOTE_FILE), NOTE_TEXT.replace('- un essai\n', `- un essai\n${ACCEPT_LINE}\n`));
    await survey();
    await survey();

    expect(checkOf('note')?.state).toBe('ok');
    expect(view().pause).not.toBe('note');
  });

  it('un « Accepter » écrit avec un mot changé, ou une réponse libre : le ✓ tombe', async () => {
    setup();
    await openPanel('a1');
    await validateNote();
    write(path.join(out, 'questions.md'), `## 1. Une question ?\n- ${ACCEPT}\n`);
    await survey();
    const { runVibeAction } = await import('app/controllers');
    await runVibeAction('answers', { answers: ['Oui, pourquoi pas.'] });
    await settle();

    write(path.join(dir, NOTE_FILE), NOTE_TEXT.replace('- un essai\n', `- un essai\n${ACCEPT_LINE}\n`));
    await survey();
    await survey();

    expect(checkOf('note')?.state).not.toBe('ok');
  });

  it('la note validée puis changée autrement, en express aussi : son ✓ tombe, le moteur est arrêté', async () => {
    setup();
    await openPanel('a1');
    await setExpress(true);
    await validateNote();
    expect(checkOf('note')?.state).toBe('ok');
    expect(await halted()).toBe(false);

    write(path.join(dir, NOTE_FILE), NOTE_TEXT.replace('- un essai\n', '- un essai\n- une ligne ajoutée depuis\n'));
    await survey();
    await survey();

    expect(view().express).toBe(true);
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(view().pause).toBe('note');
    expect(await halted()).toBe(true);
  });

  it('l’appli relancée entre-temps : un « Accepter » ne garde plus le ✓ (les textes acceptés sont en mémoire)', async () => {
    setup();
    await openPanel('a1');
    await validateNote();
    write(path.join(out, 'questions.md'), `## 1. Une question ?\n- ${ACCEPT}\n`);
    await survey();
    const { runVibeAction } = await import('app/controllers');
    await runVibeAction('answers', { answers: [ACCEPT] });
    await settle();
    closeAll();
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await openPanel('a1');

    write(path.join(dir, NOTE_FILE), NOTE_TEXT.replace('- un essai\n', `- un essai\n${ACCEPT_LINE}\n`));
    await survey();
    await survey();

    expect(checkOf('note')?.state).not.toBe('ok');
  });
});

describe('les validations du système', () => {
  it('la Forme faite, hors Vibe : validée par le système au relevé', async () => {
    setup();
    await openPanel('a1');
    await validateNote();
    const { setVibe } = await import('app/controllers');
    setVibe({ vibe: false });
    await settle();

    await survey();

    expect(view().vibe).toBe(false);
    expect(checkOf('forme')).toMatchObject({ state: 'ok', by: 'system' });
    // la note : à l'utilisateur seul, ni « système » ni autre chemin
    expect(checkOf('note')?.by).toBeUndefined();
  });

  // La Forme et les invariants validés par le système (l'alignement fait), puis la validation de la Forme retirée à la main.
  async function formeRetired() {
    setupWithProof();
    write(path.join(out, 'align.md'), 'Aligné.\n');
    await openPanel('a1');
    await validateNote();
    await survey();
    expect(checkOf('invariants')).toMatchObject({ state: 'ok', by: 'system' });   // témoin
    const { markVibe } = await import('app/controllers');
    markVibe('forme', null);
    await settle();
    await survey();
  }

  it('la Forme retirée, les invariants faits : ni l’une ni l’autre reposée aux relevés qui suivent', async () => {
    await formeRetired();
    await survey();

    expect(checkOf('forme')?.state).not.toBe('ok');
    expect(checkOf('invariants')?.state).not.toBe('ok');
  });

  it('le contenu de l’étape changé après le retrait : validée de nouveau par le système', async () => {
    await formeRetired();
    // la section Forme de la note (hors conception : le ✓ de la note reste) : le contenu de la Forme change
    write(path.join(dir, NOTE_FILE), NOTE_INV.replace('hello() ·', 'hello(), réécrit ·'));
    git(dir, 'commit', '-q', '-am', 'forme corrigée');
    await survey();
    await survey();   // la marque posée au relevé d'avant, montrée par celui-ci

    expect(checkOf('forme')).toMatchObject({ state: 'ok', by: 'system' });
  });

  it('la validation de la Forme retirée à la main, puis l’appli relancée : pas reposée, les invariants non plus ; le contenu changé ensuite : validée de nouveau', async () => {
    await formeRetired();
    closeAll();
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await openPanel('a1');
    await survey();
    await survey();

    expect(checkOf('forme')?.state).not.toBe('ok');
    expect(checkOf('invariants')?.state).not.toBe('ok');

    write(path.join(dir, NOTE_FILE), NOTE_INV.replace('hello() ·', 'hello(), réécrit ·'));
    git(dir, 'commit', '-q', '-am', 'forme corrigée');
    await survey();
    await survey();

    expect(checkOf('forme')).toMatchObject({ state: 'ok', by: 'system' });
  });

  it('la sortie preuve.md : au relevé, et rangée avec les sorties de sa branche quand le dossier en change', async () => {
    setup(NOTE_INV);
    write(path.join(out, 'preuve.md'), '## [prouvé] Lire un autre fichier. → invariant\n\nMutant : x.\n');
    await openPanel('a1');
    await survey();
    expect(view().outputs['preuve.md']).toBeDefined();

    git(dir, 'switch', '-q', 'main');
    await survey();
    expect(view().outputs['preuve.md']).toBeUndefined();
    expect(fs.existsSync(path.join(out, 'branches', 'feat-0.16.0-essai', 'preuve.md'))).toBe(true);

    git(dir, 'switch', '-q', BRANCH);
    await survey();
    expect(view().outputs['preuve.md']).toBeDefined();
  });
});

// Après l'essai sur gt-plugins (25 novembre, note 0.16.0-ecran-essentiel) : le système ne pose aucun verdict de test, et un
// test d'invariant réécrit après le premier regard ramène la pause après les invariants.
describe('les tests d’invariants changés après leur validation', () => {
  const REWRITTEN = INV_TEXT.replace('() => {}', '() => { /* réécrit par une correction */ }');
  // La lecture en pseudo-code d'un texte du test (la pause attend que tout soit lu).
  async function read(text: string) {
    const { blobSha } = await import('core/vibecoder');
    write(path.join(out, 'invariants', `${blobSha(text)}.md`), `# ${INV}\n## ne lit rien d’autre\n\nrien d’autre n’est lu\n`);
  }
  // Les invariants validés par le système (alignés, lus, commités), le moteur en route.
  async function validated(express = false) {
    setupWithProof();
    write(path.join(out, 'align.md'), 'Aligné.\n');
    await read(INV_TEXT);
    await openPanel('a1');
    if (express) await setExpress(true);
    await validateNote();
    await survey();
    expect(checkOf('invariants')).toMatchObject({ state: 'ok', by: 'system' });   // témoin
  }
  async function rewrite() {
    write(path.join(dir, INV), REWRITTEN);
    await read(REWRITTEN);
    await survey();
    await survey();
  }

  it('aucun verdict de test n’est posé par le système : « Validé » reste à l’utilisateur', async () => {
    await validated();
    await survey();

    expect(view().invariants.flatMap((f) => Object.values(f.marks))).toEqual([null]);
  });

  it('au rythme par défaut : la pause après les invariants revient, le moteur arrêté, les modules pas validables ; Reprendre : validés, la pause levée', async () => {
    await validated();
    expect(await halted()).toBe(false);   // témoin : le moteur enchaîne

    await rewrite();

    expect(checkOf('invariants')?.state).toBe('changed');
    expect(view().pause).toBe('invariants');
    expect(await halted()).toBe(true);
    expect(await ask('run.start', { action: 'ponytail' })).toMatchObject({ ok: false, error: { code: 'halted' } });
    // les modules pas validables, et le refus nomme l'étape qui manque et pourquoi (T-43)
    const refusal = await ask('step.validate', { step: 'modules', verdict: 'ok' }) as unknown as { ok: boolean; error: { code: string; details: { reason: string } } };
    expect(refusal).toMatchObject({ ok: false, error: { code: 'not-offered' } });
    expect(refusal.error.details.reason).toMatch(/invariants step is not validated.*tests changed/);
    await survey();
    expect(checkOf('invariants')?.state).toBe('changed');   // aucun relevé ne les revalide

    await endEngine();
    await click('vibe');
    await settle();
    await survey();
    await survey();

    expect(checkOf('invariants')?.state).toBe('ok');
    expect(view().pause ?? null).not.toBe('invariants');
    expect(await halted()).toBe(false);
    expect(engineTurns()).toHaveLength(2);
  });

  it('le moteur au repos (une correction dans la conversation) : à cette pause, l’agent ne lance pas ce qui bâtit sur les tests ; les invariants restent lançables ; Reprendre : la demande passe', async () => {
    await validated();
    const { setVibe } = await import('app/controllers');
    setVibe({ vibe: false });   // le moteur arrêté, ses courses finies : hors Vibe
    await settle();
    await endEngine();
    await rewrite();
    expect(view().pause).toBe('invariants');
    expect(await halted()).toBe(false);   // témoin : ce n'est pas le moteur arrêté qui refuse

    for (const action of ['modules', 'commit-prepare', 'prove', 'checks']) {
      expect(await ask('run.start', { action })).toMatchObject({ ok: false, error: { code: 'halted' } });
    }
    expect(claude.turns.map((t) => t.skill)).not.toContain('/vibecoder:modules');
    expect(await ask('run.start', { action: 'read-invariants' })).not.toMatchObject({ error: { code: 'halted' } });   // elle finit aussitôt
    await survey();

    await click('vibe');
    await settle();
    await survey();
    expect(await ask('run.start', { action: 'ponytail' })).toMatchObject({ ok: true });
  });

  it('en express : pas de pause, le système les revalide, le moteur enchaîne', async () => {
    await validated(true);

    await rewrite();

    expect(checkOf('invariants')).toMatchObject({ state: 'ok', by: 'system' });
    expect(view().pause ?? null).not.toBe('invariants');
    expect(await halted()).toBe(false);
  });
});

// Vu le 26 novembre sur gt-plugins : la note en retouche (elle a perdu son ✓), l'agent relançait la forme après chaque réponse,
// et la vérification suivante attendait derrière. À la pause « note », on ne touche qu'à la note (correctif note-en-retouche).
describe('la note en retouche : on ne touche qu’à la note', () => {
  async function noteChanged() {
    setup();
    await openPanel('a1');
    await validateNote();
    commitModule();
    write(path.join(dir, NOTE_FILE), REDESIGNED);   // une décision écrite après les modules
    await survey();
    await survey();
    expect(view().pause).toBe('note');   // témoin
    await endEngine();
    expect(await halted()).toBe(false);   // témoin : ce n'est pas le moteur arrêté qui refuse
  }

  it('la forme, les tests, les modules, la revue, la PR : refusés à l’agent, halted, avec la raison', async () => {
    await noteChanged();
    for (const action of ['forme', 'align', 'read-invariants', 'modules', 'prove', 'checks', 'pr']) {
      const res = await ask('run.start', { action }) as unknown as { ok: boolean; error?: { code: string; details: { reason?: string } } };
      expect(res).toMatchObject({ ok: false, error: { code: 'halted' } });
      expect(res.error!.details.reason).toMatch(/note/);
    }
    expect(claude.turns.map((t) => t.skill)).not.toContain('/vibecoder:forme');
  });

  it('Vérifier la note reste lançable par l’agent', async () => {
    await noteChanged();
    expect(await ask('run.start', { action: 'design-check' })).not.toMatchObject({ error: { code: 'halted' } });
  });

  it('la note revalidée : la forme repart', async () => {
    await noteChanged();
    await validateNote();
    expect(view().pause ?? null).not.toBe('note');
    expect(await ask('run.start', { action: 'forme' })).not.toMatchObject({ error: { code: 'halted' } });
  });
});

describe('une validation d’étape retirée à la main : la pause sur l’étape', () => {
  // Le moteur au travail (la note validée : pas de pause, il lance les modules, puis réveille le modèle, dont le tour dure), puis la
  // validation de la Forme retirée à la main.
  async function engineThenRetired(express: boolean) {
    setupWithProof(false);
    write(path.join(out, 'align.md'), 'Aligné.\n');
    await openPanel('a1');
    if (express) await setExpress(true);
    await validateNote();
    await survey();
    const { vibeOn } = await import('app/controllers');
    expect(vibeOn('a1')).toBe(true);   // témoin : le moteur travaille
    expect(engineTurns()).toHaveLength(1);
    await retire();
  }
  async function retire() {
    const { markVibe } = await import('app/controllers');
    markVibe('forme', null);
    await settle();
    await survey();
    await survey();
  }
  // Le ✓ de la Forme revalidé à la main (le retrait oublié).
  async function revalidate() {
    const { markVibe } = await import('app/controllers');
    markVibe('forme', 'ok');
    await settle();
    await survey();
    await survey();
  }
  // Le moteur au repos à la pause, puis la Forme retirée.
  async function atRestThenRetired() {
    setupWithProof(false);
    write(path.join(out, 'align.md'), 'Aligné.\n');
    await openPanel('a1');
    await validateNote();
    await survey();
    await endEngine();
    await retire();
    expect(view().pause).toBe('withdrawn:forme');   // témoin
  }
  const REWRITTEN = () => NOTE_INV.replace('hello() ·', 'hello(), réécrit ·');

  it.each([false, true])('le moteur en route (express : %s), la validation de la Forme retirée à la main : arrêté au relevé, une demande refusée (halted), le relevé dit la pause sur la Forme', async (express) => {
    await engineThenRetired(express);

    expect(view().pause).toBe('withdrawn:forme');
    expect(await halted()).toBe(true);
    expect(await ask('run.start', { action: 'ponytail' })).toMatchObject({ ok: false, error: { code: 'halted' } });
    expect(claude.turns.map((t) => t.skill)).not.toContain('/vibecoder:ponytail');
  });

  it('passé en express à cette pause : rien ne part', async () => {
    await atRestThenRetired();
    expect(engineTurns()).toHaveLength(1);

    await setExpress(true);
    await survey();

    expect(engineTurns()).toHaveLength(1);
    expect((await import('app/controllers')).vibeOn('a1')).toBe(false);
  });

  it('Valider la note à cette pause : rien ne part, ni aux relevés suivants une fois la pause levée', async () => {
    await atRestThenRetired();

    await validateNote();   // la note revalidée, le retrait toujours là
    expect(engineTurns()).toHaveLength(1);
    expect(view().pause).toBe('withdrawn:forme');

    await revalidate();   // la pause levée : la demande est oubliée, pas retentée
    await survey();
    expect(view().pause ?? '').not.toMatch(/^withdrawn:/);
    expect(engineTurns()).toHaveLength(1);
  });

  it('Reprendre demandé à cette pause (l’action vibe par la CLI) : refusé, le moteur reste arrêté', async () => {
    await engineThenRetired(false);
    const before = claude.turns.length;

    expect(await ask('vibe')).toMatchObject({ ok: false });

    expect(claude.turns).toHaveLength(before);   // rien n'est parti
    expect(await halted()).toBe(true);
  });

  it('l’étape revalidée à la main : plus de pause au relevé, le moteur toujours arrêté ; Reprendre : il repart, la demande passe', async () => {
    await engineThenRetired(false);
    await revalidate();
    await survey();

    expect(view().pause ?? '').not.toMatch(/^withdrawn:/);
    expect(engineTurns()).toHaveLength(1);
    expect((await import('app/controllers')).vibeOn('a1')).toBe(false);

    await endEngine();
    expect(await ask('vibe')).toMatchObject({ ok: true });
    await survey();
    expect(engineTurns()).toHaveLength(2);   // Reprendre : l'appli relance les modules seule, aucun message
    expect(await ask('run.start', { action: 'ponytail' })).toMatchObject({ ok: true });
  });

  it('le contenu de l’étape changé : plus de pause, le moteur toujours arrêté ; Reprendre de même', async () => {
    await engineThenRetired(false);
    write(path.join(dir, NOTE_FILE), REWRITTEN());
    git(dir, 'commit', '-q', '-am', 'forme corrigée');
    await survey();
    await survey();

    expect(view().pause ?? '').not.toMatch(/^withdrawn:/);
    expect(engineTurns()).toHaveLength(1);
    expect((await import('app/controllers')).vibeOn('a1')).toBe(false);

    await endEngine();
    expect(await ask('vibe')).toMatchObject({ ok: true });
    await survey();
    expect(engineTurns()).toHaveLength(2);
  });

  it('l’appli relancée, le retrait toujours là : la pause au relevé, Reprendre pas proposé', async () => {
    await atRestThenRetired();
    closeAll();
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await openPanel('a1');
    await survey();
    await survey();

    expect(view().pause).toBe('withdrawn:forme');
    expect(view().actions.find((a) => a.id === 'vibe')?.disabled).toBeTruthy();
    expect(await ask('vibe')).toMatchObject({ ok: false });
  });
});

describe('la validation des modules par la CLI attend la preuve', () => {
  const line = () => 'Lire un autre fichier. → invariant';
  const PROVED = () => `## [prouvé] ${line()}\n\nMutant : hello() lit un autre fichier ; le test échoue sur son assertion.\n`;
  const validateModules = async () => {
    const res = await ask('step.validate', { step: 'modules', verdict: 'ok' });
    await survey();
    return res;
  };
  async function upToProof() {
    setupWithProof();
    write(path.join(out, 'align.md'), 'Aligné.\n');
    await openPanel('a1');
    await validateNote();
    await survey();
  }

  it('sans preuve qui passe : refusée ; avec : validés, par le système', async () => {
    await upToProof();
    // témoin : la Forme et les invariants sont validés par le système, rien à la main
    expect(checkOf('invariants')).toMatchObject({ state: 'ok', by: 'system' });

    // refusée, et le refus dit pourquoi (T-43) : la preuve
    const unproved = await validateModules();
    expect(unproved).toMatchObject({ ok: false, error: { code: 'not-offered' } });
    expect((unproved as unknown as { error: { details: { reason: string } } }).error.details.reason).toMatch(/proof/);
    expect(checkOf('modules')?.state).not.toBe('ok');

    write(path.join(out, 'preuve.md'), PROVED());
    await survey();
    expect(await validateModules()).toMatchObject({ ok: true });
    expect(checkOf('modules')).toMatchObject({ state: 'ok', by: 'system' });
  });

  it('la preuve passée, un module corrigé puis la validation des modules par la CLI : validés, sans preuve relancée', async () => {
    await upToProof();
    write(path.join(out, 'preuve.md'), PROVED());
    await survey();
    // un module corrigé après la preuve (un commit de plus)
    write(path.join(dir, MOD), 'export const hello = 2;\n');
    git(dir, 'commit', '-q', '-am', 'correction');
    await survey();
    const proofs = () => claude.turns.filter((t) => t.skill === '/vibecoder:prouver').length;
    const before = proofs();   // celle que le moteur a lancée à la validation de la note

    expect(await validateModules()).toMatchObject({ ok: true });
    expect(checkOf('modules')?.state).toBe('ok');
    expect(proofs()).toBe(before);   // la validation ne relance pas la preuve
  });

  it('les modules retirés à la main, la preuve passée : leur validation par la CLI refusée', async () => {
    await upToProof();
    write(path.join(out, 'preuve.md'), PROVED());
    await survey();
    expect(await validateModules()).toMatchObject({ ok: true });   // témoin
    const { markVibe } = await import('app/controllers');
    markVibe('modules', null);
    await settle();
    await survey();

    expect(await validateModules()).toMatchObject({ ok: false });
    expect(checkOf('modules')?.state).not.toBe('ok');
  });

  it('une preuve passée mais effacée par l’appli (fichiers touchés) : refusée de nouveau', async () => {
    await upToProof();
    write(path.join(out, 'preuve.md'), PROVED());
    await survey();
    fs.rmSync(path.join(out, 'preuve.md'));
    await survey();

    expect(await validateModules()).toMatchObject({ ok: false });
  });

  // La ligne laissée à l'utilisateur : ce que l'IA accepte non prouvé en Express+ (note 0.16.0-express-plus-validation-auto).
  const TOI = () => `## [toi] ${line()}\n\nLe test reste vert sur chaque mutant essayé.\n`;
  const plusRhythm = async () => {
    const { setVibe } = await import('app/controllers');
    setVibe({ express: 'plus' });
    await settle();
    await survey();
  };

  it('Express+, une rubrique [toi] : les modules sont validés', async () => {
    await upToProof();
    await plusRhythm();
    write(path.join(out, 'preuve.md'), TOI());
    await survey();

    expect(await validateModules()).toMatchObject({ ok: true });
    expect(checkOf('modules')).toMatchObject({ state: 'ok', by: 'system' });
  });

  it('Express+, une ligne de la note sans rubrique, ou une étiquette inconnue : refusé', async () => {
    await upToProof();
    await plusRhythm();
    write(path.join(out, 'preuve.md'), '## [toi] Une ligne qui n’est pas dans la note.\n\nx\n');
    await survey();
    expect(await validateModules()).toMatchObject({ ok: false, error: { code: 'not-offered' } });
    write(path.join(out, 'preuve.md'), TOI().replace('[toi]', '[vert]'));
    await survey();
    expect(await validateModules()).toMatchObject({ ok: false });
    expect(checkOf('modules')?.state).not.toBe('ok');

    // témoin : la ligne en [toi] passe, c'est bien la rubrique qui retenait
    write(path.join(out, 'preuve.md'), TOI());
    await survey();
    expect(await validateModules()).toMatchObject({ ok: true });
  });

  it('express seul, ou le rythme par défaut, une rubrique [toi] : refusé', async () => {
    await upToProof();
    write(path.join(out, 'preuve.md'), TOI());
    await survey();
    expect(await validateModules()).toMatchObject({ ok: false });   // le rythme par défaut
    await setExpress(true);
    expect(await validateModules()).toMatchObject({ ok: false });   // express seul
    expect(checkOf('modules')?.state).not.toBe('ok');

    await plusRhythm();   // témoin : Express+ la laisse passer
    expect(await validateModules()).toMatchObject({ ok: true });
  });
});

/* ---- Les deux contrôles de l'appli : la course Vérifier l'alignement, la course Prouver les invariants ---- */

type Hook = (input: Record<string, unknown>, toolUseId: string | undefined, o: { signal: AbortSignal }) => Promise<Record<string, unknown> | undefined>;
// Ce que décide le contrôle des fichiers de la course pour l'appel `tool(input)`, appelé comme le SDK l'appelle.
async function verdict(options: Record<string, unknown>, tool: string, input: Record<string, unknown>): Promise<'deny' | 'pass'> {
  const groups = ((options.hooks as Record<string, unknown> | undefined)?.PreToolUse ?? []) as { matcher?: string; hooks: Hook[] }[];
  const answers: (Record<string, unknown> | undefined)[] = [];
  for (const group of groups) {
    if (group.matcher && group.matcher !== '*' && !new RegExp(`^(?:${group.matcher})$`).test(tool)) continue;
    for (const hook of group.hooks) {
      answers.push(await hook({ hook_event_name: 'PreToolUse', session_id: 's1', transcript_path: '', cwd: dir, tool_name: tool, tool_input: input, tool_use_id: 't1' },
        't1', { signal: new AbortController().signal }));
    }
  }
  const denies = (a: Record<string, unknown> | undefined) =>
    (a?.hookSpecificOutput as Record<string, unknown> | undefined)?.permissionDecision === 'deny' || a?.decision === 'block';
  return answers.some(denies) ? 'deny' : 'pass';
}

// L'action `id` lancée comme un bouton (startRun), quel que soit l'état de la branche, son skill appelé ; son tour.
async function startCourse(id: string, skill: string) {
  const { startRun, runsOf } = await import('app/controllers');
  const { loadConfig, vibeActions, ensureVibeFiles } = await import('app/settings');
  const { agentList, vibeLang } = await import('core/config');
  ensureVibeFiles();
  const cfg = loadConfig();
  const def = vibeActions(vibeLang(cfg)).find((d) => d.id === id)!;
  startRun(agentList(cfg)[0], def, { text: `/vibecoder:${skill}`, images: [] }, cfg);
  await settle();
  return {
    turn: claude.turns.find((t) => t.skill === `/vibecoder:${skill}`),
    run: () => runsOf({ id: 'a1' }).find((r) => r.id === id),
  };
}

describe('Vérifier l’alignement : les tests d’invariants d’avant la branche', () => {
  const NEW_INV = 'src/core/hello/tests/invariants/nouveau.test.ts';
  beforeEach(() => {
    setupWithProof(false);
    // Les tests d'invariants de la branche portés par le commit de la note : l'étape Invariants n'est faite que par l'alignement.
    git(dir, 'reset', '-q', '--soft', 'HEAD~1');
    write(path.join(dir, NEW_INV), "import { it } from 'vitest';\nit('un nouveau cas', () => {});\n");
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '--amend', '--no-edit');
  });

  it('un test d’invariant d’avant la branche : son écriture refusée, la raison le nomme protégé ; un que la branche crée : écrit', async () => {
    await openPanel('a1');
    const { turn } = await startCourse('align', 'aligner');

    expect(await verdict(turn!.options, 'Write', { file_path: path.join(dir, NEW_INV), content: 'x' })).toBe('pass');
    expect(await verdict(turn!.options, 'Write', { file_path: path.join(dir, OLD_INV), content: 'x' })).toBe('deny');
  });

  it('une autre action (Écrire les invariants) : pas de liste, l’écriture passe', async () => {
    await openPanel('a1');
    const { turn } = await startCourse('invariants', 'invariants');

    expect(await verdict(turn!.options, 'Write', { file_path: path.join(dir, OLD_INV), content: 'x' })).toBe('pass');
  });

  it('finie, un test d’avant la branche supprimé pendant sa course : la course en échec, sa réponse nomme le fichier', async () => {
    await openPanel('a1');
    const { turn, run } = await startCourse('align', 'aligner');
    fs.rmSync(path.join(dir, OLD_INV));

    turn!.end(true);
    await settle(1000);

    expect(run()?.state).toBe('failed');
    expect(run()?.reply).toContain(OLD_INV);
  });

  it('arrêtée après avoir changé un test d’avant la branche : nommé de même, align.md effacé', async () => {
    await openPanel('a1');
    write(path.join(out, 'align.md'), 'Aligné.\n');
    const { run } = await startCourse('align', 'aligner');
    write(path.join(dir, OLD_INV), "it('vert', () => {});\n");
    const { vibeRunOp } = await import('app/controllers');

    await vibeRunOp('align', 'stop');
    await settle(1000);

    expect(run()?.reply).toContain(OLD_INV);
    expect(fs.existsSync(path.join(out, 'align.md'))).toBe(false);
  });

  it('un test d’avant la branche changé, la course finie : align.md effacé, l’étape Invariants pas faite au relevé', async () => {
    await openPanel('a1');
    await validateNote();
    const { turn } = await startCourse('align', 'aligner');
    write(path.join(out, 'align.md'), 'Aligné.\n');   // la course l'écrit
    write(path.join(out, 'liens.md'), '## une règle\n');   // et son rattachement, qui range les tests à l'écran
    write(path.join(dir, OLD_INV), "it('vert', () => {});\n");

    turn!.end(true);
    await settle(1000);
    await survey();

    expect(fs.existsSync(path.join(out, 'align.md'))).toBe(false);
    expect(fs.existsSync(path.join(out, 'liens.md'))).toBe(false);
    expect(view().steps.find((s) => s.id === 'invariants')?.status).not.toBe('done');
  });

  it('aucun test d’avant la branche changé : align.md reste', async () => {
    await openPanel('a1');
    await validateNote();
    const { turn, run } = await startCourse('align', 'aligner');
    write(path.join(out, 'align.md'), 'Aligné.\n');   // la course l'écrit
    write(path.join(out, 'liens.md'), '## une règle\n');

    turn!.end(true);
    await settle(1000);

    expect(run()?.state).toBe('done');
    expect(fs.existsSync(path.join(out, 'align.md'))).toBe(true);
    expect(fs.existsSync(path.join(out, 'liens.md'))).toBe(true);
    // témoin : les tests sont alignés, l'étape Invariants est faite (le cas qui précède la défait en effaçant align.md)
    await survey();
    expect(view().steps.find((s) => s.id === 'invariants')?.status).toBe('done');
  });

  it('la liste des tests d’avant la branche illisible : la course ne part pas, en échec', async () => {
    await openPanel('a1');
    fs.renameSync(path.join(dir, '.git'), path.join(dir, '.git-off'));

    const { turn, run } = await startCourse('align', 'aligner');
    await settle(500);

    expect(turn).toBeUndefined();
    expect(run()?.state).toBe('failed');
    expect(run()?.reply).not.toBe('');
  });
});

describe('Prouver les invariants : le dossier de travail et l’index relevés', () => {
  const PROOF = '## [prouvé] Lire un autre fichier. → invariant\n\nMutant : hello() lit un autre fichier.\n';
  beforeEach(setupWithProof);

  it('l’état du dossier de travail illisible à la fin : la course en échec, sa réponse le dit, preuve.md effacée', async () => {
    await openPanel('a1');
    const { turn, run } = await startCourse('prove', 'prouver');
    write(path.join(out, 'preuve.md'), PROOF);
    // git ne répond plus : le dépôt disparaît du dossier pendant la course
    fs.renameSync(path.join(dir, '.git'), path.join(dir, '.git-off'));

    turn!.end(true);
    await settle(1000);

    expect(run()?.state).toBe('failed');
    expect(run()?.reply).toMatch(/pas pu être lu|could not be read/);
    expect(fs.existsSync(path.join(out, 'preuve.md'))).toBe(false);
  });

  it('un fichier du projet supprimé pendant la preuve : la course en échec, le fichier nommé, preuve.md effacée', async () => {
    await openPanel('a1');
    const { turn, run } = await startCourse('prove', 'prouver');
    write(path.join(out, 'preuve.md'), PROOF);
    fs.rmSync(path.join(dir, MOD));

    turn!.end(true);
    await settle(1000);

    expect(run()?.state).toBe('failed');
    expect(run()?.reply).toContain(MOD);
    expect(fs.existsSync(path.join(out, 'preuve.md'))).toBe(false);
  });

  it('la preuve finie sans rien toucher, deux fois de suite : faite, preuve.md reste (rien ne reste de la première)', async () => {
    await openPanel('a1');
    for (let i = 0; i < 2; i++) {
      claude.turns.length = 0;
      const { turn, run } = await startCourse('prove', 'prouver');
      write(path.join(out, 'preuve.md'), PROOF);
      turn!.end(true);
      await settle(1000);
      expect(run()?.state).toBe('done');
    }
    expect(fs.existsSync(path.join(out, 'preuve.md'))).toBe(true);
  });

  it('un fichier de la course dans le dossier de travail avant la preuve, laissé tel quel : pas une différence', async () => {
    write(path.join(dir, 'src/core/hello/brouillon.ts'), 'export const brouillon = 1;\n');
    git(dir, 'add', 'src/core/hello/brouillon.ts');
    await openPanel('a1');
    const { turn, run } = await startCourse('prove', 'prouver');
    write(path.join(out, 'preuve.md'), PROOF);

    turn!.end(true);
    await settle(1000);

    expect(run()?.state).toBe('done');
    expect(fs.existsSync(path.join(out, 'preuve.md'))).toBe(true);
  });

  it('l’état du dossier de travail illisible au départ : la course ne part pas, en échec', async () => {
    await openPanel('a1');
    fs.renameSync(path.join(dir, '.git'), path.join(dir, '.git-off'));

    const { turn, run } = await startCourse('prove', 'prouver');
    await settle(500);

    expect(turn).toBeUndefined();
    expect(run()?.state).toBe('failed');
    expect(run()?.reply).not.toBe('');
  });

  it('arrêtée pendant la comparaison de fin : sa réponse nomme tout de même le fichier touché, preuve.md effacée', async () => {
    await openPanel('a1');
    const { turn, run } = await startCourse('prove', 'prouver');
    write(path.join(out, 'preuve.md'), PROOF);
    fs.rmSync(path.join(dir, MOD));
    const { runOp } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    const { agentList } = await import('core/config');

    turn!.end(true);
    await new Promise((r) => setImmediate(r));   // la fin est prise, sa comparaison court (git)
    await runOp(agentList(loadConfig())[0], 'prove', 'stop');   // direct (pas par le socket de l'écran) : la comparaison de la fin n'est pas rendue
    await settle(1000);

    expect(run()?.state).toBe('stopped');
    expect(run()?.reply).toContain(MOD);
    expect(fs.existsSync(path.join(out, 'preuve.md'))).toBe(false);
  });

  it('un lien posé pendant la preuve : son contenu n’est pas lu (ni suivi), le fichier est tout de même nommé', async () => {
    await openPanel('a1');
    const { turn, run } = await startCourse('prove', 'prouver');
    write(path.join(out, 'preuve.md'), PROOF);
    fs.symlinkSync(path.join(root, 'config.json'), path.join(dir, 'lien'));
    const read = vi.spyOn(fs, 'readFileSync');

    turn!.end(true);
    await settle(1000);
    const reads = read.mock.calls.map(([f]) => String(f)).filter((f) => f.endsWith(`${path.sep}lien`));
    read.mockRestore();

    expect(reads).toEqual([]);
    expect(run()?.state).toBe('failed');
    expect(run()?.reply).toContain('lien');
  });
});

/* ---- Express+ : les réponses recommandées envoyées seules (note 0.16.0-express-plus) ---- */

describe('Express+ : les réponses recommandées partent seules', () => {
  const NOTE = '/vibecoder:note';
  const ANSWERS = 'Réponses';
  const CHECK = '/vibecoder:conception';
  const HELD = [NOTE, ANSWERS, CHECK, '/vibecoder:ponytail'];
  const MARK = 'décidé seul par l\'agent (Express+)';
  const RECOMMENDED = ['## 1. [important] Où ranger le fichier ?', 'Le fichier doit vivre quelque part.',
    '- Dans le projet', '- Dans les données de l’appli (recommandé: rien n’est écrit dans le projet)'].join('\n');
  const OPEN = ['## 2. [important] Quelle couleur pour le bouton ?', 'Les deux se valent.', '- Le bouton bleu', '- Le bouton rouge'].join('\n');
  beforeEach(() => { LONG.push(...HELD); });
  afterEach(() => { LONG.splice(LONG.length - HELD.length, HELD.length); });
  const turnsOf = (skill: string) => claude.turns.filter((t) => t.skill === skill);
  const answers = () => turnsOf(ANSWERS);

  async function plus() {
    const { setVibe } = await import('app/controllers');
    setVibe({ express: 'plus' });
    await settle();
    await survey();
  }
  async function startNote() {
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('note', { text: 'un bouton' })).toEqual({ ok: true });
    await settle();
  }
  // Le tour de ce skill finit (après avoir écrit questions.md), puis deux relevés.
  async function ends(skill: string, questions: string, ok = true) {
    write(path.join(out, 'questions.md'), questions);
    turnsOf(skill).at(-1)!.end(ok);
    await settle();
    await survey();
    await survey();
  }
  async function express(on: boolean | 'plus') {
    const { setVibe } = await import('app/controllers');
    setVibe({ express: on });
    await settle();
  }
  // Express+ réglé, Rédiger la note partie : prête à finir.
  async function noting() {
    setup();
    await openPanel('a1');
    await plus();
    await startNote();
  }

  it('note finie, une question recommandée : answers part seule, la réponse marquée, l’autre vide', async () => {
    await noting();
    await ends(NOTE, `${RECOMMENDED}\n\n${OPEN}\n`);

    expect(answers()).toHaveLength(1);
    expect(answers()[0].text).toContain(`Dans les données de l’appli (recommandé: rien n’est écrit dans le projet) — ${MARK}`);
    expect(answers()[0].text).toContain('2. (pas de réponse)');
    expect(view().expressPlus).toBe(true);
  });

  it('que des questions sans recommandée : rien ne part', async () => {
    await noting();
    await ends(NOTE, `${OPEN}\n`);

    expect(turnsOf(NOTE).at(-1)!.done).toBe(true);   // témoin : la note est finie
    expect(answers()).toHaveLength(0);
  });

  it('design-check finie avec une recommandée : answers part', async () => {
    setup();
    await openPanel('a1');
    await plus();
    write(path.join(out, 'questions.md'), `${RECOMMENDED}\n`);   // après Express+ : le passage n'y répond pas
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('design-check', {})).toEqual({ ok: true });
    await settle();
    turnsOf(CHECK).at(-1)!.end(true);
    await settle();
    await survey();
    await survey();

    expect(conceptions()).toBe(1);
    expect(answers()).toHaveLength(1);
    expect(answers()[0].text).toContain(MARK);
  });

  for (const [name, on] of [['express seul', true], ['le rythme par défaut', false]] as const) {
    it(`${name} : rien ne part, comme avant`, async () => {
      setup();
      await openPanel('a1');
      await express(on);
      await startNote();
      await ends(NOTE, `${RECOMMENDED}\n`);

      expect(turnsOf(NOTE).at(-1)!.done).toBe(true);
      expect(answers()).toHaveLength(0);
      expect(view().expressPlus).toBeFalsy();
    });
  }

  // Après la validation aussi, Express+ décide seul (note 0.16.0-express-plus-validation-auto, point 8) : avant, rien ne partait.
  it('la note validée : les réponses partent aussi, comme avant la validation', async () => {
    setup();
    await openPanel('a1');
    await plus();
    await validateNote();
    await startNote();
    await ends(NOTE, `${RECOMMENDED}\n`);

    expect(checkOf('note')?.state).toBe('ok');
    expect(turnsOf(NOTE).at(-1)!.done).toBe(true);
    expect(answers()).toHaveLength(1);
    expect(answers()[0].text).toContain(MARK);
  });

  it('course finie en échec ou arrêtée : rien ne part', async () => {
    await noting();
    await ends(NOTE, `${RECOMMENDED}\n`, false);
    expect(turnsOf(NOTE).at(-1)!.done).toBe(true);
    expect(answers()).toHaveLength(0);

    await startNote();
    write(path.join(out, 'questions.md'), `${RECOMMENDED}\n`);
    const { vibeRunOp } = await import('app/controllers');
    await vibeRunOp('note', 'stop');
    await settle();
    await survey();
    await survey();
    expect(answers()).toHaveLength(0);
  });

  it('retenue par une course : en file, partie quand elle finit', async () => {
    setup();
    await openPanel('a1');
    await plus();
    write(path.join(out, 'questions.md'), `${RECOMMENDED}\n`);   // après Express+ : le passage n'y répond pas
    const { runVibeAction, queuedOf } = await import('app/controllers');
    expect(await runVibeAction('design-check', {})).toEqual({ ok: true });
    await settle();
    // une autre lecture tient le dossier quand la vérification finit : l'envoi, qui écrit, attend
    const { turn: reader } = await startCourse('ponytail', 'ponytail');
    expect(reader).toBeDefined();
    turnsOf(CHECK).at(-1)!.end(true);
    await settle(1000);
    await survey();
    await survey();

    expect(answers()).toHaveLength(0);
    expect(queuedOf('a1').map((q) => q.action)).toEqual(['answers']);

    reader!.end(true);
    await settle(1000);
    await survey();
    await survey();

    expect(answers()).toHaveLength(1);
    expect(answers()[0].text).toContain(MARK);
    expect(queuedOf('a1')).toEqual([]);
  });

  it('repassé en express entre la fin de la course et le relevé : rien ne part, ni du principal après un retour en Express+ (la page envoie)', async () => {
    await noting();
    write(path.join(out, 'questions.md'), `${RECOMMENDED}\n`);
    turnsOf(NOTE).at(-1)!.end(true);
    await express(true);   // avant que le relevé voie la fin
    await survey();
    await survey();
    await express('plus');   // le passage pendant qu'un questionnaire attend : l'envoi est celui de la page (décision du 8 déc.)
    await survey();
    await survey();

    expect(answers()).toHaveLength(0);
  });

  it('passé en Express+ pendant que la note s’écrit : rien avant sa fin, puis un seul envoi sur ses questions', async () => {
    setup();
    write(path.join(out, 'questions.md'), `${OPEN}\n`);   // un questionnaire d'avant, bientôt remplacé
    await openPanel('a1');
    await startNote();
    await plus();
    expect(answers()).toHaveLength(0);

    await ends(NOTE, `${RECOMMENDED}\n`);
    expect(answers()).toHaveLength(1);
    expect(answers()[0].text).toContain(MARK);
  });

  it('passé en Express+ pendant qu’un questionnaire attend : le principal n’envoie rien (la page envoie, comme un clic)', async () => {
    setup();
    write(path.join(out, 'questions.md'), `${RECOMMENDED}\n`);
    await openPanel('a1');
    await plus();
    await survey();

    const { queuedOf } = await import('app/controllers');
    expect(view().expressPlus).toBe(true);
    expect(answers()).toHaveLength(0);
    expect(queuedOf('a1')).toEqual([]);
  });

  it('quitter Express+ avant le départ de l’envoi en file : il ne part pas ; l’envoi de l’utilisateur en file, si', async () => {
    setup();
    await openPanel('a1');
    await plus();
    write(path.join(out, 'questions.md'), `${RECOMMENDED}\n`);
    const { commandFromSocket, queuedOf, runVibeAction } = await import('app/controllers');
    // la vérification finit pendant qu'une lecture tient le dossier : l'envoi seul se met en file
    async function heldCheck() {
      expect(await runVibeAction('design-check', {})).toEqual({ ok: true });
      await settle();
      await startCourse('ponytail', 'ponytail');
      const reader = turnsOf('/vibecoder:ponytail').at(-1)!;   // la dernière lecture (startCourse rend la première)
      turnsOf(CHECK).at(-1)!.end(true);
      await settle(1000);
      await survey();
      await survey();
      return reader;
    }
    const reader = await heldCheck();
    expect(queuedOf('a1').map((q) => q.action)).toEqual(['answers']);

    await express(true);
    expect(queuedOf('a1')).toEqual([]);
    reader.end(true);
    await settle(1000);
    await survey();
    await survey();
    expect(answers()).toHaveLength(0);

    // l'utilisateur envoie lui-même (par la CLI) pendant que l'envoi seul attend : le sien prend la place, et quitter Express+ ne l'en retire pas
    await express('plus');
    const other = await heldCheck();
    expect(queuedOf('a1').map((q) => q.action)).toEqual(['answers']);
    await commandFromSocket({ cmd: 'run.start', args: { action: 'answers', answers: ['Dans le projet'] }, token: '', target: '' }, 'a1');
    await settle();
    await express(true);
    expect(queuedOf('a1').map((q) => q.action)).toEqual(['answers']);
    other.end(true);
    await settle(1000);
    await survey();
    await survey();
    expect(answers()).toHaveLength(1);
    expect(answers()[0].text).not.toContain(MARK);   // les réponses de l'utilisateur, à la place de l'envoi seul
  });

  it('deux relevés de suite sur la même fin : une seule fois', async () => {
    await noting();
    write(path.join(out, 'questions.md'), `${RECOMMENDED}\n`);
    turnsOf(NOTE).at(-1)!.end(true);
    await settle();
    await Promise.all([survey(), survey()]);
    await survey();

    expect(answers()).toHaveLength(1);
  });

  it('plus aucune question : la vérification en chaîne part comme avant, aucune réponse', async () => {
    await noting();
    await ends(NOTE, '');

    expect(conceptions()).toBe(1);
    expect(answers()).toHaveLength(0);
  });

  it('les réponses envoyées seules : la note jamais validée, le moteur ne part pas, un relevé de plus n’envoie rien de plus', async () => {
    await noting();
    await ends(NOTE, `${RECOMMENDED}\n`);
    expect(answers()).toHaveLength(1);
    // l'agent écrit sa décision dans la note, comme le ferait le skill
    write(path.join(dir, NOTE_FILE), NOTE_TEXT.replace('- un essai\n', '- un essai\n- le fichier vit dans les données de l’appli\n'));
    await survey();
    await survey();

    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
    expect(answers()).toHaveLength(1);
  });

  it('les réponses finies sans retirer la question tranchée : pas de second envoi des mêmes réponses, le questionnaire attend', async () => {
    await noting();
    await ends(NOTE, `${RECOMMENDED}\n`);
    expect(answers()).toHaveLength(1);
    await ends(ANSWERS, `${RECOMMENDED}\n`);   // la course n'a rien retiré

    expect(answers()).toHaveLength(1);
    expect(view().questions).toHaveLength(1);
  });

  it('les réponses finies sur une question sans recommandée : rien de plus ; sur une recommandée de nouveau : un envoi de plus', async () => {
    await noting();
    await ends(NOTE, `${RECOMMENDED}\n`);
    await ends(ANSWERS, `${OPEN}\n`);
    expect(answers()).toHaveLength(1);

    await startNote();
    await ends(NOTE, `${RECOMMENDED}\n`);
    expect(answers()).toHaveLength(2);
  });
});

/* ---- Express+ valide la note seul (note 0.16.0-express-plus-validation-auto) ---- */

describe('Express+ : la note validée seule', () => {
  const NOTE = '/vibecoder:note';
  const ANSWERS = 'Réponses';
  const CHECK = '/vibecoder:conception';
  const CHAT = 'tu';   // le premier mot du message à la conversation (« tu as mal compris »)
  const HELD = [NOTE, ANSWERS, CHECK, CHAT];
  const OPEN = ['## 2. [important] Quelle couleur pour le bouton ?', 'Les deux se valent.', '- Le bouton bleu', '- Le bouton rouge'].join('\n');
  beforeEach(() => { LONG.push(...HELD); });
  afterEach(() => { LONG.splice(LONG.length - HELD.length, HELD.length); });
  const turnsOf = (skill: string) => claude.turns.filter((t) => t.skill === skill);
  const noteFile = () => fs.readFileSync(path.join(dir, NOTE_FILE), 'utf8');

  async function rhythm(on: boolean | 'plus') {
    const { setVibe } = await import('app/controllers');
    setVibe({ express: on });
    await settle();
    await survey();
  }
  // Vérifier, comme la page la lance (sauf si une vérification est déjà en cours : lancée seule par l'appli).
  async function startCheck() {
    if (turnsOf(CHECK).some((t) => !t.done)) return;
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('design-check', {})).toEqual({ ok: true });
    await settle();
  }
  // La vérification en cours finit (après avoir écrit questions.md), puis deux relevés.
  async function checkEnds(questions: string, ok = true) {
    write(path.join(out, 'questions.md'), questions);
    turnsOf(CHECK).at(-1)!.end(ok);
    await settle();
    await survey();
    await survey();
  }
  async function check(questions = '') {
    await startCheck();
    await checkEnds(questions);
  }
  async function open() {
    setup();
    await openPanel('a1');
  }
  // Express+, la note validée seule : son moteur parti.
  async function validatedAlone() {
    await open();
    await rhythm('plus');
    await check();
  }
  // Le message de l'utilisateur à la conversation (tu as mal compris) : son tour dure ; la note change pendant ce temps.
  async function chat() {
    const { sendToAgent } = await import('app/controllers');
    const { loadConfig } = await import('app/settings');
    const { agentList } = await import('core/config');
    const cfg = loadConfig();
    expect(sendToAgent(agentList(cfg)[0], { text: 'tu as mal compris', images: [] }, cfg)).toEqual({ ok: true });
    await settle();
  }
  async function chatEnds() {
    turnsOf(CHAT).at(-1)!.end(true);
    await settle();
    await survey();
    await survey();
  }

  it('Vérifier finie sans rien trouver : la note validée par le système, le moteur part', async () => {
    await open();
    await rhythm('plus');

    await check();

    expect(view().expressPlus).toBe(true);
    expect(checkOf('note')).toMatchObject({ state: 'ok', by: 'system' });
    expect(engineTurns()).toHaveLength(1);
  });

  it('une question sans recommandée reste : pas validée', async () => {
    await open();
    await rhythm('plus');

    await check(`${OPEN}\n`);

    expect(turnsOf(CHECK).at(-1)!.done).toBe(true);   // témoin : la vérification est finie
    expect(view().questions).toHaveLength(1);
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
  });

  it('vérification en échec ou arrêtée : pas validée', async () => {
    await open();
    await rhythm('plus');
    await startCheck();
    await checkEnds('', false);
    expect(turnsOf(CHECK).at(-1)!.done).toBe(true);
    expect(checkOf('note')?.state).not.toBe('ok');

    await startCheck();
    const { vibeRunOp } = await import('app/controllers');
    await vibeRunOp('design-check', 'stop');
    await settle();
    await survey();
    await survey();

    expect(turnsOf(CHECK)).toHaveLength(2);   // témoin : les deux sont finies, aucune relancée
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
  });

  it('la note changée pendant la vérification : pas validée', async () => {
    await open();
    await rhythm('plus');
    await startCheck();

    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await checkEnds('');

    expect(view().note?.verified).toBe('edited');
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
  });

  for (const [name, on] of [['express seul', true], ['le rythme par défaut', false]] as const) {
    it(`${name} : jamais validée seule`, async () => {
      await open();
      await rhythm(on);

      await check();
      await check();

      expect(view().note?.verified).toBe('clean');
      expect(checkOf('note')?.state).not.toBe('ok');
      expect(engineTurns()).toHaveLength(0);
    });
  }

  it('passé en Express+, la note \'clean\' : validée, le moteur part', async () => {
    await open();
    await check();
    expect(view().note?.verified).toBe('clean');
    expect(checkOf('note')?.state).not.toBe('ok');

    await rhythm('plus');
    await survey();

    expect(checkOf('note')).toMatchObject({ state: 'ok', by: 'system' });
    expect(engineTurns()).toHaveLength(1);
  });

  it('passé en Express+, la note \'edited\' : pas validée', async () => {
    await open();
    await check();
    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();

    await rhythm('plus');
    await survey();

    expect(view().note?.verified).toBe('edited');
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
  });

  it('quitté Express+ avant le relevé : pas validée', async () => {
    await open();
    await rhythm('plus');
    await startCheck();
    write(path.join(out, 'questions.md'), '');
    turnsOf(CHECK).at(-1)!.end(true);
    await settle();

    await rhythm(false);
    await survey();

    expect(view().note?.verified).toBe('clean');
    expect(checkOf('note')?.state).not.toBe('ok');
    expect(engineTurns()).toHaveLength(0);
  });

  it('validée seule : la conception retenue, le fichier de la note intact', async () => {
    await open();
    const before = noteFile();
    await rhythm('plus');

    await check();

    const { blobSha, noteDesign, versionName } = await import('core/vibecoder');
    expect(checkOf('note')).toMatchObject({ state: 'ok', by: 'system' });
    expect(noteFile()).toBe(before);
    const kept = versionName(blobSha(noteDesign(NOTE_TEXT)))!;
    expect(fs.readFileSync(path.join(out, kept), 'utf8')).toBe(noteDesign(NOTE_TEXT));
  });

  it('validée seule puis complétée de réponses choisies : le ✓ garde « par le système »', async () => {
    await validatedAlone();
    expect(checkOf('note')).toMatchObject({ state: 'ok', by: 'system' });
    write(path.join(out, 'questions.md'), `## 1. Une question ?\n- ${ACCEPT}\n- **Refuser** — *Ce que ça fait* : « ${ACCEPT_LINE} »\n`);
    await survey();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('answers', { answers: [ACCEPT] })).toEqual({ ok: true });
    await settle();

    write(path.join(dir, NOTE_FILE), NOTE_TEXT.replace('- un essai\n', `- un essai\n${ACCEPT_LINE}\n`));
    await survey();
    await survey();

    expect(checkOf('note')).toMatchObject({ state: 'ok', by: 'system' });
  });

  it('✓ perdu par un message à la conversation : rien pendant le tour, la vérification part une fois le tour fini, une seule fois', async () => {
    await validatedAlone();
    await endEngine();
    const before = conceptions();
    await chat();

    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();
    await survey();
    expect(checkOf('note')?.state).toBe('changed');
    expect(conceptions()).toBe(before);   // le tour travaille encore

    await chatEnds();
    expect(conceptions()).toBe(before + 1);
    await survey();
    await survey();
    expect(conceptions()).toBe(before + 1);   // une seule fois
  });

  it('sa fin sans rien trouver : revalidée ; le moteur repart s\'il enchaînait', async () => {
    await validatedAlone();   // son tour dure : il enchaîne
    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();
    await survey();
    expect(view().pause).toBe('note');
    expect(await halted()).toBe(true);
    await endEngine();
    const turns = engineTurns().length;

    await survey();   // la conversation libre : la vérification part seule
    await checkEnds('');

    expect(checkOf('note')).toMatchObject({ state: 'ok', by: 'system' });
    expect(engineTurns()).toHaveLength(turns + 1);
  });

  it('sa fin sans rien trouver : revalidée ; le moteur reste arrêté s\'il ne tournait pas', async () => {
    await validatedAlone();
    await endEngine();   // son tour fini : hors Vibe
    const turns = engineTurns().length;
    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();
    await survey();

    await checkEnds('');

    expect(checkOf('note')).toMatchObject({ state: 'ok', by: 'system' });
    expect(engineTurns()).toHaveLength(turns);
  });

  it('hors d\'Express+ : le ✓ perdu ne lance aucune vérification', async () => {
    await open();
    await rhythm(true);
    await validateNote();
    await endEngine();
    const before = conceptions();

    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();
    await survey();

    expect(checkOf('note')?.state).toBe('changed');
    expect(conceptions()).toBe(before);
  });

  it('✓ perdu par une course note : la seule vérification en chaîne', async () => {
    await validatedAlone();
    await endEngine();
    const before = conceptions();
    const { runVibeAction } = await import('app/controllers');
    expect(await runVibeAction('note', { text: 'un autre bouton' })).toEqual({ ok: true });
    await settle();

    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();
    expect(conceptions()).toBe(before);   // la course travaille encore
    write(path.join(out, 'questions.md'), '');
    turnsOf(NOTE).at(-1)!.end(true);
    await settle();
    await survey();
    await survey();
    await survey();

    expect(conceptions()).toBe(before + 1);

    await checkEnds('');   // la fin de la vérification en chaîne : revalidée, aucune seconde vérification

    expect(checkOf('note')).toMatchObject({ state: 'ok', by: 'system' });
    expect(conceptions()).toBe(before + 1);
  });

  it('la vérification lancée seule en échec : pas relancée, même conception', async () => {
    await validatedAlone();
    await endEngine();
    const before = conceptions();
    write(path.join(dir, NOTE_FILE), REDESIGNED);
    await survey();
    await survey();
    expect(conceptions()).toBe(before + 1);

    await checkEnds('', false);
    await survey();
    await survey();

    expect(conceptions()).toBe(before + 1);
    expect(checkOf('note')?.state).not.toBe('ok');
    // témoin : une autre conception, la vérification repart
    write(path.join(dir, NOTE_FILE), REDESIGNED.replace('- un essai\n', '- un essai\n- encore une ligne\n'));
    await survey();
    await survey();
    expect(conceptions()).toBe(before + 2);
  });

  // Après la validation : une question posée par l'orchestrateur (le moteur) ou une action (note 0.16.0-express-plus-validation-auto, point 8).
  describe('après la validation, une question de l\'orchestrateur', () => {
    const MARK = 'décidé seul par l\'agent (Express+)';
    const RECOMMENDED = ['## 1. [important] Où ranger le fichier ?', 'Le fichier doit vivre quelque part.',
      '- Dans le projet', '- Dans les données de l’appli (recommandé: rien n’est écrit dans le projet)'].join('\n');
    const answers = () => turnsOf(ANSWERS);
    // Le moteur tourne ; il pose sa question (questions.md) pendant son tour, qui finit ensuite.
    async function asks(questions: string) {
      write(path.join(out, 'questions.md'), questions);
      await survey();
      await survey();
    }

    it('Express+, la note validée, une question recommandée : rien pendant le tour, puis les réponses envoyées seules, une seule fois', async () => {
      await validatedAlone();
      await asks(`${RECOMMENDED}\n`);
      expect(view().questions).toHaveLength(1);   // témoin : la question est au relevé
      expect(answers()).toHaveLength(0);          // le tour du moteur travaille encore

      await endEngine();
      await survey();
      await survey();

      expect(answers()).toHaveLength(1);
      expect(answers()[0].text).toContain(`Dans les données de l’appli (recommandé: rien n’est écrit dans le projet) — ${MARK}`);
      expect(checkOf('note')?.state).toBe('ok');
    });

    it('Express+, la note validée, une question sans recommandée : rien', async () => {
      await validatedAlone();
      await asks(`${OPEN}\n`);
      await endEngine();
      await survey();

      expect(view().questions).toHaveLength(1);
      expect(answers()).toHaveLength(0);
    });

    it('express seul, la note validée, une question recommandée : rien', async () => {
      await open();
      await rhythm(true);
      await validateNote();
      await asks(`${RECOMMENDED}\n`);
      await endEngine();
      await survey();

      expect(view().questions).toHaveLength(1);
      expect(answers()).toHaveLength(0);
    });

    it('les mêmes réponses déjà envoyées seules : pas de second envoi, le questionnaire attend', async () => {
      await validatedAlone();
      await asks(`${RECOMMENDED}\n`);
      await endEngine();
      await survey();
      expect(answers()).toHaveLength(1);
      write(path.join(out, 'questions.md'), `${RECOMMENDED}\n`);   // la course n'a rien retiré
      turnsOf(ANSWERS).at(-1)!.end(true);
      await settle();
      await survey();
      await survey();

      expect(answers()).toHaveLength(1);
    });

    it('quitté Express+ avant la fin du tour : rien ne part', async () => {
      await validatedAlone();
      await asks(`${RECOMMENDED}\n`);
      await rhythm(true);
      await endEngine();
      await survey();

      expect(answers()).toHaveLength(0);
    });
  });

  it('step.validate sur la note, en Express+ : refusée', async () => {
    await open();
    await rhythm('plus');

    const res = await ask('step.validate', { step: 'note', verdict: 'ok' });
    await survey();

    expect(res.ok).toBe(false);
    expect(checkOf('note')?.state).not.toBe('ok');
  });
});
