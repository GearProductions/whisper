/** banners — autour du fil : le message de l'appli (téléchargement, installation,
 *  micro Discord coupé…), le bandeau d'une ancienne conversation, en lecture
 *  seule, à reprendre ; et, au-dessus du champ, une grosse conversation
 *  refroidie (coldFor) : ce que coûte sa reprise, et quoi faire à la place.
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : panel-app. */
import { useEffect, useState } from 'react';
import { coldFor, isBusy } from 'core/conversation';
import type { Strings } from 'core/vibecoder';
import { kTokens } from 'helpers';
import type { Notice, Thread } from 'technicals/bridge';

export function NoticeBar({ notice, onClose }: { notice: Notice | null; onClose(): void }) {
  return (
    <div id="notice" hidden={!notice} data-kind={notice?.kind}>
      <span id="notice-text">{notice?.text}</span>
      <button id="notice-close" type="button" title="Fermer" aria-label="Fermer" onClick={onClose}>×</button>
    </div>
  );
}

type ArchivedProps = { data: Thread | null; onCurrent(): void; onResume(): void };

export function ArchivedBar({ data, onCurrent, onResume }: ArchivedProps) {
  const busy = !!data && isBusy(data.status);
  return (
    <div id="archived" hidden={!data || data.live}>
      <span>Ancienne conversation : en lecture seule.</span>
      <button id="current" type="button" onClick={onCurrent}>← Conversation en cours</button>
      <button id="resume" type="button" disabled={busy} onClick={onResume}
        title={data ? (busy ? `${data.name} travaille : attendez qu'il ait fini.`
          : `${data.name} reprend cette conversation ; celle en cours reste dans l'historique.`) : undefined}>
        Reprendre cette conversation
      </button>
    </div>
  );
}

const MINUTE = 60_000;

export function ColdBar({ data, t, note, onCompact, onFresh }: { data: Thread; t: Strings; note: boolean; onCompact(): void; onFresh(): void }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, [data]);
  const cold = coldFor(data, now);
  if (cold === null) return null;
  return (
    <div className="cold">
      <span>{t.cold(Math.floor(cold / (60 * MINUTE)), kTokens(data.context!.used!))}</span>
      <button type="button" className="vc-mini" title={t.coldCompactTitle} onClick={onCompact}>{t.coldCompact}</button>
      <button type="button" className="vc-mini" title={t.coldFreshTitle} onClick={onFresh}>{note ? t.coldFromNote : t.coldFresh}</button>
    </div>
  );
}
