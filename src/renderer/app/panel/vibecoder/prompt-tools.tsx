/** prompt-tools — au bas à droite d'un champ : le micro et Envoyer. Le micro
 *  dicte tant qu'il est tenu (down, puis up une seule fois) ; il donne le
 *  clavier à son champ (`field`), où arrive la dictée, et montre sa phase s'il
 *  est celui qu'on tient. Il vient du contexte Mic ; sans lui, Envoyer seul.
 *  Sans onSend, le micro seul. `ids` : les id #mic et #send.
 *  Ne connaît pas : le pont, le micro lui-même (rappels). Utilisé par : prompt-field. */
import { createContext, useContext, useEffect, useRef, useState, type RefObject } from 'react';
import type { Phase } from 'core/dictation';
import type { Strings } from 'core/vibecoder';
import { ui } from 'shared/guide';
import { Icon } from './icons';
import './prompt-tools.css';

export type MicApi = { phase: Phase; down(): void; up(): void };
export const Mic = createContext<MicApi | null>(null);

type Props = {
  t: Strings; field?: RefObject<HTMLTextAreaElement | null>; ids?: boolean;
  onSend?(): void; sendDisabled?: boolean; sendTitle?: string;
};

export function PromptTools({ t, field, ids, onSend, sendDisabled, sendTitle = t.sendField }: Props) {
  const mic = useContext(Mic);
  const held = useRef(false);
  const [mine, setMine] = useState(false); // ce micro est celui qu'on tient, jusqu'au retour à idle
  const down = () => { field?.current?.focus(); held.current = true; setMine(true); mic?.down(); };
  const micPhase = mic?.phase ?? 'idle';
  // Relâché sans que la dictée ait démarré : il n'est plus celui qu'on tient.
  const up = () => { if (held.current) { held.current = false; if (micPhase === 'idle') setMine(false); mic?.up(); } };
  useEffect(() => { if (micPhase === 'idle') setMine(false); }, [micPhase]);
  const phase = mine ? micPhase : 'idle';
  const micTitle = phase === 'recording' ? t.micRecording : phase === 'transcribing' ? t.micTranscribing : t.micHold;
  return (
    <span className="vc-prompt-tools">
      {mic ? (
        <button id={ids ? 'mic' : undefined} {...(ids ? ui('conversation.mic') : {})} type="button" className="vc-mic" aria-label={t.micHold} title={micTitle} data-phase={phase}
          onMouseDown={(e) => e.preventDefault()} onPointerDown={down} onPointerUp={up} onPointerLeave={up} onPointerCancel={up}>
          <Icon name="mic" />
        </button>
      ) : null}
      {onSend ? (
        <button id={ids ? 'send' : undefined} {...(ids ? ui('conversation.send') : {})} type="button" className="vc-send" title={sendTitle} aria-label={t.sendField}
          disabled={sendDisabled} onClick={onSend}><Icon name="send" /></button>
      ) : null}
    </span>
  );
}
