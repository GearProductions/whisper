/** recipe — la recette du fichier du projet (core/runner : setup, créer et
 *  retirer un worktree), lancée par l'appli sans modèle : une à la fois par
 *  famille, son dernier résultat au relevé (recipeView), sa sortie dans
 *  <sorties>/recipe.log ; la première étape qui échoue arrête tout.
 *  createWorktree : le dossier n'existe pas encore, et ce qui est créé est bien
 *  un worktree du dépôt (childOf, I-41). removeWorktree : jamais avec des
 *  modifications, ni sans réponse de git status.
 *  Ne connaît pas : la page, les agents à créer (controllers/worktrees).
 *  Utilisé par : controllers (processes, ops, worktrees). */
import fs from 'node:fs';
import path from 'node:path';
import type { VibeRecipe } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { agentList, type Config } from 'core/config';
import { branchOf, childOf, familyOwner, repoOf } from 'core/family';
import { createSteps, DEFAULT_SHELL, recipeEnv, removeSteps, setupSteps, worktreeDir, type Project, type Step } from 'core/runner';
import { okRef, say } from 'helpers';
import { gitRun } from 'technicals/git';
import { runOnce } from 'technicals/process';
import { agentOutPath, loadConfig } from 'app/settings';
import { real } from './agents';
import { homeOf, projectAt, readFile } from './processes';

export type RecipeResult = { ok: boolean; line: string };

const STEP_MS = 15 * 60 * 1000;
const STATUS_MS = 30 * 1000;

// La recette de chaque famille, par dossier du parent : en cours, ou la dernière.
const families = new Map<string, VibeRecipe>();

const projectOf = (home: string): Project => projectAt(home) ?? { commands: [], shell: DEFAULT_SHELL };
const logOf = (agent: AgentConfig) => path.join(agentOutPath(agent.id), 'recipe.log');
const gitRepo = (dir: string) => repoOf(gitRun(dir), fs.realpathSync.native);

// La recette de la famille de `agent` : en cours, ou la dernière ; null sans
// dossier du parent ou sans recette lancée dans la session.
export const recipeView = (agent: AgentConfig, cfg: Config = loadConfig()): VibeRecipe | null => {
  const home = homeOf(agent, cfg);
  return (home && families.get(home)) || null;
};

// `body` pour la famille `home`, si aucune recette n'y tourne ; son résultat
// retenu (recipeView).
async function inFamily<R extends RecipeResult>(home: string, op: VibeRecipe['op'], body: () => Promise<R>): Promise<R | RecipeResult> {
  const now = families.get(home);
  if (now?.running) return { ok: false, line: say({ fr: 'une recette tourne déjà dans cette famille : attendre sa fin', en: 'a recipe is already running in this family: wait for it to end' }) };
  families.set(home, { op, running: true, last: now?.last ?? null });
  let r: R | RecipeResult;
  try { r = await body(); } catch (err) { r = { ok: false, line: err instanceof Error ? err.message : String(err) }; }
  families.set(home, { op, running: false, last: { ok: r.ok, line: r.line, time: Date.now() } });
  return r;
}

// Les étapes, une après l'autre ; la première qui échoue arrête tout, sa dernière ligne rendue.
async function runSteps(steps: Step[], env: Record<string, string> | undefined, log: string): Promise<RecipeResult> {
  for (const s of steps) {
    const { exit, tail } = await runOnce({ ...s, env, log, timeoutMs: STEP_MS });
    if (exit !== 0) return { ok: false, line: tail || say({ fr: `échec (${exit === null ? 'arrêtée' : `code ${exit}`})`, en: `failed (${exit === null ? 'stopped' : `code ${exit}`})` }) };
  }
  return { ok: true, line: '' };
}

const noHome = (): RecipeResult => ({ ok: false, line: say({ fr: 'pas de fichier du projet : le parent n’est plus là', en: 'no project file: the parent is gone' }) });

// Préparer le projet : le setup du fichier du parent, au dossier de l'agent.
export async function prepare(agent: AgentConfig, cfg: Config = loadConfig()): Promise<RecipeResult> {
  const home = homeOf(agent, cfg);
  if (!home) return noHome();
  const project = projectOf(home);
  const steps = setupSteps(project, agent.dir, cfg.agentCommand, cfg.vibeCommandPrefix);
  if (!steps.length) return { ok: false, line: say({ fr: 'pas de setup dans le fichier du projet', en: 'no setup in the project file' }) };
  return inFamily(home, 'setup', async () => {
    const r = await runSteps(steps, undefined, logOf(agent));
    return r.ok ? { ok: true, line: say({ fr: 'projet préparé', en: 'project prepared' }) } : r;
  });
}

// Créer le worktree de `w.branch` depuis `w.start` (base : `w.base`), puis,
// après le git de repli, le setup dans ce worktree ; `dir` : sa racine, une fois réussi.
export async function createWorktree(
  home: AgentConfig, w: { branch: string; base: string; start: string }, cfg: Config = loadConfig(),
): Promise<RecipeResult & { dir?: string }> {
  const h = homeOf(home, cfg);
  if (!h) return noHome();
  const env = recipeEnv(w.branch, w.base);
  if (!env || !okRef(w.start)) return { ok: false, line: say({ fr: 'branche refusée : pas un nom de branche sûr', en: 'branch refused: not a safe branch name' }) };
  return inFamily(h, 'create', async (): Promise<RecipeResult & { dir?: string }> => {
    const project = projectOf(h);
    const dir = worktreeDir(project, h, w.branch);
    if (fs.existsSync(dir)) return { ok: false, line: say({ fr: `${dir} existe déjà`, en: `${dir} already exists` }) };
    const [create, ...setup] = createSteps(project, { home: h, branch: w.branch, start: w.start }, cfg.agentCommand, cfg.vibeCommandPrefix);
    const log = logOf(home);
    const made = await runSteps([create], env, log);
    if (!made.ok) return made;
    const top = real(dir);
    const [own, wt] = await Promise.all([gitRepo(h), top ? gitRepo(top) : null]);
    if (!top || !own || !wt || !childOf(top, own, wt)) return { ok: false, line: say({ fr: `${dir} n’est pas un worktree du dépôt`, en: `${dir} is not a worktree of the repository` }) };
    const prepared = await runSteps(setup, env, log);
    return prepared.ok ? { ok: true, line: say({ fr: 'worktree créé', en: 'worktree created' }), dir: top } : prepared;
  });
}

// Retirer le worktree de l'enfant `child` : jamais avec des modifications, ni
// sans réponse de git status.
export async function removeWorktree(child: AgentConfig, cfg: Config = loadConfig()): Promise<RecipeResult> {
  const owner = familyOwner(child, agentList(cfg));
  if (!owner) return noHome();
  if (owner.id === child.id) return { ok: false, line: say({ fr: 'pas un worktree : cet agent n’a pas de parent', en: 'not a worktree: this agent has no parent' }) };
  return inFamily(owner.dir, 'remove', async () => {
    const status = await gitRun(child.dir, STATUS_MS)(['status', '--porcelain']);
    if (status === null) return { ok: false, line: say({ fr: 'git status ne répond pas : worktree gardé', en: 'git status does not answer: worktree kept' }) };
    if (status.trim()) return { ok: false, line: say({ fr: 'des modifications en cours : worktree gardé', en: 'uncommitted changes: worktree kept' }) };
    const branch = branchOf(child.dir, readFile);
    const env = branch ? recipeEnv(branch) : null;
    if (!env) return { ok: false, line: say({ fr: 'branche du worktree inconnue : worktree gardé', en: 'unknown branch of the worktree: worktree kept' }) };
    const r = await runSteps(removeSteps(projectOf(owner.dir), { home: owner.dir, dir: child.dir }, cfg.agentCommand, cfg.vibeCommandPrefix), env, logOf(child));
    if (!fs.existsSync(child.dir)) return { ok: true, line: say({ fr: 'worktree retiré', en: 'worktree removed' }) };
    return { ok: false, line: r.line || say({ fr: 'le dossier du worktree est toujours là', en: 'the worktree folder is still there' }) };
  });
}
