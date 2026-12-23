/** full-text — un texte coupé par « … » se lit en entier dans une bulle, au survol
 *  ou quand le clavier est dessus. Une seule bulle pour toute la fenêtre : elle
 *  reconnaît elle-même un texte coupé (text-overflow, line-clamp), sans rien
 *  demander aux composants. Au survol, rien si l'infobulle du système (title) le
 *  dit déjà : elle ne s'ouvre pas au clavier.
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
    let on: Element | null = null, byKey = false, open = false;
    let last: EventTarget | null = null;   // sous la souris : un clic ou une touche ferme la bulle, le même texte ne la rouvre pas
    const hide = () => { clearTimeout(timer); on = null; open = false; setTip(null); };
    const show = () => {
      const r = on?.getBoundingClientRect();
      if (!on?.isConnected || !r?.width) return;
      open = true;
      setTip({ text: textOf(on), mono: /mono/i.test(getComputedStyle(on).fontFamily), at: { x: r.x, y: r.y, w: r.width, h: r.height } });
    };
    const look = (el: Element | null, key: boolean) => {
      if (el === on) return;
      hide();
      if (!el || (!key && saidByTitle(el))) return;
      on = el; byKey = key;
      timer = setTimeout(show, WAIT_MS);
    };
    // pointermove, pas pointerover : une liste qui défile sous une souris immobile n'ouvre rien.
    const move = (e: Event) => { if (e.target !== last) { last = e.target; look(last instanceof Element ? under(last) : null, false); } };
    const focus = (e: Event) => look(e.target instanceof Element ? within(e.target) : null, true);
    const leave = () => { last = null; hide(); };
    // Le texte montré bouge : la bulle du clavier le suit (Tab fait défiler), celle de la souris se ferme.
    const scroll = (e: Event) => {
      if (!on || !(e.target as Node).contains(on)) return;
      if (!byKey) leave(); else if (open) show();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('focusin', focus);
    document.documentElement.addEventListener('pointerleave', leave);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', hide, true);
    document.addEventListener('scroll', scroll, true);
    return () => {
      hide();
      document.removeEventListener('pointermove', move);
      document.removeEventListener('focusin', focus);
      document.documentElement.removeEventListener('pointerleave', leave);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', hide, true);
      document.removeEventListener('scroll', scroll, true);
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
