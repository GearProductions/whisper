/** todo — la liste À faire du projet côté appli (note 0.16.0-a-faire) : le fichier a-faire.md (core/vibecoder TODO_FILE)
 *  à la racine du dossier des artefacts du projet (projectArtifactsPath de controllers/artifacts : partagé par le dépôt,
 *  ses worktrees et leurs robots), hors dépôt ; jamais un chemin venu de la page (I-37).
 *  todoFile(dir): string — son chemin, d'après le dossier d'un agent du projet (sans le créer).
 *  todoView(agent, here, cfg, artifactsDir, branches?): VibeView['todo'] — au relevé (cfg et le dossier du projet sont ceux du relevé) :
 *  les éléments (parseTodo ; ni la racine ni le fichier un lien ;
 *  absent ou illisible : aucun, I-29) et l'agent du projet sur la base (onBase) : l'agent lui-même si `here` (sa branche
 *  et sa base, le relevé en cours) y est, sinon le premier de sa famille (core/family) que son dernier relevé
 *  (lastView) y montre ; aucun : null. root (note 0.16.0-a-faire-worktree-dependances) : la racine de sa famille
 *  (core/family : la tête du groupe, sans parent enregistré : la copie principale), d'où part le worktree d'un élément
 *  quand aucun n'est sur la base ; la tête est un worktree (la racine retirée) : null.
 *  L'état (note 0.16.0-a-faire-groupes-etat) : branches, les branches locales du relevé (VibeView.branches ; absent :
 *  aucune) ; here.merged, la PR du relevé en cours fusionnée ; les éléments passés à todoStates avec ces branches, les
 *  têtes des PR ouvertes du projet (controllers/my-prs prHeads, la liste déjà gardée : aucun appel à gh) et les
 *  branches fusionnées (l'agent, d'après here ; les autres de sa famille, d'après leur dernier relevé : lastView).
 *  markTodo(dir, title, branch, group?): void — à Créer (new-here, new-worktree réussis), `Branche : <branch>` écrit
 *  sous l'élément de ce titre (group : la sous-tâche de ce titre dans ce groupe ; un groupe lancé : un appel par
 *  sous-tâche libre), le fichier relu à cet instant (withBranch) ; titre introuvable : rien n'est écrit.
 *  dropTodo(dir, branch): void — revenu sur la base après la fusion (base) ou le worktree de la PR fusionnée retiré
 *  (remove-worktree) : les éléments de cette branche retirés, un groupe vidé avec eux, le fichier relu à cet instant
 *  (withoutBranch) ; aucun : rien.
 *  openTodo(agent, open): void — ouvrir le fichier dans l'éditeur (open : findEditor, passé) ; absent : créé vide
 *  d'abord (le dossier du projet avec lui) ; un lien : rien.
 *  Les issues GitHub (note 0.16.0-a-faire-issues-github) : todoSourceOf(agent, cfg): 'file' | 'github' — où le projet
 *  de l'agent tient sa liste : la clé `todo` du fichier du projet de sa famille (controllers/processes homeOf,
 *  projectFile ; core/runner todoSource) ; sans parent présent : 'file'. todoView, pour un projet sur GitHub : les
 *  issues ouvertes de la tête de famille par fromGh (controllers/vibecoder, clé `issues <dossier de la tête>` : au plus
 *  un `gh issue list` toutes les 60 s, en fond, jamais attendu ; gh derrière processes.agentPrefix de la tête ; pas
 *  encore de réponse ou gh en échec : la dernière liste, sinon aucune ; en échec sans liste gardée : unavailable), les éléments par issueTodo avec les lignes du
 *  fichier des issues lancées (ISSUES_FILE, à côté de TODO_FILE, lu comme lui), puis todoStates avec les mêmes faits ;
 *  source 'github' ; une liste arrivée de moins de GH_ISSUES_LIMIT issues retire du fichier les lignes des issues
 *  qui l'ont quittée (withoutClosed) — pleine, elle est peut-être tronquée : rien n'est retiré ;
 *  a-faire.md n'est ni lu ni écrit. markIssues(dir, numbers, branch): void — à Créer, une ligne « #<n> → <branche> »
 *  par numéro (withLaunched), le fichier relu à cet instant, créé s'il manque (le dossier du projet existe ou est
 *  créé ; ni lui ni le fichier un lien) ; rien n'est écrit sur GitHub.
 *  Une écriture qui échoue ne bloque rien (I-29). Rien d'autre n'est lu ni écrit.
 *  Ne connaît pas : la page (ses canaux), git, la forme du fichier (core/vibecoder todo, todo-issues), la forme des
 *  issues (gh : technicals/github openIssues, rien d'autre).
 *  Utilisé par : controllers/vibecoder (survey : todoView ; startAction, runDirect : markTodo, markIssues, dropTodo ;
 *  openVibeItem : openTodo), controllers/agents (todoFile, todoSourceOf, pour la consigne). */
import fs from 'node:fs';
import path from 'node:path';
import type { VibeView } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { agentList, type Config } from 'core/config';
import { agentParent, familyGroups } from 'core/family';
import { todoSource } from 'core/runner';
import {
  ISSUES_FILE, TODO_FILE, issueTodo, onBase, parseLaunched, parseTodo, todoStates, withBranch, withLaunched, withoutBranch, withoutClosed,
} from 'core/vibecoder';
import { GH_ISSUES_LIMIT, ghRun, githubReader, type GhIssue } from 'technicals/github';
import { projectArtifactsPath } from './artifacts';
import { prHeads } from './my-prs';
import { agentPrefix, homeOf, projectFile, readFile } from './processes';
import { fromGh, lastView } from './vibecoder';

const lstat = (p: string) => fs.lstatSync(p, { throwIfNoEntry: false });

const failed = new Set<string>();   // les clés dont le dernier gh issue list a échoué (note : GitHub ne répond pas)

export const todoFile = (dir: string): string => path.join(projectArtifactsPath(dir), TODO_FILE);
const issuesFile = (dir: string): string => path.join(projectArtifactsPath(dir), ISSUES_FILE);

// Le texte du fichier ; null s'il manque, est illisible, ou si la racine ou lui est un lien (I-37, I-29).
function readTodo(file: string): string | null {
  try {
    if (!lstat(path.dirname(file))?.isDirectory() || !lstat(file)?.isFile()) return null;
    return fs.readFileSync(file, 'utf8');
  } catch { return null; }
}

// Relit le fichier à cet instant, applique `change` (null : rien à écrire) et écrit : synchrone, d'un trait, pour
// que deux agents du projet ne s'écrasent pas. Un échec ne bloque rien (I-29).
function edit(dir: string, change: (text: string) => string | null): void {
  const text = readTodo(todoFile(dir));
  const next = text === null ? null : change(text);
  if (next === null) return;
  try { fs.writeFileSync(todoFile(dir), next); } catch { /* la liste attendra */ }
}

export function todoView(
  agent: AgentConfig, here: { branch: string; base: string; merged?: boolean } | null, cfg: Config, artifactsDir: string,
  branches?: string[] | null,
): NonNullable<VibeView['todo']> {
  const group = familyGroups(agentList(cfg)).find((g) => g.agent.id === agent.id || g.children.some((c) => c.id === agent.id));
  const family = group ? [group.agent, ...group.children] : [];
  // l'agent d'abord, d'après le relevé en cours ; les autres d'après leur dernier relevé : son dépôt, et sa branche si fusionnée
  const viewOf = (a: AgentConfig) => {
    if (a.id === agent.id) return { repo: here, merged: here?.merged ? here.branch : null };
    const v = lastView(a.id);
    return { repo: v?.repo ?? null, merged: v?.pr?.state === 'MERGED' ? v.repo?.branch : null };
  };
  const members = [agent, ...family.filter((a) => a.id !== agent.id)];
  const views = members.map((a) => ({ id: a.id, ...viewOf(a) }));
  const found = views.find((v) => !!v.repo && onBase(v.repo.branch, v.repo.base));
  const root = group && !agentParent(group.agent) ? group.agent.id : null;   // la tête, si c'est la copie principale
  const merged = views.map((v) => v.merged).filter((b): b is string => !!b);
  const head = group?.agent ?? agent;
  const facts = { branches: branches ?? [], open: prHeads(head.dir), merged };
  if (todoSourceOf(agent, cfg) === 'github') {
    const gh = githubReader(ghRun(head.dir, agentPrefix(head, cfg)));
    const key = `issues ${head.dir}`;
    const list: GhIssue[] | null = fromGh(key, async () => {
      const fresh = await gh.openIssues();
      if (fresh) failed.delete(key); else failed.add(key);
      // une liste pleine est peut-être tronquée : une issue absente n'y est pas forcément fermée
      if (fresh && fresh.length < GH_ISSUES_LIMIT) {
        const file = issuesFile(head.dir), text = readTodo(file);
        const next = text === null ? null : withoutClosed(text, fresh.map((i) => i.number));
        if (next !== null) try { fs.writeFileSync(file, next); } catch { /* la ligne partira au prochain relevé */ }
      }
      return fresh ?? list;   // un échec de gh garde la dernière liste
    });
    const launched = parseLaunched(readTodo(path.join(artifactsDir, ISSUES_FILE)) ?? '');
    const unavailable = list === null && failed.has(key);   // en échec sans liste gardée ; pas encore de réponse : rien
    return { items: todoStates(issueTodo(list ?? [], launched), facts), onBase: found?.id ?? null, root, source: 'github', ...(unavailable && { unavailable: true as const }) };
  }
  return { items: todoStates(parseTodo(readTodo(path.join(artifactsDir, TODO_FILE)) ?? ''), facts), onBase: found?.id ?? null, root };
}

export const markTodo = (dir: string, title: string, branch: string, group?: string | null): void => edit(dir, (text) => withBranch(text, title, branch, group));

export const dropTodo = (dir: string, branch: string): void => edit(dir, (text) => withoutBranch(text, branch));

export function todoSourceOf(agent: AgentConfig, cfg: Config): 'file' | 'github' {
  const home = homeOf(agent, cfg);
  return todoSource(home ? readFile(projectFile(home)) : null);
}

// Relit le fichier à cet instant, créé s'il manque ; ni le dossier du projet ni lui un lien (I-37) ; un échec avalé (I-29).
export function markIssues(dir: string, numbers: number[], branch: string): void {
  const file = issuesFile(dir), root = path.dirname(file);
  try {
    const dirStat = lstat(root), fileStat = lstat(file);
    if ((dirStat && !dirStat.isDirectory()) || (fileStat && !fileStat.isFile())) return;
    const next = withLaunched(fileStat ? fs.readFileSync(file, 'utf8') : '', numbers, branch);
    if (next === null) return;
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(file, next);
  } catch { /* la liste attendra */ }
}

export function openTodo(agent: AgentConfig, open: (file: string) => void): void {
  const file = todoFile(agent.dir);
  const root = path.dirname(file);
  try {
    const st = lstat(root);
    if (st && !st.isDirectory()) return;   // un lien : rien
    fs.mkdirSync(root, { recursive: true });
    if (!lstat(file)) fs.writeFileSync(file, '', { flag: 'wx' });
    if (!lstat(file)?.isFile()) return;
  } catch { return; }   // sans fichier, rien à ouvrir (I-29)
  open(file);
}
