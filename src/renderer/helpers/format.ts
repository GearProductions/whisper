/** format — heures, dates (dans la langue de l'écran : `locale`), durées, nombres de jetons ; un texte
 *  sans casse ni accents, pour comparer.
 *  Ne connaît pas : le DOM, le pont, les conversations. Fonctions pures.
 *  Utilisé par : core/conversation, core/vibecoder, app/panel. */

// « 14:32 », ou « 30 sept., 21:18 » un autre jour.
export function clock(ms: number | null | undefined, locale: string, today = new Date()) {
  if (!ms) return '';
  const d = new Date(ms);
  const same = d.toDateString() === today.toDateString();
  return d.toLocaleString(locale, same ? { timeStyle: 'short' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const fullDate = (ms: number, locale: string) => new Date(ms).toLocaleString(locale, { dateStyle: 'full', timeStyle: 'medium' });
export const when = (ms: number, locale: string) => new Date(ms).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

// « 12 s », « 1 min 05 s ».
export function elapsed(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

// « 45 k »
export const kTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')} M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1).replace('.0', '')} k` : String(n));

// Sans casse ni accents, l'apostrophe droite : « Métriques » se trouve avec « metr ».
export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’`]/g, '\'');
