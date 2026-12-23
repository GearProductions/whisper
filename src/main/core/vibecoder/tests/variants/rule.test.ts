// La règle donnée à l'agent au lancement : la langue où il écrit, le dossier des artefacts.
import { expect, it } from 'vitest';
import { appRule } from 'core/vibecoder';

it('dit la langue de ce que l’utilisateur lit, et le dossier du projet', () => {
  expect(appRule('/data/art', 'en')).toContain('in English');
  expect(appRule('/data/art', 'fr')).toContain('in French');
  expect(appRule('/data/art', 'fr')).toContain('/data/art');
});
