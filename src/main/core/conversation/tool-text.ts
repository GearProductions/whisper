/** tool-text — ce que le panneau écrit d'une action de l'agent : après coup,
 *  une ligne courte, chemins raccourcis (« Écrire le fichier : src/note.txt ») ;
 *  pour une demande d'autorisation, ce qui va s'exécuter EN ENTIER et TEL QUEL
 *  (I-13), pourquoi, avec ses boutons ; pour des questions ou un plan, de quoi les
 *  montrer.
 *  Pur. Utilisé par : app/controllers/conversation. */
import type { Permission, Question } from 'shared/bridge';
import { toolTarget } from 'core/agents';

export const TOOL_LABELS: Record<string, string> = {
  Write: 'Écrire le fichier', Edit: 'Modifier le fichier', MultiEdit: 'Modifier le fichier', NotebookEdit: 'Modifier le notebook',
  Read: 'Lire le fichier', Bash: 'Exécuter la commande', WebFetch: 'Consulter la page', WebSearch: 'Chercher sur le web',
};
// Pour le fil seulement : une demande de ces outils montre leurs paramètres bruts.
const OTHERS: Record<string, string> = {
  Skill: 'Suivre le skill', Agent: 'Lancer un sous-agent', Grep: 'Chercher dans les fichiers', Glob: 'Chercher des fichiers',
  AskUserQuestion: 'Poser une question', ExitPlanMode: 'Proposer un plan', TodoWrite: 'Tenir sa liste', ToolSearch: 'Charger un outil',
  mcp__vibecoder__screen: 'Regarder la fenêtre', mcp__vibecoder__capture: 'Capturer la fenêtre', mcp__vibecoder__log: 'Lire le journal',
  mcp__vibecoder__process: 'Agir sur un processus', mcp__vibecoder__worktree: 'Ouvrir un worktree',
};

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
  return `${TOOL_LABELS[tool] || OTHERS[tool] || tool}${detail ? ` : ${detail}` : ''}`;
}

// Pour une demande d'autorisation : ni chemin raccourci ni coupure silencieuse
// (c'est sur ce texte qu'on autorise). Outil inconnu : ses paramètres bruts.
export const PERMISSION_MAX = 20000;
export function permissionText(tool: string, input: unknown) {
  const target = tool in TOOL_LABELS ? toolTarget(input) : undefined;
  const detail = target === undefined ? JSON.stringify(input || {}, null, 2) : String(target);
  const cut = detail.length > PERMISSION_MAX
    ? `\n\n… ${detail.length - PERMISSION_MAX} caractères de plus ne sont pas affichés : dans le doute, refusez.` : '';
  return `${TOOL_LABELS[tool] || tool} :\n${detail.slice(0, PERMISSION_MAX)}${cut}`;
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
  const what = questions ? 'vous pose une question' : typeof plan === 'string' ? 'propose un plan' : 'demande l\'autorisation';
  return {
    key: p.key, text: permissionText(p.tool, p.input), always: p.always,
    title: `${agentName} ${what}${p.waiting ? ` (${p.waiting} autre${p.waiting > 1 ? 's' : ''} en attente)` : ''}`,
    ...(p.reason ? { reason: p.reason } : {}), ...(questions ? { questions } : {}), ...(typeof plan === 'string' ? { plan } : {}),
  };
}
