/** panel-frame — un panneau du projet : sa page dans un bac à sable (scripts
 *  seuls, origine opaque), et ce qu'elle échange avec la fenêtre par
 *  postMessage. Reçu, d'elle seule (event.source) et lu par parsePanelMessage :
 *  lire une source, garder son état, proposer un texte, montrer un bloc, dire
 *  une erreur. Envoyé : les réponses (par `id`) et le thème, à son départ puis à
 *  chaque changement. Son erreur, en une ligne au-dessus.
 *  Un texte n'est proposé qu'après un geste dans le panneau. Un panneau qui ne
 *  répond plus (une boucle sans fin) est retiré, ce qui l'arrête ; *Réessayer*, ou
 *  sa page récrite, le relance.
 *  Ne connaît pas : le pont (rappels passés), ce que le panneau affiche.
 *  Utilisé par : vibe-coder. */
import { useEffect, useRef, useState } from 'react';
import { parsePanelMessage } from 'core/panels';
import type { Strings } from 'core/vibecoder';
import type { PanelText, SendResult, VibePanel } from 'technicals/bridge';
import { themeName, themeVars } from 'technicals/dom';
import { Notice } from './notice';

const PING_MS = 3000;
const SILENT_MAX = 4;   // appels sans réponse avant de l'arrêter

type Props = {
  panel: VibePanel; t: Strings;
  onRead(source: string): Promise<PanelText>;
  onSave(text: string): Promise<SendResult>;
  onPropose(text: string): void;
  onOpen(name: string): void;
  onError(message: string): void;
};

export function PanelFrame(p: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const silent = useRef(0);
  const [frozen, setFrozen] = useState(false);
  const latest = useRef(p);
  latest.current = p;
  // '*' : l'origine d'un bac à sable est opaque, aucune autre cible ne la joindrait.
  const say = (m: object) => frame.current?.contentWindow?.postMessage({ vibe: 1, ...m }, '*');
  const sayTheme = () => say({ type: 'theme', theme: themeName(), vars: themeVars('--vc-') });

  // Le geste : le clavier est au panneau, et la fenêtre vient de recevoir un clic ou une touche.
  const touched = () => document.activeElement === frame.current && !!navigator.userActivation?.isActive;

  useEffect(() => { setFrozen(false); }, [p.panel.url]);
  useEffect(() => {
    if (frozen) return;
    silent.current = 0;
    const timer = setInterval(() => {
      if (document.hidden) { silent.current = 0; return; }
      if (silent.current >= SILENT_MAX) {
        setFrozen(true);
        latest.current.onError('the panel stopped answering (an endless loop?): the app stopped it');
        return;
      }
      silent.current += 1;
      say({ type: 'ping' });
    }, PING_MS);
    return () => clearInterval(timer);
  }, [frozen, p.panel.url]);
  useEffect(() => {
    const answer = (id: number, res: Promise<PanelText | SendResult>) => {
      res.catch((err: unknown) => ({ ok: false, error: String(err) })).then((r) => say({ id, ...r }));
    };
    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = parsePanelMessage(e.data);
      if (!m) return;
      const { onRead, onSave, onPropose, onOpen, onError } = latest.current;
      switch (m.type) {
        case 'ready': return sayTheme();
        case 'pong': silent.current = 0; return;
        case 'read': return answer(m.id, onRead(m.source));
        case 'save': return answer(m.id, onSave(m.text));
        case 'propose': return touched() ? onPropose(m.text) : onError('propose() was ignored: only after a click or a key in the panel');
        case 'open': return onOpen(m.name);
        case 'error': return onError(m.message);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  useEffect(sayTheme, [themeName()]);

  if (frozen) {
    return (
      <Notice title={p.t.panelFrozen} text={p.t.panelFrozenHint}>
        <button type="button" className="vc-mini" onClick={() => setFrozen(false)}>{p.t.retry}</button>
      </Notice>
    );
  }
  return (
    <>
      {p.panel.error ? <Notice title={p.t.panelError} text={p.panel.error} /> : null}
      <iframe ref={frame} className="vc-panel" sandbox="allow-scripts" src={p.panel.url} title={p.panel.title} />
    </>
  );
}
