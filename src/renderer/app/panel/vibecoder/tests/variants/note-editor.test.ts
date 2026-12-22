// @vitest-environment happy-dom
// NoteEditor : Ctrl+S → onSave ; le texte changé par les props remplace le document sans revenir à onChange ; le bouton
// de citation (nommé) cite son bloc et suit les blocs tapés ; pastilles et liseré ; une balise écrite dans la note reste
// du texte (I-40 ; la frappe et la pastille sont protégées : tests/invariants).
import { EditorView } from '@codemirror/view';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { NoteEditor } from '../../note-editor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Props = Parameters<typeof NoteEditor>[0];
const base: Props = { text: '', tags: [], onChange: () => {}, onSave: () => {}, onQuote: () => {}, quoteLabel: 'Citer', onOpenLink: () => {} };

function mount() {
  const page = document.createElement('div');
  document.body.append(page);
  const root = createRoot(page);
  const render = (props: Partial<Props>) => act(() => { root.render(createElement(NoteEditor, { ...base, ...props })); });
  const view = () => EditorView.findFromDOM(page.querySelector('.cm-editor') as HTMLElement)!;
  const ctrlS = () => act(() => {
    page.querySelector('.cm-content')!.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }));
  });
  const buttons = () => [...page.querySelectorAll<HTMLButtonElement>('.cm-md-button')];
  return { page, render, view, ctrlS, buttons };
}

it('Ctrl+S enregistre', async () => {
  const saved: number[] = [];
  const v = mount();
  await v.render({ text: 'a', onSave: () => saved.push(1) });
  await v.ctrlS();
  expect(saved).toHaveLength(1);
});

it('le texte changé par les props remplace le document, sans le renvoyer à onChange', async () => {
  const typed: string[] = [];
  const v = mount();
  await v.render({ text: 'un', onChange: (t) => typed.push(t) });
  await v.render({ text: 'deux', onChange: (t) => typed.push(t) });
  expect(v.view().state.doc.toString()).toBe('deux');
  expect(typed).toEqual([]);
  await act(() => { v.view().dispatch({ changes: { from: 4, insert: '!' } }); });
  expect(typed).toEqual(['deux!']);
});

it('le bouton de citation cite le texte de son bloc, et suit les blocs tapés', async () => {
  const quoted: string[] = [];
  const v = mount();
  await v.render({ text: '# Un **titre**\n\nUn paragraphe.', onQuote: (t) => quoted.push(t) });
  expect(v.buttons()).toHaveLength(2);
  // une icône, pas d'emoji ; le libellé en title et aria-label
  const [b] = v.buttons();
  expect(b.querySelector('svg')).not.toBeNull();
  expect(b.textContent).toBe('');
  expect([b.title, b.getAttribute('aria-label')]).toEqual(['Citer', 'Citer']);
  // happy-dom n'a pas de mise en page : le clic tombe sur la première ligne
  await act(() => { v.buttons()[0].click(); });
  expect(quoted).toEqual(['Un titre']);
  // le parent renvoie le texte tapé (onChange → brouillon → text), comme note-view
  let typed = '';
  await v.render({ text: '# Un **titre**\n\nUn paragraphe.', onQuote: (t) => quoted.push(t), onChange: (t) => { typed = t; } });
  await act(() => { v.view().dispatch({ changes: { from: v.view().state.doc.length, insert: '\n\nUn autre.' } }); });
  await v.render({ text: typed, onQuote: (t) => quoted.push(t) });
  expect(v.buttons()).toHaveLength(3);
});

it('pastilles et liseré sur leurs lignes', async () => {
  const v = mount();
  await v.render({ text: 'a\nb\nc', changed: new Set([1]), tags: [{ line: 2, text: 'inv', title: 'invariant', cls: 'vc-tag' }] });
  expect(v.page.querySelector('.cm-line.vc-changed')?.textContent).toBe('b');
  expect(v.page.querySelector('.vc-tag')?.textContent).toBe('inv');
});

const SCRIPT = '<script>alert(1)</script>';
const IMG = '<img src=x onerror=alert(1)>';

// [cas, texte de la note, balise qui ne doit produire aucun élément, texte de la balise]
const written: [string, string, 'script' | 'img', string][] = [
  ['<script> dans un paragraphe', `# Titre\n\nUn paragraphe ${SCRIPT} fin.\n`, 'script', SCRIPT],
  ['<img onerror> dans un titre', `## Titre ${IMG}\n`, 'img', IMG],
  ['<img onerror> dans un élément de liste', `- un élément ${IMG}\n- un autre\n`, 'img', IMG],
  ['<script> dans du code en ligne', `Du code \`${SCRIPT}\` en ligne.\n`, 'script', SCRIPT],
  ['<img onerror> dans un bloc de code', `\`\`\`html\n${IMG}\n\`\`\`\n`, 'img', IMG],
  // Markdown reconnaît un bloc HTML : il n'est pas rendu pour autant.
  ['un bloc HTML seul sur sa ligne', `Avant.\n\n<div>${IMG}</div>\n\nAprès.\n`, 'img', IMG],
  ['<img onerror> dans le texte d’un lien', `Voir [${IMG}](https://exemple.fr).\n`, 'img', IMG],
];

describe('la note éditable : une balise écrite dans le fichier reste du texte', () => {
  it.each(written)('%s', async (_cas, text, tag, shownText) => {
    const v = mount();
    await v.render({ text });
    // aucun élément produit
    expect(v.page.querySelector(tag)).toBeNull();
    // témoin : la balise est affichée, en texte
    expect(v.page.textContent).toContain(shownText);
  });
});
