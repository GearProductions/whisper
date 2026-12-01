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
  };
  review: {
    choosePr: string; switchBranch: string; reading: (what: string) => string; prepare: string; judgeNote: string;
    toJudge: (n: number) => string; tryApp: (n: number) => string; publish: string; published: string;
  };
  pause: Record<Exclude<VibePause, 'invariants' | 'modules'>, string>;
  runProgress: (p: VibeRunProgress) => string;
  wait: { permission: (tool: string) => string; question: string; answer: string; failed: string; error: string };
};

export function phrases(lang: VibeLang): StatusPhrases {
  void lang;
  throw new Error('not implemented');
}
