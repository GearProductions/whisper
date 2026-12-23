/** failure — pourquoi un tour a échoué, en clair (failureText), avec l'heure à
 *  laquelle la limite d'usage se libère (limitOf : le message rate_limit_event
 *  du SDK) ; et le cas d'une conversation que Claude Code a effacée (isLost).
 *  Pur, à la langue près (say). Ne connaît pas : le SDK, l'écran. Utilisé par : core/agents (runtime). */
import { say } from 'helpers';
import type { SdkMessage } from './types';

export type Limit = { until: number | null };

// La limite atteinte, d'après un rate_limit_event ; null : on peut continuer (sous la limite, ou en dépassement permis).
export function limitOf(info: SdkMessage | undefined): Limit | null {
  if (info?.status !== 'rejected' || info.overageStatus === 'allowed' || info.overageStatus === 'allowed_warning') return null;
  return { until: Number.isFinite(info.resetsAt) ? info.resetsAt * 1000 : null };
}

// « à 14:30 », ou « lundi à 09:00 » un autre jour.
function at(ms: number, now: number) {
  const d = new Date(ms), { locale, word } = say({ fr: { locale: 'fr-FR', word: 'à' }, en: { locale: 'en-GB', word: 'at' } });
  const hour = `${word} ${d.toLocaleTimeString(locale, { timeStyle: 'short' })}`;
  return d.toDateString() === new Date(now).toDateString() ? hour : `${d.toLocaleDateString(locale, { weekday: 'long' })} ${hour}`;
}

const TEXTS = {
  fr: {
    interrupted: 'Interrompu.',
    error_max_turns: 'L\'agent s\'est arrêté : trop d\'étapes.',
    error_during_execution: 'L\'agent a rencontré une erreur pendant l\'exécution.',
  },
  en: {
    interrupted: 'Interrupted.',
    error_max_turns: 'The agent stopped: too many steps.',
    error_during_execution: 'The agent hit an error while running.',
  },
};

// `detail` : ce qu'en dit Claude Code, à la suite.
export function failureText(failure: string, detail: string, limit: Limit | null, now: number): string {
  const texts: Record<string, string | undefined> = say(TEXTS);
  if (failure === 'interrupted') return texts.interrupted!;
  if (limit) {
    const when = limit.until && at(limit.until, now);
    return say({ fr: `Limite d'usage atteinte${when ? ` : elle se libère ${when}` : ''}.`, en: `Usage limit reached${when ? `: it resets ${when}` : ''}.` });
  }
  const text = texts[failure] ?? say({
    fr: `L'agent n'a pas pu répondre : ${failure || 'erreur inconnue'}.`, en: `The agent could not answer: ${failure || 'unknown error'}.`,
  });
  return detail ? `${text}\n${detail}` : text;
}

export const isLost = (detail: string) => /No conversation found/i.test(detail);
