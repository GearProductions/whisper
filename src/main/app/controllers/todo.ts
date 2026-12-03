/** todo — la liste À faire du projet côté appli (note 0.16.0-a-faire) : le fichier a-faire.md (core/vibecoder TODO_FILE)
 *  à la racine du dossier des artefacts du projet (projectArtifactsPath de controllers/artifacts : partagé par le dépôt,
 *  ses worktrees et leurs robots), hors dépôt ; jamais un chemin venu de la page (I-37).
 *  todoFile(dir): string — son chemin, d'après le dossier d'un agent du projet (sans le créer).
 *  todoView(agent, here): VibeView['todo'] — au relevé : les éléments (parseTodo ; ni la racine ni le fichier un lien ;
 *  absent ou illisible : aucun, I-29) et l'agent du projet sur la base (onBase) : l'agent lui-même si `here` (sa branche
 *  et sa base, le relevé en cours) y est, sinon le premier de sa famille (core/family) que son dernier relevé
 *  (lastView) y montre ; aucun : null.
 *  markTodo(dir, title, branch): void — à Créer (new-here, new-worktree réussis), `Branche : <branch>` écrit sous
 *  l'élément de ce titre, le fichier relu à cet instant (withBranch) ; titre introuvable : rien n'est écrit.
 *  dropTodo(dir, branch): void — revenu sur la base après la fusion (base) ou le worktree de la PR fusionnée retiré
 *  (remove-worktree) : l'élément de cette branche retiré, le fichier relu à cet instant (withoutBranch) ; aucun : rien.
 *  openTodo(agent, open): void — ouvrir le fichier dans l'éditeur (open : findEditor, passé) ; absent : créé vide
 *  d'abord (le dossier du projet avec lui) ; un lien : rien.
 *  Une écriture qui échoue ne bloque rien (I-29). Rien d'autre n'est lu ni écrit.
 *  Ne connaît pas : la page (ses canaux), git, gh, la forme du fichier (core/vibecoder todo).
 *  Utilisé par : controllers/vibecoder (survey : todoView ; startAction, runDirect : markTodo, dropTodo ;
 *  openVibeItem : openTodo), controllers/agents (todoFile, pour la consigne). */
import type { VibeView } from 'shared/bridge';
import type { AgentConfig } from 'core/agents';

export function todoFile(_dir: string): string {
  throw new Error('not implemented');
}

export function todoView(_agent: AgentConfig, _here: { branch: string; base: string } | null): NonNullable<VibeView['todo']> {
  throw new Error('not implemented');
}

export function markTodo(_dir: string, _title: string, _branch: string): void {
  throw new Error('not implemented');
}

export function dropTodo(_dir: string, _branch: string): void {
  throw new Error('not implemented');
}

export function openTodo(_agent: AgentConfig, _open: (file: string) => void): void {
  throw new Error('not implemented');
}
