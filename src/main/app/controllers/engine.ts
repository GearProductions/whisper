/** engine — l'appli enchaîne elle-même les étapes du parcours, le moteur en route (F-103 ; note
 *  0.16.0-appli-enchaine-etapes) : à chaque relevé du créateur (refreshVibe de controllers/vibecoder, après pauseVibe,
 *  panneau visible ou non), engineStep(agent, view, cfg) joue le geste que rend engineMove de core/vibecoder, d'après le
 *  relevé, le mode et le rythme (vibeOn, expressOn, expressPlusOn, releasedPause de controllers/runs), la conversation
 *  (isBusy) et la mémoire du moteur :
 *  - start : l'action lancée comme un clic (autoStart de controllers/vibecoder : startAction, le modèle et l'effort de
 *    la configuration, actionPicks ; retenue par une course : en file ; refusée « grisée » : retentée au relevé suivant) ;
 *  - validate : les modules validés comme par step.validate (validateVibe, by 'system' ; la porte de la preuve
 *    inchangée, I-66), puis le relevé suivant lance commit-modules ;
 *  - wake : un message à la conversation de l'agent (sendToAgent ; refusé, elle travaille : retenté au relevé suivant,
 *    rien de retenu) — le gabarit de l'action vibe (le skill de décision, buildMessage comme startAction) suivi de
 *    wakeText (la situation, les avis gardés : takeNotices de controllers/runs) ; parti : sa clé retenue (memory.woke),
 *    pas deux réveils pour la même situation ;
 *  - wait : rien.
 *  La mémoire, par agent, en mémoire : posée quand le moteur passe en route (vibeOn, quel que soit le geste : Reprendre,
 *  la note validée, le passage en express à une pause), since à cet instant et resumed vrai ; resumed retombe une fois
 *  align parti ; green, docs et woke suivent les gestes joués ; oubliée quand le moteur n'est plus en route. Reprendre
 *  (l'action vibe) ne réveille aucun modèle : startAction n'envoie rien pour elle, le mode passe en route (vibeStart) et
 *  ce relevé lance la course suivante.
 *  Jamais la note : rien ici ne la valide ni ne l'écrit (I-67).
 *  Ne connaît pas : la page, la fenêtre, le jeton du socket, ce qu'une course fait (son skill).
 *  Utilisé par : controllers/vibecoder (refreshVibe). */
import type { VibeView } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import type { Config } from 'core/config';

export function engineStep(_agent: AgentConfig, _view: VibeView, _cfg: Config): void {
  throw new Error('not implemented');
}
