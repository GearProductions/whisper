/** metrics — une transcription de Claude Code (une ligne JSON par événement)
 *  réduite à des nombres et des noms : aucun texte de message n'est gardé,
 *  seulement le titre de la conversation. Une ligne de relevé (MetricsRow) par
 *  jour, branche et travail : le skill ou la commande du message en cours,
 *  sinon la conversation elle-même.
 *  Le coût d'un appel, en équivalent API, se range là où il naît :
 *  - relire le contexte (reread) : toute la conversation, à chaque appel ;
 *  - ce qui entre dans le contexte (action.fresh) : la charge des outils de
 *    l'appel d'avant, dont le résultat vient d'arriver ;
 *  - ce que Claude écrit (action.out) : ses propres outils, ou « Réponse » ;
 *  - le premier appel (start), et le contexte réécrit parce que le cache est
 *    perdu (lost) : à part.
 *  Un appel écrit sur plusieurs lignes ne compte qu'une fois ; plusieurs outils
 *  d'un même appel se le partagent.
 *  Pur. Ne connaît pas : le disque, l'appli.
 *  Utilisé par : app/controllers/metrics. */

export type ActionCost = { n: number; fresh: number; out: number; secs: number };
export type MetricsRow = {
  day: string; branch: string; work: string;
  models: Record<string, number>;     // dollars par famille de modèle
  calls: number; tokens: number;
  reread: number; start: number; lost: number;
  peak: number;                       // le plus gros contexte, en jetons
  secs: number;                       // le temps du modèle
  actions: Record<string, ActionCost>;
};
export type FileMetrics = { project: string; title: string; rows: MetricsRow[] };

// $ par million de jetons : entrée, sortie, cache lu ; écriture de cache = entrée × 1,25 (5 min) ou × 2 (1 h).
// ponytail: un modèle plus ancien compte au prix de sa famille d'aujourd'hui ; une table par version si l'écart gêne.
const PRICES: Record<string, [number, number, number]> = { fable: [8, 40, 0.2], opus: [4, 20, 0.2], sonnet: [2, 10, 0.1], haiku: [0.1, 0.5, 0.01] };
const HAIKU_LONG = 100_000;            // au-delà, Haiku coûte cinq fois plus
const GAP_MAX_S = 900;
const REPLY = 'Réponse';
const CONVERSATION = 'conversation';
// Ces outils attendent quelqu'un d'autre : leur durée n'est pas la leur.
const WAITING = new Set(['Agent', 'Task', 'AskUserQuestion', 'ExitPlanMode']);

type Usage = { input: number; output: number; read: number; write5m: number; write1h: number };
type Json = Record<string, any>;

export function costOf(model: string, u: Usage): { family: string; fresh: number; read: number; out: number } | null {
  const family = Object.keys(PRICES).find((f) => model.includes(f));
  if (!family) return null;
  const total = u.input + u.read + u.write5m + u.write1h;
  const [input, output, read] = PRICES[family].map((p) => (p * (family === 'haiku' && total > HAIKU_LONG ? 5 : 1)) / 1e6);
  return { family, fresh: input * (u.input + 1.25 * u.write5m + 2 * u.write1h), read: read * u.read, out: output * u.output };
}

// Une commande de shell, au nom qui se regroupe : `cd /x && git -C /y status -s` → « $ git status ».
const WITH_VERB = new Set(['git', 'npm', 'npx', 'yarn', 'gh', 'cargo', 'podman', 'uv', 'mise']);
const LEAD = /^\s*(#[^\n]*\n|cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;|\n)|[A-Za-z_]\w*=("[^"]*"|'[^']*'|\$\([^)]*\)|[^\s;&]*)(\s*(&&|;|\n)|\s+)|(env|timeout|time|nice)\s+(-\S+\s+)*(\d+s?\s+)?|set\s+-\S+\s*(&&|;|\n)|\s+)/;
export function shellName(command: unknown): string {
  let s = String(command ?? '');
  for (let next = s.replace(LEAD, ''); next !== s; next = s.replace(LEAD, '')) s = next;
  const w = s.split(/[\s;|&()<>]+/).filter(Boolean);
  const program = (w[0] ?? '?').replace(/["']/g, '').replace(/^.*\//, '').slice(0, 40);
  if (!WITH_VERB.has(program)) return `$ ${program}`;
  let i = 1;
  while (w[i]?.startsWith('-') || w[i - 1] === '-C') i++;
  const verb = w[i] === 'run' ? `run ${w[i + 1] ?? ''}` : w[i] ?? '';
  return `$ ${program} ${verb}`.trim().slice(0, 60);
}
const toolName = ({ name, input }: Json): string => (name === 'Bash' ? shellName(input?.command)
  : String(name).startsWith('mcp__') ? String(name).split('__').slice(1).join(' · ') : String(name));

// Le projet d'un dossier : lui-même, le dépôt pour un worktree (<dépôt>-worktrees/…, <dépôt>/.claude/worktrees/…) ; son nom.
export const projectRoot = (cwd: string): string => /^(.*?[^/\\])(?:-worktrees|[/\\]\.claude[/\\]worktrees)(?:[/\\]|$)/.exec(cwd)?.[1] ?? cwd;
export const projectOf = (cwd: string): string => projectRoot(cwd).split(/[/\\]/).filter(Boolean).at(-1) ?? '?';

// Le message de l'utilisateur qui ouvre une demande : la commande qu'il lance, ou '' ; null : pas une demande (un résultat
// d'outil, un avis de fin, un résumé de compaction).
function asked(d: Json): string | null {
  const content = d.message?.content;
  if (d.isMeta || d.isCompactSummary || d.origin?.kind) return null;
  if (Array.isArray(content) && content.some((b) => b?.type === 'tool_result')) return null;
  const text = typeof content === 'string' ? content : content?.find?.((b: Json) => b?.type === 'text')?.text;
  return typeof text === 'string' ? /<command-name>\/?([^<\s]+)<\/command-name>/.exec(text.slice(0, 500))?.[1] ?? '' : null;
}

const count = (n: unknown) => (typeof n === 'number' && n > 0 ? n : 0);
type Call = { at: number; row: MetricsRow; model: string; usage: Usage; tools: string[] };

// reader(agent) : lire une transcription ligne à ligne, puis done(), qu'on peut rappeler après d'autres lignes. `agent` : le sous-agent dont elle est (null : une
// conversation) ; son nom est alors le travail.
export function metricsReader(agent: string | null) {
  const rows = new Map<string, MetricsRow>();
  const calls = new Map<string, Call>();
  const tools = new Map<string, { name: string; at: number; row: MetricsRow }>();
  let project = '';
  let title = '';
  let work = agent ? `⤷ ${agent}` : CONVERSATION;
  let before = 0;

  const rowOf = (day: string, branch: string): MetricsRow => {
    const key = `${day}|${branch}|${work}`;
    if (!rows.has(key)) rows.set(key, { day, branch, work, models: {}, calls: 0, tokens: 0, reread: 0, start: 0, lost: 0, peak: 0, secs: 0, actions: {} });
    return rows.get(key)!;
  };
  const action = (row: MetricsRow, name: string) => (row.actions[name] ??= { n: 0, fresh: 0, out: 0, secs: 0 });

  function line(text: string) {
    // La plupart des lignes ne servent pas ici : ne pas les analyser.
    if (!/"type":"(assistant|user|ai-title)"/.test(text)) return;
    let d: Json;
    try { d = JSON.parse(text); } catch { return; }
    if (d.type === 'ai-title') { title = String(d.aiTitle ?? '').slice(0, 120); return; }
    const at = Date.parse(d.timestamp);
    if (!Number.isFinite(at)) return;
    const gap = before ? Math.min(GAP_MAX_S, Math.max(0, (at - before) / 1000)) : 0;
    before = at;
    project ||= typeof d.cwd === 'string' ? projectOf(d.cwd) : '';
    if (d.type === 'user') {
      const command = agent ? null : asked(d);
      if (command !== null) work = command ? `/${command}` : CONVERSATION;
      if (Array.isArray(d.message?.content)) for (const b of d.message.content) {
        const t = b?.type === 'tool_result' && tools.get(b.tool_use_id);
        if (t && !WAITING.has(t.name)) action(t.row, t.name).secs += Math.min(GAP_MAX_S, Math.max(0, (at - t.at) / 1000));
      }
      return;
    }
    const m = d.message;
    if (!m?.usage) return;
    const u = m.usage;
    const write1h = count(u.cache_creation?.ephemeral_1h_input_tokens);
    const usage = { input: count(u.input_tokens), output: count(u.output_tokens), read: count(u.cache_read_input_tokens),
      write1h, write5m: Math.max(0, count(u.cache_creation_input_tokens) - write1h) };
    const key = `${m.id}|${d.requestId}`;
    const call = calls.get(key) ?? { at, row: rowOf(new Date(at).toLocaleDateString('sv'), String(d.gitBranch ?? '')), model: String(m.model ?? ''), usage, tools: [] };
    calls.set(key, { ...call, usage });   // la dernière ligne d'un appel a le bon compte
    call.row.secs += gap;
    for (const b of Array.isArray(m.content) ? m.content : []) {
      if (b?.type !== 'tool_use') continue;
      const name = toolName(b);
      call.tools.push(name);
      tools.set(b.id, { name, at, row: call.row });
      if (b.name === 'Skill' && !agent && typeof b.input?.skill === 'string') work = `/${b.input.skill}`;
    }
  }

  function done(): FileMetrics {
    let last: { total: number; tools: string[] } | null = null;
    const counted = new Map([...rows.values()].map((r) => [r, structuredClone(r)]));
    for (const { row: of, model, usage: u, tools: used } of calls.values()) {
      const row = counted.get(of)!;
      const cost = costOf(model, u);
      if (!cost) continue;
      const total = u.input + u.read + u.write5m + u.write1h;
      const names = used.length ? used : [REPLY];
      row.calls++;
      row.tokens += total + u.output;
      row.peak = Math.max(row.peak, total);
      row.models[cost.family] = (row.models[cost.family] ?? 0) + cost.fresh + cost.read + cost.out;
      row.reread += cost.read;
      if (!last) row.start += cost.fresh;
      else if (u.read < 0.5 * last.total) row.lost += cost.fresh;
      else for (const n of last.tools) action(row, n).fresh += cost.fresh / last.tools.length;
      for (const n of names) { const a = action(row, n); a.n++; a.out += cost.out / names.length; }
      last = { total, tools: names };
    }
    return { project: project || '?', title, rows: [...counted.values()].filter((r) => r.calls).map(rounded) };
  }

  return { line, done };
}

const rounded = <T,>(v: T): T => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'number' ? Math.round(x * 1e5) / 1e5 : x)));
