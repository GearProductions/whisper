// La carte de l'interface dit vrai : chaque contrôle que l'agent peut montrer est posé quelque part dans la page.
import { expect, it } from 'vitest';
import { CONTROLS } from 'shared/guide';
import { sources } from './sources';

const page = sources('src/renderer/app').map(([, text]) => text).join('\n');
// Les ids composés : le bouton d'une opération (branches.*), la catégorie des réglages (settings.*).
const composed = [/\{\.\.\.ui\(`branches\.\$\{id\}`\)\}/, /\{\.\.\.ui\(`settings\.\$\{c\.id\}`\)\}/];

it('chaque id du catalogue est posé sur un contrôle', () => {
  for (const c of composed) expect(page).toMatch(c);
  const missing = Object.keys(CONTROLS).filter((id) => {
    const op = /^branches\.(.+)$/.exec(id)?.[1];
    if (op) return !page.includes(`<OpButton id="${op}"`);
    return !/^settings\../.test(id) && !page.includes(`'${id}'`) && !page.includes(`id="${id}"`);
  });
  expect(missing).toEqual([]);
});
