/** tool-text — ce que le panneau écrit d'une action de l'agent : après coup,
 *  une ligne courte, chemins raccourcis (« Écrire le fichier : src/note.txt ») ;
 *  pour une demande d'autorisation, ce qui va s'exécuter EN ENTIER et TEL QUEL
 *  (I-13), pourquoi, avec ses boutons ; pour des questions ou un plan, de quoi les
 *  montrer ; dans la langue de l'écran.
 *  Pur, à la langue près (say). Utilisé par : app/controllers/conversation. */
import type { Permission, Question } from 'shared/bridge';
import { toolTarget } from 'core/agents';
import { say } from 'helpers';

type Labels = Record<string, { fr: string; en: string }>;
const TOOL_LABELS: Labels = {
  Write: { fr: 'Écrire le fichier', en: 'Write the file' },
  Edit: { fr: 'Modifier le fichier', en: 'Edit the file' },
  MultiEdit: { fr: 'Modifier le fichier', en: 'Edit the file' },
  NotebookEdit: { fr: 'Modifier le notebook', en: 'Edit the notebook' },
  Read: { fr: 'Lire le fichier', en: 'Read the file' },
  Bash: { fr: 'Exécuter la commande', en: 'Run the command' },
  WebFetch: { fr: 'Consulter la page', en: 'Read the web page' },
  WebSearch: { fr: 'Chercher sur le web', en: 'Search the web' },
};
// Pour le fil seulement : une demande de ces outils montre leurs paramètres bruts.
const OTHERS: Labels = {
  Skill: { fr: 'Suivre le skill', en: 'Follow the skill' },
  Agent: { fr: 'Lancer un sous-agent', en: 'Start a subagent' },
  Grep: { fr: 'Chercher dans les fichiers', en: 'Search in the files' },
  Glob: { fr: 'Chercher des fichiers', en: 'Look for files' },
  AskUserQuestion: { fr: 'Poser une question', en: 'Ask a question' },
  ExitPlanMode: { fr: 'Proposer un plan', en: 'Propose a plan' },
  TodoWrite: { fr: 'Tenir sa liste', en: 'Keep its list' },
  ToolSearch: { fr: 'Charger un outil', en: 'Load a tool' },
  mcp__vibecoder__screen: { fr: 'Regarder la fenêtre', en: 'Look at the window' },
  mcp__vibecoder__capture: { fr: 'Capturer la fenêtre', en: 'Take a picture of the window' },
  mcp__vibecoder__guide: { fr: 'Montrer dans la fenêtre', en: 'Point in the window' },
  mcp__vibecoder__journal: { fr: 'Lire le journal de la branche', en: 'Read the branch journal' },
  mcp__vibecoder__log: { fr: 'Lire le journal', en: 'Read the log' },
  mcp__vibecoder__process: { fr: 'Agir sur un processus', en: 'Act on a process' },
  mcp__vibecoder__worktree: { fr: 'Ouvrir un worktree', en: 'Open a worktree' },
};
const labelOf = (labels: Labels, tool: string) => (Object.hasOwn(labels, tool) ? say(labels[tool]) : null);
const COLON = { fr: ' :', en: ':' };

// Les chemins du dossier de l'agent, raccourcis. Le même dossier s'écrit
// /home/… ou /var/home/… (Fedora Atomic) : les deux, la plus longue d'abord —
// sinon « /var/home/x/f » deviendrait « /varf ».
export function relativeTo(dir: string, text: string, sep = '/') {
  const d = dir.replace(/\/+$/, '');
  const spellings = [d.startsWith('/var/home/') ? d.slice(4) : `/var${d}`, d].sort((x, y) => y.length - x.length);
  return spellings.reduce((t, s) => t.split(`${s}${sep}`).join(''), text);
}

// Pour le fil, après coup : une ligne, chemin relatif au dossier de l'agent.
export function toolSummary(dir: string, tool: string, input: unknown) {
  const i = (input || {}) as Record<string, unknown>;
  const target = toolTarget(input) ?? i.skill ?? i.description ?? i.branch ?? (typeof i.name === 'string' ? [i.name, i.op].filter(Boolean).join(', ') : undefined);
  const detail = target === undefined ? '' : relativeTo(dir, String(target)).split('\n')[0].slice(0, 300);
  return `${labelOf(TOOL_LABELS, tool) ?? labelOf(OTHERS, tool) ?? tool}${detail ? `${say(COLON)} ${detail}` : ''}`;
}

// Pour une demande d'autorisation : ni chemin raccourci ni coupure silencieuse
// (c'est sur ce texte qu'on autorise). Outil inconnu : ses paramètres bruts.
export const PERMISSION_MAX = 20000;
export function permissionText(tool: string, input: unknown) {
  const label = labelOf(TOOL_LABELS, tool);
  const target = label ? toolTarget(input) : undefined;
  const detail = target === undefined ? JSON.stringify(input || {}, null, 2) : String(target);
  const more = detail.length - PERMISSION_MAX;
  const cut = more > 0 ? `\n\n… ${say({
    fr: `${more} caractères de plus ne sont pas affichés : dans le doute, refusez.`,
    en: `${more} more characters are not shown: when in doubt, refuse.`,
  })}` : '';
  return `${label ?? tool}${say(COLON)}\n${detail.slice(0, PERMISSION_MAX)}${cut}`;
}

// Les questions d'AskUserQuestion, telles que l'agent les a écrites ; undefined : illisibles, la demande se montre en texte.
export function questionsOf(input: unknown): Question[] | undefined {
  const list = (input as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(list) || !list.length) return undefined;
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const questions = list.map((q): Question => ({
    question: text(q?.question), header: text(q?.header), multiSelect: q?.multiSelect === true,
    options: (Array.isArray(q?.options) ? q.options : []).map((o: Record<string, unknown> | null) => (
      { label: text(o?.label), description: text(o?.description), ...(text(o?.preview) ? { preview: text(o?.preview) } : {}) })),
  }));
  return questions.every((q) => q.question) ? questions : undefined;
}

// La demande en tête de file, telle que le panneau l'affiche.
export function permissionView(agentName: string, p: { key: number; tool: string; input: unknown; reason?: string; always: string[]; waiting: number }): Permission {
  const questions = p.tool === 'AskUserQuestion' ? questionsOf(p.input) : undefined;
  const plan = p.tool === 'ExitPlanMode' ? (p.input as { plan?: unknown } | null)?.plan : undefined;
  const what = say(questions ? { fr: 'vous pose une question', en: 'asks you a question' }
    : typeof plan === 'string' ? { fr: 'propose un plan', en: 'proposes a plan' } : { fr: 'demande l\'autorisation', en: 'asks for permission' });
  const others = say({ fr: `${p.waiting} autre${p.waiting > 1 ? 's' : ''} en attente`, en: `${p.waiting} more waiting` });
  return {
    key: p.key, text: permissionText(p.tool, p.input), always: p.always,
    title: `${agentName} ${what}${p.waiting ? ` (${others})` : ''}`,
    ...(p.reason ? { reason: p.reason } : {}), ...(questions ? { questions } : {}), ...(typeof plan === 'string' ? { plan } : {}),
  };
}
