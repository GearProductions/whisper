/** questions — la réponse à une question ouverte de l'agent, telle qu'elle
 *  part avec « Envoyer les réponses » : une réponse proposée choisie,
 *  « Conseille-moi » ou « Je te laisse trancher », puis la précision libre ; une réponse proposée de la
 *  vérification de conception coupée en ses trois parties (optionParts). Express+ (note 0.16.0-express-plus) : une
 *  réponse « Accepter » marquée recommandée (`**Accepter** (recommandé: <raison>) — *<où>* : « … »`, skill conception)
 *  se coupe encore en trois, la marque rendue avec le choix (choice : « Accepter (recommandé: <raison>) »).
 *  plusAnswers(questions, answers, lang, markLang?): string[] | null — l'envoi de la page au passage en Express+ (décision du 8 déc.) :
 *  la réponse de l'utilisateur telle quelle, et pour chaque question qu'il a laissée vide et qui a une réponse
 *  recommandée (VibeQuestion.recommended), cette réponse suivie de « — décidé seul par l'agent (Express+) » (selfAnswers
 *  de shared, la marque dans la langue des agents : markLang, qui finit dans la note ; défaut lang) ; les autres vides. Aucune question vide à remplir ainsi : null, rien ne part.
 *  Le questionnaire allégé (note 0.16.0-interface-lecture) : optionLabel(option: string): { label: string;
 *  recommended: boolean } | null — le libellé court d'un bouton : le texte en gras en tête de la réponse proposée
 *  (`**<libellé>**`, sans ses **) ; recommended : la réponse porte la marque « (recommandé… » ou « (recommended… »
 *  hors du texte cité « … », comme parseQuestions ; pas de gras en tête : null (le bouton montre la réponse entière).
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

// Une réponse proposée écrite en trois parties (skill conception) : `**<choix>**`, puis `*<où>*`, puis le texte
// cité (le reste, « … » compris), séparés par des blancs et au plus un « — », « : » ou « · » ; chaque partie
// rendue telle quelle (du Markdown en ligne, sans ses ** ni ses *). Écrite autrement : null (affichée comme avant).
// Une marque « (recommandé…) » ou « (recommended…) » juste après le choix en gras : rendue avec le choix.
// (La marque tolère un niveau de parenthèses dedans.)
const PARTS = /^\*\*([^*]*[^*\s][^*]*)\*\*\s*(\(recomm[ae]nd(?:[^()]|\([^()]*\))*\))?\s*(?:[—:·]\s*)?\*([^*]*[^*\s][^*]*)\*\s*(?:[—:·]\s*)?(?![—:·])(\S.*)$/;
export function optionParts(option: string): { choice: string; where: string; quote: string } | null {
  const m = PARTS.exec(option.trim());
  return m && { choice: m[2] ? `${m[1].trim()} ${m[2]}` : m[1].trim(), where: m[3].trim(), quote: m[4] };
}

// Le libellé court d'un bouton : le gras en tête (sans ses **) ; recommandée comme parseQuestions (main ne s'importe
// pas ici) : « (recommandé » ou « (recommended » hors du texte cité « … ».
export function optionLabel(option: string): { label: string; recommended: boolean } | null {
  const m = /^\*\*([^*]*[^*\s][^*]*)\*\*/.exec(option.trim());
  return m && { label: m[1].trim(), recommended: /\((?:recommandé|recommended)/i.test(option.replace(/«[^»]*(?:»|$)/g, '')) };
}

export function plusAnswers(questions: VibeQuestion[], answers: Answers, lang: VibeLang, markLang: VibeLang = lang): string[] | null {
  const given = answersOf(questions, answers, lang);
  const self = selfAnswers(questions, markLang);
  const texts = given.map((g, i) => g || self?.[i] || '');
  return texts.some((t, i) => t !== given[i]) ? texts : null;
}
