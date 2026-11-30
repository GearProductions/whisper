// @vitest-environment happy-dom
// JournalView (journal-view.tsx) : le journal sous la ligne d'état du créateur (note 0.16.0-express-visible) : replié,
// les étapes faites, les décisions par source, leur bulle 💬 qui cite (onCite), aucune action.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { t } from 'core/vibecoder';
import type { Journal } from 'core/vibecoder';
import { JournalView } from '../../journal-view';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const page = document.createElement('div');
document.body.append(page);
const root = createRoot(page);
const T = t('fr');

const steps = [
  { id: 'note', name: 'Note', result: 'validée' },
  { id: 'forme', name: 'Forme', result: '6 modules' },
  { id: 'code', name: 'Code', result: '5 modules faits' },
] as unknown as Journal['steps'];
const decisions: Journal['decisions'] = [
  { source: 'align', text: 'Règle R-1 retirée' },
  { source: 'ci', text: 'Lint relancé' },
  { source: 'align', text: 'Test T-2 ajouté' },
];

async function show(journal: Journal, cites: string[] = []) {
  await act(() => root.render(createElement(JournalView, { journal, t: T, onCite: (q: string) => cites.push(q) })));
}
const bubbles = () => [...page.querySelectorAll<HTMLButtonElement>('button')];

it('replié au départ : seul son titre se voit', async () => {
  await show({ steps, decisions });
  const d = page.querySelector('details')!;
  expect(d.open).toBe(false);
  expect(d.querySelector('summary')!.textContent).toBe(T.journal.title);
});

it('déplié : les étapes faites, une ligne chacune, dans l\'ordre', async () => {
  await show({ steps, decisions: [] });
  expect(page.querySelectorAll('.journal-steps li').length).toBe(3);
  expect([...page.querySelectorAll('.journal-steps li')].map((l) => l.textContent)).toEqual(['Note : validée', 'Forme : 6 modules', 'Code : 5 modules faits']);
});

it('aucune étape : pas de liste d\'étapes', async () => {
  await show({ steps: [], decisions });
  expect(page.querySelector('.journal-steps')).toBeNull();
  expect(page.textContent).toContain('Règle R-1 retirée');
});

it('deux décisions de l\'alignement, une de la CI : sous leur source, les sources vides absentes', async () => {
  await show({ steps, decisions });
  const groups = [...page.querySelectorAll('.journal-source')].map((g) => ({
    title: g.querySelector('h4')!.textContent, items: [...g.querySelectorAll('li')].map((l) => l.textContent),
  }));
  expect(groups).toEqual([
    { title: T.journal.sources.align, items: ['Règle R-1 retirée', 'Test T-2 ajouté'] },
    { title: T.journal.sources.ci, items: ['Lint relancé'] },
  ]);
  expect(page.textContent).toContain(T.journal.decisions);
  expect(page.textContent).not.toContain(T.journal.sources.proof);
  expect(page.textContent).not.toContain(T.journal.sources.review);
});

it('la bulle d\'une décision : onCite avec son texte, une fois, rien d\'autre', async () => {
  const cites: string[] = [];
  await show({ steps, decisions }, cites);
  expect(bubbles().length).toBe(3);
  expect(bubbles().every((b) => b.title === T.journal.cite && b.getAttribute('aria-label') === T.journal.cite)).toBe(true);
  const b = [...page.querySelectorAll('.journal-source')].find((g) => g.querySelector('h4')!.textContent === T.journal.sources.ci)!.querySelector('button')!;
  await act(() => { b.click(); });
  expect(cites).toEqual(['Lint relancé']);
});

it('aucune décision : la phrase, aucune bulle', async () => {
  await show({ steps, decisions: [] });
  expect(page.textContent).toContain(T.journal.none);
  expect(bubbles()).toEqual([]);
  expect(page.textContent).not.toContain(T.journal.decisions);
});

it('aucun bouton d\'action : seules les bulles sont des boutons', async () => {
  await show({ steps, decisions });
  expect(page.querySelectorAll('button').length).toBe(decisions.length);
  expect(bubbles().map((b) => b.textContent!.trim())).toEqual(['', '', '']);   // une icône, aucun libellé
  await show({ steps, decisions: [] });
  expect(page.querySelectorAll('button, a, input')).toHaveLength(0);
});

it('un texte avec du HTML : rendu en texte, jamais inséré', async () => {
  const evil = '<img src=x onerror="alert(1)"><b>gras</b>';
  await show({ steps: [{ id: 'note', name: '<i>Note</i>', result: '<u>ok</u>' }] as unknown as Journal['steps'], decisions: [{ source: 'review', text: evil }] });
  expect(page.querySelector('img, b, i, u, script')).toBeNull();
  expect(page.textContent).toContain(evil);
  expect(page.textContent).toContain('<i>Note</i> : <u>ok</u>');
});
