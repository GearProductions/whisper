/** self-answers — les réponses qu'Express+ choisit seul (note 0.16.0-express-plus) : pour chaque question ouverte de
 *  la note qui a une réponse recommandée (VibeQuestion.recommended, lu par parseQuestions), cette réponse, mot pour
 *  mot, suivie de la marque « — décidé seul par l'agent (Express+) » (« — decided by the agent alone (Express+) »),
 *  que le skill note recopie avec la décision dans la note ; les autres questions : '' (le principal écrit « (pas de
 *  réponse) », la question reste à l'utilisateur). Une seule marque, une seule règle, pour le principal et la page.
 *  selfAnswers(questions: VibeQuestion[], lang: VibeLang): string[] | null — une réponse par question, dans leur
 *  ordre (VibeArgs.answers) ; aucune question recommandée : null (rien à envoyer, le questionnaire attend).
 *  Les fichiers protégés (note 0.16.0-parcours-entre-tickets) : touchesProtected(q: VibeQuestion): boolean — la question
 *  (son texte et ses réponses) cite `tests/invariants/`, `src/preload/` ou `src/shared/bridge/channels.ts`, ou parle de
 *  test protégé (en français ou en anglais) ; selfAnswers ne lui envoie jamais de réponse ('' : elle reste à
 *  l'utilisateur), recommandée ou non, avant comme après la validation de la note.
 *  Pur. Ne connaît pas : le disque, le rythme de l'agent, les courses, qui envoie (controllers/vibecoder), le
 *  questionnaire de l'écran ; les réponses « Accepter » de la note validée (accepted : une réponse envoyée seule n'y
 *  entre jamais, elle fait tomber le ✓).
 *  Utilisé par : main/core/vibecoder (self-answers : réexport), main/app/controllers (vibecoder : l'envoi seul des
 *  réponses en Express+), renderer/core/vibecoder (questions : plusAnswers). */
import type { VibeLang, VibeQuestion } from 'shared/bridge';

export const MARK: Record<VibeLang, string> = {
  fr: " — décidé seul par l'agent (Express+)",
  en: ' — decided by the agent alone (Express+)',
};

// La question touche un fichier protégé : voir l'en-tête.
const PROTECTED = /tests\/invariants|src\/preload|src\/shared\/bridge\/channels\.ts|\btests?\s+prot[ée]g[ée]e?s?|\bprotected\s+tests?/i;

export function touchesProtected(q: VibeQuestion): boolean {
  // Le texte contient déjà le titre et le contexte ; les chemins Windows (\) sont lus comme les autres.
  return PROTECTED.test([q.text, q.title, q.context, ...q.options].join('\n').replace(/\\/g, '/'));
}

export function selfAnswers(questions: VibeQuestion[], lang: VibeLang): string[] | null {
  const answers = questions.map((q) => {
    if (touchesProtected(q)) return '';
    const option = q.recommended === undefined ? undefined : q.options[q.recommended];
    return option === undefined ? '' : option + MARK[lang];
  });
  return answers.some(Boolean) ? answers : null;
}
