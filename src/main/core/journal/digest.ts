/** digest — le journal d'une branche en un texte que l'agent peut lire en
 *  entier : par demande de l'utilisateur, les skills, les questions et leurs
 *  réponses, les sous-agents, les fichiers changés, les commandes en échec, le
 *  dernier mot de l'agent. En anglais, comme tout ce que l'appli lui dit. Trop
 *  long : les demandes les plus anciennes restent dans le fichier.
 *  Pur. Utilisé par : app/controllers/journal (l'outil journal). */
import type { JournalEvent } from './journal';

const DIGEST_MAX = 40_000;
const FILES_MAX = 15;
const FAILED_MAX = 6;

const when = (at: string) => new Date(at).toLocaleString('sv').slice(0, 16);
const more = (n: number, max: number) => (n > max ? ` (and ${n - max} more)` : '');

// Les événements, découpés à chaque demande de l'utilisateur.
export function byRequest(events: JournalEvent[]): JournalEvent[][] {
  const groups: JournalEvent[][] = [];
  for (const e of events) {
    if (e.kind === 'ask' || !groups.length) groups.push([]);
    groups.at(-1)!.push(e);
  }
  return groups;
}

function section(group: JournalEvent[]): string {
  const [first] = group;
  const of = (...kinds: JournalEvent['kind'][]) => group.filter((e) => kinds.includes(e.kind));
  const by = (e: JournalEvent) => (e.who ? ` [${e.who}]` : '');
  const files = new Map<string, number>();
  for (const e of of('edit', 'run')) if (!e.failed && !e.refused) for (const f of e.files ?? []) files.set(f, (files.get(f) ?? 0) + 1);
  const runs = of('run');
  const failed = group.filter((e) => e.failed);
  const last = of('say').filter((e) => !e.who).at(-1);
  return [
    `## ${when(first.at)} ${first.kind === 'ask' ? `The user: ${first.text}` : '(before any request)'}`,
    ...of('skill').map((e) => `- skill${by(e)}: ${e.text}`),
    ...of('question').map((e) => `- asked: ${e.text} → ${e.refused ? 'the user did not answer' : e.detail ?? 'no answer'}`),
    ...of('agent').map((e) => `- subagent ${e.detail || '?'}: ${e.text}`),
    ...(files.size ? [`- changed: ${[...files].slice(0, FILES_MAX).map(([f, n]) => (n > 1 ? `${f} ×${n}` : f)).join(', ')}${more(files.size, FILES_MAX)}`] : []),
    ...(runs.length ? [`- ${runs.length} command${runs.length > 1 ? 's' : ''}, ${runs.filter((e) => e.failed).length} failed`] : []),
    ...failed.slice(0, FAILED_MAX).map((e) => `  - failed${by(e)}: ${e.text} — ${e.failed}`),
    ...(failed.length > FAILED_MAX ? [`  - …${more(failed.length, FAILED_MAX)}`] : []),
    ...group.filter((e) => e.refused && e.kind !== 'question').map((e) => `- refused by the user${by(e)}: ${e.text}`),
    ...of('stop').map(() => '- stopped by the user'),
    ...(last ? [`- the agent's last word: ${last.text}`] : []),
  ].join('\n');
}

export function digest(events: JournalEvent[], file: string): string {
  if (!events.length) return `Nothing recorded for this branch yet (${file}).`;
  const sections = byRequest(events).map(section);
  let size = 0;
  let from = sections.length;
  while (from > 0 && size + sections[from - 1].length <= DIGEST_MAX) size += sections[--from].length + 2;
  from = Math.min(from, sections.length - 1);
  return [
    `${events.length} events from ${when(events[0].at)} to ${when(events.at(-1)!.at)}, ${sections.length} requests, ${new Set(events.filter((e) => e.who).map((e) => e.src)).size} subagents.`,
    `Every event, one JSON object per line (at, src, who: '' is the agent, kind, text, detail, files, secs, failed): ${file}. Search it for what this digest leaves out.`,
    ...(from ? [`The ${from} oldest requests are only in the file.`] : []),
    ...sections.slice(from),
  ].join('\n\n');
}
