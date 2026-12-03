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
 *  Une écriture qui échoue ne bloque rien (I-29). Rien d'autre n'est lu ni écrit.
 *  Ne connaît pas : la page (ses canaux), git, gh, la forme du fichier (core/vibecoder todo).
 *  Utilisé par : controllers/vibecoder (survey : todoView ; startAction, runDirect : markTodo, dropTodo ;
 *  openVibeItem : openTodo), controllers/agents (todoFile, pour la consigne). */
import fs from 'node:fs';
import path from 'node:path';
import type { VibeView } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';
import { agentList, type Config } from 'core/config';
import { agentParent, familyGroups } from 'core/family';
import { TODO_FILE, onBase, parseTodo, todoStates, withBranch, withoutBranch } from 'core/vibecoder';
import { projectArtifactsPath } from './artifacts';
import { prHeads } from './my-prs';
import { lastView } from './vibecoder';

const lstat = (p: string) => fs.lstatSync(p, { throwIfNoEntry: false });

export const todoFile = (dir: string): string => path.join(projectArtifactsPath(dir), TODO_FILE);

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
  // l'agent d'abord, d'après le relevé en cours ; les autres d'après leur dernier relevé
  const repoOf = (a: AgentConfig) => (a.id === agent.id ? here : lastView(a.id)?.repo ?? null);
  const members = [agent, ...family.filter((a) => a.id !== agent.id)];
  const found = members.find((a) => { const r = repoOf(a); return !!r && onBase(r.branch, r.base); });
  const root = group && !agentParent(group.agent) ? group.agent.id : null;   // la tête, si c'est la copie principale
  // les branches fusionnées : celle de l'agent d'après le relevé en cours, celles des autres d'après leur dernier relevé
  const merged = members.map((a) => {
    if (a.id === agent.id) return here?.merged ? here.branch : null;
    const v = lastView(a.id);
    return v?.pr?.state === 'MERGED' ? v.repo?.branch : null;
  }).filter((b): b is string => !!b);
  const facts = { branches: branches ?? [], open: prHeads((group?.agent ?? agent).dir), merged };
  return { items: todoStates(parseTodo(readTodo(path.join(artifactsDir, TODO_FILE)) ?? ''), facts), onBase: found?.id ?? null, root };
}

export const markTodo = (dir: string, title: string, branch: string, group?: string | null): void => edit(dir, (text) => withBranch(text, title, branch, group));

export const dropTodo = (dir: string, branch: string): void => edit(dir, (text) => withoutBranch(text, branch));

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
