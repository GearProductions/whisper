// La carte de l'interface : les étapes de l'agent lues sans s'y fier, ce qu'il faut ouvrir pour voir une cible.
import { expect, it } from 'vitest';
import { CONTROLS, parseSteps, placeOf, STEP_TEXT_MAX, STEPS_MAX, type GuideTarget } from 'shared/guide';

it('des étapes sur des blocs, des panneaux et des contrôles connus ; le texte sans ses blancs', () => {
  expect(parseSteps([{ target: 'branches.pull', text: ' Récupère. ' }, { target: 'panel:tests', text: 'Ici.' }, { target: 'note', text: 'Là.' }]))
    .toEqual({ ok: true, steps: [{ target: 'branches.pull', text: 'Récupère.' }, { target: 'panel:tests', text: 'Ici.' }, { target: 'note', text: 'Là.' }] });
});

it.each([
  ['un contrôle inconnu', [{ target: 'note.fusion', text: 'x' }], 'no control named "note.fusion"'],
  ['un nom hérité d\'Object', [{ target: 'toString', text: 'x' }], 'no control named'],
  ['rien', [], `1 to ${STEPS_MAX}`],
  ['trop d\'étapes', Array(STEPS_MAX + 1).fill({ target: 'note', text: 'x' }), `1 to ${STEPS_MAX}`],
  ['sans texte', [{ target: 'note', text: '  ' }], 'steps[0]: a text'],
  ['un texte trop long', [{ target: 'note', text: 'a'.repeat(STEP_TEXT_MAX + 1) }], 'steps[0]: a text'],
  ['autre chose', 'note', '1 to'],
])('%s : refusé, avec la raison', (_, raw, why) => {
  expect(parseSteps(raw)).toMatchObject({ ok: false, error: expect.stringContaining(why) });
});

it('ce qu\'il faut ouvrir : le bloc d\'un contrôle, les espaces, les réglages ; rien pour l\'en-tête et la barre d\'état', () => {
  const place = (t: GuideTarget) => placeOf(t);
  expect(['note.edit', 'panel:tests', 'branches', 'spaces.add', 'spaces', 'settings.speech'].map((t) => place(t as GuideTarget)))
    .toEqual(['note', 'panel:tests', 'branches', 'spaces', 'spaces', 'settings']);
  expect(['branch', 'settings', 'search', 'status.model', 'tab.menu'].map((t) => place(t as GuideTarget))).toEqual([null, null, null, null, null]);
  for (const id of Object.keys(CONTROLS)) expect(() => place(id as GuideTarget)).not.toThrow();
});
