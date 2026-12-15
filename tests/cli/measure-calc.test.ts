// Variants du pur du skill mesure (note 0.16.0, docs/tickets/feat/0.16.0-mode-mesure.md) :
// plugin/bin/measure-calc.mjs, en JS lancé par node sans construction ; chargé tel quel.
// Les invariants (rien écrit hors rapport/gains.html, aucun texte de conversation) :
// tests/invariants/measure-confined.test.ts.
// Ne connaissent pas : le disque, le réseau. Utilisés par npm test.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

type Tokens = { input: number; output: number; cacheRead: number; cache5m: number; cache1h: number };
type Reply = { key: string; model: string; tokens: Tokens };
type Line = { session: string; branch: string; at: string; command: string | null; reply: Reply | null };
type Row = { branch: string; cost: number; byFamily: Record<string, number>; minutes: number; sessions: number; first: string; last: string;
  actions: { action: string; cost: number; minutes: number; sessions: number }[]; gapCost?: number | null; gapMinutes?: number | null };
const calc = await import(pathToFileURL(path.resolve(__dirname, '../../resources/vibecoder/plugin/bin/measure-calc.mjs')).href) as {
  parseArgs(argv: string[]): { project: string; artifacts: string; since: string | null; base: string[] } | { usage: string };
  projectDirName(repoPath: string): string;
  transcriptDirs(names: string[], repoPath: string): string[];
  pathSpellings(repo: string, home: string, realHome: string, sep?: string): string[];
  parseLine(text: string): Line | null;
  costOf(model: string, tokens: Tokens): { family: string; dollars: number } | null;
  activeMinutes(times: string[]): number;
  measure(lines: Line[], since: string | null): Row[];
  parseReferences(text: string | null): string[];
  withGaps(rows: Row[], references: string[], base: string[]): Row[];
};
const { parseArgs, projectDirName, transcriptDirs, pathSpellings, parseLine, costOf, activeMinutes, measure, parseReferences, withGaps } = calc;

const M = 1_000_000;
const tokens = (t: Partial<Tokens> = {}): Tokens => ({ input: 0, output: 0, cacheRead: 0, cache5m: 0, cache1h: 0, ...t });
const at = (hhmm: string, day = '01') => `2026-12-${day}T${hhmm}:00.000Z`;
const line = (o: Partial<Line> = {}): Line => ({ session: 's1', branch: 'feat/a', at: at('10:00'), command: null, reply: null, ...o });
const reply = (key: string, t: Partial<Tokens> = { input: M }, model = 'claude-opus-5-5'): Reply => ({ key, model, tokens: tokens(t) });
const only = (rows: Row[]) => { expect(rows).toHaveLength(1); return rows[0]; };

describe('parseArgs', () => {
  it('le dépôt, le dossier d’artefacts, la date et les branches de base', () => {
    expect(parseArgs(['/r', '/a', '--depuis', '2026-11-25', '--base', 'dev', '--base', 'main'])).toEqual({ project: '/r', artifacts: '/a', since: '2026-11-25', base: ['dev', 'main'] });
  });
  it('sans option : tout l’historique, main et master pour base', () => {
    expect(parseArgs(['/r', '/a'])).toEqual({ project: '/r', artifacts: '/a', since: null, base: ['main', 'master'] });
  });
  it.each([[[]], [['/r']], [['/r', '/a', '/b']], [['/r', '/a', '--depuis']], [['/r', '/a', '--depuis', 'hier']], [['/r', '/a', '--base']], [['/r', '/a', '--autre', 'x']]])('%j : usage', (argv) => {
    expect(parseArgs(argv)).toHaveProperty('usage', expect.stringContaining('Usage'));
  });
});

describe('les deux écritures du chemin du dépôt', () => {
  it('sous le dossier personnel : tel quel et par son chemin réel, dans les deux sens', () => {
    expect(pathSpellings('/var/home/u/repo', '/home/u', '/var/home/u')).toEqual(['/var/home/u/repo', '/home/u/repo']);
    expect(pathSpellings('/home/u/repo', '/home/u', '/var/home/u')).toEqual(['/home/u/repo', '/var/home/u/repo']);
  });
  it('hors du dossier personnel, ou sans lien : une seule écriture', () => {
    expect(pathSpellings('/opt/repo', '/home/u', '/var/home/u')).toEqual(['/opt/repo']);
    expect(pathSpellings('/home/u/repo', '/home/u', '/home/u')).toEqual(['/home/u/repo']);
    expect(pathSpellings('/home/u2/repo', '/home/u', '/var/home/u')).toEqual(['/home/u2/repo']);
  });
});

describe('les dossiers de transcriptions', () => {
  it('chaque caractère ni lettre ni chiffre devient « - »', () => {
    expect(projectDirName('/var/home/reykugo/dev/Gear/tools/whisper-dictation')).toBe('-var-home-reykugo-dev-Gear-tools-whisper-dictation');
    expect(projectDirName('/home/a b/c_d.e')).toBe('-home-a-b-c-d-e');
  });
  it('celui du dépôt et ses worktrees, pas un autre projet', () => {
    const dir = '-home-u-repo';
    const names = [dir, `${dir}-worktrees-feat-x`, `${dir}--claude-worktrees-nom`, `${dir}-2`, '-home-u-autre', `${dir.slice(1)}`, '-home-u'];
    expect(transcriptDirs(names, '/home/u/repo')).toEqual([dir, `${dir}-worktrees-feat-x`, `${dir}--claude-worktrees-nom`]);
  });
});

describe('parseLine', () => {
  const assistant = { type: 'assistant', sessionId: 's1', gitBranch: 'feat/a', timestamp: at('10:00'), requestId: 'req-1',
    message: { id: 'msg-1', model: 'claude-opus-5-5', content: [{ type: 'text', text: 'SECRET' }],
      usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 40, cache_creation: { ephemeral_5m_input_tokens: 10, ephemeral_1h_input_tokens: 30 } } } };
  const user = (content: unknown) => JSON.stringify({ type: 'user', sessionId: 's1', gitBranch: 'feat/a', timestamp: at('09:00'), message: { role: 'user', content } });

  it('une réponse : des nombres et des noms, jamais son texte', () => {
    const l = parseLine(JSON.stringify(assistant));
    expect(l).toEqual({ session: 's1', branch: 'feat/a', at: at('10:00'), command: null,
      reply: { key: 'msg-1|req-1', model: 'claude-opus-5-5', tokens: { input: 1, output: 2, cacheRead: 3, cache5m: 10, cache1h: 30 } } });
    expect(JSON.stringify(l)).not.toContain('SECRET');
  });
  it('sans détail de cache : toute l’écriture est à 5 min', () => {
    const { cache_creation: _, ...usage } = assistant.message.usage;
    const l = parseLine(JSON.stringify({ ...assistant, message: { ...assistant.message, usage } }));
    expect(l?.reply?.tokens).toMatchObject({ cache5m: 40, cache1h: 0 });
  });
  it('un message ouvert par une commande : son nom, jamais ses arguments', () => {
    const l = parseLine(user('<command-message>vibecoder:forme</command-message>\n<command-name>/vibecoder:forme</command-name>\n<command-args>ARGS</command-args>'));
    expect(l).toMatchObject({ command: '/vibecoder:forme', reply: null });
    expect(JSON.stringify(l)).not.toContain('ARGS');
  });
  it('un texte simple, un résultat d’outil : aucune commande, aucun texte', () => {
    expect(parseLine(user('Bonjour SECRET'))).toMatchObject({ command: null });
    expect(JSON.stringify(parseLine(user([{ type: 'tool_result', content: 'SECRET <command-name>/x</command-name>' }])))).not.toContain('SECRET');
    expect(parseLine(user('dis-moi ce que fait <command-name>/x</command-name>'))).toMatchObject({ command: null });
  });
  it.each([['pas du json'], ['{"type":"summary","summary":"x"}'], [JSON.stringify({ ...assistant, gitBranch: '' })], [JSON.stringify({ ...assistant, timestamp: undefined })], ['null'], ['']])('illisible ou sans branche : null (%s)', (text) => {
    expect(parseLine(text)).toBeNull();
  });
});

describe('costOf', () => {
  it('le prix de chaque famille, par million de jetons', () => {
    expect(costOf('claude-opus-5-5', tokens({ input: M }))).toEqual({ family: 'opus', dollars: 4 });
    expect(costOf('claude-opus-5-5', tokens({ output: M }))?.dollars).toBe(20);
    expect(costOf('claude-opus-5-5', tokens({ cacheRead: M }))?.dollars).toBeCloseTo(0.2);
    expect(costOf('claude-fable-1', tokens({ input: M, output: M }))).toEqual({ family: 'fable', dollars: 48 });
    expect(costOf('claude-sonnet-5-5', tokens({ input: M }))?.dollars).toBe(2);
    expect(costOf('claude-haiku-5', tokens({ output: M }))?.dollars).toBeCloseTo(0.5);
  });
  it('le cache écrit : 1,25 × l’entrée (5 min), 2 × (1 h)', () => {
    expect(costOf('claude-sonnet-5-5', tokens({ cache5m: M }))?.dollars).toBeCloseTo(2.5);
    expect(costOf('claude-sonnet-5-5', tokens({ cache1h: M }))?.dollars).toBeCloseTo(4);
  });
  it('une famille inconnue : null', () => {
    expect(costOf('<synthetic>', tokens({ input: M }))).toBeNull();
  });
});

describe('activeMinutes', () => {
  it('la somme des écarts, dans le désordre', () => {
    expect(activeMinutes([at('10:05'), at('10:00'), at('10:08')])).toBeCloseTo(8);
  });
  it('un écart de plus de 10 minutes compte pour 10', () => {
    expect(activeMinutes([at('10:00'), at('10:05'), at('13:00')])).toBeCloseTo(15);
    expect(activeMinutes([at('10:00'), at('10:00', '02')])).toBeCloseTo(10);
  });
  it('un seul message, aucun : 0', () => {
    expect(activeMinutes([at('10:00')])).toBe(0);
    expect(activeMinutes([])).toBe(0);
  });
});

describe('measure', () => {
  it('une réponse vue deux fois (deux lignes, deux fichiers) : comptée une fois', () => {
    const r = reply('m1|r1');
    const row = only(measure([line({ reply: r }), line({ at: at('10:01'), reply: r }), line({ session: 's2', at: at('10:02'), reply: r })], null));
    expect(row.cost).toBeCloseTo(4);
    expect(row.sessions).toBe(1);
    expect(row.actions[0].cost).toBeCloseTo(4);
  });
  it('le coût par famille, les sessions, les dates, le temps actif plafonné', () => {
    const row = only(measure([
      line({ reply: reply('a|1') }),
      line({ at: at('10:05'), reply: reply('b|1', { output: M }, 'claude-sonnet-5-5') }),
      line({ session: 's2', at: at('14:00'), reply: reply('c|1', { input: M }) }),
    ], null));
    expect(row.byFamily).toEqual({ opus: 8, sonnet: 10 });
    expect(row.cost).toBeCloseTo(18);
    expect(row.sessions).toBe(2);
    expect([row.first, row.last]).toEqual([at('10:00'), at('14:00')]);
    expect(row.minutes).toBeCloseTo(15);
  });
  it('l’action d’une session : sa première commande, sinon « conversation »', () => {
    const row = only(measure([
      line({ session: 'c', at: at('10:00'), command: '/vibecoder:forme' }),
      line({ session: 'c', at: at('10:01'), reply: reply('a|1') }),
      line({ session: 'd', at: at('10:02') }),
      line({ session: 'd', at: at('10:03'), reply: reply('b|1', { output: M }) }),
      line({ session: 'd', at: at('10:04'), command: '/code-review' }),
    ], null));
    expect(row.actions.map((a) => [a.action, a.sessions])).toEqual([['conversation', 1], ['/vibecoder:forme', 1]]);
    expect(row.actions[0].cost).toBeCloseTo(20);
    expect(row.actions[1].cost).toBeCloseTo(4);
    expect(row.actions[1].minutes).toBeCloseTo(1);
  });
  it('--depuis : les messages plus anciens sont écartés', () => {
    const rows = measure([line({ at: at('10:00', '01'), reply: reply('a|1') }), line({ session: 's2', branch: 'old', at: at('10:00', '02'), reply: reply('b|1') }),
      line({ session: 's3', at: at('10:00', '05'), reply: reply('c|1') })], '2026-12-03');
    expect(only(rows)).toMatchObject({ branch: 'feat/a', cost: 4, sessions: 1 });
  });
  it('une branche sans réponse chiffrée n’a pas de ligne ; les branches sont triées par première date', () => {
    const rows = measure([line({ branch: 'z', at: at('09:00') }), line({ branch: 'b', session: 'x', at: at('12:00'), reply: reply('a|1') }),
      line({ branch: 'a', session: 'y', at: at('11:00'), reply: reply('b|1') }), line({ branch: 'm', session: 'w', at: at('13:00'), reply: reply('c|1', {}, '<synthetic>') })], null);
    expect(rows.map((r) => r.branch)).toEqual(['a', 'b']);
  });
});

describe('parseReferences', () => {
  it('une branche par ligne ; vides et « # » ignorées', () => {
    expect(parseReferences('feat/a\n\n# note\n  fix/b  \r\n')).toEqual(['feat/a', 'fix/b']);
  });
  it('sans fichier : aucune', () => {
    expect(parseReferences(null)).toEqual([]);
  });
});

describe('withGaps', () => {
  const row = (branch: string, cost: number, minutes: number): Row => ({ branch, cost, byFamily: {}, minutes, sessions: 1, first: at('10:00'), last: at('10:00'), actions: [] });
  const rows = [row('r1', 10, 100), row('r2', 20, 50), row('r3', 30, 300), row('master', 1000, 9000), row('feat/x', 30, 30)];

  it('l’écart en % à la médiane des références, la base hors de la médiane', () => {
    const out = withGaps(rows, ['r1', 'r2', 'r3', 'master'], ['master']);
    // médiane des coûts 20 (10, 20, 30), du temps 100 (50, 100, 300)
    expect(out.find((r) => r.branch === 'feat/x')).toMatchObject({ gapCost: 50, gapMinutes: -70 });
    expect(out.find((r) => r.branch === 'r2')).toMatchObject({ gapCost: 0, gapMinutes: -50 });
  });
  it('la médiane de deux références : leur moyenne', () => {
    expect(withGaps(rows, ['r1', 'r2'], []).find((r) => r.branch === 'feat/x')).toMatchObject({ gapCost: 100 });
  });
  it('la branche de base n’a pas d’écart', () => {
    expect(withGaps(rows, ['r1'], ['master']).find((r) => r.branch === 'master')).toMatchObject({ gapCost: null, gapMinutes: null });
  });
  it('sans références (ou aucune trouvée) : aucun écart', () => {
    for (const refs of [[], ['absente'], ['master']]) {
      expect(withGaps(rows, refs, ['master']).every((r) => r.gapCost === null && r.gapMinutes === null)).toBe(true);
    }
  });
});
