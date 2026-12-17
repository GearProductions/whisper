/** questions — la réponse à une question ouverte de l'agent, telle qu'elle
 *  part avec « Envoyer les réponses » : une réponse proposée choisie,
 *  « Conseille-moi » ou « Je te laisse trancher », puis la précision libre.
 *  plusAnswers(questions, answers, lang, markLang?): string[] | null — l'envoi de la page au passage en Express+ (décision du 8 déc.) :
 *  la réponse de l'utilisateur telle quelle, et pour chaque question qu'il a laissée vide et qui a une réponse
 *  recommandée (VibeQuestion.recommended), cette réponse suivie de « — décidé seul par l'agent (Express+) » (selfAnswers
 *  de shared, la marque dans la langue des agents : markLang, qui finit dans la note ; défaut lang) ; les autres vides. Aucune question vide à remplir ainsi : null, rien ne part.
 *  Le questionnaire allégé (note 0.16.0-interface-lecture) : optionLabel(option: string): string | null — le
 *  libellé court d'un bouton : le texte en gras en tête de la réponse proposée (`**<libellé>**`, sans ses **) ; pas de
 *  gras en tête : null (le bouton montre la réponse entière). La marque « recommandé » d'un bouton n'est pas lue ici :
 *  la vue lit VibeQuestion.recommended (celle que parseQuestions retient, une seule par question).
 *  La réponse envoyée reste la ligne entière (answerText), jamais ce libellé.
 *  Ne connaît pas : le DOM, React. Utilisé par : app/panel/vibecoder (questions-view, vibe-coder : plusAnswers). */
import { selfAnswers } from 'shared/self-answers';
import type { VibeLang, VibeQuestion } from 'technicals/bridge';

// choice : le rang d'une réponse proposée, 'advise' (Conseille-moi), 'decide' (Je te laisse trancher), ou rien.
export type Answer = { choice: number | 'advise' | 'decide' | null; free: string };
// Les réponses en cours, par texte de question (une question réécrite à l'identique garde la sienne).
export type Answers = Record<string, Answer>;

const SAY: Record<VibeLang, Record<'advise' | 'decide', string>> = {
  fr: { advise: 'Conseille-moi : que recommandes-tu, et pourquoi ?', decide: 'Je te laisse trancher.' },
  en: { advise: 'Advise me: what do you recommend, and why?', decide: 'Your call.' },
};

// Le choix, puis la précision (« — »), sur une ligne ; '' sans rien (le
// principal écrit alors « (pas de réponse) »).
export function answerText(q: VibeQuestion, a: Answer | undefined, lang: VibeLang): string {
  if (!a) return '';
  const choice = typeof a.choice === 'number' ? q.options[a.choice] ?? '' : a.choice ? SAY[lang][a.choice] : '';
  return [choice, a.free].map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' — ');
}

// Une réponse par question, dans leur ordre (VibeArgs.answers).
export const answersOf = (questions: VibeQuestion[], answers: Answers, lang: VibeLang) =>
  questions.map((q) => answerText(q, Object.hasOwn(answers, q.text) ? answers[q.text] : undefined, lang));

// Le libellé court d'un bouton : le gras en tête (sans ses **), ou null.
export function optionLabel(option: string): string | null {
  const m = /^\*\*([^*]*[^*\s][^*]*)\*\*/.exec(option.trim());
  return m && m[1].trim();
}

export function plusAnswers(questions: VibeQuestion[], answers: Answers, lang: VibeLang, markLang: VibeLang = lang): string[] | null {
  const given = answersOf(questions, answers, lang);
  const self = selfAnswers(questions, markLang);
  const texts = given.map((g, i) => g || self?.[i] || '');
  return texts.some((t, i) => t !== given[i]) ? texts : null;
}
