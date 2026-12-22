/** worktrees — les agents enfants des worktrees d'un dépôt (core/family) et
 *  leur `parent` enregistré. Leurs naissances, toujours sur la racine d'un
 *  worktree du même dépôt (même `git rev-parse --git-common-dir`), autre que
 *  la copie du parent, sans agent, après la question de confiance pour un
 *  dossier jamais choisi (I-23, I-41) : openChild (un worktree que l'appli vient
 *  de créer, ou libre : clic droit du parent → Worktrees, parmi freeWorktrees),
 *  nommé par sa branche, de la couleur du parent ; et le rattachement par git
 *  (syncFamilies) : le `parent` de chaque agent d'après son dépôt (familyLinks).
 *  Un enfant ne part qu'à Retirer (controllers/agents) ou avec son worktree
 *  (removeWorktreeChild). Les dossiers des agents sont résolus (liens
 *  symboliques) avant d'être comparés à ceux de git. Aucune page ne donne de
 *  chemin. La création et le retrait des worktrees : controllers/recipe.
 *  Ne connaît pas : la page.
 *  Utilisé par : controllers (ops, tools), app/menus, app/lifecycle. */
import fs from 'node:fs';
import path from 'node:path';
import type { AgentConfig } from 'core/agents';
import { agentColor, agentList, favoriteFolders } from 'core/config';
import { agentParent, childAgent, childOf, familyLinks, isMain, parseWorktrees, repoOf as gitRepoOf } from 'core/family';
import { gitRun } from 'technicals/git';
import { agentOutPath, loadConfig, saveConfig } from 'app/settings';
import { state } from 'app/state';
import { openConversation } from 'app/windows';
import { ensureFolderColors, newId, pushAgents, real, removeAgent, trustFolder } from './agents';
import { removeWorktree, type RecipeResult } from './recipe';

let pass: Promise<void> = Promise.resolve();   // les passages de syncFamilies, à la suite

const repoOf = (dir: string, timeout?: number) => gitRepoOf(gitRun(dir, timeout), fs.realpathSync.native);
const hasAgent = (dir: string) => agentList(loadConfig()).some((a) => real(a.dir) === dir);
// Les favoris, avec `dir` de la couleur `color` (celle du parent).
const withFolder = (dir: string, color: string) => [...ensureFolderColors().filter((f) => f.dir !== dir), { dir, color }];

// L'agent parent présent d'un enfant ; null pour un autre agent.
export function worktreeParent(agent: AgentConfig) {
  const p = agentParent(agent);
  return (p && agentList(loadConfig()).find((a) => a.id === p)) || null;
}

// Retirer le worktree d'un enfant : la recette le retire (refusé s'il a des modifications), puis l'agent part — affiché,
// le panneau passe à son parent ; son dossier quitte les favoris —, et ses journaux (rien d'autre : une version d'avant
// rangeait des artefacts à côté).
export async function removeWorktreeChild(child: AgentConfig): Promise<RecipeResult> {
  const result = await removeWorktree(child);
  if (!result.ok) return result;
  const parent = worktreeParent(child);
  if (parent && state.convView?.agentId === child.id) openConversation(parent.id);
  removeAgent(child.id);   // d'abord : l'agent est parti de la config
  saveConfig({ agentFolders: ensureFolderColors().filter((f) => f.dir !== child.dir) });
  for (const log of ['run', 'recipe.log']) fs.rmSync(path.join(agentOutPath(child.id), log), { recursive: true, force: true });
  return result;
}

// Les worktrees du dépôt de `parent` qui n'ont pas d'agent (`free`, dossiers
// résolus, `git worktree list`), sans la copie principale, et son dépôt
// (`own`). null si `parent` n'est pas à la racine de la copie principale (il ne
// serait pas reconnu comme parent), ou si git n'a pas répondu en 1 s (le clic
// droit l'attend : les deux appels en même temps).
export async function freeWorktrees(parent: AgentConfig) {
  const [own, out] = await Promise.all([repoOf(parent.dir, 1000), gitRun(parent.dir, 1000)(['worktree', 'list', '--porcelain', '-z'])]);
  if (!own || !isMain(own) || own.top !== real(parent.dir) || out === null) return null;
  const taken = new Set(agentList(loadConfig()).map((a) => real(a.dir)));
  const free = parseWorktrees(out).flatMap((w) => {
    const dir = real(w.dir);
    return dir && dir !== own.top && !taken.has(dir) ? [{ dir, branch: w.branch }] : [];
  });
  return { own, free };
}

// `dir` parmi les worktrees libres de `parent` (relu dans la config), racine
// d'un worktree de son dépôt (childOf) ; null sinon.
async function freeChild(parentId: string, dir: string) {
  const owner = agentList(loadConfig()).find((a) => a.id === parentId);
  const wts = owner ? await freeWorktrees(owner) : null;
  const free = wts?.free.find((w) => w.dir === dir);
  const wt = free ? await repoOf(dir) : null;
  return owner && wts && free && wt && childOf(dir, wts.own, wt) ? { owner, branch: free.branch } : null;
}

// L'enfant du worktree libre `dir` de `parent`, nommé par sa branche, après la
// question de confiance (dossier jamais choisi, I-23, I-41), le tout revérifié
// après elle (elle a pu durer) ; null sinon. `dir` absolu, résolu (liens
// symboliques) ; un dossier déjà favori garde son chemin (/home… ou /var/home…).
// `made` : l'appli vient de le créer depuis ce dépôt, déjà choisi : pas de question.
export async function openChild(parent: AgentConfig, dir: string, made = false): Promise<AgentConfig | null> {
  const at = path.isAbsolute(dir) ? real(dir) : null;
  if (!at) return null;
  const here = favoriteFolders(loadConfig()).find((f) => real(f.dir) === at)?.dir ?? at;
  if (!await freeChild(parent.id, at) || (!made && !await trustFolder(here))) return null;
  const ok = await freeChild(parent.id, at);
  if (!ok) return null;
  const cfg = loadConfig();
  if (hasAgent(at)) return null;   // deux clics : le premier l'a déjà enregistré
  const child = childAgent(ok.owner, here, newId(), ok.branch ?? path.basename(at));
  saveConfig({ agents: [...agentList(cfg), child], agentFolders: withFolder(here, agentColor(ok.owner, cfg)) });
  pushAgents();
  return child;
}

// Le rattachement par git (au lancement, après « + ») : le `parent` de chaque
// agent d'après son dépôt (familyLinks, dossiers résolus ; introuvable : dépôt
// inconnu). Les passages à la suite, un par appel ;
// un échec n'arrête pas les suivants.
async function linkOnce() {
  const list = agentList(loadConfig()).map((a) => ({ ...a, dir: real(a.dir) ?? '' }));
  const repos = Object.fromEntries(await Promise.all(list.map(async (a) => [a.id, a.dir ? await repoOf(a.dir) : null] as const)));
  const changes = new Map(familyLinks(list, repos).map((c) => [c.id, c.parent]));
  if (!changes.size) return;
  saveConfig({
    agents: agentList(loadConfig()).map((a) => {
      if (!changes.has(a.id)) return a;
      const { parent: _parent, ...rest } = a;
      const parent = changes.get(a.id);
      return parent ? { ...rest, parent: { id: parent } } : rest;
    }),
  });
  pushAgents();
}
export const syncFamilies = (): Promise<void> =>
  (pass = pass.then(linkOnce).catch((err) => console.error(`agents : familles (${err instanceof Error ? err.message : err})`)));
