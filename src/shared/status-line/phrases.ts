/** phrases — les phrases de la ligne d'état et de l'attente d'un agent, en français et en anglais : celles de la ligne
 *  du créateur (line), du relecteur (review), de chaque pause (pause), l'avancement d'une course (runProgress) — reprises
 *  telles quelles de renderer/core/vibecoder/i18n, qui les prend désormais ici — et celles d'une attente que la ligne ne
 *  dit pas (wait : une autorisation demandée, une question de la conversation, un tour fini à lire, une action ou une
 *  conversation en échec ; note 0.16.0-un-agent-t-attend).
 *  phrases(lang: VibeLang): StatusPhrases
 *  Ne connaît pas : le DOM, Electron, le pont.
 *  Utilisé par : shared/status-line (status-line), main/core/switcher (waitOf), renderer/core/vibecoder (i18n). */
import type { VibeLang, VibePause, VibeRunProgress, VibeStepId } from 'shared/bridge';

export type StatusPhrases = {
  line: {
    noNote: string; questions: (n: number) => string; verifyNote: string; applyNote: string;
    working: string; run: (what: string) => string; step: Record<VibeStepId, string>;
    pause: { invariants: string; modules: string }; relook: string; toReview: (n: number) => string;
    ciRunning: string; ciFailed: string; ciUnknown: string; green: string; merged: string; closed: string; stopped: string;
    held: string;   // une action arrêtée attend Garder ou Annuler (note 0.16.0-parcours-entre-tickets)
  };
  review: {
    choosePr: string; switchBranch: string; reading: (what: string) => string; prepare: string; judgeNote: string;
    toJudge: (n: number) => string; tryApp: (n: number) => string; publish: string; published: string;
  };
  pause: Record<Exclude<VibePause, 'invariants' | 'modules'>, string>;
  runProgress: (p: VibeRunProgress) => string;
  wait: { permission: (tool: string) => string; question: string; answer: string; failed: string; error: string };
};

// L'avancement d'une course, partie par partie : une partie à 0 ou fausse est absente.
const progressParts = (p: VibeRunProgress, l: { wave: string; modules: string; fixes: (n: number) => string; opus: string }) => {
  const done = Math.min(p.done, p.total);
  return [
    p.stage, // l'étape de la course, telle que le fil la donne : jamais traduite
    p.wave > 0 && `${l.wave} ${p.wave}`,
    p.total > 0 && `${done}/${p.total} ${l.modules}`,
    p.fixes > 0 && l.fixes(p.fixes),
    p.opus && l.opus,
  ].filter(Boolean).join(' · ');
};

const fr: StatusPhrases = {
  line: {
    noNote: 'Demandez la note à l\'agent, dans la conversation',
    questions: (n) => `${n} question${n > 1 ? 's' : ''} : répondez dans le questionnaire`,
    verifyNote: 'Vérifiez, puis validez la note',
    applyNote: 'La note est validée : reprenez pour que le système l\'applique',
    working: 'Le système travaille',
    run: (what) => `Le système travaille : ${what}`,
    step: {
      note: 'Le système vérifie la note', forme: 'Le système pose la forme', invariants: 'Le système écrit les invariants',
      modules: 'Le système écrit les modules', revue: 'Le système relit le diff', pr: 'Le système s\'occupe de la PR',
    },
    pause: { invariants: 'Regardez vos règles, puis reprenez', modules: 'Essayez l\'appli, puis reprenez' },
    relook: 'Des tests ont changé : regardez vos règles, puis reprenez',
    toReview: (n) => `${n} test${n > 1 ? 's' : ''} à revoir : dites à l'agent quoi corriger`,
    ciRunning: 'La PR est ouverte, la CI tourne',
    ciFailed: 'La PR est ouverte, la CI est en échec',
    ciUnknown: 'La PR est ouverte : état de la CI inconnu',
    green: 'La PR est verte : à vous de la fusionner',
    merged: 'La PR est fusionnée',
    closed: 'La PR est fermée, sans avoir été fusionnée',
    stopped: 'Le système est arrêté : reprenez',
    held: 'Une action arrêtée attend : Garder ou Annuler, dans l’onglet Actions',
  },
  review: {
    choosePr: 'Choisissez la PR à relire, dans la vue des branches',
    switchBranch: 'Passez sur la branche de la PR',
    reading: (what) => `Le système lit : ${what}`,
    prepare: 'Préparez la revue',
    judgeNote: 'Lisez la note, puis jugez-la',
    toJudge: (n) => `${n} test${n > 1 ? 's' : ''} à juger`,
    tryApp: (n) => (n ? `Essayez l'appli : ${n} case${n > 1 ? 's' : ''} à cocher` : 'Essayez l\'appli'),
    publish: 'Publiez la revue',
    published: 'La revue est publiée',
  },
  pause: {
    note: 'La note a changé : vérifiez-la, puis validez-la',
    'withdrawn:forme': 'Vous avez retiré la validation de la forme : modifiez-la ou revalidez-la pour reprendre',
    'withdrawn:invariants': 'Vous avez retiré la validation des invariants : modifiez-les ou revalidez-les pour reprendre',
    'withdrawn:modules': 'Vous avez retiré la validation des modules : modifiez-les ou revalidez-les pour reprendre',
  },
  runProgress: (p) => progressParts(p, {
    wave: 'vague', modules: 'modules', fixes: (n) => `${n} correction${n > 1 ? 's' : ''}`, opus: 'relance Opus',
  }),
  wait: {
    permission: (tool) => `Autorisation demandée : ${tool}`,
    question: 'L\'agent vous pose une question',
    answer: 'L\'agent a fini : lisez sa réponse',
    failed: 'Une action est en échec',
    error: 'La conversation est en erreur',
  },
};

const en: StatusPhrases = {
  line: {
    noNote: 'Ask the agent for the note, in the conversation',
    questions: (n) => `${n} question${n > 1 ? 's' : ''}: answer in the questionnaire`,
    verifyNote: 'Check, then approve the note',
    applyNote: 'The note is approved: resume for the system to apply it',
    working: 'The system is working',
    run: (what) => `The system is working: ${what}`,
    step: {
      note: 'The system is checking the note', forme: 'The system is setting up the shape', invariants: 'The system is writing the invariants',
      modules: 'The system is writing the modules', revue: 'The system is reviewing the diff', pr: 'The system is handling the PR',
    },
    pause: { invariants: 'Look at your rules, then resume', modules: 'Try the app, then resume' },
    relook: 'Some tests changed: look at your rules, then resume',
    toReview: (n) => `${n} test${n > 1 ? 's' : ''} to review: tell the agent what to fix`,
    ciRunning: 'The PR is open, the CI is running',
    ciFailed: 'The PR is open, the CI failed',
    ciUnknown: 'The PR is open: CI state unknown',
    green: 'The PR is green: yours to merge',
    merged: 'The PR is merged',
    closed: 'The PR is closed, not merged',
    stopped: 'The system is stopped: resume',
    held: 'A stopped action is waiting: Keep or Undo, in the Actions tab',
  },
  review: {
    choosePr: 'Pick the PR to review, in the branch view',
    switchBranch: 'Switch to the PR\'s branch',
    reading: (what) => `The system is reading: ${what}`,
    prepare: 'Prepare the review',
    judgeNote: 'Read the note, then judge it',
    toJudge: (n) => `${n} test${n > 1 ? 's' : ''} to judge`,
    tryApp: (n) => (n ? `Try the app: ${n} box${n > 1 ? 'es' : ''} to tick` : 'Try the app'),
    publish: 'Publish the review',
    published: 'The review is published',
  },
  pause: {
    note: 'The note changed: check it, then approve it',
    'withdrawn:forme': 'You withdrew the approval of the shape: change it or approve it again to resume',
    'withdrawn:invariants': 'You withdrew the approval of the invariants: change them or approve them again to resume',
    'withdrawn:modules': 'You withdrew the approval of the modules: change them or approve them again to resume',
  },
  runProgress: (p) => progressParts(p, {
    wave: 'wave', modules: 'modules', fixes: (n) => `${n} fix${n > 1 ? 'es' : ''}`, opus: 'Opus retry',
  }),
  wait: {
    permission: (tool) => `Permission requested: ${tool}`,
    question: 'The agent asked you a question',
    answer: 'The agent is done: read its reply',
    failed: 'An action failed',
    error: 'The conversation hit an error',
  },
};

export function phrases(lang: VibeLang): StatusPhrases { return lang === 'en' ? en : fr; }
