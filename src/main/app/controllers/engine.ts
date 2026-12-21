/** engine — l'appli enchaîne elle-même les étapes du parcours, le moteur en route (F-103 ; note
 *  0.16.0-appli-enchaine-etapes) : à chaque relevé du créateur (survey de controllers/vibecoder, après pauseVibe : celui
 *  du panneau, refreshVibe, ou celui d'un agent quelconque, surveyAgent ; panneau visible ou non, écran verrouillé
 *  compris, affiché ou non — note 0.16.0-moteur-panneau-cache : la fin d'une course ou d'un tour le relève le moteur en
 *  route, et panneau caché la minuterie une fois par minute, surveyOthers), engineStep(agent, view, cfg) joue le geste que rend engineMove de core/vibecoder, d'après le
 *  relevé, le mode et le rythme (vibeOn, expressOn, expressPlusOn, releasedPause de controllers/runs), la conversation
 *  (conversationBusy) et la mémoire du moteur :
 *  - start : l'action lancée comme un clic (autoStart de controllers/vibecoder : startAction, le modèle et l'effort de
 *    la configuration, actionPicks ; retenue par une course : en file ; refusée « grisée » : retentée au relevé suivant) ;
 *    une action de DIRECT_ONLY (pr, note 0.16.0-ci-pr-sans-modele) par runDirect, comme le clic de « direct », sans
 *    modèle ; ci lancé : memory.ciHead prend le commit de tête jugé par gh (view.pr.headOid) ;
 *  - validate : les modules validés comme par step.validate (validateVibe, by 'system' ; la porte de la preuve
 *    inchangée, I-66), puis le relevé suivant lance commit-modules ;
 *  - wake : un message à la conversation de l'agent (sendToAgent ; refusé, elle travaille : retenté au relevé suivant,
 *    rien de retenu) — le gabarit de l'action vibe (le skill de décision, buildMessage comme startAction) suivi de
 *    wakeText (la situation, les avis gardés : peekNotices puis, l'envoi parti, takeNotices de controllers/runs) ; parti : sa clé retenue (memory.woke,
 *    et ajoutée à memory.wakes : chaque réveil depuis le départ du moteur ; note 0.16.0-parcours-entre-tickets),
 *    pas deux réveils pour la même situation, même quand deux situations alternent ;
 *  - un start ou un validate refusé autrement que « grisé » (ou une définition d'action introuvable) : le modèle est réveillé
    une fois (why stuck, clé refused:<geste>:<heure du refus>, retenue dans memory.wakes comme les autres), sinon le même geste serait retenté à chaque relevé sans rien dire ;
  - wait : rien.
 *  Un refus est daté : memory.refused retient l'heure de chaque refus au moment où il arrive (pas recalculée à chaque relevé), et le
 *  réveil la porte dans sa clé (refused:<geste>:<heure>) ; le geste est retenté à chaque relevé, et tant qu'il reste refusé c'est le
 *  même refus (même heure, un seul réveil, pas un par tour) ; accepté, l'heure est oubliée, et un refus d'après est daté de nouveau
 *  et réveille de nouveau.
 *  Exception, la PR (action directe) : son refus est daté par le dernier commit de la branche, clé refused:pr:<commit>, sans
 *  memory.refused ; le même refus sur le même commit réveille une fois et la PR n'est pas retentée ; un nouveau commit permet un
 *  nouvel essai, et un nouveau refus réveille de nouveau.
 *  La mémoire, par agent, en mémoire (engineMemory de controllers/runs, oubliée avec l'agent) : posée quand le moteur passe en route (vibeOn, quel que soit le geste : Reprendre,
 *  la note validée, le passage en express à une pause), since à cet instant et resumed vrai ; resumed retombe une fois
 *  align parti ; green, docs et woke suivent les gestes joués ; oubliée quand le moteur n'est plus en route. Reprendre
 *  (l'action vibe) ne réveille aucun modèle : startAction n'envoie rien pour elle, le mode passe en route (vibeStart) et
 *  ce relevé lance la course suivante.
 *  Jamais la note : rien ici ne la valide ni ne l'écrit (I-67).
 *  Ne connaît pas : la page, la fenêtre, le jeton du socket, ce qu'une course fait (son skill).
 *  Utilisé par : controllers/vibecoder (survey : refreshVibe, surveyAgent, surveyQuiet). */
import type { VibeView } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { actionPicks, agentLang, vibeLang, type Config } from 'core/config';
import { buildMessage, DIRECT_ONLY, directRefusalKey, engineMove, wakeText, woke, type EngineMemory, type EngineMove } from 'core/vibecoder';
import { vibeActions, vibeOutDir } from 'app/settings';
import { sendToAgent } from './agents';
import { promptPrefix } from './processes';
import { conversationBusy, engineMemory as memories, expressOn, expressPlusOn, peekNotices, releasedPause, takeNotices, vibeOn, wakeSent } from './runs';
import { autoStart, runDirect, validateVibe } from './vibecoder';

// Le réveil du modèle : le gabarit de l'action vibe, la situation et les avis gardés (pris une fois l'envoi parti).
function wakeUp(agent: AgentConfig, view: VibeView, cfg: Config, memory: EngineMemory, move: Extract<EngineMove, { kind: 'wake' }>): void {
  const d = vibeActions(vibeLang(cfg)).find((a) => a.id === 'vibe');
  if (!d) return;
  const message = buildMessage(d, actionPicks(cfg, 'vibe'), { view, out: vibeOutDir(agent.id), lang: agentLang(cfg), prefix: promptPrefix(agent, cfg) });
  if ('error' in message) return;
  const text = [message.text, wakeText(move, agentLang(cfg), peekNotices(agent.id))].join('\n');
  if (!sendToAgent(agent, { text, images: [] }, cfg).ok) return;
  takeNotices(agent.id);
  wakeSent(agent.id);
  memory.woke = move.key;
  (memory.wakes ??= []).push(move.key);
  if (move.why === 'docs') memory.docs = true;
}

export function engineStep(agent: AgentConfig, view: VibeView, cfg: Config): void {
  const id = agent.id;
  if (!vibeOn(id)) { memories.delete(id); return; }
  let memory = memories.get(id);
  if (!memory) memories.set(id, memory = { since: Date.now(), resumed: true, green: [], docs: false, woke: null });
  const move = engineMove({
    view, mode: 'on', express: expressOn(id), expressPlus: expressPlusOn(id), released: releasedPause(id),
    busy: conversationBusy(id), memory,
  });
  // Un refus durable (autre que « grisé », retenté au relevé suivant) réveille le modèle, une fois : sinon le même geste serait
  // retenté à chaque relevé sans rien faire ni dire.
  // Daté au moment où il arrive : l'heure tenue dans la mémoire (le même refus, relevé après relevé, garde la sienne).
  const refused = (about: string) => {
    const at = ((memory.refused ??= {})[about] ??= Date.now());
    const key = `refused:${about}:${at}`;
    if (!woke(memory, key)) wakeUp(agent, view, cfg, memory, { kind: 'wake', why: 'stuck', key, about });
  };
  // Le geste tenté, retenté à chaque relevé : refusé, c'est le même refus tant qu'il ne passe pas (même heure, donc même clé : un seul
  // réveil, pas un par tour) ; accepté, l'heure est oubliée, et un refus d'après est un nouveau refus.
  const attempt = (about: string, isRefused: () => boolean) => {
    if (isRefused()) refused(about); else delete memory.refused?.[about];
  };
  if (move.kind === 'validate') attempt('validate', () => !validateVibe(agent, 'modules', 'ok').ok);
  else if (move.kind === 'start') {
    const d = vibeActions(vibeLang(cfg)).find((a) => a.id === move.action);
    if (!d) return refused(move.action);
    // Une action directe (la PR) : runDirect, jamais un modèle ; refusée (la base…) : le modèle réveillé une fois pour ce refus, daté par
    // le dernier commit de la branche (refused:pr:<commit>) et non retentée tant que ce commit est le même ; un nouveau commit
    // permet un nouvel essai, et un nouveau refus réveille de nouveau ; « grisée » ou en cours : retentée au relevé suivant.
    if (DIRECT_ONLY.includes(d.id)) {
      const key = directRefusalKey(d.id, view);
      if (woke(memory, key)) return;
      const r = runDirect(agent, d, {}, view, cfg);
      if (r.ok || (r.reason !== 'disabled' && r.reason !== 'busy')) memory.prTried = view.commits.at(-1)?.hash;
      if (!r.ok && r.reason !== 'disabled' && r.reason !== 'busy') wakeUp(agent, view, cfg, memory, { kind: 'wake', why: 'stuck', key, about: d.id });
      return;
    }
    const { sent, held } = autoStart(agent, d, {}, view, cfg, new Set());
    if (!sent.ok && !held) { if (sent.reason !== 'disabled') refused(move.action); return; }
    delete memory.refused?.[move.action];
    if (move.action === 'ci') memory.ciHead = view.pr?.headOid;
    if (move.green) memory.green.push(...move.green);
    if (move.action === 'align') memory.resumed = false;
  } else if (move.kind === 'wake') wakeUp(agent, view, cfg, memory, move);
}
