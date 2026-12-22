/** ops — les opérations que l'appli fait elle-même au clic, sans agent, par
 *  leur nom (VibeOpId) : git sur le dossier de l'agent affiché (récupérer,
 *  tirer, pousser, rebaser, changer de branche, en créer une), ses worktrees
 *  (créer, retirer), ses artefacts. Une à la fois par agent ; la dernière de
 *  chaque nom, en cours ou finie, au relevé (opsOf).
 *  Une branche ne vient que du dernier relevé, sauf un nom saisi (okRef) ; un
 *  worktree reste sur sa branche ; changer de branche demande un dossier propre
 *  et un agent au repos.
 *  Ne connaît pas : git (technicals/direct), les recettes (controllers/recipe).
 *  Utilisé par : app/ipc, controllers/survey. */
import type { SendResult, VibeLang, VibeOp, VibeOpArgs, VibeOpId, VibeView } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { vibeLang, type Config } from 'core/config';
import { agentParent } from 'core/family';
import { okRef } from 'helpers';
import { directGit, type DirectResult } from 'technicals/direct';
import { gitReader, gitRun } from 'technicals/git';
import { loadConfig } from 'app/settings';
import { openConversation } from 'app/windows';
import { isBusy, viewAgent } from './agents';
import { copyArtifacts, duplicateArtifacts, moveArtifacts, newArtifact, renameArtifact, trashArtifacts } from './artifact-ops';
import { addArtifacts, copyArtifact } from './artifacts';
import { agentPrefix } from './processes';
import { createWorktree } from './recipe';
import { lastView, refreshVibe } from './survey';
import { openChild, removeWorktreeChild, worktreeParent } from './worktrees';

const REFUSALS = {
  fr: {
    unknown: 'Opération inconnue.', running: 'Une opération est en cours : attendez sa fin.', branch: 'Nom de branche refusé.',
    dirty: 'Des modifications ne sont pas commitées : commitez-les, ou demandez à l’agent de les mettre de côté.',
    busy: 'L’agent travaille : attendez la fin de son tour.', child: 'Ce worktree reste sur sa branche.', notChild: 'Cet agent n’est pas un worktree.',
  },
  en: {
    unknown: 'Unknown operation.', running: 'An operation is running: wait for it to end.', branch: 'Branch name refused.',
    dirty: 'Some changes are not committed: commit them, or ask the agent to put them aside.',
    busy: 'The agent is working: wait for its turn to end.', child: 'This worktree stays on its branch.', notChild: 'This agent is not a worktree.',
  },
};
type Refusal = keyof (typeof REFUSALS)['fr'];

const ops = new Map<string, Partial<Record<VibeOpId, VibeOp>>>();
export const opsOf = (agentId: string) => ops.get(agentId) ?? {};

type Context = { agent: AgentConfig; cfg: Config; view: VibeView; args: VibeOpArgs };
type Job = (c: Context) => Promise<DirectResult>;

const git = ({ agent, cfg }: Context) => directGit({ dir: agent.dir, prefix: agentPrefix(agent, cfg), lang: vibeLang(cfg) });
// Une branche du relevé, ou la base du dépôt à défaut.
const from = ({ view, args }: Context, key: 'start' | 'onto') => {
  const v = args[key];
  return v === undefined ? view.repo?.base || 'HEAD' : view.branches?.includes(v) || v === view.repo?.base ? v : '';
};

const JOBS: Record<VibeOpId, Job> = {
  fetch: (c) => git(c).fetch(),
  pull: (c) => git(c).pull(),
  push: (c) => git(c).push(),
  rebase: (c) => git(c).rebase(from(c, 'onto')),
  'switch-branch': (c) => git(c).switchTo(c.view.branches?.includes(c.args.branch ?? '') ? c.args.branch : ''),
  'new-here': (c) => git(c).switchTo(c.args.branch, from(c, 'start')),
  'new-worktree': async (c) => newWorktree(c.agent, c.args.branch!, from(c, 'start'), c.cfg),
  'remove-worktree': async (c) => ({ ...await removeWorktreeChild(c.agent), detail: '' }),
  'copy-artifact': (c) => copyArtifact(c.agent, c.args.artifacts ?? []),
  'rename-artifact': (c) => renameArtifact(c.agent, c.args.artifacts?.[0], c.args.name),
  'new-artifact-file': (c) => newArtifact(c.agent, c.args.folder, c.args.name, false),
  'new-artifact-folder': (c) => newArtifact(c.agent, c.args.folder, c.args.name, true),
  'trash-artifacts': (c) => trashArtifacts(c.agent, c.args.artifacts, c.args.names),
  'move-artifacts': (c) => moveArtifacts(c.agent, c.args.artifacts, c.args.folder),
  'copy-artifacts': (c) => copyArtifacts(c.agent, c.args.artifacts, c.args.folder),
  'duplicate-artifacts': (c) => duplicateArtifacts(c.agent, c.args.artifacts),
};

// Un nouveau worktree de la branche `branch`, depuis `start` ('' : la base du dépôt), et son agent ; aussi l'outil `worktree`.
export async function newWorktree(agent: AgentConfig, branch: string, start: string, cfg: Config): Promise<DirectResult & { child?: AgentConfig }> {
  const base = await gitReader(gitRun(agent.dir)).base() || start || 'HEAD';
  const made = await createWorktree(agent, { branch, base, start: start || base }, cfg);
  if (!made.dir) return { ok: false, line: made.line, detail: '' };
  const child = await openChild(worktreeParent(agent) ?? agent, made.dir, true);
  return child ? { ok: true, line: made.line, detail: made.dir, child } : { ok: false, line: `${made.dir} : agent non ouvert`, detail: '' };
}

const CHANGES_BRANCH: VibeOpId[] = ['switch-branch', 'new-here'];
const REWRITES: VibeOpId[] = [...CHANGES_BRANCH, 'pull', 'rebase'];   // les fichiers changent sous l'agent
const NAMES_BRANCH: VibeOpId[] = ['new-here', 'new-worktree'];

async function refusal(id: VibeOpId, { agent, args }: Context): Promise<Refusal | null> {
  if (NAMES_BRANCH.includes(id) && !(typeof args.branch === 'string' && okRef(args.branch))) return 'branch';
  if (id === 'remove-worktree' && !agentParent(agent)) return 'notChild';
  if (CHANGES_BRANCH.includes(id) && agentParent(agent)) return 'child';
  if ((REWRITES.includes(id) || id === 'remove-worktree') && isBusy(agent.id)) return 'busy';
  if (CHANGES_BRANCH.includes(id) && (await gitRun(agent.dir)(['status', '--porcelain']))?.trim() !== '') return 'dirty';
  return null;
}

// Lance l'opération `op` sur l'agent affiché ; le résultat : ok, sinon la ligne qui dit pourquoi.
export async function runVibe(op: unknown, raw: unknown): Promise<SendResult> {
  const cfg = loadConfig();
  const agent = viewAgent(cfg);
  const view = agent && lastView(agent.id);
  const say = REFUSALS[vibeLang(cfg)];
  const no = (r: Refusal) => ({ ok: false, error: say[r] });
  if (!agent || !view || typeof op !== 'string' || !Object.hasOwn(JOBS, op)) return no('unknown');
  const id = op as VibeOpId;
  const mine = { ...opsOf(agent.id) };
  if (Object.values(mine).some((o) => o.running)) return no('running');
  const args = (raw && typeof raw === 'object' ? raw : {}) as VibeOpArgs;
  const set = (o: VibeOp) => { ops.set(agent.id, { ...opsOf(agent.id), [id]: o }); void refreshVibe({ now: true }); };
  const before = mine[id]?.last ?? null;
  set({ running: true, last: before });
  let r: DirectResult;
  try {
    const why = await refusal(id, { agent, cfg, view, args });
    r = why ? { ok: false, line: say[why], detail: '' } : await JOBS[id]({ agent, cfg, view, args });
  } catch (err) { r = { ok: false, line: err instanceof Error ? err.message : String(err), detail: '' }; }
  set({ running: false, last: { ...line(r), time: Date.now() } });
  if (r.ok && 'child' in r) openConversation((r as { child: AgentConfig }).child.id);
  return r.ok ? { ok: true } : { ok: false, error: r.line };
}
const line = ({ ok, line: text, detail }: DirectResult) => ({ ok, line: text, detail });

const NO_AGENT: Record<VibeLang, string> = { fr: 'Aucun agent affiché.', en: 'No agent shown.' };

// Fichiers déposés sur les artefacts : les chemins viennent du pont, l'id du dossier du relevé.
export async function dropOnArtifacts(files: unknown, folder: unknown): Promise<SendResult> {
  const cfg = loadConfig();
  const agent = viewAgent(cfg);
  if (!agent) return { ok: false, error: NO_AGENT[vibeLang(cfg)] };
  const r = await addArtifacts(agent, files, folder);
  void refreshVibe({ now: true });
  return r.ok ? { ok: true } : { ok: false, error: r.line };
}
