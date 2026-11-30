/** journal-view — le journal du moteur, sous la ligne d'état du créateur (note 0.16.0-express-visible) : replié, un
 *  clic le déplie (un <details>, rien de retenu) ; déplié, les étapes faites, une ligne chacune (« Forme : 6 modules »),
 *  puis les décisions prises seul, rangées par source (l'alignement, la preuve, la revue, la CI), chacune avec sa bulle
 *  💬 : un clic appelle onCite avec son texte, rien d'autre (la page le cite dans le champ ; l'utilisateur envoie, I-2).
 *  Aucune décision : une phrase, aucune bulle. Aucun bouton d'action.
 *  Ne connaît pas : le pont (rappels passés), les comptes rendus (journal de core/vibecoder les lit).
 *  Utilisé par : breadcrumb. */
import type { ReactElement } from 'react';
import type { Journal, Strings } from 'core/vibecoder';

type Props = { journal: Journal; t: Strings; onCite(quote: string): void };

export function JournalView(_props: Props): ReactElement {
  throw new Error('not implemented');
}
