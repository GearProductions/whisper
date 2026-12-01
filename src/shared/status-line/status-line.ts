/** status-line — la ligne qui dit où en est le parcours d'un agent, et s'il attend l'utilisateur : une seule phrase,
 *  dans la langue du relevé (phrases). Déplacée de renderer/core/vibecoder/status-line (note 0.16.0-un-agent-t-attend)
 *  pour que le principal la calcule pour chaque agent, l'affiché comme les autres : mêmes règles, même ordre, une
 *  seule copie.
 *  statusLine(view: VibeView): StatusLine | null — la ligne d'avant, inchangée sauf : la CI en échec est « à vous »
 *  (yours true ; elle comptait comme « le système travaille »). Les verdicts des tests (« à revoir », « à juger ») sont
 *  comptés par caseKeys (shared/test-cases), comme progress de la page.
 *  waitingLine(view: VibeView): string | null — la phrase de la ligne quand l'agent attend l'utilisateur (yours), sauf
 *  « Demandez la note » et « Choisissez la PR à relire » : un agent au repos n'attend personne ; sinon null (le système
 *  travaille, ou un relevé en erreur).
 *  Ne connaît pas : le DOM, React, Electron, le pont, la conversation et les courses d'un agent (core/switcher les ajoute).
 *  Utilisé par : main/core/switcher (waitOf), renderer/core/vibecoder (re-exportée par son barrel : breadcrumb). */
import type { VibeView } from 'shared/bridge';

export type StatusLine = { text: string; yours: boolean; over?: true };

export function statusLine(view: VibeView): StatusLine | null {
  void view;
  throw new Error('not implemented');
}

export function waitingLine(view: VibeView): string | null {
  void view;
  throw new Error('not implemented');
}
