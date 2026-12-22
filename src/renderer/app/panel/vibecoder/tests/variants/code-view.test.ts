// @vitest-environment happy-dom
// CodeView : en lecture seule, le code changé par les props remplace le document ; .cm-scroller défile, pas .vc-src.
import { EditorView } from '@codemirror/view';
import { createElement } from 'react';
import { expect, it } from 'vitest';
import { mount } from '../../../tests/fixtures';
import { CodeView } from '../../code-view';

it('le code en lecture seule, numéroté ; changé par les props, il remplace le document', async () => {
  const { page, render, find } = await mount(createElement(CodeView, { code: 'un\ndeux', path: 'src/a.ts' }));
  const view = EditorView.findFromDOM(find('.cm-editor'))!;
  expect(view.state.readOnly).toBe(true);
  expect(page.querySelector('.cm-gutterElement:last-child')?.textContent).toBe('2');
  await render(createElement(CodeView, { code: 'trois', path: 'src/a.ts' }));
  expect(view.state.doc.toString()).toBe('trois');
});

it("le défilement est celui de l'éditeur : .cm-scroller porte la barre, .vc-src n'est qu'un cadre", async () => {
  const { find } = await mount(createElement(CodeView, { code: 'a', path: 'src/a.ts' }));
  expect([find('.cm-scroller'), find('.vc-src')].map((x) => x.classList.contains('scroll'))).toEqual([true, false]);
});
