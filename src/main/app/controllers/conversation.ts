/** conversation — ce que montre le panneau : la conversation de l'agent
 *  affiché (son fil, sa demande d'autorisation, sa jauge) ; et ce qu'il
 *  demande (envoyer, joindre, répondre, sonder, l'historique, reprendre,
 *  ouvrir un lien, montrer un fichier). Une ancienne conversation se lit, ne
 *  reçoit rien, et seules celles du dossier s'ouvrent (I-22). L'historique
 *  (history, openSession, currentSession, resumeSession) ne quitte pas VibeCoder : l'agent affiché y reste
 *  (controllers/agents.viewAgent) et son relevé continue de venir, l'envoi, les
 *  autorisations et les tâches restant ceux de la session en cours (liveViewAgent).
 *  Les tâches de fond de la conversation en cours, avec la fin de leur sortie,
 *  suivies au rythme du fil tant qu'une tourne et que le panneau est visible.
 *  Chaque conversation envoyée relance le relevé de VibeCoder (controllers/vibecoder).
 *  L'agent affiché retiré : le premier qui reste prend sa place, sinon c'est l'accueil.
 *  Un message de VibeCoder (avis de fin, réveil du moteur) part au fil avec ses lignes
 *  (Message.notices, par readNotices de core/vibecoder) ; un autre message, sans.
 *  Ne connaît pas : la fenêtre elle-même (windows/panel-window).
 *  Utilisé par : app/ipc, controllers/agents (prepareMessage : controllers/vibecoder). */
import fs from 'node:fs';
import { shell } from 'electron';
import { permissionView, prepareDraft, relativeTo, splitComposed, taskViews, toolSummary, withSent } from 'core/conversation';
import { agentColor, agentList } from 'core/config';
import { showableFile, webUrl } from 'core/guards';
import { readNotices } from 'core/vibecoder';
import { tail } from 'helpers';
import { prepareImage, thumbnail } from 'technicals/images';
import { loadConfig, updateAgent } from 'app/settings';
import { state } from 'app/state';
import { conversationShown, deliverPending, openConversation } from 'app/windows';
import { agents, CLAUDE_MISSING, isBusy, launchOptions, liveViewAgent, pushAgents, sendToAgent, sessions, viewAgent } from './agents';
import { refreshVibe } from './vibecoder';

const CONV_PROGRESS_MS = 800;
let progressTimer: ReturnType<typeof setTimeout> | null = null;
const TAIL_BYTES = 16384;

// La fin d'un fichier de sortie (ses 16 derniers Ko) ; null s'il manque ou ne
// se lit pas : le fil n'attend pas (I-29).
function readTail(file: string) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const buf = Buffer.alloc(Math.min(size, TAIL_BYTES));
      fs.readSync(fd, buf, 0, buf.length, size - buf.length);
      return tail(buf.toString('utf8'), 40, 4000);
    } finally { fs.closeSync(fd); }
  } catch { return null; }
}

// Relit la conversation affichée et l'envoie au panneau (à son ouverture, puis
// à chaque changement d'état d'un agent).
export async function refreshConversation() {
  if (!state.panel || !state.convView) return;
  const seq = ++state.convSeq;
  const cfg = loadConfig();
  const agent = viewAgent(cfg);
  if (!agent) { // agent retiré : le premier qui reste, sinon l'accueil
    const next = agentList(cfg)[0];
    if (next) openConversation(next.id);
    else { state.convView = null; state.convThread = []; pushAgents(); }
    return;
  }
  const view = { ...state.convView };
  const sid = view.sessionId || agent.sessionId;
  const st = agents.state(agent.id);
  const [title, thread] = await Promise.all([sid ? sessions.sessionTitle(agent, sid) : '', sessions.thread(agent, sid)]);
  if (!state.panel || seq !== state.convSeq) return;
  // La sortie d'une commande locale (« /context »…) n'est pas dans la
  // transcription : on la reprend de la dernière réponse, après la commande.
  const reply = agents.lastReply(agent.id);
  const lastMsg = thread[thread.length - 1];
  if (!view.sessionId && reply && lastMsg && lastMsg.role === 'user' && lastMsg.text.startsWith('/')
    && reply.asked.trim() === lastMsg.text) {
    thread.push({ role: 'system', kind: 'output', text: reply.text, time: lastMsg.time });
  }
  // Votre message, aussitôt envoyé : la transcription ne l'écrit qu'une fois
  // Claude Code lancé.
  const shown = view.sessionId ? thread : withSent(thread, agents.sent(agent.id), agents.state(agent.id).since);
  state.convThread = shown;
  // Le contexte : occupé (dernière réponse, sinon dernière sonde) sur la taille
  // de la fenêtre (connue après un tour ou une sonde, retenue par agent).
  if (st.contextWindow && st.contextWindow !== agent.contextWindow) updateAgent(agent.id, { contextWindow: st.contextWindow });
  const contextUsed = Number.isFinite(shown.contextTokens) ? shown.contextTokens : st.contextUsed;
  const pending = view.sessionId ? null : agents.pendingPermission(agent.id);
  // Les tâches de fond : celles de la conversation en cours seulement.
  const tasks = view.sessionId ? undefined : taskViews(agents.tasks(agent.id), agent.dir, readTail);
  state.panel.webContents.send('conv:thread', {
    context: { used: Number.isFinite(contextUsed) ? contextUsed : null, max: st.contextWindow || agent.contextWindow || 200000 },
    key: view.sessionId ? `${agent.id}:${view.sessionId}` : agent.id, live: !view.sessionId,
    name: agent.name, color: agentColor(agent, cfg), dir: agent.dir, title, status: st.status, since: st.since,
    // La demande d'autorisation de l'agent, à valider dans le fil.
    permission: pending ? permissionView(agent.name, pending) : null,
    tasks,
    messages: shown.map((m) => {
      const { text, selection: context, files } = m.role === 'user' ? splitComposed(m.text) : { text: m.text, selection: '', files: [] };
      const notices = m.role === 'user' ? readNotices(m.text) : null;
      return {
        ...(notices && { notices }),
        role: m.role, kind: 'kind' in m ? m.kind : null, text, context, files, time: m.time || null, audio: 'audio' in m && !!m.audio,
        images: ('images' in m ? m.images : []).map(thumbnail).filter(Boolean),
        tools: ('tools' in m ? m.tools : []).map((t) => toolSummary(agent.dir, t.tool, t.input)),
      };
    }),
  });
  // Une tâche tourne, panneau visible : sa sortie et son temps suivent, au rythme du fil.
  if (tasks?.some((t) => t.status === 'running') && conversationShown()) conversationProgress();
  deliverPending();
  refreshVibe(); // l'agent en VibeCoder : son relevé suit (null sinon)
}

// Pendant un tour, le fil suit l'agent (texte, outils) : au plus un
// rafraîchissement par CONV_PROGRESS_MS, la transcription étant relue en entier.
export function conversationProgress() {
  if (!state.panel || progressTimer) return;
  progressTimer = setTimeout(() => { progressTimer = null; refreshConversation(); }, CONV_PROGRESS_MS);
}

/* ---- Ce que demande le panneau ------------------------------------------- */

// La page est prête : sa conversation (et, un agent en VibeCoder, son premier
// relevé : un clic n'arrive jamais avant lui), puis ce qui l'attendait (le
// focus du champ). Ce qui attend n'est remis qu'avec une conversation envoyée
// (refreshConversation) : devancé par un rafraîchissement plus récent, celui-ci
// n'envoie rien, et le focus arriverait avant le fil.
export async function panelReady() {
  state.convReady = true;
  await refreshConversation();
  await refreshVibe({ now: true });   // l'agent en VibeCoder : prêt quand son premier relevé est là
  if (state.convNotice) state.panel!.webContents.send('conv:notice', state.convNotice);
}

// Un lien d'un message s'ouvre dans le navigateur — et seulement une adresse web.
export function openLink(url: unknown) {
  const href = webUrl(url);
  if (href) shell.openExternal(href);
}

// Fichier joint à un message : montré dans le gestionnaire de fichiers, jamais
// ouvert (un script se lancerait).
export function showFile(file: unknown) {
  if (showableFile(file, fs.existsSync)) shell.showItemInFolder(file);
}

// Un brouillon (texte et pièces jointes) lu sur le disque et borné : { message } ou { error } ; aussi pour les
// pièces d'une action de VibeCoder.
export function prepareMessage(draft: unknown) {
  const ready = prepareDraft(draft, { prepareImage, files: { size: (p) => fs.statSync(p).size, read: (p) => fs.readFileSync(p) } });
  return 'message' in ready ? { message: ready.message } : { error: ready.error };
}

// Champ de saisie : un message à l'agent affiché (sa session en cours), avec
// les pièces jointes du champ (glissées, collées, ou choisies par le trombone).
export function sendDraft(draft: unknown) {
  const cfg = loadConfig();
  const agent = liveViewAgent(cfg);
  if (!agent) return { ok: false, error: 'Ancienne conversation : reprenez-la pour lui écrire.' };
  const ready = prepareMessage(draft);
  return 'error' in ready ? { ok: false, error: ready.error } : sendToAgent(agent, ready.message, cfg);
}

// Réponse à une demande affichée dans le fil : seulement pour l'agent affiché,
// et seulement à la demande que l'utilisateur a sous les yeux (`key`, I-15).
export function answerPermission(decision: unknown, key: unknown) {
  const agent = liveViewAgent();
  if (!agent || (decision !== 'allow' && decision !== 'always' && decision !== 'deny') || !Number.isInteger(key)) return;
  agents.answer(agent.id, decision, key as number);
  pushAgents();
}

// La jauge du contexte, cliquée (ou « / » tapé dans le champ) : le détail du
// contexte et les commandes de l'agent, par la sonde.
export async function probeAgent() {
  const agent = viewAgent();
  if (!agent) return { error: 'Aucun agent.' };
  const cfg = loadConfig();
  try {
    const { context: c, commands } = await agents.probe(agent, launchOptions(agent, cfg));
    if (c && c.maxTokens) updateAgent(agent.id, { contextWindow: c.maxTokens });
    refreshConversation(); // la jauge suit la mesure
    return {
      context: c && {
        total: c.totalTokens, max: c.maxTokens, percentage: c.percentage, model: c.model,
        categories: (c.categories || []).map(({ name, tokens, kind, color }: Record<string, unknown>) => ({ name, tokens, kind, color })),
        memoryFiles: (c.memoryFiles || []).map(({ path: file, tokens }: { path: string; tokens: number }) => ({ path: relativeTo(agent.dir, file), tokens })),
      },
      commands: (commands || []).map(({ name, description, argumentHint }) => ({ name, description, argumentHint })),
    };
  } catch (err) {
    return { error: err instanceof Error && err.message === 'notInstalled' ? CLAUDE_MISSING : 'Claude Code n\'a pas répondu.' };
  }
}

// Historique du dossier de l'agent affiché.
export async function history() {
  const agent = viewAgent();
  if (!agent) return [];
  return (await sessions.sessions(agent)).map((s) => ({ ...s, current: s.sessionId === agent.sessionId }));
}

// Ouvrir une session de l'historique : seulement une session de CE dossier.
export async function openSession(sessionId: unknown) {
  const agent = viewAgent();
  if (!agent || typeof sessionId !== 'string' || !(await sessions.sessions(agent)).some((s) => s.sessionId === sessionId)) return;
  openConversation(agent.id, { sessionId });
}

// Ancienne conversation affichée : revenir à la conversation en cours…
export function currentSession() {
  const agent = viewAgent();
  if (agent) openConversation(agent.id);
}

// … ou la reprendre : elle redevient la session en cours de l'agent (la
// précédente reste dans l'historique).
export function resumeSession() {
  const agent = viewAgent();
  if (!agent || !state.convView!.sessionId || isBusy(agent.id)) return;
  updateAgent(agent.id, { sessionId: state.convView!.sessionId });
  agents.forgetReply(agent.id); // sa « dernière réponse » était celle de l'autre session
  agents.close(agent.id); // son processus portait l'autre session : le prochain message en relance un
  openConversation(agent.id);
}
