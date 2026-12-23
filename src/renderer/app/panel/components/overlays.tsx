/** overlays — l'historique du dossier (à la place du fil), le détail du contexte
 *  (posé sur le fil, et Compacter), l'image en grand.
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : panel-app. */
import { useState, type CSSProperties } from 'react';
import type { Strings } from 'core/vibecoder';
import { kTokens, when } from 'helpers';
import type { ProbeResult, SendResult, Session } from 'technicals/bridge';

const Hint = ({ text }: { text: string }) => <div className="hint">{text}</div>;

type HistoryProps = { sessions: Session[] | null; t: Strings; onBack(): void; onOpen(sessionId: string): void };

export function HistoryList({ sessions, t, onBack, onOpen }: HistoryProps) {
  return (
    <div id="history" className="scroll">
      <button type="button" className="vc-mini" onClick={onBack}>{t.historyBack}</button>
      {!sessions ? <Hint text={t.past.loading} />
        : !sessions.length ? <Hint text={t.past.none} />
          : sessions.map((s) => (
            <button key={s.sessionId} type="button" className={`session${s.current ? ' current' : ''}`} onClick={() => onOpen(s.sessionId)}>
              <div className="session-title">{s.title || t.thread.untitled}</div>
              <div className="session-date">{`${when(s.lastModified, t.locale)}${s.current ? ` · ${t.past.current}` : ''}`}</div>
            </button>
          ))}
    </div>
  );
}

type ContextProps = {
  t: Strings;
  open: boolean;
  probe: ProbeResult | null;   // null : mesure en cours
  canCompact: boolean;          // agent inactif, conversation en cours
  onCompact(): Promise<SendResult | null>;
};

// Le détail : par catégorie (instructions, outils, mémoire, messages…), et de quoi le réduire.
export function ContextDetail({ t, open, probe, canCompact, onCompact }: ContextProps) {
  return (
    <aside id="context-panel" className="scroll" hidden={!open}>
      {!probe ? <Hint text={t.contextDetail.measuring} />
        : !probe.context ? <Hint text={probe.error || t.contextDetail.failed} />
          : <Detail t={t} probe={probe} canCompact={canCompact} onCompact={onCompact} />}
    </aside>
  );
}

function Detail({ t, probe, canCompact, onCompact }: Pick<ContextProps, 't' | 'canCompact' | 'onCompact'> & { probe: ProbeResult }) {
  const c = probe.context!, w = t.contextDetail;
  const [failed, setFailed] = useState('');
  const [pending, setPending] = useState(false);
  return (
    <>
      <div className="ctx-total">{w.total(kTokens(c.total), kTokens(c.max), Math.round(c.percentage))}</div>
      <div className="ctx-model">{c.model}</div>
      {c.categories.filter((x) => x.tokens > 0).map((x, i) => (
        <div key={i} className={`ctx-row ${x.kind}`} title={x.kind === 'deferred' ? w.deferred : ''}>
          <span className="ctx-name">{x.name}</span>
          <span className="ctx-bar" style={{ '--w': `${Math.max(1, Math.round((x.tokens / c.max) * 100))}%` } as CSSProperties} />
          <span className="ctx-tokens">{kTokens(x.tokens)}</span>
        </div>
      ))}
      {c.memoryFiles.length ? (
        <>
          <div className="ctx-section">{w.memory}</div>
          {c.memoryFiles.map((f, i) => <div key={i} className="ctx-file">{`${f.path} — ${kTokens(f.tokens)}`}</div>)}
        </>
      ) : null}
      <button type="button" className="ctx-compact" disabled={!canCompact || pending || !!failed}
        title={canCompact ? w.compactTitle : w.compactLater}
        onClick={async () => {
          setPending(true);
          const sent = await onCompact();
          setPending(false);
          if (!sent || !sent.ok) setFailed((sent && sent.error) || w.compactFailed);
        }}>
        {failed || w.compact}
      </button>
    </>
  );
}

export function Lightbox({ src, onClose }: { src: string | null; onClose(): void }) {
  return (
    <div id="lightbox" hidden={!src} onClick={onClose}><img alt="" src={src || undefined} /></div>
  );
}
