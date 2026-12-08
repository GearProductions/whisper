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

export function selfAnswers(_questions: VibeQuestion[], _lang: VibeLang): string[] | null {
  throw new Error('not implemented');
}
