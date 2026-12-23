/** permission-card — une demande d'autorisation, au bas du fil : pourquoi,
 *  ce qui va s'exécuter en entier, et trois boutons. onAnswer dit si la réponse est
 *  partie (cf. core/conversation/permission-guard) ; partie, les boutons se grisent.
 *  Ne connaît pas : le pont. Utilisé par : thread. */
import { useState } from 'react';
import type { Strings } from 'core/vibecoder';
import type { Decision, Permission } from 'technicals/bridge';

const ACTIONS: [Decision, string][] = [['allow', 'allow'], ['always', 'allow'], ['deny', 'deny']];

export function PermissionCard({ permission: p, t, onAnswer }: { permission: Permission; t: Strings; onAnswer: (d: Decision) => boolean }) {
  const [answered, setAnswered] = useState(false);
  return (
    <article className="permission">
      <div className="permission-title">{p.title}</div>
      {p.reason ? <div className="permission-reason">{p.reason}</div> : null}
      <pre className="permission-text">{p.text}</pre>
      <div className="permission-always" hidden={!p.always.length}>
        {p.always.length ? t.permission.scope(p.always.join(', ')) : ''}
      </div>
      <div className="permission-actions">
        {ACTIONS.map(([act, cls]) => (
          <button key={act} type="button" data-act={act} className={cls} disabled={answered}
            hidden={act === 'always' && !p.always.length}
            onClick={() => { if (onAnswer(act)) setAnswered(true); }}>{t.permission[act]}</button>
        ))}
      </div>
    </article>
  );
}
