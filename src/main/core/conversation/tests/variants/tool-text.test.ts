// Ce que l'écran dit d'un outil et d'une autorisation, en anglais : aucun mot français.
import { afterEach, beforeEach, expect, it } from 'vitest';
import { PERMISSION_MAX, permissionView, toolSummary } from 'core/conversation';
import { setLang } from 'helpers';

beforeEach(() => setLang('en'));
afterEach(() => setLang('fr'));

const ask = (tool: string, input: unknown) => permissionView('gt', { key: 1, tool, input, always: [], waiting: 0 });

it.each(['Write', 'Edit', 'Read', 'Bash', 'WebFetch', 'WebSearch', 'Skill', 'Grep', 'Glob', 'AskUserQuestion', 'mcp__vibecoder__screen', 'mcp__vibecoder__capture',
  'mcp__vibecoder__guide', 'mcp__vibecoder__process', 'mcp__autre__outil', 'Inconnu'])('%s : en anglais', (tool) => {
  const input = { file_path: '/p/a.ts', command: 'ls', url: 'https://x.fr', query: 'q', skill: 'note', pattern: 'x' };
  const shown = JSON.stringify([toolSummary('/p', tool, input), ask(tool, input)]);
  expect(shown).not.toMatch(/[éèàêç«»]|\b(le|la|les|une|des|sur|fichier|commande)\b/i);
});

it('un texte trop long pour l’écran : ce qui manque est dit en anglais', () => {
  expect(JSON.stringify(ask('Bash', { command: 'x'.repeat(PERMISSION_MAX + 5) }))).toMatch(/more characters/);
});
