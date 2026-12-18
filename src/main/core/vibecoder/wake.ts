/** wake — les raisons d'un réveil du moteur (la première ligne de wakeText, engine), dans chaque langue, et
 *  isWakeReason(line): boolean — une ligne est-elle l'une d'elles, sa partie variable (le fichier ou l'action en
 *  cause) comprise ? Le fil ne replie un message qui commence par l'appel du skill vibe que si sa 2e ligne en est une
 *  (readNotices, runs) : un message tapé par l'utilisateur n'est jamais pris pour un réveil (note 0.16.0-fil-et-captures).
 *  Ne connaît pas : le relevé, le moteur. Utilisé par : engine (wakeText), runs (readNotices). */
import type { VibeLang } from 'shared/bridge';
import type { EngineWake } from './engine';

export const REASON: Record<VibeLang, Record<EngineWake, (about: string) => string>> = {
  fr: {
    question: (a) => `${a} porte une rubrique [toi] : une décision de l'utilisateur (la question va au questionnaire, jamais dans la note).`,
    failed: (a) => `La course « ${a} » a échoué.`,
    denied: (a) => `La réponse de la course « ${a} » commence par « Appels refusés » : son travail est peut-être incomplet.`,
    settle: (a) => `${a} porte des points [agent] à trancher.`,
    outside: () => 'La réponse de « modules » signale un échec hors du ticket.',
    stuck: (a) => `« ${a} » n'a pas fait avancer le parcours : l'appli ne la relance pas.`,
    docs: () => 'La revue est faite et la PR pas encore ouverte : mets la documentation en accord avec ce qui est livré, puis l\'appli ouvrira la PR.',
    final: () => 'La PR est ouverte et sa CI au vert : réponds à l\'utilisateur (le lien de la PR, quoi essayer d\'abord, les décisions prises seul).',
  },
  en: {
    question: (a) => `${a} carries a [toi] item: a decision for the user (the question goes to the questionnaire, never into the note).`,
    failed: (a) => `The run "${a}" failed.`,
    denied: (a) => `The reply of the run "${a}" starts with "Calls denied": its work may be incomplete.`,
    settle: (a) => `${a} carries [agent] points to settle.`,
    outside: () => 'The reply of "modules" reports a failure outside the ticket.',
    stuck: (a) => `"${a}" did not move the journey forward: the app does not start it again.`,
    docs: () => 'The review is done and the PR is not open yet: bring the documentation in line with what is delivered, then the app opens the PR.',
    final: () => 'The PR is open and its CI is green: answer the user (the PR link, what to try first, the decisions taken alone).',
  },
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HOLE = '\u0000';
// Une expression par raison : son texte, la partie variable laissée libre.
const PATTERNS = Object.values(REASON).flatMap((byWhy) => Object.values(byWhy))
  .map((say) => new RegExp(`^${esc(say(HOLE)).split(HOLE).join('.+')}$`));

export const isWakeReason = (line: string): boolean => PATTERNS.some((p) => p.test(line.trim()));
