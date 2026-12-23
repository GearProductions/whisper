/** tasks-view — ce que le volet « Tâches » du panneau montre des tâches de
 *  fond d'un agent : les plus récentes en tête, le type en clair, la commande aux chemins raccourcis, et les
 *  dernières lignes de la sortie — lues par `readTail`, pour les seuls
 *  fichiers que Claude Code a nommés dans le flux (I-34).
 *  Pur, à la langue près (say). Utilisé par : app/controllers/conversation. */
import type { TaskLog } from 'core/agents';
import type { TaskView } from 'shared/bridge';
import { say } from 'helpers';
import { relativeTo } from './tool-text';

const KINDS = {
  fr: { local_bash: 'Commande', local_agent: 'Sous-agent', remote_agent: 'Agent distant', local_workflow: 'Flux d’agents', monitor: 'Surveillance', other: 'Tâche' },
  en: { local_bash: 'Command', local_agent: 'Subagent', remote_agent: 'Remote agent', local_workflow: 'Agent workflow', monitor: 'Watch', other: 'Task' },
};

// Champ par champ : rien d'autre de la tâche ne part vers la page.
export function taskViews(log: TaskLog, dir: string, readTail: (file: string) => string | null): TaskView[] {
  const kinds: Record<string, string> = say(KINDS);
  return [...log.tasks].sort((a, b) => b.started - a.started).map((t) => ({
    id: t.id, kind: kinds[t.type] || kinds.other, description: t.description, command: t.command && relativeTo(dir, t.command),
    status: t.status, started: t.started, ended: t.ended, progress: t.progress, summary: t.summary, outputFile: t.outputFile,
    output: t.outputFile ? readTail(t.outputFile) : null,
  }));
}
