/** guide — l'agent montre l'interface du doigt : une étape à la fois, un anneau
 *  sur le contrôle (data-ui, shared/guide) et une bulle qui l'explique ; le reste
 *  s'assombrit, tout reste cliquable. À chaque étape, onReveal ouvre ce qui cache
 *  le contrôle ; s'il n'est pas à l'écran, la bulle seule, qui le dit. Suivant, ou
 *  un clic sur le contrôle : l'étape d'après ; ×, Échap ou la fin : onClose.
 *  Une étape sur un passage de la note (quote) : la note le marque (data-here).
 *  Ne connaît pas : le pont, ce que fait un contrôle. Utilisé par : panel-app. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GuideStep } from 'shared/guide';
import { placeBubble, type Box } from 'core/guide';
import type { Strings } from 'core/vibecoder';
import './guide.css';

const PAD = 5;            // l'anneau, autour du contrôle
const LOOK_MS = 120;      // la fenêtre bouge sous lui : on le suit
const FOLLOW_MS = 200;    // le clic a fait son effet

// Le contrôle à l'écran ; le dernier quand il y en a plusieurs (Écouter, sous chaque réponse).
const find = ({ target, quote }: GuideStep) => [...document.querySelectorAll<HTMLElement>(quote ? '.vc-note [data-here]' : `[data-ui="${CSS.escape(target)}"]`)]
  .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').at(-1) ?? null;

type Props = { steps: GuideStep[]; t: Strings; onReveal(step: GuideStep): void; onClose(): void };

export function Guide({ steps, t, onReveal, onClose }: Props) {
  const [at, setAt] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const step = steps[at];
  const last = at === steps.length - 1;
  const next = () => (last ? onClose() : setAt(at + 1));
  const latest = useRef({ next, onClose });
  latest.current = { next, onClose };

  useEffect(() => {
    onReveal(step);
    let known: HTMLElement | null = null;
    const look = () => {
      const el = find(step);
      if (el && el !== known) el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      known = el;
      const r = el?.getBoundingClientRect();
      setBox((b) => (!r ? null : b && b.x === r.x && b.y === r.y && b.w === r.width && b.h === r.height ? b : { x: r.x, y: r.y, w: r.width, h: r.height }));
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [step]);

  useLayoutEffect(() => {
    const b = bubble.current!;
    setSpot(placeBubble(box, { w: b.offsetWidth, h: b.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }));
  }, [box, step]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onClick = (e: MouseEvent) => { if (e.target instanceof Node && find(step)?.contains(e.target)) timer = setTimeout(() => latest.current.next(), FOLLOW_MS); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); latest.current.onClose(); } };
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    return () => { clearTimeout(timer); document.removeEventListener('click', onClick, true); document.removeEventListener('keydown', onKey, true); };
  }, [step]);

  return (
    <div className="vc-guide">
      <div className="vc-guide-ring" data-away={!box || undefined} aria-hidden="true"
        style={box ? { left: box.x - PAD, top: box.y - PAD, width: box.w + 2 * PAD, height: box.h + 2 * PAD } : undefined} />
      <div className="vc-guide-bubble" ref={bubble} role="dialog" aria-label={t.guide} aria-live="polite" style={spot ? { left: spot.x, top: spot.y } : { visibility: 'hidden' }}>
        <p>{step.text}</p>
        {box ? null : <p className="vc-guide-away">{step.quote ? t.guidePassageAway : t.guideAway}</p>}
        <div>
          <span>{steps.length > 1 ? `${at + 1} / ${steps.length}` : ''}</span>
          {last ? null : <button type="button" className="vc-mini" onClick={onClose}>{t.close}</button>}
          <button type="button" className="vc-run" data-tone="accent" onClick={next}>{last ? t.guideDone : t.guideNext}</button>
        </div>
      </div>
    </div>
  );
}
