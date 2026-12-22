/** kept-scope — un état de composant gardé pour l'agent et le bloc affichés :
 *  vibe-coder pose un KeptScope (scoped) par bloc, useKept y lit et y écrit ;
 *  l'écran est recréé à chaque changement d'agent, un bloc à chaque changement
 *  d'onglet : la valeur revient. Hors d'un KeptScope : un état ordinaire.
 *  KeptScroll : une zone qui défile et retrouve son défilement.
 *  Ne connaît pas : le pont, les blocs.
 *  Utilisé par : vibe-coder, use-layout, note-view, artifacts-view, branches-view, components
 *  (questions-card). */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Scoped } from 'core/vibecoder';

export const KeptScope = createContext<Scoped | null>(null);

export function useKept<T>(key: string, initial: T) {
  const scope = useContext(KeptScope);
  const [value, set] = useState<T>(() => scope ? scope.get(key, initial) : initial);
  useEffect(() => { scope?.set(key, value); }, [scope, key, value]);
  return [value, set] as const;
}

export function KeptScroll({ children }: { children: ReactNode }) {
  const scope = useContext(KeptScope);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { box.current!.scrollTop = scope?.get('top', 0) ?? 0; }, [scope]);
  return <div className="vc-step scroll" ref={box} onScroll={(e) => scope?.set('top', e.currentTarget.scrollTop)}>{children}</div>;
}
