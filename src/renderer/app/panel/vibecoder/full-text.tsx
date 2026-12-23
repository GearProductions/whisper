/** full-text — un texte coupé par « … » se lit en entier dans une bulle, au survol
 *  ou quand le clavier est dessus. Une seule bulle pour toute la fenêtre : elle
 *  reconnaît elle-même un texte coupé (text-overflow, line-clamp), sans rien
 *  demander aux composants. Rien si l'infobulle du système (title) le dit déjà.
 *  Ne connaît pas : ce que dit le texte, le pont, l'intérieur d'un panneau
 *  (un cadre). Utilisé par : panel-app. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { placeBubble, type Box } from 'core/guide';
import './full-text.css';

const WAIT_MS = 300;

// Coupé à l'écran : « … » en fin de ligne, ou au bout du nombre de lignes permis.
function isCut(el: Element): boolean {
  if (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) return false;
  const s = getComputedStyle(el);
  return (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' && el.scrollWidth > el.clientWidth)
    || (Number(s.getPropertyValue('-webkit-line-clamp')) > 0 && el.scrollHeight > el.clientHeight);
}
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const textOf = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').trim();
const saidByTitle = (el: Element) => flat(el.closest('[title]')?.getAttribute('title') ?? '').includes(flat(textOf(el)));

// Le texte coupé sous la souris (lui, ou ce qui le contient), ou dans ce que le clavier a choisi.
const under = (target: Element) => { for (let el: Element | null = target; el; el = el.parentElement) if (isCut(el)) return el; return null; };
const within = (target: Element) => (target.matches(':focus-visible') ? [target, ...target.querySelectorAll('*')].find(isCut) ?? null : null);

export function FullText() {
  const [tip, setTip] = useState<{ text: string; mono: boolean; at: Box } | null>(null);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let on: Element | null = null;
    const hide = () => { clearTimeout(timer); on = null; setTip(null); };
    const look = (find: (target: Element) => Element | null) => (e: Event) => {
      const el = e.target instanceof Element ? find(e.target) : null;
      if (el === on) return;
      hide();
      if (!el || saidByTitle(el)) return;
      on = el;
      timer = setTimeout(() => {
        const r = el.getBoundingClientRect();
        if (el.isConnected && r.width) setTip({ text: textOf(el), mono: /mono/i.test(getComputedStyle(el).fontFamily), at: { x: r.x, y: r.y, w: r.width, h: r.height } });
      }, WAIT_MS);
    };
    const over = look(under), focus = look(within);
    const gone = ['pointerdown', 'keydown', 'scroll', 'wheel'] as const;
    document.addEventListener('pointerover', over);
    document.addEventListener('focusin', focus);
    document.documentElement.addEventListener('pointerleave', hide);
    for (const name of gone) document.addEventListener(name, hide, true);
    return () => {
      hide();
      document.removeEventListener('pointerover', over);
      document.removeEventListener('focusin', focus);
      document.documentElement.removeEventListener('pointerleave', hide);
      for (const name of gone) document.removeEventListener(name, hide, true);
    };
  }, []);

  useLayoutEffect(() => {
    const b = bubble.current;
    setSpot(tip && b ? placeBubble(tip.at, { w: b.offsetWidth, h: b.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }) : null);
  }, [tip]);

  if (!tip) return null;
  return (
    <div className="vc-full" ref={bubble} role="tooltip" data-mono={tip.mono || undefined}
      style={spot ? { left: spot.x, top: spot.y } : { visibility: 'hidden' }}>{tip.text}</div>
  );
}
