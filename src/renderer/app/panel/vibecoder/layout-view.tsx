/** layout-view — la disposition à l'écran : pour chaque groupe, ses onglets (⋯
 *  sur l'actif et clic droit : fermer, déplacer ; + : rouvrir un bloc fermé,
 *  disposition d'origine) et le bloc actif ; entre deux voisins, une poignée
 *  (glisser, ou flèches).
 *  Les blocs sont tous frères, posés en absolu d'après frames (core/layout),
 *  dans un ordre fixe : en déplacer un ne le recrée pas, la page d'un panneau
 *  n'est pas rechargée. La conversation reste montée, cachée, quand son onglet
 *  n'est pas l'actif, comme un panneau déjà montré ; les autres ne le sont
 *  qu'actifs.
 *  Ne connaît pas : le contenu des blocs (children), l'enregistrement (rappels),
 *  le pont. Utilisé par : vibe-coder. */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { activeOf, frames, sizesAt, type Box, type Divider } from 'core/layout';
import type { Strings } from 'core/vibecoder';
import { ui } from 'shared/guide';
import { blocksOf, type BlockId, type LayoutNode, type Side } from 'shared/layout';
import { ContextMenu, type ContextMenuEntry } from './context-menu';
import './layout-view.css';

export type Tab = { label: string; more?: string; title?: string };   // more : à la suite de l'actif, en gris (le titre de la conversation)
type Props = {
  tree: LayoutNode; closed: BlockId[]; recent: BlockId[]; t: Strings;
  without?: BlockId;                       // le groupe de ce bloc n'est pas montré (la conversation masquée)
  tab(b: BlockId): Tab;
  tools(b: BlockId): ReactNode;            // au bout des onglets, d'après l'actif
  children(b: BlockId): ReactNode;
  onPick(b: BlockId): void; onShow(b: BlockId): void; onClose(b: BlockId): void; onMove(b: BlockId, side: Side): void; onReset(): void;
  onResize(path: number[], sizes: number[]): void; onResized(): void;
};

const SIDES: Side[] = ['left', 'right', 'top', 'bottom'];
const MIN = { row: 200, column: 120 };   // la plus petite taille d'un voisin, en px
const STEP = 24;                         // une flèche, en px
const pc = (n: number) => `${n * 100}%`;
const place = (b: Box): CSSProperties => ({ '--x': pc(b.x), '--y': pc(b.y), '--w': pc(b.w), '--h': pc(b.h) } as CSSProperties);

// De quel côté la bande cache des onglets.
function markMore(tabs: Element) {
  tabs.toggleAttribute('data-more-left', tabs.scrollLeft > 1);
  tabs.toggleAttribute('data-more-right', tabs.scrollLeft < tabs.scrollWidth - tabs.clientWidth - 1);
}

export function LayoutView(p: Props) {
  const { tree, t, recent } = p;
  const root = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; block: BlockId | null } | null>(null);   // block null : le menu +
  const [dragging, setDragging] = useState(false);
  const met = useRef(new Set<BlockId>(['conversation'])).current;   // ceux qui restent montés
  const all = frames(tree);
  const seen = p.without ? frames(tree, p.without) : all;
  const alone = blocksOf(tree).length < 2;
  // Une bande plus étroite que ses onglets défile jusqu'à l'actif, aussi quand une poignée la rétrécit ou qu'un titre s'allonge.
  const strips = seen.frames.map((f) => `${f.tabs} ${activeOf(f.tabs, recent)}`).join();
  useLayoutEffect(() => {
    const reach = () => {
      root.current?.querySelectorAll('.vc-tab-box[data-on]').forEach((el) => el.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
      root.current?.querySelectorAll('.vc-tabs').forEach(markMore);
    };
    reach();
    const sizes = new ResizeObserver(reach);
    root.current?.querySelectorAll('.vc-tabs, .vc-tab-box').forEach((el) => sizes.observe(el));
    return () => sizes.disconnect();
  }, [strips]);

  const under = (e: { currentTarget: Element }) => { const r = e.currentTarget.getBoundingClientRect(); return { x: r.left, y: r.bottom }; };
  const entries: ContextMenuEntry[] = !menu ? [] : menu.block === null
    ? [...p.closed.map((b) => ({ id: b, label: p.tab(b).label })), { id: 'reset', label: t.tabReset, apart: p.closed.length > 0 }]
    : [
      ...(menu.block === 'conversation' ? [] : [{ id: 'close', label: t.close }]),
      ...SIDES.map((s) => ({ id: s, label: t.tabMove[s], disabled: alone })),
    ];
  const onEntry = (id: string) => {
    const b = menu!.block;
    if (b === null) { if (id === 'reset') p.onReset(); else p.onShow(id as BlockId); }
    else if (id === 'close') p.onClose(b);
    else p.onMove(b, id as Side);
  };

  return (
    <div className="vc-body" ref={root} data-dragging={dragging || undefined}>
      {seen.frames.map((f) => {
        const active = activeOf(f.tabs, recent);
        return (
          <div key={f.tabs.join()} className="vc-strip vc-band" style={place(f)} data-side={f.tabs.includes('conversation') || undefined}>
            <div className="vc-tabs" role="tablist" onScroll={(e) => markMore(e.currentTarget)}
              onWheel={(e) => { if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY; }}>
              {f.tabs.map((b) => {
                const { label, more, title } = p.tab(b);
                const on = b === active;
                return (
                  <span key={b} className="vc-tab-box" data-on={on || undefined} data-more={on && more ? true : undefined}
                    onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, block: b }); }}>
                    <button type="button" role="tab" className="vc-tab" {...ui(b)} aria-selected={on} title={title} onClick={() => p.onPick(b)}>
                      {label}{on && more ? <span className="vc-conv-name">{more}</span> : null}
                    </button>
                    {on ? <button type="button" className="vc-tab-menu" {...ui('tab.menu')} title={t.tabMenu} aria-label={t.tabMenu}
                      onClick={(e) => setMenu({ ...under(e), block: b })}>⋯</button> : null}
                  </span>
                );
              })}
            </div>
            <button type="button" className="vc-icon" {...ui('tab.add')} title={t.tabAdd} aria-label={t.tabAdd}
              onClick={(e) => setMenu({ ...under(e), block: null })}>+</button>
            {p.tools(active)}
          </div>
        );
      })}
      {blocksOf(tree).sort().map((b) => {
        const at = seen.frames.find((f) => f.tabs.includes(b));
        const shown = !!at && activeOf(at.tabs, recent) === b;
        if (shown && b.startsWith('panel:')) met.add(b);
        if (!shown && !met.has(b)) return null;
        const frame = at ?? all.frames.find((f) => f.tabs.includes(b))!;
        return (
          <section key={b} className="vc-pane" role="tabpanel" aria-label={p.tab(b).label} style={place(frame)}
            data-block={b} data-hidden={!shown || undefined} data-side={frame.tabs.includes('conversation') || undefined}>
            {p.children(b)}
          </section>
        );
      })}
      {seen.dividers.map((d) => (
        <Resizer key={`${d.path.join('.')}:${d.at}`} d={d} t={t} root={root} onDrag={setDragging}
          onResize={(sizes) => p.onResize(d.path, sizes)} onResized={p.onResized} />
      ))}
      {menu ? <ContextMenu x={menu.x} y={menu.y} entries={entries} onPick={onEntry} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}

type ResizerProps = {
  d: Divider; t: Strings; root: { current: HTMLDivElement | null };
  onDrag(on: boolean): void; onResize(sizes: number[]): void; onResized(): void;
};

function Resizer({ d, t, root, onDrag, onResize, onResized }: ResizerProps) {
  const moved = useRef(false);
  const edge = d.edge / d.total;
  // Le groupe à l'écran, dans le sens de la poignée : son début et sa taille, en px.
  const span = () => {
    const r = root.current!.getBoundingClientRect();
    return d.row ? { from: r.left + r.width * d.box.x, size: r.width * d.box.w } : { from: r.top + r.height * d.box.y, size: r.height * d.box.h };
  };
  const to = (at: number, size: number) => { moved.current = true; onResize(sizesAt(d, at, MIN[d.row ? 'row' : 'column'] / size)); };
  const done = () => { if (moved.current) onResized(); moved.current = false; };
  const { box } = d;
  const style = place(d.row ? { ...box, x: box.x + box.w * edge, w: 0 } : { ...box, y: box.y + box.h * edge, h: 0 });
  return (
    <div className="vc-resize" data-row={d.row || undefined} style={style} role="separator" tabIndex={0}
      aria-orientation={d.row ? 'vertical' : 'horizontal'} aria-label={t.resizer} title={t.resizer} aria-valuenow={Math.round(edge * 100)}
      onPointerDown={(e) => {
        e.preventDefault();
        const { from, size } = span();
        const onMove = (m: PointerEvent) => to(((d.row ? m.clientX : m.clientY) - from) / size, size);
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          onDrag(false);
          done();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        onDrag(true);
      }}
      onKeyDown={(e) => {
        const way = e.key === (d.row ? 'ArrowLeft' : 'ArrowUp') ? -1 : e.key === (d.row ? 'ArrowRight' : 'ArrowDown') ? 1 : 0;
        if (!way) return;
        e.preventDefault();
        const { size } = span();
        to(edge + (way * STEP) / size, size);
      }}
      onKeyUp={done} onBlur={done}/>
  );
}
