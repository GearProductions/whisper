/** journal-view — le journal du moteur, sous la ligne d'état du créateur (note 0.16.0-express-visible) : replié, un
 *  clic le déplie (un <details>, rien de retenu) ; déplié, les étapes faites, une ligne chacune (« Forme : 6 modules »),
 *  puis les décisions prises seul, rangées par source (l'alignement, la preuve, la revue, la CI), chacune avec sa bulle
 *  💬 : un clic appelle onCite avec son texte, rien d'autre (la page le cite dans le champ ; l'utilisateur envoie, I-2).
 *  Aucune décision : une phrase, aucune bulle. Aucun bouton d'action.
 *  Ne connaît pas : le pont (rappels passés), les comptes rendus (journal de core/vibecoder les lit).
 *  Utilisé par : breadcrumb. */
import type { ReactElement } from 'react';
import type { Journal, Strings } from 'core/vibecoder';
import { IconButton } from './icons';

type Props = { journal: Journal; t: Strings; onCite(quote: string): void };

const SOURCES = ['align', 'proof', 'review', 'ci'] as const;

// Classes (stylées par breadcrumb.css) : journal, journal-steps, journal-decisions, journal-source, journal-none.
export function JournalView({ journal, t, onCite }: Props): ReactElement {
  const w = t.journal;
  const groups = SOURCES.map((s) => ({ s, items: journal.decisions.filter((d) => d.source === s) })).filter((g) => g.items.length);
  return (
    <details className="journal">
      <summary>{w.title}</summary>
      {journal.steps.length ? (
        <ul className="journal-steps">
          {journal.steps.map((st) => <li key={st.id}>{w.step(st.name, st.result)}</li>)}
        </ul>
      ) : null}
      {groups.length ? (
        <div className="journal-decisions">
          <h3>{w.decisions}</h3>
          {groups.map((g) => (
            <section key={g.s} className="journal-source" data-source={g.s}>
              <h4>{w.sources[g.s]}</h4>
              <ul>
                {g.items.map((d, i) => (
                  <li key={i}><span>{d.text}</span><IconButton icon="comment" label={w.cite} onClick={() => onCite(d.text)} /></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : <p className="journal-none">{w.none}</p>}
    </details>
  );
}
