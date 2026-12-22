// @vitest-environment happy-dom
// MarkdownView : le 💬 qui cite un bloc, jamais de HTML, les retraits rendus à leur place (removed), les lignes
// changées, les rubriques `##` repliables (folding).
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { noteSections } from 'core/vibecoder';
import { T } from '../../../tests/fixtures';
import { MarkdownView } from '../../markdown-view';

const page = document.createElement('div');
document.body.append(page);
const root = createRoot(page);
const draw = (props: Record<string, unknown>) => act(() => root.render(createElement(MarkdownView, { md: '', t: T, onOpenLink: () => {}, onQuote: () => {}, ...props })));

it('💬 cite le texte de son bloc ; sans onQuote, aucun ; jamais de HTML', async () => {
  const quoted: string[] = [];
  const md = 'Un <b>paragraphe</b>.\n\n- un item';
  await draw({ md, onQuote: (x: string) => quoted.push(x) });
  page.querySelectorAll<HTMLButtonElement>('.vc-quote').forEach((b) => b.click());
  expect(quoted).toEqual(['Un <b>paragraphe</b>.', 'un item']);
  expect(page.querySelector('b')).toBeNull();
  await draw({ md, onQuote: undefined });
  expect(page.querySelector('.vc-quote')).toBeNull();
});

// removed : les retraits, rendus à part, barrés, en lecture seule, devant ce qui les suit.
const gone = (before: [number, string][] = [], end: string | null = null) => ({ removed: { before: new Map(before), end } });
const removed = () => [...page.querySelectorAll('.vc-removed')];
const marks = { tag: () => createElement('i', { className: 'm-tag' }) };

it('removed : devant un paragraphe, à sa place, vc-removed', async () => {
  await draw({ md: 'Un.\n\nDeux.', ...gone([[2, 'Ancien.']]) });
  const kids = [...page.querySelector('.vc-md')!.children];
  expect(kids.map((k) => k.className)).toEqual(['vc-block', 'vc-removed', 'vc-block']);
  expect(kids[1].textContent).toBe('Ancien.');
  expect(kids[1].querySelector('p')).not.toBeNull();
});

it('removed : à la ligne 0, avant tout', async () => {
  await draw({ md: 'Un.', ...gone([[0, 'Avant.']]) });
  expect([...page.querySelector('.vc-md')!.children].map((k) => k.textContent)).toEqual(['Avant.', 'Un.']);
});

it('removed : devant un élément de liste, un li vc-removed dans la liste', async () => {
  await draw({ md: '- a\n- b', ...gone([[1, 'x']]) });
  const ul = page.querySelector('ul')!;
  expect([...ul.children].map((k) => `${k.tagName}.${k.className}`)).toEqual(['LI.', 'LI.vc-removed', 'LI.']);
  expect(ul.children[1].textContent).toBe('x');
});

it('removed : devant le premier élément d\'une liste, un li vc-removed dans la liste (rien en double)', async () => {
  await draw({ md: '- a\n- b', ...gone([[0, 'x']]) });
  expect(removed()).toHaveLength(1);
  const ul = page.querySelector('.vc-md')!.firstElementChild!;
  expect(ul.tagName).toBe('UL');
  expect([...ul.children].map((k) => `${k.tagName}.${k.className}`)).toEqual(['LI.vc-removed', 'LI.', 'LI.']);
});

it('removed : devant un élément imbriqué, dans sa sous-liste', async () => {
  await draw({ md: '- a\n  - b\n  - c', ...gone([[2, 'x']]) });
  const inner = page.querySelector('ul ul')!;
  expect([...inner.children].map((k) => `${k.className}:${k.textContent}`)).toEqual([':b', 'vc-removed:x', ':c']);
});

it('removed : un élément qui s\'ouvre sur un autre (`- - a`, `> - a`) : un seul retrait', async () => {
  await draw({ md: '- - a', ...gone([[0, 'x']]) });
  expect(removed()).toHaveLength(1);
  await draw({ md: '> - a', ...gone([[0, 'x']]) });
  expect(removed()).toHaveLength(1);
});

it('removed : end, après le dernier bloc ; end seul, sans before', async () => {
  await draw({ md: 'Un.\n\n- a', ...gone([], 'Fin.') });
  const kids = [...page.querySelector('.vc-md')!.children];
  expect(kids.map((k) => k.className)).toEqual(['vc-block', '', 'vc-removed']);
  expect(kids[2].textContent).toBe('Fin.');
});

it('removed : before vide et end null : rien de barré', async () => {
  await draw({ md: 'Un.\n\n- a', ...gone() });
  expect(removed()).toHaveLength(0);
  await draw({ md: 'Un.' });
  expect(removed()).toHaveLength(0);
});

it('removed : une puce reste une puce, un titre un titre, le gras du gras, du code du code', async () => {
  await draw({ md: 'Un.', ...gone([], '# Titre\n\n- puce\n\n**gras**\n\n```\ncode\n```') });
  const r = removed()[0];
  expect(r.querySelector('h1')?.textContent).toBe('Titre');
  expect(r.querySelector('ul > li')?.textContent).toBe('puce');
  expect(r.querySelector('strong')?.textContent).toBe('gras');
  expect(r.querySelector('pre.vc-code code')?.textContent).toBe('code');
});

it('removed : un retrait qui est un bloc de code, devant un bloc', async () => {
  await draw({ md: 'Un.', ...gone([[0, '```\nx <b>\n```']]) });
  expect(removed()[0].querySelector('pre code')?.textContent).toBe('x <b>');
});

it('removed : du HTML dans un retrait est rendu en texte', async () => {
  await draw({ md: 'Un.', ...gone([[0, '<b>gras</b> <img src=x onerror=alert(1)>']], '- <script>x</script>') });
  expect(page.querySelector('b, img, script')).toBeNull();
  expect(removed()[0].textContent).toContain('<b>gras</b>');
  expect(removed()[1].textContent).toContain('<script>x</script>');
});

it('removed : ni 💬 ni pastille sur un retrait ; changed vise les lignes du texte actuel', async () => {
  await draw({ md: 'Un.\n\n- a\n- b', changed: new Set([2]), ...marks, ...gone([[0, 'P'], [3, 'x']], 'Fin.') });
  expect(removed()).toHaveLength(3);
  for (const r of removed()) expect(r.querySelector('button, .m-tag, [data-changed]')).toBeNull();
  expect(page.querySelectorAll('.vc-quote')).toHaveLength(3);
  expect(page.querySelectorAll('.m-tag')).toHaveLength(2);
  expect([...page.querySelectorAll('[data-changed]')].map((e) => e.textContent)).toEqual(['a']);
});

// folding : les rubriques `##` repliables.
const NOTE = 'Intro.\n\n## A\n\nPremier a. Suite.\n\n- item a\n\n## B\n\nTexte b.\n\n## C\n\n## D\n\nTexte d.';
const fold = (open: string[], read: string[] = [], over: Record<string, unknown> = {}) => {
  const calls: string[] = [];
  const folding = {
    sections: noteSections(NOTE, []), open: new Set(open), read: new Set(read),
    onToggle: (x: string) => calls.push(`toggle:${x}`), onRead: (x: string) => calls.push(`read:${x}`),
  };
  return { calls, props: { md: NOTE, folding, ...over } };
};

it('folding, fermée : son titre et son résumé, aucun de ses blocs', async () => {
  await draw(fold(['B']).props);
  expect(page.textContent).not.toContain('Premier a. Suite.');
  expect(page.textContent).not.toContain('item a');
  expect([...page.querySelectorAll('h2')].map((h) => h.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('A')]));
  expect(page.querySelector('.vc-summary')?.textContent).toBe('Premier a.');
  expect(page.textContent).toContain('Texte b.');
});

it('folding, fermée : ni retrait, ni marque, ni 💬 de ses blocs ; ouverte : comme avant', async () => {
  const props = { ...fold(['B', 'D']).props, ...marks, ...gone([[4, 'Ancien a.'], [6, 'Ancien item.'], [10, 'Ancien b.']], 'Fin.') };
  await draw({ ...props, changed: new Set([4, 6]) });
  expect(page.textContent).not.toContain('Ancien a.');
  expect(page.textContent).not.toContain('Ancien item.');
  expect(page.textContent).toContain('Ancien b.');
  expect(page.textContent).toContain('Fin.');
  expect(page.querySelector('[data-changed]')).toBeNull();
  await draw({ ...props, folding: fold(['B']).props.folding });   // la dernière fermée : le retrait de fin avec elle
  expect(page.textContent).not.toContain('Fin.');
  await draw({ ...props, folding: fold(['A', 'B', 'C', 'D']).props.folding, changed: new Set([4, 6]) });
  expect(page.textContent).toContain('Ancien a.');
  expect(page.textContent).toContain('Ancien item.');
  expect([...page.querySelectorAll('[data-changed]')].map((e) => e.textContent)).toEqual(['Premier a. Suite.', 'item a']);
  expect(page.querySelectorAll('.vc-quote').length).toBeGreaterThan(0);
  expect(page.querySelector('.vc-summary')).toBeNull();
});

it('folding : un clic sur le titre appelle onToggle(titre), la coche onRead(titre)', async () => {
  const { calls, props } = fold(['A']);
  await draw(props);
  const heads = [...page.querySelectorAll<HTMLElement>('h2')];
  await act(() => { heads[1].querySelector<HTMLElement>('.vc-fold')!.click(); });
  await act(() => { heads[1].querySelector<HTMLElement>('.vc-read')!.click(); });
  expect(calls).toEqual(['toggle:B', 'read:B']);
});

it('folding : libellé Déplier fermée, Replier ouverte ; la coche cochée seulement si lue', async () => {
  await draw(fold(['A'], ['B']).props);
  const [a, b] = [...page.querySelectorAll<HTMLElement>('h2')];
  expect(a.querySelector('.vc-fold')?.getAttribute('aria-label')).toBe('Replier');
  expect(a.querySelector('.vc-fold')?.getAttribute('aria-expanded')).toBe('true');
  expect(b.querySelector('.vc-fold')?.getAttribute('aria-label')).toBe('Déplier');
  expect(b.querySelector('.vc-fold')?.getAttribute('aria-expanded')).toBe('false');
  expect(a.querySelector('.vc-read')?.getAttribute('aria-pressed')).toBe('false');
  expect(b.querySelector('.vc-read')?.getAttribute('aria-pressed')).toBe('true');
  expect(b.querySelector('.vc-read')?.getAttribute('aria-label')).toBe('Lue');
});

it('folding : ce qui précède le premier ## n\'est jamais replié', async () => {
  await draw(fold([]).props);
  expect(page.textContent).toContain('Intro.');
  await draw({ md: 'Seul.\n\n## A\n\ntexte', folding: { ...fold([]).props.folding, sections: noteSections('Seul.\n\n## A\n\ntexte', []) } });
  expect(page.textContent).toContain('Seul.');
  expect(page.querySelectorAll('p:not(.vc-summary)')).toHaveLength(1);   // « Seul. » ; « texte » n'est que le résumé
});

it('folding : une rubrique sans bloc (titre seul), la dernière, et deux fermées de suite', async () => {
  await draw(fold([]).props);
  expect([...page.querySelectorAll('h2')].map((h) => h.textContent)).toHaveLength(4);
  expect(page.querySelectorAll('.vc-summary')).toHaveLength(3);   // C n'a pas de résumé
  expect([...page.querySelectorAll('p:not(.vc-summary)')].map((p) => p.textContent)).toEqual(['Intro.']);
  await draw(fold(['D']).props);
  expect(page.querySelectorAll('.vc-summary')).toHaveLength(2);
  expect([...page.querySelectorAll('p:not(.vc-summary)')].map((p) => p.textContent)).toEqual(['Intro.', 'Texte d.']);
});

it('folding : un titre `##` dans un bloc de code ne coupe pas la rubrique', async () => {
  const md = '## A\n\n```\n## faux\n```\n\nSuite.';
  await draw({ md, folding: { ...fold([]).props.folding, sections: noteSections(md, []), open: new Set(['A']) } });
  expect(page.querySelectorAll('h2')).toHaveLength(1);
  expect(page.textContent).toContain('Suite.');
});

it('sans folding : rendu inchangé, pas de bouton de repli ni de coche', async () => {
  await draw({ md: NOTE });
  expect(page.querySelector('.vc-fold, .vc-read, .vc-summary')).toBeNull();
  expect(page.textContent).toContain('Texte d.');
});
