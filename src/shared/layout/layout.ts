/** layout — la disposition de la fenêtre, un arbre par projet
 *  (panels/layout.json) : un bloc seul, des onglets, une rangée, une colonne.
 *  La lire et dire ce qui ne va pas (parseLayout), la compléter pour l'écran
 *  (placed : un bloc nommé deux fois ne compte qu'une, un panneau disparu ne
 *  se montre pas, un panneau placé nulle part rejoint les onglets principaux),
 *  la changer (resize, hide, show, move). Pur.
 *  Ne connaît pas : le disque, la page. Utilisé par : controllers/panels (le
 *  fichier), core/layout de la page. */

export const BLOCKS = ['conversation', 'note', 'artifacts', 'branches', 'tasks', 'processes'] as const;
export type BlockId = (typeof BLOCKS)[number] | `panel:${string}`;
export type LayoutNode = BlockId | LayoutGroup;
export type LayoutGroup =
  | { tabs: BlockId[]; size?: number }
  | { row: LayoutNode[]; size?: number }
  | { column: LayoutNode[]; size?: number };
export type Layout = { layout: LayoutNode; hidden?: BlockId[] };
export type Side = 'left' | 'right' | 'top' | 'bottom';

export const PANEL_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const DEPTH_MAX = 6;
const NODES_MAX = 60;

export const DEFAULT_LAYOUT: Layout = {
  layout: { row: [
    { tabs: ['note', 'artifacts', 'branches'], size: 62 },
    { tabs: ['conversation', 'tasks', 'processes'], size: 38 },
  ] },
};

export const isBlock = (v: unknown): v is BlockId =>
  typeof v === 'string' && ((BLOCKS as readonly string[]).includes(v) || (v.startsWith('panel:') && PANEL_NAME.test(v.slice(6))));

const kids = (n: LayoutGroup): LayoutNode[] => ('tabs' in n ? n.tabs : 'row' in n ? n.row : n.column);
const withKids = (n: LayoutGroup, list: LayoutNode[]): LayoutGroup => {
  const size = n.size === undefined ? {} : { size: n.size };
  return 'tabs' in n ? { tabs: list as BlockId[], ...size } : 'row' in n ? { row: list, ...size } : { column: list, ...size };
};
const sized = (n: LayoutNode, size: number): LayoutGroup => (typeof n === 'string' ? { tabs: [n], size } : { ...n, size });

export const blocksOf = (n: LayoutNode): BlockId[] => (typeof n === 'string' ? [n] : kids(n).flatMap(blocksOf));

// parseLayout(json) : la disposition écrite, ou la phrase (en anglais, pour l'agent) qui dit où elle est fautive.
export function parseLayout(json: unknown): { ok: true; layout: Layout } | { ok: false; error: string } {
  let count = 0;
  const seen = new Set<string>();
  const fail = (at: string, why: string): never => { throw new Error(`${at}: ${why}`); };
  const node = (v: unknown, at: string, depth: number): LayoutNode => {
    if (++count > NODES_MAX || depth > DEPTH_MAX) fail(at, `too many nodes (${NODES_MAX} at most, ${DEPTH_MAX} levels)`);
    if (typeof v === 'string') return block(v, at);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return fail(at, 'expected a block name or { "tabs" | "row" | "column": [...] }');
    const o = v as Record<string, unknown>;
    const kind = (['tabs', 'row', 'column'] as const).filter((k) => k in o);
    const other = Object.keys(o).find((k) => k !== 'size' && !(kind as string[]).includes(k));
    if (kind.length !== 1 || other) fail(at, `exactly one of "tabs", "row", "column", plus an optional "size"${other ? ` (unknown key "${other}")` : ''}`);
    const list = o[kind[0]];
    if (!Array.isArray(list) || !list.length) return fail(`${at}.${kind[0]}`, 'expected a non-empty list');
    if (o.size !== undefined && !(typeof o.size === 'number' && o.size > 0 && o.size <= 100)) fail(`${at}.size`, 'expected a number between 0 and 100');
    const size = o.size === undefined ? {} : { size: o.size as number };
    const children = list.map((c, i) => (kind[0] === 'tabs' ? block(c, `${at}.tabs[${i}]`) : node(c, `${at}.${kind[0]}[${i}]`, depth + 1)));
    return { [kind[0]]: children, ...size } as LayoutGroup;
  };
  const block = (v: unknown, at: string): BlockId => {
    if (!isBlock(v)) return fail(at, `unknown block ${JSON.stringify(v)} (one of ${BLOCKS.join(', ')}, panel:<name>)`);
    if (seen.has(v)) fail(at, `block "${v}" is placed twice`);
    seen.add(v);
    return v;
  };
  try {
    if (!json || typeof json !== 'object' || Array.isArray(json)) return fail('layout.json', 'expected { "layout": …, "hidden": […] }');
    const o = json as Record<string, unknown>;
    const other = Object.keys(o).find((k) => k !== 'layout' && k !== 'hidden');
    if (other) fail('layout.json', `unknown key "${other}"`);
    const layout = node(o.layout, 'layout', 1);
    if (!seen.has('conversation')) fail('layout', 'the "conversation" block must stay visible');
    if (o.hidden === undefined) return { ok: true, layout: { layout } };
    if (!Array.isArray(o.hidden)) return fail('hidden', 'expected a list of blocks');
    return { ok: true, layout: { layout, hidden: o.hidden.map((b, i) => block(b, `hidden[${i}]`)) } };
  } catch (err) { return { ok: false, error: (err as Error).message }; }
}

// Retire les blocs que `keep` refuse ; un groupe vidé disparaît, un groupe d'un seul enfant (rangée, colonne) s'efface devant lui.
function prune(n: LayoutNode, keep: (b: BlockId) => boolean): LayoutNode | null {
  if (typeof n === 'string') return keep(n) ? n : null;
  const list = kids(n).flatMap((c) => prune(c, keep) ?? []);
  if (!list.length) return null;
  if ('tabs' in n || list.length > 1) return withKids(n, list);
  return n.size === undefined ? list[0] : sized(list[0], n.size);
}

// Les onglets principaux : le groupe de la note (sinon des artefacts, des branches), sinon le premier sans la conversation,
// sinon le premier. Un panneau posé seul contre un bord n'attire donc pas les autres.
function mainTabs(n: LayoutNode): LayoutGroup | null {
  const all: LayoutGroup[] = [];
  const walk = (x: LayoutNode) => { if (typeof x === 'string') return; if ('tabs' in x) all.push(x); else kids(x).forEach(walk); };
  walk(n);
  const others = all.filter((g) => !blocksOf(g).includes('conversation'));
  const home = (['note', 'artifacts', 'branches'] as const).flatMap((b) => others.find((g) => blocksOf(g).includes(b)) ?? []);
  return home[0] ?? others[0] ?? all[0] ?? null;
}
const swap = (n: LayoutNode, from: LayoutNode, to: LayoutNode): LayoutNode =>
  (n === from ? to : typeof n === 'string' || 'tabs' in n ? n : withKids(n, kids(n).map((c) => swap(c, from, to))));

function addToMain(n: LayoutNode, blocks: BlockId[]): LayoutNode {
  if (!blocks.length) return n;
  const main = mainTabs(n);
  return main ? swap(n, main, withKids(main, [...kids(main), ...blocks])) : { row: [{ tabs: blocks, size: 62 }, sized(n, 38)] };
}

// Ce que l'écran montre : l'arbre sans les panneaux disparus, avec les panneaux placés nulle part ni cachés.
export function placed({ layout, hidden = [] }: Layout, panels: string[]): LayoutNode {
  const here = panels.map((p) => `panel:${p}` as BlockId);
  const known = (b: BlockId) => !b.startsWith('panel:') || here.includes(b);
  const tree = prune(layout, known) ?? 'conversation';
  const shown = blocksOf(tree);
  return addToMain(tree, here.filter((b) => !shown.includes(b) && !hidden.includes(b)));
}

// Les blocs qu'on peut rouvrir : connus, et pas à l'écran.
export const closed = (l: Layout, panels: string[]): BlockId[] => {
  const shown = blocksOf(placed(l, panels));
  return [...BLOCKS, ...panels.map((p) => `panel:${p}` as BlockId)].filter((b) => !shown.includes(b));
};

/* Les changements partent de l'arbre affiché (placed) : ce que l'utilisateur voit devient le fichier. */

const make = (tree: LayoutNode, hidden: BlockId[]): Layout => ({ layout: tree, ...(hidden.length ? { hidden } : {}) });

// Cacher un bloc ; la conversation reste.
export function hide(l: Layout, panels: string[], b: BlockId): Layout {
  if (b === 'conversation') return l;
  const tree = prune(placed(l, panels), (x) => x !== b);
  return tree ? make(tree, [...(l.hidden ?? []).filter((x) => x !== b), b]) : l;
}

// Montrer un bloc caché, dans les onglets principaux ; déjà là : rien.
export function show(l: Layout, panels: string[], b: BlockId): Layout {
  const tree = placed(l, panels);
  return blocksOf(tree).includes(b) ? l : make(addToMain(tree, [b]), (l.hidden ?? []).filter((x) => x !== b));
}

// Poser un bloc contre un bord de la fenêtre.
export function move(l: Layout, panels: string[], b: BlockId, side: Side): Layout {
  const rest = prune(placed(l, panels), (x) => x !== b);
  if (!rest) return l;
  const mine = sized(b, 35);
  const other = sized(rest, 65);
  const list = side === 'left' || side === 'top' ? [mine, other] : [other, mine];
  return make(side === 'left' || side === 'right' ? { row: list } : { column: list }, (l.hidden ?? []).filter((x) => x !== b));
}

// Les tailles (en %) des enfants du groupe au bout de `path` (les rangs depuis la racine).
export function resize(l: Layout, panels: string[], path: number[], sizes: number[]): Layout {
  const at = (n: LayoutNode, [i, ...rest]: number[]): LayoutNode => {
    if (typeof n === 'string' || 'tabs' in n) return n;
    if (i === undefined) return withKids(n, kids(n).map((c, k) => sized(c, Math.round(sizes[k] * 10) / 10)));
    return withKids(n, kids(n).map((c, k) => (k === i ? at(c, rest) : c)));
  };
  return make(at(placed(l, panels), path), l.hidden ?? []);
}

// La part de chaque enfant d'un groupe, en % : ses `size`, celles qui manquent se partagent le reste.
export function shares(n: LayoutGroup): number[] {
  const list = kids(n).map((c) => (typeof c === 'string' ? undefined : c.size));
  const given = list.reduce<number>((a, s) => a + (s ?? 0), 0);
  const missing = list.filter((s) => s === undefined).length;
  const each = given < 100 ? (100 - given) / (missing || 1) : 100 / list.length;
  const all = list.map((s) => s ?? each);
  const total = all.reduce((a, s) => a + s, 0);
  return all.map((s) => (100 * s) / total);
}
