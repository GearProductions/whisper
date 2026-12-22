/** panel-frame — un panneau du projet : sa page dans un bac à sable (scripts
 *  seuls, origine opaque), et ce qu'elle échange avec la fenêtre par
 *  postMessage. Reçu, d'elle seule (event.source) et lu par parsePanelMessage :
 *  lire une source, garder son état, proposer un texte, montrer un bloc, dire
 *  une erreur. Envoyé : les réponses (par `id`) et le thème, à son départ puis à
 *  chaque changement. Son erreur, en une ligne au-dessus.
 *  Ne connaît pas : le pont (rappels passés), ce que le panneau affiche.
 *  Utilisé par : vibe-coder. */
import { useEffect, useRef } from 'react';
import { parsePanelMessage } from 'core/panels';
import type { Strings } from 'core/vibecoder';
import type { PanelText, SendResult, VibePanel } from 'technicals/bridge';
import { themeName, themeVars } from 'technicals/dom';
import { Notice } from './notice';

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
  const latest = useRef(p);
  latest.current = p;
  // '*' : l'origine d'un bac à sable est opaque, aucune autre cible ne la joindrait.
  const say = (m: object) => frame.current?.contentWindow?.postMessage({ vibe: 1, ...m }, '*');
  const sayTheme = () => say({ type: 'theme', theme: themeName(), vars: themeVars('--vc-') });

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
        case 'read': return answer(m.id, onRead(m.source));
        case 'save': return answer(m.id, onSave(m.text));
        case 'propose': return onPropose(m.text);
        case 'open': return onOpen(m.name);
        case 'error': return onError(m.message);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  useEffect(sayTheme, [themeName()]);

  return (
    <>
      {p.panel.error ? <Notice title={p.t.panelError} text={p.panel.error} /> : null}
      <iframe ref={frame} className="vc-panel" sandbox="allow-scripts" src={p.panel.url} title={p.panel.title} />
    </>
  );
}
