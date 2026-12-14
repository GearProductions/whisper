// @vitest-environment happy-dom
// NoteEditor (note-editor.tsx) : Ctrl+S → onSave, sauf grisé ; le texte changé par les props
// remplace le document sans revenir à onChange ; le bouton de citation (icône comment, quoteLabel en
// title et aria-label) cite son bloc, et suit les blocs tapés.
// Le défilement porté par .cm-scroller (la barre de l'appli sur lui), pas par le cadre.
// Une balise écrite dans la note (paragraphe, titre, liste, code, bloc HTML, lien, note grisée) ou dans
// son Brut reste du texte (I-40 : la règle de structure interdit toute insertion de HTML ; la pastille,
// la frappe dans la note et dans un test d'invariant modifiable restent protégées).
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { CodeView } from '../../code-view';
import { NoteEditor } from '../../note-editor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Props = Parameters<typeof NoteEditor>[0];
const base: Props = { text: '', locked: null, tags: [], onChange: () => {}, onSave: () => {}, onOpenLink: () => {} };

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

it('Ctrl+S enregistre, sauf grisé', async () => {
  const saved: number[] = [];
  const v = mount();
  await v.render({ text: 'a', onSave: () => saved.push(1) });
  await v.ctrlS();
  expect(saved).toHaveLength(1);
  await v.render({ text: 'a', locked: 'une course', onSave: () => saved.push(1) });
  await v.ctrlS();
  expect(saved).toHaveLength(1);
  expect(v.view().state.readOnly).toBe(true);
  expect(v.page.querySelector('.vc-note-editor')!.getAttribute('title')).toBe('une course');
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
  await v.render({ text: '# Un **titre**\n\nUn paragraphe.', onQuote: (t) => quoted.push(t), quoteLabel: 'Citer' });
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

it('sans onQuote, pas de bouton de citation ; pastilles et liseré sur leurs lignes', async () => {
  const v = mount();
  await v.render({ text: 'a\nb\nc', changed: new Set([1]), tags: [{ line: 2, text: 'inv', title: 'invariant', cls: 'vc-tag' }] });
  expect(v.buttons()).toHaveLength(0);
  expect(v.page.querySelector('.cm-line.vc-changed')?.textContent).toBe('b');
  expect(v.page.querySelector('.vc-tag')?.textContent).toBe('inv');
});

// Les lignes l0…l(n-1), une par ligne.
const lines = (n: number) => Array.from({ length: n }, (_, i) => `l${i}`).join('\n');

describe('focus : la ligne défilée et mise en évidence', () => {
  const marked = (page: HTMLElement) => [...page.querySelectorAll('.cm-line.vc-focus')].map((l) => l.textContent);

  it('focus 12 : la ligne 12 marquée et dans la vue ; sans focus : en haut, rien de marqué', async () => {
    const v = mount();
    await v.render({ text: lines(500) });
    expect(marked(v.page)).toEqual([]);
    expect(v.view().viewport.from).toBe(0);
    await v.render({ text: lines(500), focus: 12 });
    expect(marked(v.page)).toEqual(['l12']);
    const at = v.view().state.doc.line(13).from;
    expect(v.view().viewport.from <= at && at <= v.view().viewport.to).toBe(true);
  });

  it('une ligne lointaine est défilée dans la vue', async () => {
    const v = mount();
    await v.render({ text: lines(500), focus: 400 });
    const at = v.view().state.doc.line(401).from;
    expect(v.view().viewport.from <= at && at <= v.view().viewport.to).toBe(true);
    expect(marked(v.page)).toEqual(['l400']);
  });

  it('focus au-delà de la dernière ligne : rien de marqué, rien ne casse', async () => {
    const v = mount();
    await v.render({ text: lines(5), focus: 99 });
    expect(marked(v.page)).toEqual([]);
    await v.render({ text: lines(5), focus: -1 });
    expect(marked(v.page)).toEqual([]);
  });

  it('focus changé pendant que la note est montée : la marque suit, puis disparaît', async () => {
    const v = mount();
    await v.render({ text: lines(500), focus: 3 });
    expect(marked(v.page)).toEqual(['l3']);
    await v.render({ text: lines(500), focus: 450 });
    expect(marked(v.page)).toEqual(['l450']);
    await v.render({ text: lines(500) });
    expect(marked(v.page)).toEqual([]);
  });

  it('ne retire pas le liseré des changements', async () => {
    const v = mount();
    await v.render({ text: lines(5), changed: new Set([1]), focus: 2 });
    expect(v.page.querySelector('.cm-line.vc-changed')?.textContent).toBe('l1');
    expect(marked(v.page)).toEqual(['l2']);
  });
});

it('le défilement est celui de l\'éditeur (.cm-scroller), pas de son cadre', async () => {
  const v = mount();
  await v.render({ text: 'a' });
  expect(v.view().scrollDOM.classList.contains('scroll')).toBe(true);
  expect(v.page.querySelector('.vc-note-editor')!.classList.contains('scroll')).toBe(false);
});

// La page où l'élément est monté, une fois affiché.
async function shown(el: ReturnType<typeof createElement>) {
  const container = document.createElement('div');
  document.body.append(container);
  await act(async () => { createRoot(container).render(el); });
  return container;
}

const SCRIPT = '<script>alert(1)</script>';
const IMG = '<img src=x onerror=alert(1)>';

// [cas, texte de la note, balise qui ne doit produire aucun élément, texte de la balise, grisée]
const written: [string, string, 'script' | 'img', string, string | null][] = [
  ['<script> dans un paragraphe', `# Titre\n\nUn paragraphe ${SCRIPT} fin.\n`, 'script', SCRIPT, null],
  ['<img onerror> dans un titre', `## Titre ${IMG}\n`, 'img', IMG, null],
  ['<img onerror> dans un élément de liste', `- un élément ${IMG}\n- un autre\n`, 'img', IMG, null],
  ['<script> dans du code en ligne', `Du code \`${SCRIPT}\` en ligne.\n`, 'script', SCRIPT, null],
  ['<img onerror> dans un bloc de code', `\`\`\`html\n${IMG}\n\`\`\`\n`, 'img', IMG, null],
  // Markdown reconnaît un bloc HTML : il n'est pas rendu pour autant.
  ['un bloc HTML seul sur sa ligne', `Avant.\n\n<div>${IMG}</div>\n\nAprès.\n`, 'img', IMG, null],
  ['<img onerror> dans le texte d’un lien', `Voir [${IMG}](https://exemple.fr).\n`, 'img', IMG, null],
  ['grisée (un tour en cours) : <script> reste du texte', `Un paragraphe ${SCRIPT}.\n`, 'script', SCRIPT, 'Un tour de la conversation est en cours'],
];

describe('la note éditable : une balise écrite dans le fichier reste du texte', () => {
  it.each(written)('%s', async (_cas, text, tag, shownText, locked) => {
    const v = mount();
    await v.render({ text, locked });
    // aucun élément produit
    expect(v.page.querySelector(tag)).toBeNull();
    // témoin : la balise est affichée, en texte
    expect(v.page.textContent).toContain(shownText);
  });
});

describe('le Markdown de la note (Brut) : une balise reste du texte', () => {
  it('Brut : <script> écrit dans la note', async () => {
    const page = await shown(createElement(CodeView, {
      code: `# Titre\n\n${SCRIPT}\n`, path: 'docs/tickets/feat/x.md', edit: { locked: null, onChange: () => {}, onSave: () => {} },
    }));

    // aucun élément script produit
    expect(page.querySelector('script')).toBeNull();
    // témoin : la balise est affichée, en texte
    expect(page.textContent).toContain(SCRIPT);
  });
});
