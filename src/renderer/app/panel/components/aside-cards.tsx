/** aside-cards — les questions à part (/btw) et leurs réponses, au bas du fil :
 *  hors de la conversation, chacune se ferme. En attente tant que l'agent n'a
 *  pas répondu.
 *  Ne connaît pas : le pont (rappels passés). Utilisé par : panel-app. */
import type { Strings } from 'core/vibecoder';
import { MarkdownView } from 'app/panel/vibecoder';

export type Aside = { id: number; question: string; answer?: string; error?: string };

export function AsideCards({ asides, t, onOpenLink, onClose }: { asides: Aside[]; t: Strings; onOpenLink(url: string): void; onClose(id: number): void }) {
  return asides.map((a) => (
    <section key={a.id} className="aside" aria-label={t.aside}>
      <div className="who">
        {t.aside}
        <button type="button" className="aside-close" title={t.close} aria-label={t.close} onClick={() => onClose(a.id)}>×</button>
      </div>
      <p className="aside-question">{a.question}</p>
      {a.answer ? <div className="body"><MarkdownView md={a.answer} t={t} onOpenLink={onOpenLink} /></div>
        : <p className={a.error ? 'aside-error' : 'aside-wait'}>{a.error ?? t.asideWait}</p>}
    </section>
  ));
}
