/** code-view — un texte affiché dans un éditeur CodeMirror en lecture seule :
 *  monospace, numéroté, coloré d'après l'extension de son nom (languageFor,
 *  codeHighlight), jamais en HTML. Un texte changé par les props remplace le
 *  document. La hauteur est bornée sur .cm-editor (vibecoder.css), c'est
 *  .cm-scroller qui défile.
 *  Ne connaît pas : le pont, le relevé. Utilisé par : artifacts-view. */
import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { codeHighlight, editorBase, languageFor, syncDoc } from 'technicals/codemirror';

export function CodeView({ code, path }: { code: string; path: string }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const latest = useRef({ text: code });   // lu par l'éditeur sans le recréer
  latest.current = { text: code };
  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: latest.current.text,
        extensions: [lineNumbers(), editorBase(latest), languageFor(path), codeHighlight, EditorView.darkTheme.of(true), EditorState.readOnly.of(true)],
      }),
    });
    v.scrollDOM.classList.add('scroll');
    view.current = v;
    return () => { v.destroy(); view.current = null; };
  }, [path]);
  useEffect(() => syncDoc(view.current, code), [code]);
  return <div ref={host} className="vc-src" aria-label={path} />;
}
