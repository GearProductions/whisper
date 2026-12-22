/** palette — la palette Ctrl+K, sans le DOM : ce qu'elle liste (les agents par
 *  dépôt avec leurs worktrees, les blocs de l'écran, les opérations git, les
 *  commandes du parcours, un nouvel agent), sa portée (Tab), sa recherche
 *  (chaque mot, sans casse) et ce que fait Entrée sur chaque ligne. Les
 *  initiales de la pastille d'un agent (initials).
 *  Ne connaît pas : le DOM, React, le pont.
 *  Utilisé par : app/panel (panel-app), app/panel/vibecoder (palette, avatar). */
import { searchMatch, SKILLS, type GitOp, type Skill, type Strings } from 'core/vibecoder';
import { blocksOf, BLOCKS, placed, type BlockId } from 'shared/layout';
import type { AgentView, VibeView } from 'technicals/bridge';

export type Scope = 'all' | 'agents' | 'blocks' | 'actions';
export const SCOPES: Scope[] = ['all', 'agents', 'blocks', 'actions'];

// Ce que fait Entrée.
export type PaletteMove = { show: string } | { block: BlockId } | { run: GitOp } | { skill: Skill } | { add: true };
export type PaletteItem =
  | { kind: 'agent'; key: string; agent: AgentView; move: PaletteMove }
  | { kind: 'row'; key: string; icon: 'block' | 'op' | 'skill' | 'add'; label: string; end: string; move: PaletteMove };
export type PaletteGroup = { id: string; label: string; items: PaletteItem[] };

// Deux initiales (la pastille d'un agent) : celles des deux premiers mots du nom, sinon ses deux premières lettres.
export const initials = (name: string) => {
  const words = name.split(/[\s\-_.]+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)).toUpperCase();
};

export const nextScope = (s: Scope): Scope => SCOPES[(SCOPES.indexOf(s) + 1) % SCOPES.length];

// Les opérations du dépôt de l'agent affiché : aucune sans dépôt, retirer le worktree dans un worktree seulement.
const opsOf = (view: VibeView | null): GitOp[] => (!view?.repo ? [] : ['fetch', 'pull', 'push', 'rebase', ...(view.child ? ['remove-worktree' as const] : [])]);

export function paletteItems(agents: AgentView[], view: VibeView | null, scope: Scope, query: string, t: Strings): PaletteGroup[] {
  const groups: PaletteGroup[] = [];
  const on = (s: Scope) => scope === 'all' || scope === s;
  if (on('agents')) {
    for (const a of agents) {
      if (!searchMatch(query, a.name, a.repo, a.branch ?? '')) continue;
      const id = `agents:${a.repo}`;
      let g = groups.find((x) => x.id === id);
      if (!g) groups.push(g = { id, label: a.repo, items: [] });
      g.items.push({ kind: 'agent', key: a.id, agent: a, move: { show: a.id } });
    }
  }
  const add = (id: Scope, rows: Omit<Extract<PaletteItem, { kind: 'row' }>, 'kind'>[]) => {
    const items = rows.filter((r) => searchMatch(query, r.label, r.end)).map((r) => ({ kind: 'row' as const, ...r }));
    if (on(id) && items.length) groups.push({ id, label: t.paletteScopes[id], items });
  };
  if (view) {
    const shown = blocksOf(placed(view.layout, view.panels.map((p) => p.name)));
    const block = (b: BlockId, label: string) => ({ key: b, icon: 'block' as const, label, end: shown.includes(b) ? t.paletteShown : '', move: { block: b } });
    add('blocks', [...BLOCKS.map((b) => block(b, t.blocks[b])), ...view.panels.map((p) => block(`panel:${p.name}`, p.title))]);
  }
  add('actions', [
    { key: 'new-agent', icon: 'add', label: t.newAgent.label, end: t.newAgent.keys, move: { add: true } },
    ...opsOf(view).map((op) => ({ key: op, icon: 'op' as const, label: t.ops[op][0], end: '', move: { run: op } })),
    ...(view ? SKILLS.map((s) => ({ key: `skill:${s}`, icon: 'skill' as const, label: t.skills[s][0], end: `/vibecoder:${s}`, move: { skill: s } })) : []),
  ]);
  return groups;
}
