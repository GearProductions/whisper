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
 *  tipMarkdown(text: string): string — le texte d'une infobulle du questionnaire, une ligne d'agent remise en Markdown
 *  aéré (l'affichage seulement, rien de ce qui part ne change) : le libellé en gras en tête sur sa ligne, la raison
 *  « (recommandé: …) » en citation, puis un paragraphe par morceau séparé de « — » ; un morceau long coupé en
 *  paragraphes de quelques phrases (~180 caractères), aux fins de phrase.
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

// L'infobulle : une ligne d'agent en paragraphes (libellé, raison recommandée, un paragraphe par « — », les longs
// coupés aux fins de phrase).
const SENTENCE_END = /(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Þ«*_`])/;
const PARAGRAPH = 180;
export function tipMarkdown(text: string): string {
  let rest = text.replace(/\s+/g, ' ').trim();
  const head: string[] = [];
  const label = /^\*\*([^*]*[^*\s][^*]*)\*\*\s*/.exec(rest);
  if (label) { head.push(`**${label[1].trim()}**`); rest = rest.slice(label[0].length); }
  const rec = /^\((recommandé|recommended)\s*(?::\s*([^)]*))?\)\s*/i.exec(rest);
  if (rec) { head.push(`> *${rec[1][0].toUpperCase()}${rec[1].slice(1)}*${rec[2]?.trim() ? ` : ${rec[2].trim()}` : ''}`); rest = rest.slice(rec[0].length); }
  rest = rest.replace(/^[—–]\s*/, '');
  const body = rest.split(/\s+[—–]\s+/).filter(Boolean).flatMap((chunk) => {
    const out: string[] = [];
    for (const sentence of chunk.split(SENTENCE_END)) {
      const last = out.length - 1;
      if (last >= 0 && out[last].length + sentence.length < PARAGRAPH) out[last] += ` ${sentence}`;
      else out.push(sentence);
    }
    return out;
  });
  return [...head, ...body].join('\n\n');
}
