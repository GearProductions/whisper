/** journal — ce qui s'est passé sur une branche, d'après les transcriptions de
 *  Claude Code : une ligne par événement (JournalEvent), de l'agent et de ses
 *  sous-agents. Une demande, une réponse, un skill, une question et sa réponse,
 *  une commande, un fichier changé ou lu, un échec. Les textes sont coupés et
 *  les secrets reconnaissables masqués (redact, I-65) : le journal vit plus
 *  longtemps que les transcriptions, que Claude Code efface au bout d'un mois.
 *  journalReader : une transcription, ligne à ligne ; withEvents : ses
 *  événements ajoutés au journal d'une branche, à la place des mêmes.
 *  Pur. Ne connaît pas : le disque, l'appli, le journal des agents (agents.log).
 *  Utilisé par : app/controllers/journal, digest. */
import { saysNothing } from 'core/agents';
import { oneLine } from 'helpers';

export type JournalKind = 'ask' | 'say' | 'skill' | 'agent' | 'question' | 'run' | 'edit' | 'read' | 'tool' | 'compact' | 'stop';
export type JournalEvent = {
  at: string;           // l'heure, en ISO
  src: string;          // la transcription dont il vient
  who: string;          // '' : l'agent ; sinon le sous-agent
  kind: JournalKind;
  text: string;
  detail?: string;      // la commande, la réponse à la question
  files?: string[];     // les fichiers changés ou lus, relatifs au projet
  secs?: number;
  failed?: string;      // le début de l'erreur
  refused?: true;       // l'utilisateur a dit non, ou a arrêté : pas un échec
};

const TEXT_MAX = 400;
const DETAIL_MAX = 600;
const FAILED_MAX = 240;
type Json = Record<string, any>;
// Ce que Claude Code reçoit quand l'utilisateur refuse, ignore ou arrête (cf. core/agents, runtime).
const REFUSED = /^(?:Refusé par l'utilisateur|Interrompu par l'utilisateur|Tour terminé|Annulé|The user doesn't want|\[Request interrupted)/;
// Changer de branche, récupérer, remiser : les fichiers qui bougent ne sont pas l'œuvre de l'agent.
const GIT_MOVES = /\bgit\b[^;&|\n]*\b(?:checkout|switch|pull|merge|rebase|reset|restore|stash|cherry-pick|clone)\b/;

// Ce qui annonce un secret, et le secret : entre guillemets, jusqu'au guillemet fermant ; une variable ($X) n'en est pas un.
// Chaque répétition est bornée : un long texte d'un seul tenant (base64) se lit en temps linéaire.
const NAME = String.raw`(?:(?:token|password|passwd|passphrase|mot de passe|mdp|secret|(?:api|(?:secret[_-]?)?access|private|encryption|signing)[_-]?key)|(?<=_)(?:pass|pwd))`
  + String.raw`(?![_-]?(?:count|limit|budget|usage|size|length|type)(?![a-z]))(?:[_-][\w-]{0,40}|[_-]?key)?`;
const VALUE = String.raw`(?!["'\\]{0,2}[$•])(?:\\"(?:(?!\\")[\s\S])*|"(?:\\[\s\S]|[^"\\])*|'[^']*|(?:\\(?!["'])[\s\S]|[^\s"'\\])+)`;
const SET = String.raw`\s*(?::(?!:)=?|=(?![=>~]))\s*`;
const USER = String.raw`\s(?:-u\s*|--user[\s=]\s*)`;
const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '•••'],
  [/\b(?:gh[pousr]_|github_pat_|glpat-|lin_api_|figd_|dop_v1_|whsec_|[prs]k_(?:live|test)_|sk-|xox[a-z]-|SG\.|ya29\.|ATATT|AKIA|ASIA|AIza)[\w.-]{8,}/g, '•••'],
  [/\b(?:npm|hf)_[A-Za-z0-9]{20,}/g, '•••'],
  [/\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+/g, '•••'],
  [/\b(authorization\\?["']?\s*[:=]\s*\\?["']?)(?!(?:[\w-]{1,40}\s+)?[$•])(?:[\w-]{1,40}[ \t]+)?[^\s"'\\]+/gi, '$1•••'],
  [/\b(bearer\s+)(?=[^\s"']*\d)[\w.~+/=-]{8,}/gi, '$1•••'],
  [new RegExp(`(${NAME}(?:\\\\?["'])?${SET})${VALUE}`, 'gi'), '$1•••'],
  [new RegExp(`(\\bPASS${SET})${VALUE}`, 'g'), '$1•••'],
  [new RegExp(String.raw`(--?[\w-]{0,40}?${NAME}\s+)(?!-)${VALUE}`, 'gi'), '$1•••'],
  // Dit en passant (« mon token abc123 ») : un mot d'un seul tenant, avec un chiffre ; ni une option ni un chemin.
  [new RegExp(String.raw`(${NAME}["']?\s+["']?)(?!-)(?=[a-z_+=~-]{0,200}\d)[\w+=~-]{6,}(?![\w./]|=)`, 'gi'), '$1•••'],
  [new RegExp(String.raw`(${USER}(["'])[^\s:"'+\d][^:"']*:)(?![$•])(?:(?!\2)[\s\S])+`, 'g'), '$1•••'],
  [new RegExp(String.raw`(${USER}[^\s:"'+\d][^\s:"']*:)(?![$•])[^\s"']+`, 'g'), '$1•••'],
  [new RegExp(String.raw`(\b(?:sshpass|mysql\w*|mariadb|(?:docker|podman) login)\b[^\n;|&]{0,200}?\s-p\s*)${VALUE}`, 'g'), '$1•••'],
  [/(:\/\/[^\s:/@]*:)(?![$•])[^\s/]+@/g, '$1•••@'],
  [/(:\/\/)[^\s:/@•]{16,}@/g, '$1•••@'],
];
export const redact = (text: string) => SECRETS.reduce((s, [re, to]) => s.replace(re, to), text);
const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const said = (text: unknown, max = TEXT_MAX) => cut(oneLine(redact(String(text ?? ''))), max);

const textOf = (content: unknown): string => (typeof content === 'string' ? content
  : Array.isArray(content) ? content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n') : '');

// Écrit par l'utilisateur, pas par un sous-agent ni une tâche de fond qui rend son rapport.
const ofUser = (origin: Json | undefined) => !origin || origin.kind === 'human';

// Ce que l'utilisateur a écrit : sans ce que Claude Code y ajoute ; une commande, telle que tapée ; '' : rien de lui.
function asked(text: string): string {
  const command = /<command-name>([^<]*)<\/command-name>/.exec(text)?.[1].trim();
  if (command) return `${command} ${/<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? ''}`.trim();
  if (/^\s*<(local-command|task-notification)/.test(text)) return '';
  return text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim();
}

// `src` : son nom, stable ; `who` : le sous-agent dont elle est ('' : l'agent) ; `short` : un chemin tel qu'on le montre.
export function journalReader(src: string, who: string, short: (file: string) => string) {
  const branches = new Map<string, JournalEvent[]>();
  const calls = new Map<string, { event: JournalEvent; at: number; command: string }>();
  let branch = '';

  const add = (at: string, kind: JournalKind, text: string, more: Partial<JournalEvent> = {}): JournalEvent => {
    const event = { at, src, who, kind, text, ...more };
    if (!branches.has(branch)) branches.set(branch, []);
    branches.get(branch)!.push(event);
    return event;
  };

  function tool(at: string, b: Json): JournalEvent {
    const i = b.input ?? {};
    const name = String(b.name);
    if (name === 'Bash') return add(at, 'run', said(i.description || i.command), { detail: said(i.command, DETAIL_MAX) });
    if (name === 'Skill') return add(at, 'skill', said(`/${i.skill ?? ''} ${i.args ?? ''}`));
    if (name === 'Agent' || name === 'Task') return add(at, 'agent', said(i.description), { detail: String(i.subagent_type ?? '') });
    if (name === 'AskUserQuestion') return add(at, 'question', said((Array.isArray(i.questions) ? i.questions : []).map((q: Json) => q?.question).join(' · '), DETAIL_MAX));
    const file = i.file_path ?? i.notebook_path;
    if (typeof file === 'string') return add(at, name === 'Read' ? 'read' : 'edit', short(file), { files: [short(file)] });
    const what = i.description ?? i.query ?? i.pattern ?? i.url ?? i.prompt ?? i.name ?? '';
    return add(at, 'tool', said(`${name.replace(/^mcp__/, '').replaceAll('__', ' · ')} ${typeof what === 'string' ? what : ''}`));
  }

  function result(at: number, b: Json, out: Json | string | undefined) {
    const call = calls.get(b.tool_use_id);
    if (!call) return;
    calls.delete(b.tool_use_id);
    const { event } = call;
    const secs = Math.round((at - call.at) / 1000);
    if (event.kind === 'run' && secs > 0) event.secs = secs;
    if (b.is_error) {
      const why = textOf(b.content).replace(/<\/?tool_use_error>/g, '').trim();
      if (REFUSED.test(why)) event.refused = true;
      else event.failed = said(why, FAILED_MAX) || '?';
    }
    if (!out || typeof out !== 'object') return;
    if (out.answers) event.detail = said(Object.values(out.answers).join(' · '), DETAIL_MAX);
    const changed = out.bashEditDiff?.changedFiles;
    if (Array.isArray(changed) && changed.length && !GIT_MOVES.test(call.command)) event.files = changed.map((f) => short(String(f)));
  }

  function line(text: string) {
    if (!/"type":"(assistant|user|attachment|system)"/.test(text)) return;
    let d: Json;
    try { d = JSON.parse(text); } catch { return; }
    const at = Date.parse(d.timestamp);
    if (!Number.isFinite(at)) return;
    if (typeof d.gitBranch === 'string' && d.gitBranch) branch = d.gitBranch;
    if (d.type === 'attachment') {   // un message envoyé pendant un tour
      const { type, commandMode, origin, prompt } = d.attachment ?? {};
      if (type === 'queued_command' && commandMode === 'prompt' && !who && ofUser(origin)) add(d.timestamp, 'ask', said(textOf(prompt)));
      return;
    }
    if (d.type === 'system') { if (d.subtype === 'compact_boundary') add(d.timestamp, 'compact', ''); return; }
    const content = d.message?.content;
    if (d.type === 'assistant') {
      if (saysNothing(d.message)) return;
      for (const b of Array.isArray(content) ? content : []) {
        if (b?.type === 'text') {
          const words = said(String(b.text).replace(/<audio>[\s\S]*$/, ''));
          if (words) add(d.timestamp, 'say', words);
        }
        if (b?.type === 'tool_use') calls.set(b.id, { event: tool(d.timestamp, b), at, command: String(b.input?.command ?? '') });
      }
      return;
    }
    const results = Array.isArray(content) ? content.filter((b: Json) => b?.type === 'tool_result') : [];
    for (const b of results) result(at, b, d.toolUseResult);
    if (results.length || d.isMeta || d.isCompactSummary || who || !ofUser(d.origin)) return;
    const words = asked(textOf(content));
    if (/^\[Request interrupted by user/.test(words)) add(d.timestamp, 'stop', '');
    else if (words) add(d.timestamp, 'ask', said(words));
  }

  return { line, done: () => branches };
}

export const readEvents = (text: string | null): JournalEvent[] => (text ?? '').split('\n').flatMap((l) => {
  try { return l ? [JSON.parse(l) as JournalEvent] : []; } catch { return []; }
});

// Le journal d'une branche avec les événements d'une transcription, dans l'ordre des heures : chacun prend la place du
// même, relu ; tous les autres restent, ceux d'une transcription effacée (I-65) comme ceux d'une copie de la même
// conversation. Au-delà de `max` caractères : sans les lectures, puis sans les plus anciens.
const keyOf = (e: JournalEvent) => `${e.src} ${e.at} ${e.kind} ${e.who}`;
export function withEvents(kept: string | null, events: JournalEvent[], max: number): string {
  const again = new Set(events.map(keyOf));
  const all = [...readEvents(kept).filter((e) => !again.has(keyOf(e))), ...events].sort((a, b) => a.at.localeCompare(b.at));
  const linesOf = (list: JournalEvent[]) => list.map((e) => `${JSON.stringify(e)}\n`);
  const sizeOf = (list: string[]) => list.reduce((n, l) => n + l.length, 0);
  let lines = linesOf(all);
  if (sizeOf(lines) > max) lines = linesOf(all.filter((e) => e.kind !== 'read'));
  let size = sizeOf(lines);
  let from = 0;
  while (size > max && from < lines.length) size -= lines[from++].length;
  return lines.slice(from).join('');
}
