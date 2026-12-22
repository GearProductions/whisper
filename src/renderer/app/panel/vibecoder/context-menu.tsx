/** context-menu — un menu posé au point (x, y), gardé dans la fenêtre. Une entrée { id, label,
 *  disabled?, apart? (un trait au-dessus) } choisie : onPick(id) puis onClose(). Se ferme aussi avec Échap
 *  (en capture : il n'atteint pas les autres Échap de l'écran), un clic ailleurs, ou la fenêtre qui perd le
 *  clavier (un clic dans la page d'un panneau) ; flèches, Début, Fin et Entrée y circulent.
 *  Ne connaît pas : le pont. Utilisé par : artifacts-view, layout-view. */
import { useEffect, useLayoutEffect, useRef } from 'react';
import './context-menu.css';

export type ContextMenuEntry = { id: string; label: string; disabled?: boolean; apart?: boolean };
type Props = { x: number; y: number; entries: ContextMenuEntry[]; onPick(id: string): void; onClose(): void };

export function ContextMenu({ x, y, entries, onPick, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const items = () => [...ref.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  // Gardé dans le panneau : recalé d'après sa taille mesurée ; le premier choix actif a le focus.
  useLayoutEffect(() => {
    const m = ref.current!;
    m.style.left = `${Math.max(0, Math.min(x, window.innerWidth - m.offsetWidth))}px`;
    m.style.top = `${Math.max(0, Math.min(y, window.innerHeight - m.offsetHeight))}px`;
    items()[0]?.focus();
  }, [x, y]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    window.addEventListener('blur', onClose);
    return () => { window.removeEventListener('blur', onClose); document.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown); };
  }, [onClose]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === 'ArrowDown' ? list[(i + 1) % list.length] : e.key === 'ArrowUp' ? list[(i - 1 + list.length) % list.length]
      : e.key === 'Home' ? list[0] : e.key === 'End' ? list.at(-1) : e.key === 'Enter' ? null : undefined;
    if (to === undefined) return;
    e.preventDefault();
    if (to) to.focus(); else list[i]?.click();
  };
  return (
    <div ref={ref} className="vc-ctxmenu" role="menu" style={{ left: x, top: y }} onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()}>
      {entries.map((en) => (
        <button key={en.id} type="button" role="menuitem" disabled={en.disabled} data-apart={en.apart || undefined} onClick={() => { onPick(en.id); onClose(); }}>{en.label}</button>
      ))}
    </div>
  );
}
