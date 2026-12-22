// @vitest-environment happy-dom
// Invariant de la note éditable (NoteEditor) : elle se met en forme sans HTML ;
// une balise tapée, ou portée par une pastille, reste du texte (I-40). Une
// balise écrite dans le fichier : tests/variants/note-editor.test.ts ; le code
// affiché : code-view.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Le vrai composant, monté par React (createRoot) dans une page happy-dom ;
// une frappe : le texte ajouté dans la ligne affichée, que l'éditeur relève
// comme le ferait le navigateur. Ce que la page affiche : le conteneur.
import { act, createElement, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { NoteEditor } from 'app/panel/vibecoder/note-editor';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const roots: Root[] = [];
afterEach(() => {
  act(() => { for (const r of roots.splice(0)) r.unmount(); });
  document.body.replaceChildren();
});

// La page où l'élément est monté, une fois affiché.
async function shown(el: ReactNode) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => { root.render(el); });
  return container;
}

type NoteProps = Parameters<typeof NoteEditor>[0];
// La note éditable, sans pastille ni liseré, aucun rappel observé.
const note = (text: string, over: Partial<NoteProps> = {}) => createElement(NoteEditor, {
  text, tags: [], onChange: () => {}, onSave: () => {}, onQuote: () => {}, quoteLabel: 'Citer', onOpenLink: () => {}, ...over,
});

// La note éditable telle que note-view la tient : chaque modification lui revient en texte ;
// `typed` relève les textes reçus par onChange.
function NoteHost({ initial, typed }: { initial: string; typed: string[] }) {
  const [text, setText] = useState(initial);
  return note(text, { onChange: (t) => { typed.push(t); setText(t); } });
}

// Une frappe à la fin de la dernière ligne affichée par l'éditeur (CodeMirror relève le changement du DOM),
// dans son texte, pas dans un widget (💬, pastille : contenteditable=false).
async function type(page: HTMLElement, text: string) {
  const line = [...page.querySelectorAll('.cm-line')].at(-1);
  const walker = line && document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  while (walker?.nextNode()) {
    if (!walker.currentNode.parentElement?.closest('[contenteditable="false"]')) last = walker.currentNode as Text;
  }
  if (!last) throw new Error('aucune ligne de l’éditeur où taper');
  await act(async () => {
    last!.data += text;
    await new Promise((r) => setTimeout(r, 100));
  });
}

const SCRIPT = '<script>alert(1)</script>';
const IMG = '<img src=x onerror=alert(1)>';

describe('la note éditable : une balise écrite dans le fichier reste du texte', () => {
  // Une pastille porte un texte venu de la note (une marque de « Ce que ça ne doit pas faire »).
  it('<img onerror> dans le texte d’une pastille', async () => {
    const page = await shown(note('## Ce que ça ne doit pas faire\n\n- rien\n', {
      tags: [{ line: 3, text: IMG, title: IMG, cls: 'vc-tag' }],
    }));

    // aucun élément img produit
    expect(page.querySelector('img')).toBeNull();
    // témoin : le texte de la pastille est affiché, en texte
    expect(page.textContent).toContain(IMG);
  });
});

describe('la note éditable : une balise tapée reste du texte', () => {
  it('<img onerror> tapé à la fin de la note', async () => {
    const typed: string[] = [];
    const page = await shown(createElement(NoteHost, { initial: '# Titre\n\nfin', typed }));

    await type(page, ` ${IMG}`);

    // témoin : l'éditeur a bien reçu la frappe
    expect(typed.at(-1)).toContain(IMG);
    // aucun élément img produit
    expect(page.querySelector('img')).toBeNull();
    // témoin : la balise tapée est affichée, en texte
    expect(page.textContent).toContain(IMG);
  });

  it('<script> tapé à la fin de la note', async () => {
    const typed: string[] = [];
    const page = await shown(createElement(NoteHost, { initial: '# Titre\n\nfin', typed }));

    await type(page, ` ${SCRIPT}`);

    // témoin : l'éditeur a bien reçu la frappe
    expect(typed.at(-1)).toContain(SCRIPT);
    // aucun élément script produit
    expect(page.querySelector('script')).toBeNull();
    // témoin : la balise tapée est affichée, en texte
    expect(page.textContent).toContain(SCRIPT);
  });
});
