/** self-answers — les réponses qu'Express+ envoie seul (note 0.16.0-express-plus) : pour chaque question ouverte de
 *  la note qui a une réponse recommandée (VibeQuestion.recommended, lu par parseQuestions), cette réponse, mot pour
 *  mot, suivie de la marque « — décidé seul par l'agent (Express+) » (« — decided by the agent alone (Express+) »),
 *  que le skill note recopie avec la décision dans la note ; les autres questions : '' (le principal écrit « (pas de
 *  réponse) », la question reste à l'utilisateur).
 *  selfAnswers(questions: VibeQuestion[], lang: VibeLang): string[] | null — une réponse par question, dans leur
 *  ordre (VibeArgs.answers) ; aucune question recommandée : null (rien à envoyer, le questionnaire attend).
 *  Pur. Ne connaît pas : le disque, le rythme de l'agent, les courses, qui envoie (controllers/vibecoder), le
 *  questionnaire de l'écran ; les réponses « Accepter » de la note validée (accepted : une réponse envoyée seule n'y
 *  entre jamais, elle fait tomber le ✓).
 *  Utilisé par : app/controllers (vibecoder : l'envoi seul des réponses en Express+). */
import type { VibeLang, VibeQuestion } from 'shared/bridge';

// La même marque que celle de la page (renderer core/vibecoder questions : plusAnswers).
const MARK: Record<VibeLang, string> = {
  fr: " — décidé seul par l'agent (Express+)",
  en: ' — decided by the agent alone (Express+)',
};

export function selfAnswers(questions: VibeQuestion[], lang: VibeLang): string[] | null {
  const answers = questions.map((q) => {
    const option = q.recommended === undefined ? undefined : q.options[q.recommended];
    return option === undefined ? '' : option + MARK[lang];
  });
  return answers.some(Boolean) ? answers : null;
}
