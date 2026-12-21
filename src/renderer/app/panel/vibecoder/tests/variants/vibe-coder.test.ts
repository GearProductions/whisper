// @vitest-environment happy-dom
// VibeCoder (vibe-coder.tsx) : l'en-tête (les robots des agents, Chercher, ⚙ Réglages en icône ; ni langue ni ↻ ;
// plus de retour à la conversation ni de fermer), l'onglet Conversation (🕘 : l'historique à la place du fil),
// Vibe dans le fil d'Ariane (créateur seulement), ↻ dans la barre d'état, plus de champ d'étape (Rédiger la note
// réaffiche la conversation et part sans texte : panel-app prend le champ), les pièces jointes du questionnaire : tenues
// avec lui, parties avec Envoyer les réponses seule, libérées ensuite ; goToNote (un cas d'Invariants mène à l'étape Note, noteFocus tenu ici).
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { createKept, t } from 'core/vibecoder';
import type { Thread, VibeView } from 'technicals/bridge';
import { VibeCoder, type Side } from '../../vibe-coder';

// Des sondes aux deux bouts de goToNote : Invariants (un bouton qui l'appelle) et Note (ce qu'elle reçoit, la vraie vue gardée, sans
// noteFocus : elle atteindrait la ligne et l'oublierait aussitôt, note-view.test).
vi.mock('../../step-views', async (original) => {
  const real = await original<typeof import('../../step-views')>();
  const { createElement: h, Fragment } = await import('react');
  const Invariants = (p: { goToNote?(line: string | null): void }) => h('button', { className: 'probe-go', onClick: () => p.goToNote?.('L1') }, 'go');
  const Note = (p: { noteFocus?: string | null; goToNote?(line: string | null): void }) => h(Fragment, null,
    h('i', { className: 'probe-note', 'data-focus': String(p.noteFocus) }),
    h('button', { className: 'probe-clear', onClick: () => p.goToNote?.(null) }, 'clear'),
    h(real.STEP_VIEWS.note, { ...p, noteFocus: null } as never));
  return { ...real, STEP_VIEWS: { ...real.STEP_VIEWS, invariants: Invariants, note: Note } };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const page = document.createElement('div');
const root = createRoot(page);
const fr = t('fr');
const view = { lang: 'fr', agentId: 'a1', steps: [], actions: [], runs: [], processes: [], commits: [], invariants: [], agent: {}, time: 0, flow: 'create' } as unknown as VibeView;
const thread = { name: 'whisper', status: 'idle', tasks: [] } as unknown as Thread;
const noop = () => {};
const acts = { follow: noop, set: noop, refresh: noop } as never;
const sent: unknown[][] = [];
const calls: string[] = [];
const kept = createKept();
const draw = (more: { historyOpen?: boolean; tasksOpen?: boolean; others?: ReactNode; view?: VibeView; acts?: unknown; side?: Side; onSide?: (s: Side) => void } = {}) => act(() => {
  root.render(createElement(VibeCoder, {
    view: more.view ?? view, thread, act: (more.acts ?? acts) as never, tasks: 'TASKS' as ReactNode, tasksOpen: more.tasksOpen ?? false, contextOpen: false, onGauge: noop, onTasks: () => { calls.push('tasks'); },
    others: more.others, onSearch: () => { calls.push('palette:all'); },
    onSettings: () => { calls.push('settings'); }, historyOpen: more.historyOpen ?? false, onHistory: () => { calls.push('history'); },
    history: createElement('p', { className: 'the-history' }, 'HISTORIQUE'),
    side: more.side ?? { open: true, width: 400 }, onSide: more.onSide ?? noop, kept, code: null,
    children: createElement('p', { className: 'the-thread' }, 'FIL'),
  }));
});
const top = () => page.querySelector('.vc-top') as HTMLElement;
const byText = (s: string) => [...page.querySelectorAll('button')].find((b) => b.textContent === s);

it('VibeCoder : l\'en-tête de la vue C — les robots (others) à gauche, puis la branche une seule fois ; Chercher à droite', async () => {
  await draw({ others: createElement('div', { className: 'the-robots' }) });
  const ident = top().querySelector('.vc-ident')!;
  expect(ident.firstElementChild?.className).toBe('the-robots');
  expect(top().querySelector('.vc-name')).toBeNull();
  expect(top().querySelectorAll('.vc-branch')).toHaveLength(0); // pas de dépôt dans ce relevé
  expect(top().querySelector('.vc-tools .vc-search')?.textContent).toBe(`${fr.search}${fr.searchKeys}`);
  expect(ident.querySelector('.vc-search')).toBeNull();
});

it('VibeCoder : sans relevé des agents, le nom de l\'agent comme avant, sans sélecteur', async () => {
  await draw();
  expect(top().querySelector('.the-robots')).toBeNull();
  expect(top().querySelector('.vc-name')?.textContent).toBe('whisper');
});

it('VibeCoder : Chercher → palette « Tout », ⚙ Réglages → onSettings, plus de retour ni de fermer', async () => {
  calls.length = 0;
  await draw();
  await act(() => { (top().querySelector('.vc-search') as HTMLButtonElement).click(); });
  const gear = top().querySelector(`[aria-label="${fr.settingsTitle}"]`) as HTMLButtonElement;
  expect(gear.textContent).toBe('');
  expect(gear.querySelector('svg')).not.toBeNull();
  await act(() => { gear.click(); });
  expect(calls).toEqual(['palette:all', 'settings']);
  expect(top().querySelector('.vc-seg')).toBeNull();      // la langue est dans la page des réglages
  expect(top().querySelector('.vc-refresh')).toBeNull();  // ↻ est dans la barre d'état
  expect(top().querySelector(`[aria-label="${fr.close}"]`)).toBeNull();
});

it('VibeCoder : 🕘 bascule l\'historique ; ouvert, il prend la place du fil, avec « ← Conversation en cours »', async () => {
  calls.length = 0;
  await draw();
  expect(page.querySelector('.the-thread')).not.toBeNull();
  expect(page.querySelector('.the-history')).toBeNull();
  await act(() => { (page.querySelector('.vc-side-tabs .vc-history') as HTMLButtonElement).click(); });
  await draw({ historyOpen: true });
  expect(page.querySelector('.the-thread')).toBeNull();
  expect(page.querySelector('.the-history')?.textContent).toBe('HISTORIQUE');
  await act(() => { (byText(fr.historyBack) as HTMLButtonElement).click(); });
  expect(calls).toEqual(['history', 'history']);
});

// Un relevé à l'étape Note : Rédiger la note (needs text), Poser la forme (usesText), Vibe, et Envoyer les réponses.
const act1 = (a: object) => ({ id: 'x', step: null, label: 'X', hint: '', who: 'agent', models: [], model: null, kind: 'send', needs: 'none', usesText: false, primary: false, disabled: null, hidden: false, ...a });
const noteView = (over: object = {}) => ({
  ...view, steps: [{ id: 'note', status: 'current' }], outputs: {}, files: [], questions: [], invariants: [], artifacts: [], modules: [],
  actions: [act1({ id: 'note', step: 'note', label: 'Écrire la note', needs: 'text', usesText: true, primary: true }), act1({ id: 'vibe', label: 'Reprendre', hint: 'tout' }),
    act1({ id: 'forme', step: 'forme', label: 'Poser la forme', usesText: true })],
  ...over,
}) as unknown as VibeView;

it('plus de champ d\'étape : ni zone de saisie, ni Joindre, ni Envoyer dans l\'étape', async () => {
  await draw({ view: noteView() });
  expect(page.querySelector('.vc-step-field')).toBeNull();
  expect(page.querySelector('.vc-step textarea')).toBeNull();
});

it('Moteur : dans le fil d\'Ariane, créateur seulement ; Reprendre lance l\'action vibe ; pendant que le système enchaîne, Arrêter (set vibe false)', async () => {
  const run = vi.fn(async () => true), set = vi.fn();
  const a = { follow: noop, refresh: noop, run, set };
  await draw({ view: noteView(), acts: a });
  const vibe = page.querySelector<HTMLButtonElement>('.vc-crumbs [data-tone="vibe"]')!;
  expect(vibe.textContent).toBe('Reprendre');
  expect(page.querySelectorAll('.vc-step-acts [data-tone="vibe"]')).toHaveLength(0);
  await act(() => { vibe.click(); });
  expect(run).toHaveBeenCalledWith('vibe', {});          // sans texte ni pièces : l'action n'emporte aucun champ
  await draw({ view: noteView({ vibe: true }), acts: a });
  await act(() => { (byText(fr.vibeStop) as HTMLButtonElement).click(); });
  expect(set).toHaveBeenCalledWith({ vibe: false });
  expect(page.querySelector('.vc-vibe-banner')).toBeNull();
  await draw({ view: noteView({ flow: 'review' }), acts: a });
  expect(page.querySelector('.vc-crumbs [data-tone="vibe"]')).toBeNull();
});

it('↻ de la barre d\'état : relève (act.refresh)', async () => {
  const refresh = vi.fn();
  await draw({ view: noteView(), acts: { follow: noop, set: noop, refresh } });
  await act(() => { (page.querySelector('.vc-status .vc-refresh') as HTMLButtonElement).click(); });
  expect(refresh).toHaveBeenCalledTimes(1);
});

// L'écran de l'essentiel (note 0.16.0-ecran-essentiel) : plus de bouton d'action dans les étapes du créateur.
it('créateur : ni Écrire la note ni Poser la forme dans l\'étape ; rien ne part, la conversation n\'est pas réaffichée', async () => {
  const run = vi.fn(async (..._a: unknown[]) => true), onSide = vi.fn();
  const a = { follow: noop, set: noop, refresh: noop, run };
  for (const steps of [[{ id: 'note', status: 'current' }], [{ id: 'forme', status: 'current' }]]) {
    await draw({ view: noteView({ steps }), acts: a, side: { open: false, width: 300 }, onSide });
    expect(page.querySelectorAll('.vc-step .vc-run')).toHaveLength(0);
  }
  expect(run).not.toHaveBeenCalled();
  expect(onSide).not.toHaveBeenCalled();
});

it('le questionnaire a ses pièces, qui partent avec « Envoyer les réponses » seulement ; elles sont libérées ensuite', async () => {
  sent.length = 0;
  let into: ((w: { files?: string[] }) => void) | undefined;
  const a = { follow: noop, set: noop, refresh: noop, run: async (...args: unknown[]) => { sent.push(args); return true; }, attach: (f: typeof into) => { into = f; }, pieces: async () => [] };
  const v = noteView({
    questions: [{ n: 1, text: 'Quoi ?', options: ['a'] }],
    actions: [...noteView().actions, act1({ id: 'answers', step: 'note', label: 'Envoyer les réponses' })],
  });
  await draw({ view: v, acts: a });
  await act(() => { (page.querySelector('.vc-q .vc-attach') as HTMLButtonElement).click(); });
  await act(async () => { into!({ files: ['/p/reponse.md'] }); });
  expect(page.querySelectorAll('.vc-q .piece')).toHaveLength(1);
  await act(() => { (page.querySelector('.vc-q .vc-q-opt') as HTMLButtonElement).click(); });
  await act(async () => { page.querySelector<HTMLButtonElement>('.vc-q-send .vc-run')!.click(); });
  expect(sent).toEqual([['answers', { answers: ['a'], pieces: { images: [], files: ['/p/reponse.md'], selection: '' } }]]);
  expect(page.querySelectorAll('.vc-q .piece')).toHaveLength(0);
});

// ---- L'état retenu, par agent et par étape (T-20) ; le verdict proposé (T-23) ----
const two = (agentId: string) => noteView({ agentId, steps: [{ id: 'note', status: 'current' }, { id: 'forme', status: 'upcoming' }] });
const stepBox = () => page.querySelector<HTMLElement>('.vc-step')!;
const scrollTo = (top: number) => act(() => { stepBox().scrollTop = top; stepBox().dispatchEvent(new Event('scroll')); });
const crumb = (i: number) => page.querySelectorAll<HTMLButtonElement>('.vc-jstep')[i];
const leave = () => act(() => root.render(null)); // le panneau recrée l'écran à chaque changement d'agent

it('l\'état d\'un agent n\'apparaît pas chez un autre (étape choisie, défilement) et revient avec lui', async () => {
  await draw({ view: two('iso1') });
  await act(() => crumb(1).click());
  await scrollTo(120);
  await leave();
  await draw({ view: two('iso2') });
  expect(stepBox().scrollTop).toBe(0);
  expect(crumb(0).getAttribute('aria-current')).toBe('step');   // l'étape en cours, pas la forme choisie chez iso1
  await leave();
  await draw({ view: two('iso1') });
  expect(crumb(1).getAttribute('aria-current')).toBe('step');
  expect(stepBox().scrollTop).toBe(120);
});

it('même agent, deux étapes : chacune son défilement', async () => {
  await leave();
  await draw({ view: two('steps1') });
  await scrollTo(80);
  await act(() => crumb(1).click());
  expect(stepBox().scrollTop).toBe(0);
  await scrollTo(30);
  await act(() => crumb(0).click());
  expect(stepBox().scrollTop).toBe(80);
  await act(() => crumb(1).click());
  expect(stepBox().scrollTop).toBe(30);
});

it('un verdict choisi l\'emporte sur le verdict proposé ; proposé, il est pressé sans rien publier ; sans marque, Commenter', async () => {
  const run = vi.fn(async () => true);
  const review = (agentId: string, mark: string | null) => ({
    ...view, agentId, flow: 'review', steps: [{ id: 'pr', status: 'current' }], outputs: {}, files: [], questions: [], invariants: [], artifacts: [], modules: [], draft: [],
    note: mark ? { mark } : undefined, actions: [act1({ id: 'publish', step: 'revue', label: 'Publier' })],
  }) as unknown as VibeView;
  const pressed = () => page.querySelector('.vc-verdicts [aria-pressed="true"]')?.getAttribute('data-verdict');
  const a = { follow: noop, set: noop, refresh: noop, run };
  await leave();
  await draw({ view: review('v1', 'ko'), acts: a });
  expect(pressed()).toBe('request-changes');
  expect(run).not.toHaveBeenCalled();
  await act(() => { page.querySelector<HTMLButtonElement>('[data-verdict="approve"]')!.click(); });
  expect(pressed()).toBe('approve');
  await draw({ view: review('v1', 'ko'), acts: a });
  expect(pressed()).toBe('approve');            // le choix tient quand le relevé change
  await leave();
  await draw({ view: review('v2', null), acts: a });
  expect(pressed()).toBe('comment');
});

// ---- goToNote : d'un cas d'Invariants à la ligne de la note ----
const toNote = (agentId: string) => noteView({ agentId, steps: [{ id: 'invariants', status: 'current' }, { id: 'note', status: 'done' }] });
const focus = () => page.querySelector('.probe-note')?.getAttribute('data-focus');

it('goToNote depuis Invariants : l\'étape Note affichée, noteFocus donné ; goToNote(null) l\'oublie, l\'étape gardée', async () => {
  await leave();
  await draw({ view: toNote('go1') });
  expect(page.querySelector('.probe-note')).toBeNull();
  await act(() => { page.querySelector<HTMLButtonElement>('.probe-go')!.click(); });
  expect(crumb(1).getAttribute('aria-current')).toBe('step');
  expect(focus()).toBe('L1');
  await act(() => { page.querySelector<HTMLButtonElement>('.probe-clear')!.click(); });
  expect(focus()).toBe('null');
  expect(crumb(1).getAttribute('aria-current')).toBe('step');
});

it('goToNote : le défilement gardé de l\'étape Note n\'est pas rendu (en haut) ; par le fil d\'Ariane, il l\'est', async () => {
  await leave();
  await draw({ view: toNote('go2') });
  await act(() => crumb(1).click());
  await scrollTo(80);
  await act(() => crumb(0).click());
  await act(() => { page.querySelector<HTMLButtonElement>('.probe-go')!.click(); });
  expect(focus()).toBe('L1');
  expect(stepBox().scrollTop).toBe(0);
  await act(() => { page.querySelector<HTMLButtonElement>('.probe-clear')!.click(); });   // NoteView a atteint la ligne
  await act(() => crumb(0).click());
  await act(() => crumb(1).click());
  expect(stepBox().scrollTop).toBe(80);
});

// 0.16.0 : l'interrupteur Express envoie le réglage du rythme (docs/tickets/feat/0.16.0-controle-en-trois-points.md).
// Express+ (note 0.16.0-express-plus) : par défaut → Express → Express+ → par défaut.
it('Express : un clic envoie set({ express }) avec le rythme suivant ; en Express+, il se décoche en envoyant false ; relecteur : aucun interrupteur', async () => {
  const set = vi.fn();
  const a = { follow: noop, refresh: noop, run: vi.fn(async () => true), set };
  await draw({ view: noteView(), acts: a });
  const box = () => page.querySelector<HTMLButtonElement>('button.vc-express')!;
  expect(box().getAttribute('aria-pressed')).toBe('false');
  await act(() => { box().click(); });
  expect(set).toHaveBeenLastCalledWith({ express: true });
  await draw({ view: noteView({ express: true }), acts: a });
  expect(box().getAttribute('aria-pressed')).toBe('true');
  await act(() => { box().click(); });
  expect(set).toHaveBeenLastCalledWith({ express: 'plus' });
  await draw({ view: noteView({ express: true, expressPlus: true }), acts: a });
  expect(box().getAttribute('aria-pressed')).toBe('true');
  await act(() => { box().click(); });
  expect(set).toHaveBeenLastCalledWith({ express: false });
  expect(set).toHaveBeenCalledTimes(3);
  await draw({ view: noteView({ flow: 'review' }), acts: a });
  expect(page.querySelector('.vc-express')).toBeNull();
});

// Express+ (décision du 8 déc.) : passer en Express+ pendant qu'un questionnaire attend, la page envoie elle-même, comme un clic.
describe('passer en Express+ pendant qu’un questionnaire attend', () => {
  const REC = { n: 1, text: 'Où ranger ?', options: ['Dans le projet', 'Dans les données (recommandé: rien dans le projet)'], recommended: 1 };
  const OPEN = { n: 2, text: 'Quelle couleur ?', options: ['Bleu', 'Rouge'] };
  const MARK = " — décidé seul par l'agent (Express+)";
  const waiting = (agentId: string, over: object = {}) => noteView({
    agentId, express: true, questions: [REC, OPEN],
    actions: [...noteView().actions, act1({ id: 'answers', step: 'note', label: 'Envoyer les réponses' })], ...over,
  });
  async function toPlus(v: VibeView) {
    sent.length = 0;
    const a = { follow: noop, set: vi.fn(), refresh: noop, run: async (...args: unknown[]) => { sent.push(args); return true; } };
    await draw({ view: v, acts: a });
    return { a, click: () => act(async () => { page.querySelector<HTMLButtonElement>('button.vc-express')!.click(); }) };
  }

  it('les réponses déjà choisies partent telles quelles ; la question vide à réponse recommandée est remplie, marquée', async () => {
    const { a, click } = await toPlus(waiting('plus-1'));
    await act(() => { page.querySelectorAll<HTMLButtonElement>('.vc-q')[1].querySelector<HTMLButtonElement>('.vc-q-opt')!.click(); });
    await click();
    expect(a.set).toHaveBeenLastCalledWith({ express: 'plus' });
    expect(sent).toEqual([['answers', { answers: [`Dans les données (recommandé: rien dans le projet)${MARK}`, 'Bleu'] }]]);
  });

  it('la question recommandée déjà répondue par l’utilisateur : sa réponse, rien à remplir, rien ne part', async () => {
    const { click } = await toPlus(waiting('plus-2', { questions: [REC] }));
    await act(() => { page.querySelector<HTMLButtonElement>('.vc-q .vc-q-opt')!.click(); });
    await click();
    expect(sent).toEqual([]);
  });

  for (const [name, over] of [
    ['une course en cours', { runs: [{ id: 'design-check', label: 'Vérifier', state: 'running', since: 1 }] }],
    ['Envoyer les réponses grisée', { actions: [...noteView().actions, act1({ id: 'answers', step: 'note', label: 'Envoyer les réponses', disabled: 'occupé' })] }],
    ['la note validée', { steps: [{ id: 'note', status: 'current', check: { state: 'ok' } }] }],
  ] as const) {
    it(`${name} : rien ne part (l'envoi de fin d'action prend le relais)`, async () => {
      const { a, click } = await toPlus(waiting(`plus-${name}`, over));
      await click();
      expect(a.set).toHaveBeenLastCalledWith({ express: 'plus' });
      expect(sent).toEqual([]);
    });
  }

  it('vers Express ou le rythme par défaut : rien ne part', async () => {
    const { a, click } = await toPlus(waiting('plus-3', { express: false }));
    await click();
    expect(a.set).toHaveBeenLastCalledWith({ express: true });
    await draw({ view: waiting('plus-3', { express: true, expressPlus: true }), acts: a });
    await click();
    expect(a.set).toHaveBeenLastCalledWith({ express: false });
    expect(sent).toEqual([]);
  });
});

// 0.16.0 : l'express visible (docs/tickets/feat/0.16.0-express-visible.md) : la bulle d'une décision du journal cite dans le champ.
const decided = (over: object = {}) => noteView({
  steps: [{ id: 'forme', status: 'done', facts: '6 modules' }, { id: 'note', status: 'current' }],
  outputs: { 'align.md': { text: '## [agent] Contrat\nle détail\n', time: 1 } },
  actions: [act1({ id: 'comment', kind: 'prefill', label: 'Commenter' })],
  ...over,
});
const bubbles = () => [...page.querySelectorAll<HTMLButtonElement>('.journal li button.vc-tool')];

it('journal : la bulle d\'une décision cite son texte dans le champ (comment), aucun envoi', async () => {
  const run = vi.fn(async () => true), prefill = vi.fn();
  await draw({ view: decided(), acts: { follow: noop, set: noop, refresh: noop, run, prefill } });
  expect(bubbles()).toHaveLength(1);
  await act(() => { bubbles()[0].click(); });
  expect(prefill.mock.calls[0].slice(0, 2)).toEqual(['comment', 'Contrat\nle détail']);
  await act(() => { bubbles()[0].click(); });   // cité deux fois : deux citations, jamais un envoi
  expect(prefill).toHaveBeenCalledTimes(2);
  expect(run).not.toHaveBeenCalled();
});

it('journal : relecteur, pas de journal même avec une étape faite et une rubrique [agent]', async () => {
  await draw({ view: decided({ flow: 'review' }) });
  expect(page.querySelector('.journal')).toBeNull();
  expect(bubbles()).toHaveLength(0);
});

// ---- 0.16.0 : la revue essentielle (docs/tickets/feat/0.16.0-revue-essentielle.md) : Préparer la revue, Ctrl+1…4 ----
const PR = { number: 7, title: 'Essai', url: 'https://github.com/o/r/pull/7', author: 'bob', base: 'main', head: 'feat/x', body: '', state: 'OPEN' };
const reviewerView = (agentId: string, over: object = {}) => ({
  ...noteView({ agentId }), flow: 'review', pr: PR, loaded: PR, prs: null, screen: [], draft: [], queued: [], commits: [],
  steps: ['note', 'invariants', 'revue', 'pr'].map((id, i) => ({ id, status: i ? 'todo' : 'current', facts: '' })),
  actions: ['review-note', 'read-invariants', 'align'].map((id) => act1({ id, step: 'note' })),
  prepare: ['review-note', 'read-invariants', 'align'], ...over,
}) as unknown as VibeView;
const prepareButton = () => page.querySelector<HTMLButtonElement>('.vc-crumbs .vc-prepare');
const ctrl = (digit: number) => act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { code: `Digit${digit}`, ctrlKey: true, bubbles: true })); });

it('Préparer la revue : trois lectures à lancer, un clic : trois demandes, dans l\'ordre, rien d\'autre', async () => {
  const run = vi.fn(async (..._a: unknown[]) => true), set = vi.fn();
  await leave();
  await draw({ view: reviewerView('prep1'), acts: { follow: noop, refresh: noop, run, set } });
  expect(run).not.toHaveBeenCalled();
  await act(async () => { prepareButton()!.click(); });
  expect(run.mock.calls.map((c) => c[0])).toEqual(['review-note', 'read-invariants', 'align']);
  expect(run.mock.calls.every((c) => c.length === 2 && JSON.stringify(c[1]) === '{}')).toBe(true);   // aucun argument : ni texte ni pièces
  expect(set).not.toHaveBeenCalled();
});

it('Préparer la revue : rien à lancer, le bouton est grisé et ne demande rien', async () => {
  const run = vi.fn(async (..._a: unknown[]) => true);
  await leave();
  await draw({ view: reviewerView('prep2', { prepare: [] }), acts: { follow: noop, refresh: noop, run, set: noop } });
  expect(prepareButton()!.disabled).toBe(true);
  await act(async () => { prepareButton()!.click(); });
  expect(run).not.toHaveBeenCalled();
});

it('relecteur : Ctrl+1 à Ctrl+4 ouvrent ses quatre arrêts ; Ctrl+5 : rien', async () => {
  const run = vi.fn(async (..._a: unknown[]) => true);
  await leave();
  await draw({ view: reviewerView('prep4'), acts: { follow: noop, refresh: noop, run, set: noop } });
  for (const i of [3, 2, 1, 0]) {
    await ctrl(i + 1);
    expect(crumb(i).getAttribute('aria-current')).toBe('step');
  }
  await ctrl(2);
  await ctrl(5);
  expect(crumb(1).getAttribute('aria-current')).toBe('step');
  expect(run).not.toHaveBeenCalled();
});

it('relecteur : un arrêt retenu qui n\'est plus dans son fil (Forme) : l\'arrêt en cours', async () => {
  await leave();
  await draw({ view: two('prep5') });
  await act(() => crumb(1).click());
  await draw({ view: reviewerView('prep5') });
  expect(page.querySelectorAll('.vc-jstep')).toHaveLength(4);
  expect(crumb(0).getAttribute('aria-current')).toBe('step');
});

it('créateur : son bouton du moteur, ses six étapes, pas de Préparer la revue', async () => {
  await leave();
  const six = ['note', 'forme', 'invariants', 'modules', 'revue', 'pr'].map((id, i) => ({ id, status: i ? 'upcoming' : 'current' }));
  await draw({ view: noteView({ agentId: 'prep6', steps: six, pr: PR, loaded: PR, prepare: undefined }), acts: { follow: noop, refresh: noop, run: vi.fn(async () => true), set: noop } });
  expect(page.querySelectorAll('.vc-jstep')).toHaveLength(6);
  expect(page.querySelector('.vc-crumbs [data-tone="vibe"]')?.textContent).toBe('Reprendre');
  expect(prepareButton()).toBeNull();
});

// ---- 0.16.0 : le parcours entre deux tickets (docs/tickets/fix/0.16.0-parcours-entre-tickets.md) : la pastille de l'onglet Actions ----
describe('la pastille de l\'onglet Actions (une course attend un geste)', () => {
  const runsTab = () => [...page.querySelectorAll<HTMLElement>('.vc-side-tabs .vc-tab')].find((b) => b.textContent?.startsWith('Actions'))!;
  const dot = () => runsTab().querySelector('.vc-tab-dot');
  const withRuns = (agentId: string, states: string[]) => ({ ...view, agentId, runs: states.map((state, i) => ({ id: `r${i}`, label: `R${i}`, state, since: 1 })) }) as unknown as VibeView;

  for (const state of ['stopped', 'asking']) {
    it(`une course ${state} : la pastille, son titre runsWaiting, le compteur des vivantes`, async () => {
      await leave();
      await draw({ view: withRuns(`dot-${state}`, [state]) });
      expect(dot()).not.toBeNull();
      expect(dot()?.getAttribute('title')).toBe(fr.runsWaiting);
      expect(runsTab().textContent).toContain(fr.runsOf(state === 'asking' ? 1 : 0));
    });
  }

  it('onglet Actions ouvert : la pastille reste', async () => {
    await leave();
    await draw({ view: withRuns('dot-open', ['stopped']), acts: { follow: noop, set: noop, refresh: noop } });
    await act(() => { runsTab().click(); });
    expect(runsTab().getAttribute('aria-selected')).toBe('true');
    expect(dot()).not.toBeNull();
  });

  it('running seulement : le compteur, pas de pastille', async () => {
    await leave();
    await draw({ view: withRuns('dot-running', ['running', 'done', 'failed']) });
    expect(dot()).toBeNull();
    expect(runsTab().textContent).toContain(fr.runsOf(1));
  });

  it('gardée ou annulée : plus de pastille', async () => {
    await leave();
    await draw({ view: withRuns('dot-over', ['stopped']) });
    expect(dot()).not.toBeNull();
    await draw({ view: withRuns('dot-over', ['kept', 'undone']) });
    expect(dot()).toBeNull();
  });
});
