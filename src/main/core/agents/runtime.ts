/** runtime — les agents au travail. Un processus Claude Code par agent, lancé
 *  au premier message et gardé entre les tours : les messages suivants passent
 *  par son entrée (une file ouverte tant qu'il vit). Une tâche de fond survit
 *  ainsi au tour qui l'a lancée ; sa notification fait parfois repartir
 *  l'agent de lui-même : c'est un tour comme un autre, dont la réponse arrive
 *  non lue. Le statut (au travail, au repos) suit ce que Claude Code dit de
 *  lui-même (system/session_state_changed, CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS
 *  posée par app/lifecycle) : `running` → working (asking gardé tant que la file
 *  n'est pas vide ; remplace error), `idle` → idle hors tour seulement (error
 *  gardé ; un `idle` en retard ne ferme pas un tour rouvert par send). Le tour,
 *  lui, s'ouvre toujours au premier `assistant` hors tour, qui pose working lui
 *  aussi (sauf asking : Claude Code n'envoie pas de `running` entre deux tours
 *  qu'il enchaîne, même après une erreur ou une interruption), et se ferme au
 *  `result`.
 *  Repli par processus (Proc.states) : tant qu'il n'a envoyé aucun message
 *  d'état, le statut se pose comme avant, au premier `assistant` et au `result`.
 *  Processus fini sans tour ouvert : idle (error gardé).
 *  Le premier processus crée la session, les suivants la reprennent
 *  (`resume`). Ce qu'un processus vivant ne peut pas changer (dossier, effort,
 *  consigne, commande, plugins, dossiers en plus : launchKey)
 *  le fait relancer au message suivant.
 *
 *  Mode « manuel » : l'agent demande l'autorisation avant d'agir (canUseTool) ;
 *  la demande remonte à l'appli, qui répond par answer(). Plusieurs demandes
 *  peuvent arriver à la fois (outils lancés en parallèle) : elles attendent en
 *  FILE et se montrent l'une après l'autre. Une demande sans réponse bloque
 *  Claude Code indéfiniment : aucune ne doit se perdre (I-17).
 *
 *  Trois sortes de demandes : une autorisation, des questions
 *  (AskUserQuestion : les réponses du formulaire repartent dans updatedInput),
 *  un plan à approuver (ExitPlanMode).
 *
 *  Le garde-fou (hooks.guard) est appelé avant chaque outil, quel que soit le
 *  mode : il refuse, ou fait demander ; ce que l'utilisateur a accordé n'est
 *  plus demandé tant que le processus vit (Proc.granted).
 *
 *  Un message pendant un tour (add) : poussé dans l'entrée avec un identifiant,
 *  Claude Code le lit à sa prochaine étape, ou en fait le tour suivant ;
 *  command_lifecycle dit quand. D'ici là il se retire (withdraw) ; un processus
 *  mort avant de l'avoir lu le laisse « lost » : jamais perdu sans le dire (I-64).
 *  Une question à part (aside, le /btw de Claude Code) : elle voit la conversation
 *  et n'y laisse rien, tour en cours ou non.
 *
 *  Le mode et le modèle changés s'appliquent aussitôt au processus, tour en
 *  cours ou non (setMode, setModel). Interrompre = demander à Claude Code
 *  d'arrêter son tour ; fermer = fermer son entrée ; on ne tue qu'en dernier
 *  recours.
 *  Ses tâches de fond sont tenues à jour d'après chaque message du flux (tasks) ;
 *  elles meurent avec lui. Un message d'un sous-agent (parent_tool_use_id) n'ouvre
 *  jamais de tour : l'agent qui a fini le sien reste au repos, joignable.
 *  Les demandes d'autorisation en échec sont comptées d'après les tool_result en
 *  erreur dont le texte commence par « Tool permission request failed ».
 *  Ne connaît pas : Electron, les fenêtres ; SDK, lancement et journal injectés.
 *  Utilisé par : app/controllers (agents, conversation), app/lifecycle. */
import { randomUUID } from 'node:crypto';
import type { Answers } from 'shared/bridge';
import { say } from 'helpers';
import { createQueue, type AsyncQueue } from 'helpers/async-queue';
import { AUDIO_RULES, EDIT_TOOLS, MODES } from './constants';
import { failureText, isLost, limitOf, type Limit } from './failure';
import { guardHooks, launchKey, queryOptions, userMessage } from './options';
import { describeRules, sessionRules, type SessionRule } from './permissions';
import { shortTarget, splitReply } from './reply';
import { applyTaskEvent, EMPTY_LOG, resultText, runningTasks, type TaskLog } from './tasks';
import type { AgentConfig, Guard, JournalFn, Launch, OutgoingMessage, Queued, Sdk, SdkMessage, SdkQuery, TurnHooks } from './types';

export type AgentStatus = 'idle' | 'working' | 'asking' | 'error';
// lost : la conversation reprise n'existe plus.
export type Reply = { text: string; audio: string; error?: boolean; lost?: boolean; asked: string };
type Response = Record<string, unknown>;
type Pending = { key: number; toolUseId?: string; tool: string; input: unknown; reason?: string; rules: SessionRule[]; resolve: (r: Response) => void; at: number };
// Le processus de l'agent : `input` son entrée, `key` sa launchKey, `ended` sa
// fin, `states` : il a envoyé au moins un message d'état (session_state_changed), le
// statut le suit. Le garde-fou : `asked` ce qu'il a fait demander (par appel d'outil),
// `granted` ce que l'utilisateur a accordé.
type Proc = { id: string; query: SdkQuery; input: AsyncQueue<SdkMessage>; abort: AbortController; key: string; ended: Promise<void>; states?: boolean; asked: Map<string, string>; granted: Set<string> };
// Le tour en cours : `asked` le message envoyé ('' : tour commencé par l'agent), `before` les demandes qui l'attendaient déjà.
type Turn = { asked: string; since: number; before: Pending[]; resolve: () => void; permissionFailures: number; interrupted: boolean };
type Runtime = {
  status: AgentStatus;
  process: Proc | null;
  turn: Turn | null;
  hooks: TurnHooks | null; // ceux du dernier send : le processus les sert entre les tours
  pending: Pending[];
  last: Reply | null;
  sent?: OutgoingMessage | null;
  queue: Queued[]; // les messages envoyés pendant qu'il travaille
  unread: boolean;
  limit?: Limit | null; // la limite d'usage atteinte, d'après son dernier message
  name?: string;
  contextWindow?: number | null;
  contextUsed?: number | null;
  tasks: TaskLog; // ses tâches de fond, d'après le flux du processus
};

export type RuntimeDeps = {
  loadSdk(): Promise<Sdk>;
  launcher(command: unknown): Launch | null;
  journal: JournalFn;
};

const INTERRUPT_GRACE_MS = 5000;
// Le début du texte d'un tool_result en erreur quand Claude Code n'a pas pu demander l'autorisation.
const PERMISSION_FAILED = 'Tool permission request failed';

const PROBE_MS = 30000;

// Ce que Claude Code n'a pas lu, et ne lira plus.
const unread = (queue: Queued[]): Queued[] => queue.filter((q) => q.state !== 'read').map((q) => ({ ...q, state: 'lost' }));

export function createAgentRuntime({ loadSdk, launcher, journal }: RuntimeDeps) {
  // id → état ; `pending` : la file des demandes d'autorisation, la plus ancienne en tête.
  const runtime = new Map<string, Runtime>();
  const closing = new Set<Promise<void>>(); // processus en train de sortir (cf. close) : la fermeture de l'appli les attend
  let nextKey = 1; // numéro des demandes d'autorisation (cf. answer)

  const rt = (id: string) => {
    if (!runtime.has(id)) runtime.set(id, { status: 'idle', process: null, turn: null, hooks: null, pending: [], last: null, queue: [], unread: false, tasks: EMPTY_LOG });
    return runtime.get(id)!;
  };
  const changed = (r: Runtime) => { if (r.hooks) r.hooks.onChange(); };

  // `since` : début du tour en cours (ms), pour le temps écoulé ; `contextWindow` :
  // la taille de la fenêtre de contexte, connue après un tour (ou une sonde).
  // `contextUsed` : le contexte occupé selon la dernière sonde (cf. probe).
  const state = (id: string) => {
    const r = rt(id);
    return {
      status: r.status, unread: r.unread, hasReply: !!r.last, since: r.turn ? r.turn.since : null,
      contextWindow: r.contextWindow || null, contextUsed: Number.isFinite(r.contextUsed) ? r.contextUsed! : null,
      tasks: runningTasks(r.tasks),
    };
  };

  // Retire `p` de la file et répond à Claude Code. false si déjà réglée.
  function settle(r: Runtime, p: Pending, response: Response) {
    const i = r.pending.indexOf(p);
    if (i < 0) return false;
    r.pending.splice(i, 1);
    if (r.status === 'asking' && !r.pending.length) r.status = 'working';
    p.resolve(response);
    return true;
  }

  // Une demande d'autorisation : en file. Claude Code peut l'annuler lui-même
  // (`signal` : outil abandonné, tour interrompu) — elle quitte alors la file.
  // Une par processus ; prévient par les hooks du dernier send.
  const asker = (r: Runtime, id: string) => (tool: string, input: unknown, { suggestions, signal, toolUseID, decisionReason }: { suggestions?: unknown; signal?: AbortSignal; toolUseID?: string; decisionReason?: string } = {}) => new Promise<Response>((resolve) => {
    const reason = decisionReason === 'This command requires approval' ? undefined : decisionReason;   // ne dit que ce que la demande dit déjà
    const p: Pending = { key: nextKey++, toolUseId: toolUseID, tool, input, reason, rules: sessionRules(suggestions), resolve, at: Date.now() };
    const who = { id, name: r.name };
    r.pending.push(p);
    r.status = 'asking';
    journal(who, 'autorisation demandée', `${tool} ${shortTarget(input)} (${r.pending.length} en attente)${reason ? `, raison : ${reason}` : ''}`);
    if (signal) {
      signal.addEventListener('abort', () => {
        const head = r.pending[0] === p;
        if (!settle(r, p, { behavior: 'deny', message: 'Annulé.' })) return;
        journal(who, 'autorisation annulée par Claude Code', `${tool} ${shortTarget(input)}`);
        changed(r);
        if (head && r.pending[0]) r.hooks!.onPermission(r.pending[0]); // la suivante prend sa place
      }, { once: true });
    }
    changed(r);
    // Le panneau montre la tête de file : on ne prévient que pour la première.
    if (r.pending[0] === p) r.hooks!.onPermission({ tool, input });
  });

  // `before` : les demandes d'autorisation d'avant ce tour (une tâche de fond) : elles lui survivent, et l'état reste asking.
  function begin(r: Runtime, id: string, asked: string, resolve: () => void, before: Pending[] = []) {
    r.turn = { asked, since: Date.now(), before, resolve, permissionFailures: 0, interrupted: false };
    if (!before.length) r.status = 'working';
    journal({ id, name: r.name }, 'tour commencé', asked ? '' : 'par l\'agent lui-même (tâche de fond)');
    changed(r);
  }

  // Fin du tour en cours : `reply` la réponse, ou `failure` la raison de l'échec, `detail` ce qu'en dit Claude Code.
  function end(r: Runtime, id: string, reply: string | null, failure: string | null, detail = '') {
    const t = r.turn!;
    r.turn = null;
    // Interrompu à notre demande : Claude Code finit son tour par une erreur ou
    // une réponse partielle, c'est une interruption.
    if (t.interrupted) { failure = 'interrupted'; reply = null; }
    // Fin du tour : une demande de ce tour restée sans réponse n'a plus d'objet ; celle d'une tâche de fond, d'avant lui, attend encore.
    for (const p of r.pending.filter((x) => !t.before.includes(x))) settle(r, p, { behavior: 'deny', message: 'Tour terminé.' });
    journal({ id, name: r.name }, 'tour fini', `${reply !== null ? 'réponse' : `${failure}${detail && ` (${detail.slice(0, 200)})`}`} en ${Math.round((Date.now() - t.since) / 1000)} s`
      + `${t.permissionFailures ? `, ${t.permissionFailures} demande(s) d'autorisation en échec` : ''}`);
    r.sent = null;
    r.queue = r.queue.filter((q) => q.state !== 'read'); // la transcription les a
    const { asked } = t;
    // Après /compact, la dernière mesure du contexte ne vaut plus.
    if (/^\/compact\b/.test(asked)) r.contextUsed = null;
    // Une commande sans réponse écrite (/compact…) : on dit qu'elle est faite.
    if (reply === '' && /^\//.test(asked)) reply = `${asked.split(/\s/)[0]}${say({ fr: ' : fait.', en: ': done.' })}`;
    if (reply !== null) {
      r.last = { ...splitReply(reply), asked };
      // Dit dans la réponse elle-même qu'une action n'a pas pu être autorisée.
      if (t.permissionFailures) {
        r.last.text += `\n\n⚠ ${say({
          fr: `${t.permissionFailures} demande(s) d'autorisation n'ont pas pu aboutir : l'agent n'a pas pu faire ces actions (détails dans le journal des agents).`,
          en: `${t.permissionFailures} permission request(s) could not get through: the agent could not do these actions (details in the agents' journal).`,
        })}`;
      }
      if (!r.process?.states) r.status = 'idle'; // sinon, `idle` viendra (ou running, si Claude Code enchaîne)
    } else {
      const text = failureText(failure ?? '', detail, r.limit ?? null, Date.now());
      r.last = { text, audio: text, error: true, asked, ...(isLost(detail) ? { lost: true } : {}) };
      r.status = failure === 'interrupted' ? 'idle' : 'error';
    }
    if (r.pending.length) r.status = 'asking';
    r.unread = true;
    changed(r);
    t.resolve();
  }

  // Lit le processus jusqu'à sa fin. Mort (de lui-même, fermé ou tué), il est
  // oublié : le message suivant en relance un.
  async function loop(r: Runtime, id: string, proc: Proc) {
    let failure = say({ fr: 'erreur', en: 'error' });
    try {
      for await (const m of proc.query) {
        const before = runningTasks(r.tasks);
        r.tasks = applyTaskEvent(r.tasks, m, Date.now());
        if (runningTasks(r.tasks) !== before) changed(r); // les robots suivent
        if (m.type === 'system' && m.subtype === 'init' && m.session_id) r.hooks!.onSession(m.session_id);
        // Un message envoyé pendant le tour vient d'être lu ; hors tour, c'est lui qui en ouvre un.
        if (m.type === 'command_lifecycle' && m.state === 'started') {
          const q = r.queue.find((x) => x.uuid === m.command_uuid && x.state === 'waiting');
          if (q) {
            q.state = 'read';
            if (r.turn) changed(r);
            else begin(r, id, q.message.text || '', () => {}, [...r.pending]);
          }
        }
        // L'agent repart sans message de notre part (une tâche de fond l'a notifié). Un message d'un sous-agent
        // (parent_tool_use_id) n'est pas l'agent : il travaille en fond, l'agent reste joignable (note 0.15.0-stabilisation).
        if (m.type === 'assistant' && !r.turn && !m.parent_tool_use_id) begin(r, id, '', () => {}, [...r.pending]);
        // Le statut suit Claude Code : running → working (asking gardé tant que des demandes attendent), idle → idle (error gardé).
        if (m.type === 'system' && m.subtype === 'session_state_changed') {
          proc.states = true;
          if (m.state === 'running' && !r.pending.length) r.status = 'working';
          else if (m.state === 'idle' && r.status === 'working' && !r.turn) r.status = 'idle';
          changed(r);
        }
        if (m.type === 'assistant' || m.type === 'user') r.hooks!.onProgress?.();
        // Un outil refusé faute d'avoir pu demander l'autorisation (Claude Code ne
        // reçoit plus les réponses) : à signaler, c'est le symptôme d'un blocage.
        // Seul un résultat en erreur dont le texte COMMENCE par la phrase compte :
        // un agent qui la lit dans le code ou le journal, ou une sortie en erreur
        // qui la cite plus loin, ne signalent rien.
        if (m.type === 'user' && r.turn && Array.isArray(m.message && m.message.content)) {
          for (const b of m.message.content) {
            const text = b && b.type === 'tool_result' && b.is_error === true ? resultText(b.content) : '';
            if (text.startsWith(PERMISSION_FAILED) && !r.turn.interrupted && !proc.abort.signal.aborted) {
              r.turn.permissionFailures++;
              journal({ id, name: r.name }, 'ÉCHEC d\'une demande d\'autorisation', text.slice(0, 200));
            }
          }
        }
        if (m.type === 'rate_limit_event') r.limit = limitOf(m.rate_limit_info);
        if (m.type === 'result') {
          const windows = Object.values((m.modelUsage || {}) as Record<string, SdkMessage>).map((u) => u.contextWindow).filter(Number.isFinite);
          if (windows.length) r.contextWindow = Math.max(...windows);
          if (!r.turn) continue;
          if (m.subtype === 'success' && !m.is_error) end(r, id, m.result, null);
          else end(r, id, null, m.subtype === 'success' ? String(m.result || say({ fr: 'erreur', en: 'error' })) : m.subtype, Array.isArray(m.errors) ? m.errors.join('\n') : '');
        }
      }
    } catch (err) {
      failure = (err instanceof Error && err.message) || failure;
    }
    if (r.process === proc) { // ses tâches de fond meurent avec lui, et ce qu'il n'avait pas lu
      r.process = null;
      r.tasks = EMPTY_LOG;
      r.queue = unread(r.queue);
    }
    journal({ id, name: r.name }, 'processus terminé', proc.abort.signal.aborted ? 'tué' : '');
    if (r.turn) end(r, id, null, proc.abort.signal.aborted ? 'interrupted' : failure);
    else {
      if (r.status === 'working') r.status = 'idle'; // un running resté sans idle
      changed(r);
    }
  }

  // Le processus de l'agent, à jour de ses réglages, lancé s'il n'y en a pas. Rejette 'notInstalled'.
  // `instructions` : la consigne ajoutée au prompt système (AUDIO_RULES par défaut ; '' : aucune).
  async function prepare(agent: AgentConfig, hooks: TurnHooks): Promise<Proc> {
    const { command, instructions = AUDIO_RULES } = hooks;
    const r = rt(agent.id);
    const launch = launcher(command);
    if (!launch) throw new Error('notInstalled');
    const sdk = await loadSdk();
    r.hooks = hooks;
    r.name = agent.name;
    const key = launchKey(agent, command, instructions, hooks);
    if (r.process && r.process.key !== key && !r.turn) await close(agent.id);
    if (r.process) {
      await r.process.query.setPermissionMode(agent.mode || 'default').catch(() => {});
      await r.process.query.setModel(agent.model || undefined).catch(() => {});
      if (hooks.language) await r.process.query.applyFlagSettings?.({ language: hooks.language }).catch(() => {});
    }
    if (!r.process) {
      const input = createQueue<SdkMessage>();
      const abort = new AbortController();
      const asked: Proc['asked'] = new Map();
      const granted: Proc['granted'] = new Set();
      // Le garde-fou du dernier send ; ce que l'utilisateur a déjà accordé passe.
      const guard: Guard = async (tool, args) => {
        const v = await r.hooks?.guard?.(tool, args);
        return v && 'ask' in v && granted.has(v.key) ? null : v ?? null;
      };
      const query = sdk.query({ prompt: input, options: {
        ...queryOptions(agent, launch, instructions, hooks), ...hooks.tools?.(sdk),
        ...(hooks.guard ? { hooks: guardHooks(guard, (id, what) => { if (what) asked.set(id, what); }) } : {}),
        abortController: abort, canUseTool: asker(r, agent.id),
      } });
      r.process = { id: agent.id, query, input, abort, key, ended: Promise.resolve(), asked, granted };
      r.process.ended = loop(r, agent.id, r.process); // Claude Code ne dit rien d'un tour avant son premier message
      journal(agent, 'processus lancé', `mode ${agent.mode || 'default'}${agent.sessionId ? `, reprise ${agent.sessionId.slice(0, 8)}` : ', nouvelle session'}`);
    }
    return r.process;
  }

  // Envoie `message` à l'agent. Résout quand le tour est fini ; rejette 'busy' (cf. add) ou 'notInstalled'.
  async function send(agent: AgentConfig, message: OutgoingMessage, hooks: TurnHooks) {
    const r = rt(agent.id);
    if (r.turn) throw new Error('busy');
    const proc = await prepare(agent, hooks);
    if (r.turn) throw new Error('busy'); // un autre send est passé pendant l'attente
    // Le message envoyé, gardé avec la réponse : une commande (« /context ») s'y
    // reconnaît (cf. app/controllers/conversation).
    r.sent = message; // affiché tant que la transcription ne l'a pas (cf. core/conversation)
    const done = new Promise<void>((resolve) => begin(r, agent.id, message.text || '', resolve));
    proc.input.push(userMessage(message));
    return done;
  }

  // Un message pendant que l'agent travaille : lu à sa prochaine étape. false : il ne travaille pas (cf. send).
  function add(id: string, message: OutgoingMessage) {
    const r = rt(id);
    if (!r.process || (!r.turn && r.status !== 'working' && r.status !== 'asking')) return false;
    const uuid = randomUUID();
    r.queue.push({ uuid, message, at: Date.now(), state: 'waiting' });
    r.process.input.push({ ...userMessage(message), uuid, priority: 'next' });
    journal({ id, name: r.name }, 'message pendant le tour');
    changed(r);
    return true;
  }

  // Retire un message que l'agent n'a pas lu. false : trop tard, ou inconnu.
  async function withdraw(id: string, uuid: string) {
    const r = rt(id);
    const q = r.queue.find((x) => x.uuid === uuid);
    if (!q || q.state === 'read') return false;
    if (q.state === 'waiting' && !(await r.process?.query.cancelAsyncMessage?.(uuid).catch(() => false))) return false;
    r.queue = r.queue.filter((x) => x !== q);
    changed(r);
    return true;
  }

  // Une question à part : sa réponse, null s'il n'y en a pas (ou si le processus meurt avant).
  async function aside(agent: AgentConfig, question: string, hooks: TurnHooks): Promise<string | null> {
    const proc = rt(agent.id).process ?? await prepare(agent, hooks);
    const said = await Promise.race([proc.query.askSideQuestion!(question), proc.ended.then(() => null)]);
    return said?.response ? splitReply(said.response).text : null;
  }

  // Réponse à la demande en tête de file : 'allow', 'always' (ne plus demander,
  // dans cette session, ce que décrivent les règles) ou 'deny'. `key` : le
  // numéro de la demande que l'utilisateur a sous les yeux ; si ce n'est plus la
  // tête de file (annulée entre-temps), rien n'est répondu (I-15). `answers` :
  // les réponses au formulaire d'AskUserQuestion, rendues à l'agent.
  function answer(id: string, decision: 'allow' | 'always' | 'deny', key?: number, answers?: Answers) {
    const r = rt(id);
    const p = r.pending[0];
    if (!p || (key !== undefined && p.key !== key)) return false;
    const asked = p.toolUseId ? r.process?.asked.get(p.toolUseId) : undefined;
    if (asked && decision !== 'deny') r.process!.granted.add(asked);
    const updatedInput = p.tool === 'AskUserQuestion' && answers ? { ...(p.input as object), answers } : p.input;
    settle(r, p, decision === 'deny' ? { behavior: 'deny', message: 'Refusé par l\'utilisateur.' }
      : { behavior: 'allow', updatedInput, ...(decision === 'always' && p.rules.length ? { updatedPermissions: p.rules } : {}) });
    journal({ id, name: r.name }, 'autorisation répondue', `${decision} ${p.tool} ${shortTarget(p.input)} après ${Math.round((Date.now() - p.at) / 1000)} s`
      + `${r.pending.length ? ` (${r.pending.length} encore en attente)` : ''}`);
    changed(r);
    return true;
  }

  // La demande en tête de file : `reason`, pourquoi elle se pose (le garde-fou, ou Claude Code) ; `always` liste ce que « Toujours autoriser »
  // accorderait, vide si rien à proposer ; `waiting` : combien attendent derrière.
  function pendingPermission(id: string) {
    const r = rt(id);
    const p = r.pending[0];
    if (!p) return null;
    return { key: p.key, tool: p.tool, input: p.input, reason: p.reason, always: describeRules(p.rules), waiting: r.pending.length - 1 };
  }

  // Mode changé : le processus le suit aussitôt, tour en cours ou non. Une
  // demande en attente que le nouveau mode n'aurait pas posée (modifier un
  // fichier, passé en « accepter les modifications ») est accordée, sauf celle du garde-fou.
  function setMode(id: string, mode: string) {
    const r = runtime.get(id);
    if (!r || !r.process || !MODES.some(([v]) => v === mode)) return;
    r.process.query.setPermissionMode(mode).catch(() => { /* processus fini entre-temps */ });
    if (mode !== 'acceptEdits') return;
    for (const p of r.pending.filter((x) => EDIT_TOOLS.has(x.tool) && !r.process!.asked.has(x.toolUseId ?? ''))) settle(r, p, { behavior: 'allow', updatedInput: p.input });
    changed(r);
  }

  // Modèle changé : pris en compte dès le prochain appel du processus.
  function setModel(id: string, model: string) {
    const r = runtime.get(id);
    if (r && r.process) r.process.query.setModel(model || undefined).catch(() => {});
  }

  // Interrompre : c'est Claude Code qui arrête son tour (query.interrupt), et
  // avec lui les commandes qu'il a lancées ; le processus, lui, reste.
  // Tuer le processus ne suffit pas : lancé par une commande enveloppe
  // (« distrobox enter dev -- claude »), seule l'enveloppe meurt — Claude Code et
  // sa commande continuent dans le conteneur, sans plus personne pour répondre à
  // ses demandes d'autorisation (« Stream closed »). On ne tue qu'en dernier
  // recours, s'il n'a pas obéi au bout de INTERRUPT_GRACE_MS (le message suivant
  // relance alors un processus).
  function interrupt(id: string) {
    const r = runtime.get(id);
    if (!r) return;
    for (const p of [...r.pending]) settle(r, p, { behavior: 'deny', message: 'Interrompu par l\'utilisateur.' });
    const { turn, process: proc } = r;
    if (!turn || !proc || turn.interrupted) return;
    turn.interrupted = true;
    journal({ id, name: r.name }, 'interruption demandée');
    proc.query.interrupt().catch(() => {});
    killLater(r, proc, () => r.turn === turn, 'interruption FORCÉE', `Claude Code n'a pas arrêté son tour en ${INTERRUPT_GRACE_MS / 1000} s : processus tué (une commande enveloppe peut lui survivre)`);
  }

  // Tue le processus après le délai de grâce, si `still()` dit qu'on l'attend encore.
  function killLater(r: Runtime, proc: Proc, still: () => boolean, event: string, detail: string) {
    const timer = setTimeout(() => {
      if (!still()) return; // Claude Code a obéi entre-temps
      journal({ id: proc.id, name: r.name }, event, detail);
      proc.abort.abort();
    }, INTERRUPT_GRACE_MS);
    timer.unref?.();
    return timer;
  }

  // Ferme le processus de l'agent : fin de son entrée, d'où Claude Code sort de
  // lui-même (comme la sonde) ; tué s'il est encore là après INTERRUPT_GRACE_MS.
  // Résout quand il est sorti. L'état de l'agent (dernière réponse…) est gardé.
  function close(id: string): Promise<void> {
    const r = runtime.get(id);
    const proc = r && r.process;
    if (!r || !proc) return Promise.resolve();
    if (r.turn) interrupt(id);
    proc.input.close();
    const timer = killLater(r, proc, () => r.process === proc, 'fermeture FORCÉE', `Claude Code n'est pas sorti en ${INTERRUPT_GRACE_MS / 1000} s : processus tué`);
    const ended = proc.ended.finally(() => { clearTimeout(timer); closing.delete(ended); });
    closing.add(ended);
    return ended;
  }

  // À la fermeture de l'appli : ferme tous les processus, et résout quand ils
  // sont sortis (ou peu après le délai de grâce, où ils ont été tués).
  function stop() {
    return Promise.race([
      Promise.all([...[...runtime.keys()].map(close), ...closing]).then(() => {}),
      new Promise<void>((ok) => { const t = setTimeout(ok, INTERRUPT_GRACE_MS + 1000); if (t.unref) t.unref(); }),
    ]);
  }

  async function askProbe(r: Runtime, q: SdkQuery) {
    const [commands, context] = await Promise.all([q.supportedCommands!(), q.getContextUsage!({ detail: 'full' })]);
    if (context && context.maxTokens) r.contextWindow = context.maxTokens;
    if (context && Number.isFinite(context.totalTokens)) r.contextUsed = context.totalTokens;
    return { commands: commands as SdkMessage[] | undefined, context };
  }

  // Les commandes de l'agent (« /compact », ses skills…) et le détail de son
  // contexte. Processus vivant : c'est à lui qu'on demande. Sinon, Claude Code
  // est lancé le temps des deux questions, sans message (avec les plugins et
  // dossiers d'un tour) : la conversation n'en est pas touchée. Lance
  // 'notInstalled' ou une erreur.
  async function probe(agent: AgentConfig, { command, instructions = AUDIO_RULES, plugins, dirs, language }: Pick<TurnHooks, 'command' | 'instructions' | 'plugins' | 'dirs' | 'language'> = {}) {
    const r = rt(agent.id);
    if (r.process) return askProbe(r, r.process.query);
    const launch = launcher(command);
    if (!launch) throw new Error('notInstalled');
    const sdk = await loadSdk();
    const held = createQueue<SdkMessage>(); // entrée vide, fermée à la fin : Claude Code sort
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), PROBE_MS);
    const q = sdk.query({ prompt: held, options: { ...queryOptions(agent, launch, instructions, { plugins, dirs, language }), abortController: abort } });
    try {
      return await askProbe(r, q);
    } finally {
      clearTimeout(timer);
      held.close();
      (async () => { try { for await (const _m of q) { /* Claude Code se ferme */ } } catch { /* déjà fermé */ } })();
    }
  }

  return {
    isAvailable: (command: unknown) => !!launcher(command),
    state,
    lastReply: (id: string) => rt(id).last,
    // Les tâches de fond de l'agent, finies comprises.
    tasks: (id: string) => rt(id).tasks,
    // Le message du tour en cours, null hors tour (à part de state : pas d'images dans l'état des robots).
    sent: (id: string) => rt(id).sent || null,
    // Les messages envoyés pendant qu'il travaille : pas encore lus, ou à peine.
    queued: (id: string) => rt(id).queue,
    markRead: (id: string) => { rt(id).unread = false; },
    // Session changée : la dernière réponse connue, et les tâches, étaient celles de l'autre ; ce qu'elle n'a pas lu reste à reprendre.
    forgetReply: (id: string) => { const r = rt(id); r.last = null; r.unread = false; r.tasks = EMPTY_LOG; r.queue = unread(r.queue); },
    // Un état neuf, sauf ce que l'agent n'avait pas lu : à reprendre.
    forget: (id: string) => { const queue = unread(rt(id).queue); void close(id); runtime.delete(id); if (queue.length) rt(id).queue = queue; },
    close,
    // Le nombre de processus vivants, ceux qui sortent compris.
    active: () => [...runtime.values()].filter((r) => r.process).length + closing.size,
    send,
    add,
    withdraw,
    aside,
    answer,
    pendingPermission,
    setMode,
    setModel,
    interrupt,
    stop,
    probe,
  };
}

