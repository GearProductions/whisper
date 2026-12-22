/** failure — pourquoi un tour a échoué, en clair (failureText), avec l'heure à
 *  laquelle la limite d'usage se libère (limitOf : le message rate_limit_event
 *  du SDK) ; et le cas d'une conversation que Claude Code a effacée (isLost).
 *  Pur. Ne connaît pas : le SDK, l'écran. Utilisé par : core/agents (runtime). */
import type { SdkMessage } from './types';

export type Limit = { until: number | null };

// La limite atteinte, d'après un rate_limit_event ; null : on peut continuer (sous la limite, ou en dépassement permis).
export function limitOf(info: SdkMessage | undefined): Limit | null {
  if (info?.status !== 'rejected' || info.overageStatus === 'allowed' || info.overageStatus === 'allowed_warning') return null;
  return { until: Number.isFinite(info.resetsAt) ? info.resetsAt * 1000 : null };
}

// « à 14:30 », ou « lundi à 09:00 » un autre jour.
function at(ms: number, now: number) {
  const d = new Date(ms);
  const hour = d.toLocaleTimeString('fr-FR', { timeStyle: 'short' });
  return d.toDateString() === new Date(now).toDateString() ? `à ${hour}` : `${d.toLocaleDateString('fr-FR', { weekday: 'long' })} à ${hour}`;
}

const TEXTS: Record<string, string> = {
  interrupted: 'Interrompu.',
  error_max_turns: 'L\'agent s\'est arrêté : trop d\'étapes.',
  error_during_execution: 'L\'agent a rencontré une erreur pendant l\'exécution.',
};

// `detail` : ce qu'en dit Claude Code, à la suite.
export function failureText(failure: string, detail: string, limit: Limit | null, now: number): string {
  if (failure === 'interrupted') return TEXTS.interrupted;
  if (limit) return `Limite d'usage atteinte${limit.until ? ` : elle se libère ${at(limit.until, now)}` : ''}.`;
  const text = TEXTS[failure] ?? `L'agent n'a pas pu répondre : ${failure || 'erreur inconnue'}.`;
  return detail ? `${text}\n${detail}` : text;
}

export const isLost = (detail: string) => /No conversation found/i.test(detail);
