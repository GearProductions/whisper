/** engine — l'appli enchaîne elle-même les étapes du parcours, le moteur en route (F-103 ; note
 *  0.16.0-appli-enchaine-etapes) : à chaque relevé du créateur (refreshVibe de controllers/vibecoder, après pauseVibe,
 *  panneau visible ou non), engineStep(agent, view, cfg) joue le geste que rend engineMove de core/vibecoder, d'après le
 *  relevé, le mode et le rythme (vibeOn, expressOn, expressPlusOn, releasedPause de controllers/runs), la conversation
 *  (conversationBusy) et la mémoire du moteur :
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
import { actionPicks, agentLang, vibeLang, type Config } from 'core/config';
import { buildMessage, engineMove, wakeText, type EngineMemory } from 'core/vibecoder';
import { vibeActions, vibeOutDir } from 'app/settings';
import { sendToAgent } from './agents';
import { promptPrefix } from './processes';
import { conversationBusy, expressOn, expressPlusOn, releasedPause, takeNotices, vibeOn, wakeSent } from './runs';
import { autoStart, validateVibe } from './vibecoder';

const memories = new Map<string, EngineMemory>();

export function engineStep(agent: AgentConfig, view: VibeView, cfg: Config): void {
  const id = agent.id;
  if (!vibeOn(id)) { memories.delete(id); return; }
  let memory = memories.get(id);
  if (!memory) memories.set(id, memory = { since: Date.now(), resumed: true, green: [], docs: false, woke: null });
  const move = engineMove({
    view, mode: 'on', express: expressOn(id), expressPlus: expressPlusOn(id), released: releasedPause(id),
    busy: conversationBusy(id), memory,
  });
  const lang = vibeLang(cfg);
  const def = (action: string) => vibeActions(lang).find((a) => a.id === action);
  if (move.kind === 'validate') validateVibe(agent, 'modules', 'ok');
  else if (move.kind === 'start') {
    const d = def(move.action);
    if (!d) return;
    const { sent, held } = autoStart(agent, d, {}, view, cfg, new Set());
    if (!sent.ok && !held) return;
    if (move.green) memory.green.push(...move.green);
    if (move.action === 'align') memory.resumed = false;
  } else if (move.kind === 'wake') {
    const d = def('vibe');
    if (!d) return;
    const message = buildMessage(d, actionPicks(cfg, 'vibe'), { view, out: vibeOutDir(id), lang: agentLang(cfg), prefix: promptPrefix(agent, cfg) });
    if ('error' in message) return;
    const text = [message.text, wakeText(move, lang, takeNotices(id))].join('\n');
    if (!sendToAgent(agent, { text, images: [] }, cfg).ok) return;
    wakeSent(id);
    memory.woke = move.key;
    if (move.why === 'docs') memory.docs = true;
  }
}
