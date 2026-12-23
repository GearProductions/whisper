// say : le texte de la langue posée, français au départ.
import { afterEach, expect, it } from 'vitest';
import { say, setLang } from 'helpers';

afterEach(() => setLang('fr'));

it('le français au départ, puis la langue posée', () => {
  const read = () => say({ fr: 'Arrêter', en: 'Stop' });
  expect(read()).toBe('Arrêter');
  setLang('en');
  expect(read()).toBe('Stop');
});
