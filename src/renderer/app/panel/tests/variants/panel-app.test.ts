// @vitest-environment happy-dom
// PanelApp : la dictée va à la zone de texte qui a le clavier, sinon au champ ; un fichier déposé le rejoint ; un skill,
// une citation, la proposition d'un panneau s'y écrivent sans jamais rien envoyer ; la dernière paire cohérente reste à
// l'écran ; la note s'enregistre par le fichier suivi ; répondre au formulaire.
import { EditorView } from '@codemirror/view';
import { act, createElement } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ConvApi } from 'technicals/bridge';
import { PanelApp } from '../../panel-app';
import { click, gesture, mount, press, T, threadOf, type, vibeView } from '../fixtures';

// Le micro et le bip : un flux et un enregistrement factices, assez longs et forts pour être transcrits.
vi.mock('technicals/audio', async (orig) => ({
  ...(await orig<typeof import('technicals/audio')>()),
  openMic: async () => ({ getTracks: () => [] }),
  record: () => ({ chunks: [new Float32Array(16000).fill(0.5)], length: 16000, peak: 0.5, release() {} }),
  beep: () => {},
}));

// Le pont : chaque on…(cb) retient son rappel ; le reste note son appel et rend `replies`.
const on: Record<string, (v?: unknown) => void> = {};
const calls: unknown[][] = [];
const replies: Record<string, unknown> = { getConfig: {}, vibeSave: { ok: true }, send: { ok: true } };
const conv = new Proxy({}, {
  get: (_, k: string) => (...args: unknown[]) => {
    if (k.startsWith('on')) { on[k] = args[0] as (v?: unknown) => void; return undefined; }
    calls.push([k, ...args]);
    return k === 'pathFor' ? `/tmp/${(args[0] as File).name}` : Promise.resolve(replies[k] ?? null);
  },
}) as unknown as ConvApi;
const called = (name: string) => calls.filter(([k]) => k === name).map(([, ...args]) => args);

// happy-dom n'a pas execCommand : insérer à la place de la sélection, comme Chromium.
document.execCommand = (_cmd: string, _ui?: boolean, text = '') => {
  const f = document.activeElement as HTMLTextAreaElement;
  f.setRangeText(text, f.selectionStart, f.selectionEnd, 'end');
  f.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
};

const { page, find } = await mount(createElement(PanelApp, { conv }));
const show = (view = {}, thread = {}) => act(async () => { on.onThread(threadOf(thread)); on.onVibe(vibeView(view)); });
await show();
const field = () => page.querySelector<HTMLTextAreaElement>('#message')!;
beforeEach(async () => { await show(); await type(field(), ''); calls.length = 0; });

// Une dictée de bout en bout : le micro (#mic) maintenu puis relâché, whisper rend `text`.
const dictate = async (text: string, keyboard?: HTMLElement) => {
  replies.transcribe = { ok: true, text };
  const mic = page.querySelector('#mic')!;
  await act(async () => { mic.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
  keyboard?.focus();
  await act(async () => { mic.dispatchEvent(new Event('pointerup', { bubbles: true })); });
};

it('la dictée : au champ de la conversation, sans rien envoyer', async () => {
  (document.activeElement as HTMLElement | null)?.blur();
  await dictate('bonjour');
  expect(field().value).toBe('bonjour');
  expect(called('send')).toEqual([]);
});

it('une zone de texte a le clavier : la dictée s\'y insère, son onChange suit, jamais au-delà de sa longueur', async () => {
  const f = document.body.appendChild(document.createElement('textarea'));
  f.value = 'Salut';
  let changed = '';
  f.addEventListener('input', () => { changed = f.value; });
  f.focus();
  f.setSelectionRange(5, 5);
  await dictate('toi', f);
  expect([f.value, changed, field().value]).toEqual(['Salut toi', 'Salut toi', '']);
  f.maxLength = f.value.length;
  await dictate('encore', f);
  expect([f.value, field().value]).toEqual(['Salut toi', '']);
  f.remove();
});

it('un <input> ou un éditeur CodeMirror a le clavier : la dictée va au champ de la conversation', async () => {
  const one = document.body.appendChild(document.createElement('input'));
  await dictate('un', one);
  expect(one.value).toBe('');
  const cm = new EditorView({ doc: 'note', parent: document.body.appendChild(document.createElement('div')) });
  await dictate('deux', cm.contentDOM);
  expect(cm.state.doc.toString()).toBe('note');
  expect(field().value).toBe('un deux');
});

it('un fichier lâché sur la page est joint ; sous [data-own-drop] ou en glisser interne, rien', async () => {
  const dropOn = (target: Element, files: File[]) => act(async () => {
    target.dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { files } }));
  });
  const tree = page.appendChild(document.createElement('div'));
  tree.setAttribute('data-own-drop', '');
  const file = new File(['x'], 'a.md');
  await dropOn(tree, [file]);
  await dropOn(document.body, []);
  expect(page.querySelector('#composer .piece')).toBeNull();
  await dropOn(document.body, [file]);
  expect(find('#composer .piece').textContent).toContain('a.md');
  tree.remove();
  await click(find('#composer .piece .remove'));
});

it('le fil d\'un autre agent avant son relevé : l\'écran d\'avant reste, rien ne plante', async () => {
  await act(async () => { on.onThread(threadOf({ key: 'a2', name: 'beta', messages: [{ role: 'assistant', text: 'de beta' }] })); });
  expect(page.querySelector('.vc')).not.toBeNull();
  expect(page.textContent).not.toContain('de beta');
  await act(async () => { on.onFocusInput(); });
  await act(async () => { on.onVibe(vibeView({ agentId: 'a2' })); });
  expect(page.textContent).toContain('de beta');
});

it('une commande du parcours s\'écrit en tête du champ, prend le clavier, et ne part pas', async () => {
  await type(field(), 'un export PDF');
  await click(find('.vc-chip', 'Note'));
  expect(field().value).toBe('/vibecoder:note un export PDF');
  await click(find('.vc-chip', 'Coder'));
  expect(field().value).toBe('/vibecoder:coder un export PDF');
  expect(document.activeElement).toBe(field());
  expect(called('send')).toEqual([]);
});

it('la proposition d\'un panneau s\'ajoute au champ et ne part pas ; celle d\'une autre page est ignorée', async () => {
  const layout = { layout: { row: ['panel:tests' as const, 'conversation' as const] } };
  await show({ panels: [{ name: 'tests', title: 'Les tests', url: 'about:blank' }], layout });
  await type(field(), 'déjà là');
  const say = (source: unknown) => act(async () => {
    window.dispatchEvent(Object.assign(new Event('message'), { source, data: { vibe: 1, type: 'propose', text: 'corrige le test' } }));
  });
  await say(window);
  expect(field().value).toBe('déjà là');
  const release = gesture(find<HTMLIFrameElement>('iframe'));
  await say(find<HTMLIFrameElement>('iframe').contentWindow);
  release();
  expect(field().value).toBe('déjà là\ncorrige le test');
  expect(document.activeElement).toBe(field());
  expect(called('send')).toEqual([]);
});

it('enregistrer la note : suivie le temps de l\'écrire, puis l\'artefact de nouveau', async () => {
  await show({ note: { path: 'docs/tickets/feat/x.md', text: '# T', before: null } });
  await click(find('button', 'Modifier'));
  const cm = EditorView.findFromDOM(page.querySelector<HTMLElement>('.cm-editor')!)!;
  await act(async () => { cm.dispatch({ changes: { from: 3, insert: ' bis' } }); });
  calls.length = 0;
  await click(find('button', 'Enregistrer'));
  expect(calls).toEqual([['vibeFollow', 'n'], ['vibeSave', 'n', '# T bis'], ['vibeFollow', null]]);
});

it('un message envoyé vide le champ ; refusé, il reste et son motif s\'affiche', async () => {
  await type(field(), 'salut');
  replies.send = { ok: false, error: 'alpha travaille encore' };
  await click(page.querySelector('#send')!);
  expect([field().value, find('#composer-status').textContent]).toEqual(['salut', 'alpha travaille encore']);
  replies.send = { ok: true };
  await click(page.querySelector('#send')!);
  expect(field().value).toBe('');
});

it('l\'agent travaille : le message part quand même ; pas encore lu, il se reprend dans le champ', async () => {
  const waiting = { role: 'user' as const, text: 'et les tests', waiting: 'next' as const, id: 'u1', files: ['/tmp/a.md'] };
  await show({}, { status: 'working', messages: [waiting] });
  await type(field(), 'salut');
  await click(page.querySelector('#send')!);
  expect(called('send').map(([d]) => (d as { text: string }).text)).toEqual(['salut']);
  await type(field(), 'suite');
  replies.withdraw = { ok: false, error: 'Trop tard' };
  await click(find('.message[data-waiting] button', T.takeBack));
  expect([field().value, find('#composer-status').textContent]).toEqual(['suite', 'Trop tard']);
  replies.withdraw = { ok: true };
  await click(find('.message[data-waiting] button', T.takeBack));
  expect(called('withdraw')).toEqual([['u1'], ['u1']]);
  expect(field().value).toBe('et les tests\nsuite');
  expect([...page.querySelectorAll('#composer .piece')]).toHaveLength(1);
  await click(find('#composer .piece .remove'));
});

it('retirer un message, puis changer d\'agent avant la réponse : le texte revient au brouillon du premier', async () => {
  let gone = (_: unknown) => {};
  replies.withdraw = new Promise((done) => { gone = done; });
  await show({}, { status: 'working', messages: [{ role: 'user' as const, text: 'pour alpha', waiting: 'next' as const, id: 'u1' }] });
  await click(find('.message[data-waiting] button', T.takeBack));
  await show({ agentId: 'a2' }, { key: 'a2', name: 'beta' });
  await act(async () => { gone({ ok: true }); });
  expect(field().value).toBe('');
  await show();
  expect(field().value).toBe('pour alpha');
});

it('une question à part (/btw, Ctrl+Entrée) : rien n\'est envoyé à l\'agent, la réponse se lit au bas du fil et se ferme', async () => {
  replies.probe = { commands: [] };
  let answer = (_: unknown) => {};
  replies.aside = new Promise((done) => { answer = done; });
  await type(field(), '/btw où en es-tu ?');
  await click(page.querySelector('#send')!);
  expect([called('send'), called('aside'), field().value]).toEqual([[], [['où en es-tu ?']], '']);
  expect(find('.aside').textContent).toContain(T.asideWait);
  await act(async () => { answer({ ok: true, answer: 'Au **test**.' }); });
  expect(find('.aside strong').textContent).toBe('test');
  await show({}, { key: 'a1:vieille' });
  expect(page.querySelector('.aside')).toBeNull();   // elle reste à sa conversation
  await show();
  await click(find('.aside-close'));
  expect(page.querySelector('.aside')).toBeNull();
  calls.length = 0;
  await type(field(), '/btw');
  await click(page.querySelector('#send')!);
  await press(field(), 'Enter', { ctrlKey: true });
  expect([called('send'), called('aside'), field().value]).toEqual([[], [], '/btw ']);   // pas encore de question : le menu la complète
  replies.aside = { ok: false, error: 'pas de réponse' };
  await type(field(), 'encore ?');
  await press(field(), 'Enter', { ctrlKey: true });
  expect(find('.aside-error').textContent).toBe('pas de réponse');
  await click(find('.aside-close'));
});

it('répondre au formulaire de l\'agent : conv.answer, une seule fois', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 5000 });   // la garde : pas de réponse dans l'instant où la demande s'affiche
  await show({}, { status: 'asking', permission: { key: 4, title: '', text: '', always: [], questions: [
    { question: 'Laquelle ?', header: '', multiSelect: false, options: [{ label: 'A', description: '' }] }] } });
  vi.useRealTimers();
  await click(find('.vc-q-opt', 'A'));
  await click(find('button', 'Envoyer les réponses'));
  await click(find('button', 'Envoyer les réponses'));
  expect(called('answer')).toEqual([['allow', 4, { 'Laquelle ?': 'A' }]]);
});

it('une question qui cite la note : un bouton y montre le passage, sans perdre les réponses ; le numéro sur la note y ramène', async () => {
  const note = { path: 'docs/tickets/n.md', text: '# Titre\n\nUn clic écrit le fichier.\n', before: null };
  const ask = (key: number, question: string) => ({ status: 'asking', permission: { key, title: '', text: '', always: [], questions: [
    { question: 'Laquelle ?', header: '', multiSelect: false, options: [{ label: 'A', description: '' }] },
    { question, header: '', multiSelect: false, options: [{ label: 'B', description: '' }] }] } });
  await show({ note }, ask(6, '« Un clic écrit le fichier » : et le dossier ?'));
  expect(page.querySelectorAll('.vc-q-note')).toHaveLength(1);
  await click(find('.vc-q-opt', 'A'));
  await click(find('.vc-q-note'));
  expect(find('.vc-note [data-here]').textContent).toContain('Un clic écrit le fichier.');
  expect(find('.vc-q-opt', 'A').getAttribute('aria-checked')).toBe('true');
  expect(find('.vc-pin').textContent).toBe('2');
  await click(find('.vc-q-note'));                               // redemandé : il y reste
  expect(page.querySelectorAll('[data-here]')).toHaveLength(1);
  await click(find('[data-ui="conversation.history"]'));
  expect(page.querySelector('.vc-q')).toBeNull();
  await click(find('.vc-pin'));                                   // le numéro ramène au formulaire, même depuis l'historique
  expect(page.querySelectorAll('.vc-q')).toHaveLength(2);
  await show({ note }, ask(7, 'Autre chose ?'));
  expect(page.querySelector('[data-here], .vc-q-note, .vc-pin')).toBeNull();
});

it('l\'agent fait visiter la note : l\'anneau sur le passage cité, puis plus rien une fois fermé', async () => {
  await show({ note: { path: 'docs/tickets/n.md', text: '# Titre\n\nUn clic écrit le fichier.\n', before: null } });
  await act(async () => { on.onGuide([{ target: 'note', text: 'Voici le cœur.', quote: 'Un clic écrit le fichier' }]); });
  expect(find('[data-here]').textContent).toContain('Un clic écrit');
  expect(find('.vc-guide').textContent).toContain('Voici le cœur.');
  await press(document.body, 'Escape');
  expect(page.querySelector('[data-here], .vc-guide')).toBeNull();
});

it('une grosse conversation refroidie : la compacter, ou repartir de la note sans rien envoyer d\'elle', async () => {
  const cold = { context: { used: 250_000, max: 1_000_000 }, messages: [{ role: 'user' as const, text: 'x', time: Date.now() - 3 * 3_600_000 }] };
  await show({}, cold);
  expect(find('.cold').textContent).toContain('3 h');
  await click(find('.cold button', T.coldCompact));
  expect(called('send').map(([m]) => (m as { text: string }).text)).toEqual(['/compact']);
  await show({ note: { path: 'docs/tickets/feat/x.md', text: '# T', before: null } }, cold);
  await click(find('.cold button', T.coldFromNote));
  expect(called('send').map(([m]) => (m as { text: string }).text)).toEqual(['/compact', '/clear']);
  expect(field().value).toBe(T.fromNote('docs/tickets/feat/x.md'));
  await show();
  expect(page.querySelector('.cold')).toBeNull();
});
