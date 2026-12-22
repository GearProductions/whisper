/** use-layout — la disposition affichée d'un agent et ce qui la change : celle
 *  du relevé, ou la sienne tant que le relevé ne l'a pas rejointe (un geste se
 *  voit aussitôt) ; enregistrée par onSave. L'onglet actif de chaque groupe :
 *  les derniers blocs choisis (`recent`), gardés par agent ; un panneau qui
 *  apparaît d'un relevé à l'autre devient l'actif du sien, rien n'est enregistré.
 *  Ne connaît pas : le pont, le DOM. Utilisé par : vibe-coder. */
import { useEffect, useRef, useState } from 'react';
import type { VibeView } from 'technicals/bridge';
import { blocksOf, closed, DEFAULT_LAYOUT, hide, move, placed, resize, show, type BlockId, type Layout, type Side } from 'shared/layout';
import { useKept } from './kept-scope';

export function useLayout(view: Pick<VibeView, 'layout' | 'panels'>, onSave: (layout: Layout | null) => void) {
  const panels = view.panels.map((p) => p.name);
  const from = JSON.stringify(view.layout);
  const [mine, setMine] = useState<{ layout: Layout; from: string } | null>(null);
  const [recent, setRecent] = useKept<BlockId[]>('active', []);
  const now = useRef(view.layout);   // la dernière, même entre deux rendus (glisser, puis lâcher)
  now.current = mine?.from === from ? mine.layout : view.layout;

  const local = (layout: Layout) => { now.current = layout; setMine({ layout, from }); };
  const save = (layout: Layout) => { if (layout !== now.current) { local(layout); onSave(layout); } };
  const pick = (b: BlockId) => setRecent((list) => [b, ...list.filter((x) => x !== b)]);
  // L'écran est recréé à chaque changement d'agent : au premier relevé, tous sont connus.
  const known = useRef(panels);
  useEffect(() => {
    panels.filter((p) => !known.current.includes(p)).forEach((p) => pick(`panel:${p}`));
    known.current = panels;
  }, [panels.join()]);
  const tree = placed(now.current, panels);
  return {
    tree, recent, closed: closed(now.current, panels), pick,
    // Montrer un bloc : son onglet, rouvert s'il est fermé.
    reveal: (b: BlockId) => { if (!blocksOf(tree).includes(b)) save(show(now.current, panels, b)); pick(b); },
    close: (b: BlockId) => save(hide(now.current, panels, b)),
    move: (b: BlockId, side: Side) => { save(move(now.current, panels, b, side)); pick(b); },
    reset: () => { local(DEFAULT_LAYOUT); onSave(null); },
    resize: (path: number[], sizes: number[]) => local(resize(now.current, panels, path, sizes)),   // pendant le geste
    resized: () => onSave(now.current),                                                              // au lâcher
  };
}
