// @vitest-environment happy-dom
// NoteView : la note rendue, ses rubriques (repliées, lues), ce qui a changé et « Vu », les pastilles, citer, l'éditeur
// et la modification gardée ; le passage montré, les numéros des questions ; sans note, ce qui en donne une.
import { createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { createKept, scoped } from 'core/vibecoder';
import type { VibeNote } from 'technicals/bridge';
import { click, mount, T, vibeView } from '../../../tests/fixtures';
import type { VibeActs } from '../../acts';
import { KeptScope } from '../../kept-scope';
import { NoteView } from '../../note-view';
import { Passages, type PassagesApi } from '../../passages';

const TEXT = '# Titre\n\nIntro.\n\n## Une\n\nCorps un.\n\n## Deux\n\nCorps deux.\n';

async function shown(note: Partial<VibeNote> | null = {}, scope = scoped(createKept(), 'a1', 'note')) {
  const calls = { set: vi.fn(), skill: vi.fn(), quote: vi.fn(), open: vi.fn(), openLink: vi.fn(), saveNote: vi.fn(async () => true) };
  const node = (over: Partial<VibeNote> | null) => createElement(KeptScope.Provider, { value: scope },
    createElement(NoteView, { view: vibeView({ note: over && { path: 'docs/tickets/n.md', text: TEXT, before: null, ...over } }), t: T, act: calls as unknown as VibeActs }));
  const ui = await mount(node(note));
  const title = (text: string) => ui.find('h2', text);
  return { ...ui, calls, title, again: (over: Partial<VibeNote>) => ui.render(node(over)) };
}

it('rendue : le chemin, le titre ; une rubrique s\'ouvre et se ferme, et le reste au retour', async () => {
  const scope = scoped(createKept(), 'a1', 'note');
  const first = await shown({}, scope);
  const fold = (ui: typeof first) => ui.title('Deux').querySelector('.vc-fold')!;
  expect(first.page.querySelector('.vc-note-path')?.textContent).toBe('docs/tickets/n.md');
  const was = fold(first).getAttribute('aria-expanded');
  await click(fold(first));
  const now = fold(first).getAttribute('aria-expanded');
  expect(now).not.toBe(was);
  await first.unmount();
  expect(fold(await shown({}, scope)).getAttribute('aria-expanded')).toBe(now);
});

it('lue : la coche se met et s\'enlève', async () => {
  const { title } = await shown();
  const check = () => title('Une').querySelector('.vc-read')!;
  await click(check());
  expect(check().getAttribute('aria-pressed')).toBe('true');
  await click(check());
  expect(check().getAttribute('aria-pressed')).toBe('false');
});

it('ce qui a changé : les comptes, le liseré dans sa rubrique ouverte, le retrait barré ; « Vu »', async () => {
  const { page, find, calls, again } = await shown({ before: TEXT.replace('Corps un.', 'Ancien un.') });
  expect([...page.querySelectorAll('.vc-note-n')].map((n) => n.textContent)).toEqual(['+1', '−1']);
  expect(page.querySelector('[data-changed]')?.textContent).toContain('Corps un.');
  expect(page.querySelector('.vc-removed')?.textContent).toBe('Ancien un.');
  await click(find('button', 'Vu'));
  expect(calls.set).toHaveBeenCalledWith({ seen: true });
  await again({ before: TEXT });
  expect(page.querySelector('.vc-note-changes, [data-changed], .vc-removed')).toBeNull();
});

it('les marques de « Ce que ça ne doit pas faire » en pastilles', async () => {
  const { page } = await shown({ text: '## Ce que ça ne doit pas faire\n\n- perdre la note → invariant\n- clignoter → review\n' });
  expect([...page.querySelectorAll('.vc-mn')].map((m) => m.textContent)).toEqual(['invariant', 'review']);
});

it('💬 cite le bloc ; ouvrir dans l\'éditeur', async () => {
  const { page, calls } = await shown();
  await click(page.querySelector('p')!.parentElement!.querySelector('.vc-quote')!);
  expect(calls.quote).toHaveBeenCalledWith('Intro.');
  await click(page.querySelector(`[aria-label="${T.openTitle}"]`)!);
  expect(calls.open).toHaveBeenCalledWith('n');
});

it('Modifier ouvre l\'éditeur, Fermer rend la lecture', async () => {
  const { page, find } = await shown();
  await click(find('button', 'Modifier'));
  expect(page.querySelector('.cm-editor')).not.toBeNull();
  expect(find('.vc-draft-foot').textContent).toContain('Enregistrer');
  await click(find('button', 'Fermer'));
  expect(page.querySelector('.cm-editor')).toBeNull();
  expect(page.querySelector('.vc-md')).not.toBeNull();
});

it('pas de note : le bouton écrit la commande dans le champ, rien d\'autre', async () => {
  const { page, find, calls } = await shown(null);
  expect(page.querySelector('.vc-note')).toBeNull();
  await click(find('button', 'Écrire la note'));
  expect(calls.skill.mock.calls).toEqual([['note']]);
});

it('le passage montré : encadré, sa rubrique ouverte, l\'éditeur quitté ; une question qui le cite y met son numéro', async () => {
  const scope = scoped(createKept(), 'a1', 'note');
  const toQuestion = vi.fn();
  const text = '# Titre\n\n## Une\n\nCorps un.\n\n## Deux\n\n- le premier point\n- le second point\n';
  const node = (api: Partial<PassagesApi>, md = text) => createElement(Passages.Provider, { value: { note: md, shown: null, questions: [], show() {}, toQuestion, ...api } },
    createElement(KeptScope.Provider, { value: scope }, createElement(NoteView, { t: T, act: {} as VibeActs,
      view: vibeView({ note: { path: 'docs/tickets/n.md', text: md, before: null } }) })));
  const { page, find, render } = await mount(node({}));
  const fold = find('h2', 'Deux').querySelector('.vc-fold')!;
  if (fold.getAttribute('aria-expanded') === 'true') await click(fold);
  await click(find('button', 'Modifier'));
  expect(page.querySelector('.vc-md')).toBeNull();
  const again = { quote: 'Le second point' };
  await render(node({ shown: again }));
  expect([...page.querySelectorAll('[data-here]')].map((x) => x.firstChild?.textContent)).toEqual(['le second point']);
  await click(find('button', 'Modifier'));                       // l'éditeur rouvert reste ouvert : la note change, le bloc revient
  await render(node({ shown: again }, text.replace('- le premier', '- un de plus\n- le premier')));
  expect(page.querySelector('.vc-md')).toBeNull();
  await render(node({ shown: { ...again } }));                   // redemandé : on y revient
  expect(page.querySelectorAll('[data-here]')).toHaveLength(1);
  await render(node({ shown: { quote: 'un passage disparu' } }));
  expect(page.querySelector('[data-here]')).toBeNull();
  await render(node({ questions: ['Quand ?', '« le second point » : pourquoi ?'] }));
  expect(page.querySelector('.vc-pin')!.parentElement!.textContent).toContain('le second point');
  await click(find('.vc-pin', '2'));
  expect(toQuestion).toHaveBeenCalledWith(2);
});
