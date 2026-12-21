// Invariant du moteur de l'appli : un réveil par situation (note 0.16.0, docs/tickets/fix/0.16.0-parcours-entre-tickets.md,
// « Ce que ça ne doit pas faire ») :
//   - « Réveiller le modèle deux fois pour la même situation, le moteur en route, tant que rien n'a changé ».
// Le moteur en route arrive à la Revue avec deux fichiers de retour qui portent des points [agent] (la vérification rouge
// et les remarques de ponytail) : chacun réveille la conversation de l'agent une fois ; ses tours finis, relevé après
// relevé, ni l'un ni l'autre ne la réveille de nouveau. Le témoin : chacun l'a bien réveillée une fois.
// Un refus qui revient au même (décision sous la ligne : le même refus réveille une seule fois) : une étape bloquée, la
// vérification lancée à la Revue finit sans écrire checks.json, relevé après relevé, rien n'ayant changé ; elle réveille
// une fois. Le témoin : elle a bien réveillé la conversation.
// Le geste du moteur sur les fonctions pures : core/vibecoder/tests/invariants/engine-wakes.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur le vrai principal, par le décor commun (app/tests/harness : Electron et le SDK de Claude Code factices, git réel sur
// un dépôt d'essai). Les courses finissent aussitôt sans rien écrire ; le moteur (skill vibe, la conversation qu'on réveille)
// dure jusqu'à ce que le cas finisse son tour. Les fichiers de retour sont écrits d'avance comme les skills les écriraient.
// Le dépôt : la note et son test d'invariant commités, puis le module ; le cas du test validé, puis la note (le moteur part),
// la Forme et les invariants. Le rythme se règle comme l'écran (setVibe({ express })) ; les validations par le ✓ que la page
// envoie (markVibe) ; ce que la conversation reçoit : les tours du skill vibe, leur message entier (text).
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeAll, fakeClaude, fakeElectron, git, openPanel, profile, quiet, repo, repoResources, settle, slow, write, writeConfig,
} from 'app/tests/harness';

// Le parcours jusqu'à la Revue, puis plusieurs tours du moteur : une vingtaine de relevés.
vi.setConfig({ testTimeout: slow(30000) });

const ENGINE = '/vibecoder:vibe';
const electron = fakeElectron();
const claude = fakeClaude({ finish: (skill) => skill !== ENGINE });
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
// Ce que le réveil dit à la conversation pour chaque fichier de retour à trancher.
const PONYTAIL_WAKE = 'ponytail.md porte des points [agent]';
const CHECKS_WAKE = 'checks.json porte des points [agent]';
// Ce que le réveil dit quand la vérification a fini sans faire avancer le parcours (une étape bloquée).
const STUCK_WAKE = '« checks » n\'a pas fait avancer le parcours';

let dir = '';
let out = '';

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // le relevé des 4 s ne tourne pas
  const root = profile('whisper-engine-wakes-');
  dir = path.join(root, 'projet');
  out = path.join(root, 'vibecoder-out', 'a1');
  // Le dépôt : la branche ajoute sa note et son test d'invariant (le premier commit), puis le module.
  repo(dir, { branch: BRANCH, note: NOTE_TEXT });
  write(path.join(dir, INV), INV_TEXT);
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'invariants');
  write(path.join(dir, MOD), 'export const hello = 1;\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'modules');
  writeConfig(root, [{ id: 'a1', dir, name: 'essai', model: 'opus', effort: 'high', mode: 'default', sessionId: null, view: 'vibecoder',
    vibe: { flow: 'create', autonomy: 'guide', pr: null } }], { agentSelected: 'a1' });
  // Les fichiers de retour : la ligne prouvée, une vérification rouge [agent], des remarques [agent] de ponytail.
  const line = (await import('core/vibecoder')).parseNote(NOTE_TEXT).mustNot[0].text;
  write(path.join(out, 'preuve.md'), `## [prouvé] ${line}\n\nUn mutant fait échouer le test.\n`);
  write(path.join(out, 'checks.json'), JSON.stringify({ items: [{ name: 'tests', ok: false, level: 'error', detail: '[agent] Un test échoue.' }], time: Date.now() }));
  write(path.join(out, 'ponytail.md'), '- [agent] Fusionner les deux fonctions.\n');
});
afterEach(closeAll);

// Les réveils de la conversation de l'agent qui portent ce texte.
const wakesAbout = (text: string) => claude.turns.filter((t) => t.skill === ENGINE && t.text.includes(text)).length;

// Un relevé, comme celui des 4 s, jusqu'à ce que l'appli se taise.
async function survey() {
  const { refreshVibe } = await import('app/controllers');
  await refreshVibe({ now: true });
  await quiet();
}
// La conversation de l'agent finit son tour (rien de décidé, rien d'écrit), puis trois relevés.
async function agentAnswers() {
  claude.turns.filter((t) => t.skill === ENGINE && !t.done).forEach((t) => t.end(true));
  await settle();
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

describe('le moteur ne réveille la conversation qu’une fois par situation', () => {
  it('deux fichiers de retour à trancher à la Revue, en express : chacun ne réveille la conversation qu’une fois', async () => {
    await openPanel('a1');
    const { setVibe } = await import('app/controllers');
    setVibe({ express: true });
    await settle();
    await survey();
    await mark(`case:${INV}:ne lit rien d’autre`);
    await mark('note');
    await agentAnswers();
    await mark('forme');
    await mark('invariants');

    await agentAnswers();
    await agentAnswers();
    await agentAnswers();
    await agentAnswers();
    await agentAnswers();
    await agentAnswers();

    // témoin : les remarques de ponytail ont réveillé la conversation
    expect(wakesAbout(PONYTAIL_WAKE)).toBeGreaterThan(0);
    // témoin : la vérification rouge aussi
    expect(wakesAbout(CHECKS_WAKE)).toBeGreaterThan(0);
    // les remarques de ponytail ne la réveillent pas une seconde fois
    expect(wakesAbout(PONYTAIL_WAKE)).toBeLessThan(2);
    // la vérification rouge non plus
    expect(wakesAbout(CHECKS_WAKE)).toBeLessThan(2);
  });

  it('la vérification bloquée à la Revue, relevé après relevé, rien n’ayant changé : ce refus ne réveille la conversation qu’une fois', async () => {
    // pas de checks.json : à la Revue, le moteur lance la vérification, qui finit sans l'écrire ; l'étape reste bloquée
    fs.rmSync(path.join(out, 'checks.json'));
    await openPanel('a1');
    const { setVibe } = await import('app/controllers');
    setVibe({ express: true });
    await settle();
    await survey();
    await mark(`case:${INV}:ne lit rien d’autre`);
    await mark('note');
    await agentAnswers();
    await mark('forme');
    await mark('invariants');

    await agentAnswers();
    await agentAnswers();
    await agentAnswers();
    await agentAnswers();
    await agentAnswers();
    await agentAnswers();

    // témoin : la vérification bloquée a réveillé la conversation
    expect(wakesAbout(STUCK_WAKE)).toBeGreaterThan(0);
    // le même refus ne la réveille pas une seconde fois
    expect(wakesAbout(STUCK_WAKE)).toBeLessThan(2);
  });
});
