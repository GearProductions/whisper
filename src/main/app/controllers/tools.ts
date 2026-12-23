/** tools — les outils que l'appli donne à l'agent (un serveur MCP « vibecoder »
 *  dans notre processus, un par Claude Code lancé) : screen (ce que la fenêtre
 *  montre de son projet, avec les erreurs des panneaux et de la disposition),
 *  capture (l'image de la fenêtre), journal (ce qui s'est passé sur la branche), log et process (les commandes du projet),
 *  worktree (un ticket de plus, à côté), guide (montrer un contrôle de la fenêtre
 *  à l'utilisateur, ou un passage de la note). Lire et montrer sont accordés d'office ; lancer un
 *  processus ou créer un worktree passe par le mode de l'agent.
 *  Ne connaît pas : la page.
 *  Utilisé par : controllers/agents. */
import { z } from 'zod';
import type { AgentConfig, Sdk, SdkMessage, ToolResult } from 'core/agents';
import { agentList, type Config } from 'core/config';
import { okRef } from 'helpers';
import { CONTROLS, flat, parseSteps, STEP_TEXT_MAX, STEPS_MAX } from 'shared/guide';
import { BLOCKS } from 'shared/layout';
import { loadConfig } from 'app/settings';
import { state } from 'app/state';
import { conversationShown } from 'app/windows';
import { sendToAgent } from './agents';
import { journalDigest } from './journal';
import { freshMetrics } from './metrics';
import { newWorktree } from './ops';
import { layoutPath } from './panels';
import { familyFile, processOp, processView } from './processes';
import { refreshVibe, survey } from './survey';

const SERVER = 'vibecoder';
const CAPTURE_WIDTH = 1600;
const CAPTURE_MS = 5000;

const text = (value: unknown): ToolResult => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }] });
const failed = (why: string): ToolResult => ({ ...text(why), isError: true });

async function screen(agent: AgentConfig, cfg: Config): Promise<ToolResult> {
  const v = await survey(agent, cfg);
  return text({
    shown: state.convView?.agentId === agent.id && conversationShown(), theme: cfg.vibeTheme,
    branch: v.repo?.branch ?? v.error, base: v.repo?.base, note: v.note?.path ?? null,
    artifacts: { folder: v.artifactsDir, files: v.artifacts.length },
    layout: { file: layoutPath(agent), error: v.layoutError, ...v.layout },
    panels: v.panels.map(({ name, title, shipped, error }) => ({ name, title, shipped, error })),
    processes: { file: familyFile(agent, cfg), commands: v.processes.map(({ name, run, status, exit }) => ({ name, run, status, exit })) },
  });
}

// Pourquoi l'utilisateur ne voit pas cet agent ; null : il l'a sous les yeux.
const unseen = (agent: AgentConfig) => (!conversationShown() || state.panel!.isMinimized() ? 'The window is hidden or minimized.'
  : state.convView?.agentId !== agent.id ? 'The window shows another agent: ask the user to come back to this one.' : null);

async function guide(agent: AgentConfig, raw: unknown, cfg: Config): Promise<ToolResult> {
  const why = unseen(agent);
  if (why) return failed(why);
  const read = parseSteps(raw);
  if (!read.ok) return failed(read.error);
  if (read.steps.some((s) => s.quote)) {
    const note = flat((await survey(agent, cfg)).note?.text ?? '');
    const lost = read.steps.findIndex((s) => s.quote && !note.includes(flat(s.quote)));
    if (lost >= 0) return failed(`steps[${lost}]: ${note ? 'this passage is not in the note: copy it word for word' : 'this branch has no note'}`);
    await refreshVibe({ now: true });   // la page a la note qu'on vient de vérifier
    const gone = unseen(agent);
    if (gone) return failed(gone);
  }
  state.panel!.webContents.send('conv:guide', read.steps);
  return text('On screen: the user goes through it at their own pace.');
}

async function capture(agent: AgentConfig): Promise<ToolResult> {
  const why = unseen(agent);
  if (why) return failed(why);
  const image = await Promise.race([
    state.panel!.webContents.capturePage(), new Promise<null>((ok) => { setTimeout(() => ok(null), CAPTURE_MS); })]);
  if (!image || image.isEmpty()) return failed('The window could not be captured.');
  const small = image.getSize().width > CAPTURE_WIDTH ? image.resize({ width: CAPTURE_WIDTH }) : image;
  return { content: [{ type: 'image', data: small.toPNG().toString('base64'), mimeType: 'image/png' }] };
}

const log = (agent: AgentConfig, cfg: Config, name: string): ToolResult => {
  const p = processView(agent, cfg).processes.find((x) => x.name === name);
  return p ? text(`${p.name}: ${p.status}${p.exit === null ? '' : ` (exit ${p.exit})`}\n\n${p.log || '(no output)'}`) : failed(`No command named "${name}": see screen.`);
};

// Les options du SDK pour l'agent `id`, relu dans la config à chaque appel.
export function agentTools(sdk: Sdk, id: string): SdkMessage {
  if (!sdk.tool || !sdk.createSdkMcpServer) return {};
  const run = (body: (agent: AgentConfig, cfg: Config, args: any) => Promise<ToolResult> | ToolResult) => async (args: unknown) => {
    const cfg = loadConfig();
    const agent = agentList(cfg).find((a) => a.id === id);
    try { return agent ? await body(agent, cfg, args) : failed('This agent is no longer in the app.'); } catch (err) { return failed((err as Error).message); }
  };
  const tools = [
    sdk.tool('screen', 'What VibeCoder shows of this project: branch, note, layout and its file, panels with their errors, processes and their file.', {}, run(screen)),
    sdk.tool('capture', 'A picture of the VibeCoder window, to check a panel or a layout you wrote.', {}, run(capture)),
    sdk.tool('guide', 'Show the user where something is in the VibeCoder window, or how to do it: a ring on each control in turn and a short text. It opens what hides the control and does nothing else: the user clicks. Order the steps as they would do it. With the target "note" and a quote, the ring goes on that passage of the ticket note: to walk the user through it, or show what you are talking about.',
      { steps: z.array(z.object({
        target: z.string().describe(`a block (${BLOCKS.join(', ')}, panel:<name>) or a control:\n${Object.entries(CONTROLS).map(([id, what]) => `${id}: ${what}`).join('\n')}`),
        text: z.string().describe(`one or two sentences, in the user's language, plain text; the ring shows the control: do not quote its label; ${STEP_TEXT_MAX} characters at most`),
        quote: z.string().optional().describe('with the target "note" only: the passage to show, copied word for word from the note (a title, a sentence, a list item)'),
      })).describe(`1 to ${STEPS_MAX} steps`) },
      run((agent, cfg, { steps }) => guide(agent, steps, cfg))),
    sdk.tool('journal', 'What happened on this branch so far, across its conversations and subagents, even those Claude Code has erased: by request of the user, the skills, the questions and their answers, the files changed, the commands that failed. A digest, and the file that holds every event. For an audit, or to know what was already done or decided.', {},
      run(async (agent) => { await freshMetrics(); return text(journalDigest(agent)); })),
    sdk.tool('log', 'The end of the output of one of the project\'s processes.', { name: z.string() }, run((agent, cfg, { name }) => log(agent, cfg, name))),
    sdk.tool('process', 'Start, stop or restart one of the project\'s processes.', { name: z.string(), op: z.enum(['start', 'stop', 'restart']) },
      run(async (agent, cfg, { name, op }) => {
        const why = await processOp(agent, cfg, name, op);
        void refreshVibe({ now: true });
        return why ? failed(why) : text(`${name}: ${op} done; read its log to check.`);
      })),
    sdk.tool('worktree', 'Create a branch in a new git worktree, set it up with the project\'s recipe, and open its agent in the app\'s list.',
      { branch: z.string().describe('the new branch'), start: z.string().optional().describe('where it starts; the base branch by default'),
        message: z.string().optional().describe('the ticket, handed to its agent as a first message: it starts at once') },
      run(async (agent, cfg, { branch, start = '', message }) => {
        if (!okRef(branch)) return failed('Branch name refused.');
        const r = await newWorktree(agent, branch, start, cfg);
        if (!r.ok || !r.child) return failed(r.line);
        const sent = message ? sendToAgent(r.child, { text: message }, loadConfig()) : null;
        return text(`Worktree ready: ${r.detail}. ${!sent ? 'Its agent waits for the user.' : sent.ok ? 'Its agent has started.' : sent.error}`);
      })),
  ];
  return {
    mcpServers: { [SERVER]: sdk.createSdkMcpServer({ name: SERVER, version: '1.0.0', tools }) },
    allowedTools: ['screen', 'capture', 'guide', 'journal', 'log'].map((t) => `mcp__${SERVER}__${t}`),
  };
}
