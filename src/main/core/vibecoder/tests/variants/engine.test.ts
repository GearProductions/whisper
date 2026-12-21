// Le geste du moteur (engineMove) et le texte du réveil (wakeText), sur un relevé que calcule le vrai parcours (vibeView) :
// le relevé de base est celui des invariants du moteur (la note, la Forme et le test d'invariant validés, chaque module commité :
// la prochaine action est Prouver les invariants) ; chaque cas change le mode, le rythme, les courses, les fichiers de retour ou la
// mémoire du moteur, ou un champ du relevé que le parcours ne produit qu'en des états plus longs à monter (la prochaine action).
import { describe, expect, it } from 'vitest';
import type { VibeRun, VibeView } from 'shared/bridge';
import {
  blobSha, engineMove, noteDesign, parseNote, vibeView, wakeText,
  type ActionDef, type EngineInput, type EngineMemory, type EngineMove, type JourneyInput,
} from 'core/vibecoder';

const A = (id: string, flow: ActionDef['flow'], step: ActionDef['step'], text: string, needs: ActionDef['needs'] = 'none'): ActionDef =>
  ({ id, flow, step, kind: 'send', needs, label: id, hint: '', text });
const ACTIONS: ActionDef[] = [
  A('note', 'create', 'note', '/vibecoder:note {{lang}} {{out}} {{text}}', 'text'),
  A('forme', 'create', 'forme', '/vibecoder:forme {{lang}} {{out}} {{text}}'),
  A('invariants', 'create', 'invariants', '/vibecoder:invariants {{lang}} {{out}} {{text}}'),
  A('align', 'both', 'invariants', '/vibecoder:aligner {{lang}} {{out}} {{ref}}'),
  { ...A('read-invariants', 'both', 'invariants', '/vibecoder:lire-invariants {{lang}} {{out}}'), reads: true },
  A('commit-prepare', 'create', 'modules', '/vibecoder:commit-preparer {{lang}} {{out}}'),
  A('commit', 'create', 'modules', '/vibecoder:commit {{lang}} {{out}}'),
  A('modules', 'create', 'modules', '/vibecoder:modules {{lang}} {{out}}'),
  { ...A('prove', 'create', 'modules', '/vibecoder:prouver {{lang}} {{out}} note={{note}}'), reads: true },
  A('commit-modules', 'create', 'modules', '/vibecoder:commiter-modules {{lang}} {{out}}'),
  { ...A('checks', 'create', 'revue', '/vibecoder:verifier {{lang}} {{out}} {{prefix}}'), reads: true },
  { ...A('ponytail', 'create', 'revue', '/vibecoder:ponytail {{lang}} {{out}}'), reads: true },
  A('fixups', 'create', 'revue', '/vibecoder:fixups {{lang}} {{out}}'),
  A('answers', 'create', 'note', '/vibecoder:note {{lang}} {{out}} {{answers}}'),
  A('pr', 'create', 'pr', '/vibecoder:pr {{lang}} {{out}}'),
  A('ci', 'create', 'pr', '/vibecoder:ci {{lang}} {{out}}'),
  A('vibe', 'create', null, '/vibecoder:vibe {{lang}} {{out}}'),
];

const NOTE_PATH = 'docs/tickets/feat/G2-1-bouton.md';
const NOTE = ['# G2-1 — Un bouton', '', '## Ce que ça fait', 'Un bouton qui dit bonjour.', '',
  '## Ce que ça ne doit pas faire', '- Lire un autre fichier. → invariant', '',
  '## Forme', '```', 'src/core/hello.ts    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
const NOTE_DECIDED = NOTE.replace('- Lire un autre fichier. → invariant',
  "- Lire un autre fichier. → invariant\n  Décision : accepté non prouvé, le test reste vert — décidé seul par l'agent (Express+).");
const NOTE_DECIDED_EN = NOTE.replace('- Lire un autre fichier. → invariant',
  '- Lire un autre fichier. → invariant\n  Decision: accepted unproved — decided by the agent alone (Express+).');
const lineOf = (note: string) => parseNote(note).mustNot[0].text;
const LINE = lineOf(NOTE);

const TEST_PATH = 'src/core/tests/invariants/hello.test.ts';
const TEST = 'it("ne lit rien d\'autre", () => {});\n';
const BLOB = blobSha(TEST);
const READING = `# ${TEST_PATH}\n\n## ne lit rien d'autre\n\n\`\`\`pseudo\nx\n\`\`\`\n`;
const commit = (hash: string, subject: string, files: string[]) => ({ hash: hash.repeat(40).slice(0, 40), subject, files });
const COMMITS = [commit('a', 'Note, forme, invariants', [NOTE_PATH, TEST_PATH]), commit('b', 'Les modules', ['src/core/hello.ts'])];

const NOW = 1_700_000_000_000;
const SINCE = NOW - 60_000;
const AT = NOW - 10_000;
const OLD = NOW - 3_600_000;   // avant le départ du moteur

const PROVED = `## [prouvé] ${LINE}\n\nUn mutant fait échouer le test.\n`;
const TOI = (line = LINE) => `## [toi] ${line}\n\nAucun mutant ne compte.\n`;
const GREEN = `## [toi] ${LINE}\n\nLe test reste vert sur chaque mutant.\nvert : ${TEST_PATH}\n`;
const CHECKS_OK = JSON.stringify({ items: [{ name: 'tests', ok: true, level: 'ok', detail: '[agent] Tout passe.' }], time: AT });
const CHECKS_AGENT = JSON.stringify({ items: [{ name: 'tests', ok: false, level: 'error', detail: '[agent] Un test échoue.' }], time: AT });
const CHECKS_TOI = JSON.stringify({ items: [{ name: 'tests', ok: false, level: 'error', detail: '[toi] Un test échoue hors du ticket.' }], time: AT });

const run = (id: string, state: VibeRun['state'], reply = 'Fait.', end: number | null = AT): VibeRun =>
  ({ id, label: id, who: 'opus', state, since: (end ?? AT) - 5_000, end: state === 'running' || state === 'asking' ? null : end, reply, permission: null });

type Scene = {
  note?: string;
  rhythm?: 'default' | 'express' | 'plus';
  outputs?: Record<string, string>;
  runs?: VibeRun[];
  before?: string | null;
  read?: boolean;                        // le test d'invariant lu en pseudo-code
  github?: JourneyInput['github'];
  memory?: Partial<EngineMemory>;
  mode?: EngineInput['mode'];
  busy?: boolean;
  released?: EngineInput['released'];
  patch?: (v: VibeView) => VibeView;     // un champ que le parcours ne donne qu'en des états longs à monter
  time?: number;                         // l'heure d'écriture des fichiers de retour (AT)
  commits?: typeof COMMITS;              // les commits de la branche (COMMITS) ; changed : leurs fichiers, plus ceux de dirty
  dirty?: string[];                      // fichiers changés pas commités
  modulesOk?: boolean;                   // l'étape Modules validée (son ✓ posé)
};

function scene(s: Scene = {}): EngineInput {
  const note = s.note ?? NOTE;
  const rhythm = s.rhythm ?? 'default';
  const express = rhythm !== 'default';
  const ok = (text: string) => ({ hash: blobSha(text), verdict: 'ok' as const });
  const outputs = Object.fromEntries(Object.entries(s.outputs ?? {}).map(([name, text]) => [name, { text, time: s.time ?? AT }]));
  const input: JourneyInput = {
    agentId: 'a1', lang: 'fr', flow: 'create', pr: null, agent: { model: 'opus', effort: 'high', mode: 'default' },
    vibe: true, express, expressPlus: rhythm === 'plus', busy: false, running: [], runs: s.runs ?? [], queued: [],
    repo: {
      branch: 'feat/G2-1-bouton', base: 'origin/main', commits: s.commits ?? COMMITS, dirty: s.dirty,
      changed: [...new Set([...(s.commits ?? COMMITS).flatMap((c) => c.files), ...(s.dirty ?? [])])],
    },
    error: null, note: { path: NOTE_PATH, text: note, before: null },
    tests: [{ path: TEST_PATH, blob: BLOB, text: TEST, base: s.before === undefined ? null : s.before }],
    readings: s.read ? [{ blob: BLOB, text: READING, time: AT }] : {}, outputs, draft: [], actions: ACTIONS,
    marks: {
      note: ok(noteDesign(note)), forme: ok(parseNote(note).forme),
      [`case:${TEST_PATH}:ne lit rien d'autre`]: { hash: BLOB, verdict: 'ok' },
      ...(s.modulesOk && { modules: ok('modules') }),
    },
    who: {}, model: {}, skills: [], exists: () => false, now: NOW, github: s.github,
  };
  const view = vibeView(input);
  return {
    view: s.patch ? s.patch(view) : view, mode: s.mode ?? 'on', express, expressPlus: rhythm === 'plus', released: s.released ?? null,
    busy: s.busy ?? false, memory: { since: SINCE, resumed: false, green: [], docs: false, woke: null, ...s.memory },
  };
}

// Le même relevé, une autre action mise en avant (celle d'une étape qu'on ne monte pas ici) ; l'étape en cours reste celle du relevé.
const primary = (id: string | null) => (v: VibeView): VibeView => ({ ...v, actions: v.actions.map((a) => ({ ...a, primary: a.id === id })) });
const compose = (...fs: ((v: VibeView) => VibeView)[]) => (v: VibeView) => fs.reduce((x, f) => f(x), v);
const withView = (patch: Partial<VibeView>) => (v: VibeView): VibeView => ({ ...v, ...patch });
const modulesCheck = (state: 'ok' | 'changed' | 'cascade' | null) => (v: VibeView): VibeView =>
  ({ ...v, steps: v.steps.map((st) => (st.id === 'modules' ? { ...st, check: { state, now: null } } : st)) });

const move = (s?: Scene): EngineMove => engineMove(scene(s));
const start = (action: string) => ({ kind: 'start', action });

// La Revue en express : les modules prouvés, les vérifications et la ponytail review finies, la documentation déjà faite.
const revue = (extra: Record<string, string> = {}, over: Scene = {}): Scene => ({
  rhythm: 'express',
  outputs: { 'preuve.md': PROVED, 'checks.json': CHECKS_OK, 'ponytail.md': '- rien', ...extra },
  runs: [run('ponytail', 'done'), run('checks', 'done')],
  memory: { docs: true },
  modulesOk: true,
  patch: modulesCheck('ok'),
  ...over,
});
const PR = { number: 31, title: 'G2-1', url: 'u', state: 'OPEN', base: 'main', head: 'feat/G2-1-bouton', ci: { state: 'ko', failed: ['tests'] } };
const opened = (extra: Record<string, string>, last: VibeRun, over: Scene = {}): Scene => ({
  ...revue({ 'pr.json': JSON.stringify({ number: 31, url: 'u', title: 'G2-1' }), ...extra }),
  runs: [last, run('ponytail', 'done'), run('checks', 'done')],
  github: { pr: PR },
  ...over,
});
// Ce que gh dit de la CI de la PR (null : sans réponse) ; le commit de tête qu'il juge (headOid) et ce que le moteur retient de son dernier ci.
const ghIs = (state: 'ok' | 'ko' | 'pending' | null): Scene => ({ github: { pr: { ...PR, ci: state ? { state, failed: state === 'ko' ? ['tests'] : [] } : undefined } } });
const atHead = (headOid: string | undefined, memory: Partial<EngineMemory> = {}): Scene => ({
  memory: { docs: true, ...memory },
  patch: compose(modulesCheck('ok'), (v) => ({ ...v, pr: v.pr && { ...v.pr, headOid } })),
});

describe('attendre : rien ne part, aucun réveil', () => {
  it('moteur arrêté (halted) ou éteint (off) : attendre', () => {
    expect(move().kind).toBe('start');   // témoin
    expect(move({ mode: 'halted' })).toEqual({ kind: 'wait' });
    expect(move({ mode: 'off' })).toEqual({ kind: 'wait' });
  });

  it('pause tenue : attendre ; la pause d’où l’on reprend : le moteur avance', () => {
    const atPause = { outputs: { 'preuve.md': PROVED }, runs: [run('prove', 'done')], modulesOk: true };
    expect(scene(atPause).view.pause).toBe('modules');
    expect(move(atPause)).toEqual({ kind: 'wait' });
    expect(move({ ...atPause, released: 'modules' }).kind).not.toBe('wait');
  });

  it('la conversation travaille : attendre', () => {
    expect(move({ busy: true })).toEqual({ kind: 'wait' });
  });

  it('une course en cours, ou arrêtée pas tranchée, ou une action en file : attendre', () => {
    expect(move({ runs: [run('modules', 'running')] })).toEqual({ kind: 'wait' });
    expect(move({ runs: [run('modules', 'asking')] })).toEqual({ kind: 'wait' });
    expect(move({ runs: [run('modules', 'stopped')] })).toEqual({ kind: 'wait' });
    expect(move({ patch: withView({ queued: ['prove'] }) })).toEqual({ kind: 'wait' });
  });

  it('checks fini, la ponytail review encore en cours : attendre', () => {
    expect(move(revue({}, { runs: [run('ponytail', 'running'), run('checks', 'done')] }))).toEqual({ kind: 'wait' });
    expect(move(revue({ 'ponytail.md': '- rien' }, {}))).not.toEqual({ kind: 'wait' });   // témoin : les deux finies
  });

  it('une question ouverte au questionnaire : attendre', () => {
    expect(move({ patch: withView({ questions: [{ n: 1, text: 'Quoi ?', options: [] }] }) })).toEqual({ kind: 'wait' });
  });

  it('le relecteur : attendre', () => {
    expect(move({ patch: withView({ flow: 'review' }) })).toEqual({ kind: 'wait' });
  });

  it('la dernière course arrêtée puis gardée : attendre, ni relance ni réveil', () => {
    expect(move({ runs: [run('prove', 'kept')] })).toEqual({ kind: 'wait' });
    expect(move({ runs: [run('prove', 'undone')] })).toEqual({ kind: 'wait' });
  });
});

describe('lancer la prochaine action, sans argument', () => {
  // chaque action de la Forme à ci : l'étape en cours la met en avant (primary) ; la ci : la PR ouverte
  it.each(['forme', 'invariants', 'read-invariants', 'commit-prepare', 'commit', 'modules', 'prove', 'commit-modules', 'checks', 'fixups', 'pr'])(
    '%s : lancée', (id) => {
      expect(move({ memory: { docs: true }, patch: primary(id) })).toEqual(start(id));
    },
  );

  it('ci : la PR ouverte sans ci.md', () => {
    expect(move(opened({}, run('pr', 'done')))).toEqual(start('ci'));
  });

  it('prove : depuis le vrai relevé, la preuve manquante', () => {
    expect(move({ runs: [run('modules', 'done')] })).toEqual(start('prove'));
  });

  it('commit-prepare, ou commit si commit.md est là, à la pause des invariants non tenue ; jamais vibe', () => {
    const atInvariants = (outputs: Record<string, string>) => ({ rhythm: 'express' as const, outputs, patch: compose(withView({ pause: 'invariants' }), primary('vibe')) });
    expect(move(atInvariants({}))).toEqual(start('commit-prepare'));
    expect(move(atInvariants({ 'commit.md': 'x' }))).toEqual(start('commit'));
    // défaut, la pause d'où l'on reprend : pas tenue
    expect(move({ released: 'invariants', patch: compose(withView({ pause: 'invariants' }), primary('vibe')) })).toEqual(start('commit-prepare'));
    // tenue : attendre
    expect(move({ patch: compose(withView({ pause: 'invariants' }), primary('vibe')) })).toEqual({ kind: 'wait' });
  });

  it('checks à la pause des modules non tenue ; jamais vibe', () => {
    expect(move({ rhythm: 'express', patch: compose(withView({ pause: 'modules' }), primary('vibe'), modulesCheck('ok')) })).toEqual(start('checks'));
  });

  it('une action sans suite (ni primary) : réveil « stuck », une fois', () => {
    const none = { patch: primary(null) };
    const woke = move(none);
    expect(woke).toMatchObject({ kind: 'wake', why: 'stuck' });
    expect(move({ ...none, memory: { woke: (woke as { key: string }).key } })).toEqual({ kind: 'wait' });
  });

  it('la course qui vient de finir sans faire avancer le parcours : réveil, pas relancée', () => {
    const stuck = move({ runs: [run('prove', 'done')], patch: primary('prove') });
    expect(stuck).toMatchObject({ kind: 'wake', why: 'stuck', about: 'prove' });
  });

  it('étape bloquée : la fin de la course dans la clé ; la même fin, un réveil ; une autre fin, un nouveau réveil', () => {
    const first = move({ runs: [run('prove', 'done')], patch: primary('prove') }) as { key: string };
    expect(first.key).toBe(`stuck:prove:${AT}`);
    expect(move({ runs: [run('prove', 'done')], patch: primary('prove'), memory: { woke: first.key, wakes: [first.key] } })).toEqual({ kind: 'wait' });
    const again = move({ runs: [run('prove', 'done', 'Fait.', AT + 1_000)], patch: primary('prove'), memory: { woke: first.key, wakes: [first.key] } });
    expect(again).toMatchObject({ kind: 'wake', why: 'stuck', about: 'prove', key: `stuck:prove:${AT + 1_000}` });
  });

  it('étape en cours sans action : la fin de la dernière course finie dans la clé, un nouveau blocage réveille de nouveau', () => {
    const first = move({ runs: [run('prove', 'done')], patch: primary(null) }) as { key: string };
    expect(first.key).toMatch(new RegExp(`^stuck:[a-z-]+:${AT}$`));
    expect(move({ runs: [run('prove', 'done')], patch: primary(null), memory: { wakes: [first.key] } })).toEqual({ kind: 'wait' });
    expect(move({ runs: [run('prove', 'done', 'Fait.', AT + 1_000)], patch: primary(null), memory: { wakes: [first.key] } }))
      .toMatchObject({ kind: 'wake', why: 'stuck' });
  });

  it('note et answers : la main de l’utilisateur, attendre', () => {
    expect(move({ patch: primary('answers') })).toEqual({ kind: 'wait' });
    expect(move({ patch: primary('note') })).toEqual({ kind: 'wait' });
  });
});

describe('une course finie : échec, arrêt, appels refusés, avant le départ', () => {
  it('la dernière course en échec : réveil ; la même clé ensuite : attendre', () => {
    const woke = move({ runs: [run('modules', 'failed')] });
    expect(woke).toMatchObject({ kind: 'wake', why: 'failed', about: 'modules' });
    expect(move({ runs: [run('modules', 'failed')], memory: { woke: (woke as { key: string }).key } })).toEqual({ kind: 'wait' });
  });

  it('une autre course en échec : une autre clé, un autre réveil', () => {
    const a = move({ runs: [run('modules', 'failed')] }) as { key: string };
    const b = move({ runs: [run('prove', 'failed', 'x', AT + 1)], memory: { woke: a.key } });
    expect(b).toMatchObject({ kind: 'wake', why: 'failed' });
  });

  it('une réponse qui commence par « Appels refusés » : réveil', () => {
    expect(move({ runs: [run('modules', 'done', 'Appels refusés : Bash(rm).\n\nFait.')] })).toMatchObject({ kind: 'wake', why: 'denied', about: 'modules' });
    expect(move({ runs: [run('modules', 'done', 'Calls denied: Bash(rm).\n\nDone.')] })).toMatchObject({ kind: 'wake', why: 'denied' });
  });

  it('« Appels refusés » déjà jugé (le modèle réveillé pour cette course) : le parcours reprend', () => {
    const a = move({ runs: [run('modules', 'done', 'Appels refusés : Bash(rm).\n\nFait.')] }) as { key: string };
    expect(move({ runs: [run('modules', 'done', 'Appels refusés : Bash(rm).\n\nFait.')], memory: { woke: a.key } }))
      .toEqual(move({ runs: [run('modules', 'done', 'Fait.')], memory: { woke: a.key } }));
  });

  it('« appels refusés » plus loin dans la réponse : une réponse ordinaire', () => {
    expect(move({ runs: [run('modules', 'done', 'Fait. Aucun des appels refusés ne manque.')] })).toEqual(start('prove'));
  });

  it('une course finie avant le départ du moteur : ne compte pas', () => {
    expect(move({ runs: [run('modules', 'failed', 'x', OLD)] })).toEqual(start('prove'));
    expect(move({ runs: [run('modules', 'done', 'Appels refusés : x.', OLD)] })).toEqual(start('prove'));
  });

  it('« Failure outside the ticket » dans la réponse de modules : réveil', () => {
    expect(move({ runs: [run('modules', 'done', 'Fait.\nFailure outside the ticket : test x')] })).toMatchObject({ kind: 'wake', why: 'outside' });
    expect(move({ runs: [run('modules', 'done', 'Échec hors du ticket : test x')] })).toMatchObject({ kind: 'wake', why: 'outside' });
    expect(move({ runs: [run('checks', 'done', 'Failure outside the ticket : x')] }).kind).not.toBe('wake');   // seule la réponse de modules
  });
});

describe('les fichiers de retour', () => {
  it('align.md « Aligné. » ou des [agent] seuls : la suite, sans course de plus', () => {
    for (const text of ['Aligné.\n', '## [agent] Un cas manque.\n\nÀ voir.\n']) {
      expect(move({ read: true, outputs: { 'align.md': text }, runs: [run('align', 'done')] })).toEqual(start('prove'));
    }
  });

  it('align.md fini, un test pas lu : read-invariants', () => {
    expect(move({ outputs: { 'align.md': 'Aligné.\n' }, runs: [run('align', 'done')] })).toEqual(start('read-invariants'));
  });

  it('une rubrique [toi] d’align.md, checks.json, ci.md, review.md : réveil', () => {
    expect(move({ read: true, outputs: { 'align.md': '## [toi] La note dit deux choses.\n' }, runs: [run('align', 'done')] }))
      .toMatchObject({ kind: 'wake', why: 'question', about: 'align.md' });
    expect(move(revue({ 'checks.json': CHECKS_TOI }))).toMatchObject({ kind: 'wake', why: 'question', about: 'checks.json' });
    expect(move(revue({ 'review.md': '## [toi] Le bouton change.\n' }))).toMatchObject({ kind: 'wake', why: 'question', about: 'review.md' });
    expect(move(opened({ 'ci.md': '[agent] ✗ 1/2\n\n## [toi] tests\n\nUn secret.\n' }, run('ci', 'done')))).toMatchObject({ kind: 'wake', why: 'question', about: 'ci.md' });
  });

  it('un [toi] déjà réveillé : attendre ; le fichier réécrit : un autre réveil', () => {
    const first = move({ read: true, outputs: { 'align.md': '## [toi] a\n' }, runs: [run('align', 'done')] }) as { key: string };
    const same = { read: true, outputs: { 'align.md': '## [toi] a\n' }, runs: [run('align', 'done')], memory: { woke: first.key } };
    expect(move(same)).toEqual({ kind: 'wait' });
    expect(move({ ...same, time: AT + 1 })).toMatchObject({ kind: 'wake', why: 'question' });
  });

  it('align.md [toi] d’une étape passée : ne bloque plus quand les invariants sont faits et que ce n’est pas la dernière course', () => {
    expect(move({ outputs: { 'align.md': '## [toi] a\n' }, runs: [run('modules', 'done')] })).toEqual(start('prove'));
  });

  it('ponytail.md avec des [agent] : réveil, puis la suite une fois réveillé ; sans remarque : la suite', () => {
    const remarks = revue({ 'ponytail.md': '- src/hello.ts:L3 [agent] — dead: x — y\n' }, { memory: { docs: false } });
    const woke = move(remarks) as { key: string };
    expect(woke).toMatchObject({ kind: 'wake', why: 'settle', about: 'ponytail.md' });
    // sa décision prise : l’appli reprend l’enchaînement (la documentation, puis la PR) sans le réveiller de nouveau
    const decided = move({ ...remarks, memory: { docs: false, woke: woke.key } });
    expect(decided).toMatchObject({ kind: 'wake', why: 'docs' });
    expect(move({ ...remarks, memory: { docs: true, woke: 'docs' } })).toEqual(start('pr'));
    expect(move(revue({ 'ponytail.md': 'Déjà sobre. On livre.\n' }))).toEqual(start('pr'));
  });

  it('une vérification rouge [agent] : réveil, puis attendre la même clé', () => {
    const red = revue({ 'checks.json': CHECKS_AGENT });
    const woke = move(red) as { key: string };
    expect(woke).toMatchObject({ kind: 'wake', why: 'settle', about: 'checks.json' });
    expect(move({ ...red, memory: { docs: true, woke: woke.key } })).toEqual({ kind: 'wait' });
  });

  it('une CI rouge [agent] : réveil', () => {
    expect(move(opened({ 'ci.md': '[agent] ✗ 1/2 checks\n\n## [agent] tests\n\nUn test flaky.\n' }, run('ci', 'done'))))
      .toMatchObject({ kind: 'wake', why: 'settle', about: 'ci.md' });
  });
});

// Un réveil par situation, le moteur en route : memory.wakes retient la clé de chaque réveil depuis son départ (note 0.16.0-parcours-entre-tickets).
describe('un réveil par situation : memory.wakes', () => {
  const align = { read: true, outputs: { 'align.md': '## [toi] a\n' }, runs: [run('align', 'done')] };
  const both = revue({ 'ponytail.md': '- src/hello.ts:L3 [agent] — dead: x — y\n', 'checks.json': CHECKS_AGENT }, { memory: { docs: false } });
  const key = (m: EngineMove) => (m as { key: string }).key;

  it('un fichier de retour réécrit (nouvelle clé) : réveillé de nouveau, même avec l’ancienne clé dans wakes', () => {
    const first = key(move(align));
    expect(move({ ...align, memory: { woke: 'autre', wakes: [first] } })).toEqual({ kind: 'wait' });
    expect(move({ ...align, time: AT + 1, memory: { woke: 'autre', wakes: [first] } })).toMatchObject({ kind: 'wake', why: 'question', about: 'align.md' });
  });

  it('moteur reparti (wakes absent) : la même situation réveille', () => {
    const first = key(move(align));
    expect(move({ ...align, memory: { woke: null } })).toMatchObject({ kind: 'wake', key: first });
    expect(move({ ...align, memory: { woke: null, wakes: [] } })).toMatchObject({ kind: 'wake', key: first });
  });

  it('deux situations ouvertes : chacune réveille une fois, puis le moteur attend, quel que soit le dernier réveil', () => {
    const first = key(move(both));
    const second = key(move({ ...both, memory: { docs: false, woke: first, wakes: [first] } }));
    expect(second).toBeDefined();
    expect(second).not.toEqual(first);
    // alternées : la première situation, après la seconde, n'est pas réveillée de nouveau
    expect(move({ ...both, memory: { docs: false, woke: second, wakes: [first, second] } })).toEqual({ kind: 'wait' });
    expect(move({ ...both, memory: { docs: false, woke: first, wakes: [first, second] } })).toEqual({ kind: 'wait' });
  });

  it('des appels refusés jugés, puis une autre situation : les appels refusés ne réveillent pas de nouveau', () => {
    const denied = `denied:checks:${AT - 5_000}`;
    const scene = { ...both, runs: [run('checks', 'done', 'Appels refusés : Bash(rm).'), run('ponytail', 'done')] };
    expect(move({ ...scene, memory: { docs: false, woke: 'autre', wakes: [denied] } })).not.toMatchObject({ key: denied });
    expect(move({ ...scene, memory: { docs: false, woke: 'autre' } })).toMatchObject({ kind: 'wake', why: 'denied', key: denied });
  });
});

describe('la preuve : valider les modules, le test resté vert', () => {
  it('un test resté vert, une décision écrite sous sa ligne : align repris (la ligne se compare coupée après « → invariant »)', () => {
    const green = { note: NOTE_DECIDED, outputs: { 'preuve.md': GREEN }, runs: [run('prove', 'done')] };
    const decided = lineOf(NOTE_DECIDED);
    expect(move(green)).toEqual({ kind: 'start', action: 'align', green: [decided] });
    // en route, la ligne déjà reprise : pas de seconde reprise, ni réveil entre align et read-invariants
    expect(move({ ...green, runs: [run('align', 'done')], memory: { green: [decided] } })).toEqual(start('read-invariants'));
    expect(move({ ...green, runs: [run('prove', 'done')], read: true, memory: { green: [decided] } })).toMatchObject({ kind: 'wake', why: 'question', about: 'preuve.md' });
  });

  const proved = { rhythm: 'express' as const, outputs: { 'preuve.md': PROVED }, runs: [run('prove', 'done')] };

  it('preuve passée, modules pas validés : valider ; validés : commit-modules', () => {
    expect(move(proved)).toEqual({ kind: 'validate' });
    expect(move({ ...proved, patch: compose(modulesCheck('ok'), primary('commit-modules')) })).toEqual(start('commit-modules'));
  });

  it('« Rien à prouver. » sans ligne « → invariant » : valider', () => {
    const none = NOTE.replace('- Lire un autre fichier. → invariant', '- Lire un autre fichier. → variant suffit');
    expect(move({ rhythm: 'express', note: none, outputs: { 'preuve.md': 'Rien à prouver.\n' }, runs: [run('prove', 'done')] })).toEqual({ kind: 'validate' });
  });

  it('preuve pas passée : pas de validation', () => {
    expect(move({ rhythm: 'express' }).kind).not.toBe('validate');
    expect(move({ rhythm: 'express', outputs: { 'preuve.md': TOI() }, runs: [run('prove', 'done')] })).toMatchObject({ kind: 'wake', why: 'question', about: 'preuve.md' });
  });

  it('test resté vert dans un fichier créé : align, puis read-invariants, puis prove ; encore vert : réveil', () => {
    const green = { outputs: { 'preuve.md': GREEN }, runs: [run('prove', 'done')] };
    expect(move(green)).toEqual({ kind: 'start', action: 'align', green: [LINE] });
    // align fini : le test changé est relu
    const afterAlign = { ...green, runs: [run('align', 'done')], memory: { green: [LINE] } };
    expect(move(afterAlign)).toEqual(start('read-invariants'));
    // lu : prove, la même ligne pas reprise une seconde fois
    expect(move({ ...afterAlign, read: true, runs: [run('read-invariants', 'done')] })).toEqual(start('prove'));
    // prove fini, encore vert : la question remonte
    expect(move({ ...afterAlign, runs: [run('prove', 'done')], read: true })).toMatchObject({ kind: 'wake', why: 'question', about: 'preuve.md' });
  });

  it('test resté vert dans un fichier d’avant la branche : réveil', () => {
    expect(move({ outputs: { 'preuve.md': GREEN }, runs: [run('prove', 'done')], before: TEST })).toMatchObject({ kind: 'wake', why: 'question' });
  });

  it('un test vert et un autre [toi] : réveil, pas d’align', () => {
    const note = NOTE.replace('- Lire un autre fichier. → invariant', '- Lire un autre fichier. → invariant\n- Écrire ailleurs. → invariant');
    const two = `${GREEN}\n## [toi] Écrire ailleurs. → invariant\n\nPas de test.\n`;
    expect(move({ note, outputs: { 'preuve.md': two }, runs: [run('prove', 'done')] })).toMatchObject({ kind: 'wake', why: 'question' });
  });

  it('autre [toi], Express+, décision dans la note : valider ; sans décision ou hors d’Express+ : réveil', () => {
    for (const note of [NOTE_DECIDED, NOTE_DECIDED_EN]) {
      expect(move({ rhythm: 'plus', note, outputs: { 'preuve.md': TOI(lineOf(note)) }, runs: [run('prove', 'done')] })).toEqual({ kind: 'validate' });
    }
    expect(move({ rhythm: 'plus', outputs: { 'preuve.md': TOI() }, runs: [run('prove', 'done')] }).kind).toBe('wake');
    expect(move({ rhythm: 'express', note: NOTE_DECIDED, outputs: { 'preuve.md': TOI(lineOf(NOTE_DECIDED)) }, runs: [run('prove', 'done')] }).kind).toBe('wake');
  });

  it('une rubrique d’une étiquette inconnue, Express+ : réveil', () => {
    expect(move({ rhythm: 'plus', note: NOTE_DECIDED, outputs: { 'preuve.md': `## [vert] ${lineOf(NOTE_DECIDED)}\nx\n` }, runs: [run('prove', 'done')] }).kind).toBe('wake');
  });

  it('une preuve passée une fois les modules validés : plus aucun réveil pour un [toi] décidé', () => {
    expect(move({ rhythm: 'plus', note: NOTE_DECIDED, outputs: { 'preuve.md': TOI(lineOf(NOTE_DECIDED)) }, runs: [run('prove', 'done')], patch: compose(modulesCheck('ok'), primary('commit-modules')) }))
      .toEqual(start('commit-modules'));
  });
});

// Le moteur valide les modules quand Générer les modules est finie et que la preuve passe, d'après le parcours seul : la
// liste des modules de la Forme est indicative (note 0.16.0-boucle-modules).
describe('la boucle des modules', () => {
  const TWO = NOTE.replace('src/core/hello.ts    hello() · ne connaît pas : le DOM', 'src/core/hello.ts    hello() · ne connaît pas : le DOM\nsrc/app/button.tsx   le bouton');
  const HELLO_PATH = 'src/core/hello.ts';
  const proved = { rhythm: 'express' as const, note: TWO, outputs: { 'preuve.md': PROVED } };
  const generated = run('modules', 'done');

  it('Générer les modules finie, la preuve qui passe, un module aux chemins jamais touchés : valider', () => {
    expect(move({ ...proved, runs: [generated] })).toEqual({ kind: 'validate' });
  });

  it('Générer les modules pas finie (encore proposée) : la lancer, jamais valider', () => {
    // aucun module commencé : les tests alignés (sans cas validés à la main), le premier commit fait
    const none = { ...proved, commits: [COMMITS[0]], outputs: { ...proved.outputs, 'align.md': 'Aligné.\n' } };
    expect(move(none)).toEqual(start('modules'));
    // un module commencé suffit : l'appli relancée a oublié ses courses
    expect(move({ ...proved, runs: [] })).toEqual({ kind: 'validate' });
    // une course échouée n'a rien fini
    expect(move({ ...none, runs: [run('modules', 'failed', 'x', OLD)] })).toEqual(start('modules'));
  });

  it('la preuve qui ne passe pas : pas de validation, Prouver les invariants', () => {
    expect(move({ ...proved, outputs: {}, runs: [generated] })).toEqual(start('prove'));
    expect(move({ ...proved, outputs: { 'preuve.md': TOI() }, runs: [generated] })).toMatchObject({ kind: 'wake', why: 'question', about: 'preuve.md' });
  });

  it('avant le premier commit, sans ligne « → invariant » (rien à prouver) : le premier commit, pas la validation', () => {
    const none = NOTE.replace('- Lire un autre fichier. → invariant', '- Lire un autre fichier. → variant suffit');
    expect(move({ rhythm: 'express', note: none, commits: [], dirty: [NOTE_PATH] })).toEqual(start('commit-prepare'));
  });

  it('l\'étape Modules faite : la Revue suit, jamais Générer les modules (aucun module touché, ou le code replié dans le premier commit)', () => {
    // les tests alignés, sans cas validés à la main : l'étape Invariants faite sans module commencé
    const done = { ...proved, outputs: { ...proved.outputs, 'align.md': 'Aligné.\n' }, modulesOk: true, memory: { docs: true }, patch: modulesCheck('ok') };
    const folded = commit('a', 'Note, forme, invariants, modules', [NOTE_PATH, TEST_PATH, HELLO_PATH]);
    expect(move({ ...done, runs: [generated] })).toEqual(start('checks'));
    expect(move({ ...done, commits: [folded] })).toEqual(start('checks'));
    expect(move({ ...done, commits: [COMMITS[0]], runs: [] })).toEqual(start('checks'));
  });
});

describe('la reprise', () => {
  const resumed = { memory: { resumed: true } };
  const modified = (v: VibeView): VibeView => ({ ...v, note: v.note && { ...v.note, git: 'modified' } });

  it('repris, la note modifiée depuis son commit, un module commencé : align d’abord', () => {
    expect(move({ ...resumed, patch: modified })).toEqual(start('align'));
    // témoins : pas repris, ou la note pas modifiée
    expect(move({ patch: modified })).toEqual(start('prove'));
    expect(move(resumed)).toEqual(start('prove'));
  });

  it('un test pas lu ensuite : read-invariants ; lu : la suite', () => {
    expect(move({ patch: modified, runs: [run('align', 'done')] })).toEqual(start('read-invariants'));
    expect(move({ patch: modified, read: true, runs: [run('align', 'done')] })).toEqual(start('prove'));
  });

  it('read-invariants fini, un cas encore non lu : réveil, pas relancée', () => {
    expect(move({ runs: [run('read-invariants', 'done')] })).toMatchObject({ kind: 'wake', why: 'stuck', about: 'read-invariants' });
  });
});

describe('la revue faite, la PR, la CI', () => {
  it('revue faite, pas de PR : réveil docs une fois, puis pr', () => {
    const noDocs = revue({}, { memory: { docs: false } });
    expect(move(noDocs)).toMatchObject({ kind: 'wake', why: 'docs' });
    expect(move({ ...noDocs, memory: { docs: true } })).toEqual(start('pr'));
  });

  it('PR ouverte, gh rouge, aucun ci pour ce commit : ci', () => {
    expect(move(opened({}, run('pr', 'done')))).toEqual(start('ci'));
    expect(move(opened({}, run('pr', 'done'), atHead('c1')))).toEqual(start('ci'));
    // sans commit de tête connu (gh ne l’a pas donné) ni ci.md : ci aussi
    expect(move(opened({}, run('pr', 'done'), atHead(undefined, { ciHead: 'c0' })))).toEqual(start('ci'));
  });

  it('ci lancé, ci.md jamais écrit pour ce commit : réveil « stuck », une fois', () => {
    const noFile = opened({}, run('ci', 'done'), atHead('c1', { ciHead: 'c1' }));
    const woke = move(noFile);
    expect(woke).toMatchObject({ kind: 'wake', why: 'stuck', about: 'ci' });
    expect(move({ ...noFile, memory: { docs: true, ciHead: 'c1', woke: (woke as { key: string }).key } })).toEqual({ kind: 'wait' });
  });

  it('gh vert, sans ci.md : réveil final, une fois, aucune course', () => {
    const green = opened({}, run('pr', 'done'), { ...ghIs('ok'), ...atHead('c1') });
    const woke = move(green);
    expect(woke).toMatchObject({ kind: 'wake', why: 'final', about: 'ci' });
    expect(move({ ...green, memory: { docs: true, woke: (woke as { key: string }).key } })).toEqual({ kind: 'wait' });
  });

  it('gh vert : la réponse finale, quoi que dise ci.md', () => {
    expect(move(opened({ 'ci.md': '[agent] ✓ 3/3 checks\n' }, run('ci', 'done'), ghIs('ok')))).toMatchObject({ kind: 'wake', why: 'final' });
  });

  it('gh en cours, sans réponse ou sans check : attendre, aucun réveil', () => {
    for (const gh of ['pending', null] as const) {
      expect(move(opened({}, run('pr', 'done'), ghIs(gh)))).toEqual({ kind: 'wait' });
    }
    // la PR vue par gh sans check : pending d’après ciOf (journey), donc la même attente
    expect(move(opened({}, run('pr', 'done'), { github: { pr: { ...PR, ci: { state: 'pending', failed: [] } } } }))).toEqual({ kind: 'wait' });
  });

  it('gh rouge, ci déjà lancé pour ce commit de tête : pas de ci ; les rubriques de ci.md réveillent', () => {
    const same = (text: string) => opened({ 'ci.md': text }, run('ci', 'done'), atHead('c1', { ciHead: 'c1' }));
    expect(move(same('[agent] ✗ 1/2 checks\n\n## [toi] tests\n\nUn secret.\n'))).toMatchObject({ kind: 'wake', why: 'question', about: 'ci.md' });
    expect(move(same('[agent] ✗ 1/2 checks\n\n## [agent] tests\n\nFlaky.\n'))).toMatchObject({ kind: 'wake', why: 'settle', about: 'ci.md' });
    // rien à trancher : attendre un autre commit de tête, jamais un second ci sur celui-ci
    expect(move(same('⏳ 1 en cours\n'))).toEqual({ kind: 'wait' });
    expect(move(same('✓ 3/3 checks\n'))).toEqual({ kind: 'wait' });
  });

  it('gh rouge, un autre commit de tête que celui du dernier ci : ci relancé, le vieux ci.md ne compte plus', () => {
    const stale = (text: string, memory: Partial<EngineMemory>) => opened({ 'ci.md': text }, run('ci', 'done'), atHead('c2', memory));
    expect(move(stale('[agent] ✗ 1/2\n\n## [agent] tests\n\nFlaky.\n', { ciHead: 'c1' }))).toEqual(start('ci'));
    expect(move(stale('[agent] ✗ 1/2\n\n## [toi] tests\n\nUn secret.\n', { ciHead: 'c1' }))).toEqual(start('ci'));
    // jamais lancé par ce moteur (ciHead absent) mais un ci.md d’avant : un commit de tête connu, donc ci
    expect(move(stale('[agent] ✗ 1/2\n\n## [toi] tests\n\nUn secret.\n', {}))).toEqual(start('ci'));
  });

  it('gh rouge sans commit de tête connu : le ci.md présent vaut (pas de boucle de ci)', () => {
    expect(move(opened({ 'ci.md': '[agent] ✗ 1/2\n\n## [agent] tests\n\nFlaky.\n' }, run('ci', 'done'), atHead(undefined, { ciHead: 'c1' }))))
      .toMatchObject({ kind: 'wake', why: 'settle' });
    expect(move(opened({ 'ci.md': '⏳\n' }, run('ci', 'done'), atHead(undefined, { ciHead: 'c1' })))).toEqual({ kind: 'wait' });
  });

  it('ci.md avec [toi] ou [agent], gh vert ou en cours : ignoré', () => {
    const toi = '[agent] ✗ 1/2 checks\n\n## [toi] tests\n\nUn secret.\n';
    const agent = '[agent] ✗ 1/2 checks\n\n## [agent] tests\n\nFlaky.\n';
    for (const text of [toi, agent]) {
      expect(move(opened({ 'ci.md': text }, run('ci', 'done'), { ...ghIs('pending'), ...atHead('c1', { ciHead: 'c1' }) }))).toEqual({ kind: 'wait' });
      expect(move(opened({ 'ci.md': text }, run('ci', 'done'), { ...ghIs('ok'), ...atHead('c1', { ciHead: 'c1' }) }))).toMatchObject({ kind: 'wake', why: 'final' });
    }
  });

  it('la PR fusionnée ou fermée : attendre', () => {
    expect(move(opened({}, run('pr', 'done'), { github: { pr: { ...PR, state: 'MERGED' } } }))).toEqual({ kind: 'wait' });
  });

  it('ci en échec : réveil, pas relancé', () => {
    expect(move(opened({}, run('ci', 'failed')))).toMatchObject({ kind: 'wake', why: 'failed', about: 'ci' });
  });
});

describe('la PR directe refusée ou en échec depuis le départ du moteur', () => {
  const failed = (line: string, time = AT, ok = false) => (v: VibeView): VibeView => ({
    ...v, actions: v.actions.map((a) => (a.id === 'pr' ? { ...a, direct: { running: false, last: { ok, line, detail: '', time } } } : a)),
  });
  const noPr = (patch: (v: VibeView) => VibeView = (v) => v) => revue({}, { patch: compose(modulesCheck('ok'), patch) });

  it('un réveil « failed » avec sa ligne, puis attendre ; jamais relancée', () => {
    const scene = noPr(failed('Push refusé : non-fast-forward'));
    expect(scene.memory?.docs).toBe(true);
    const woke = move(scene);
    expect(woke).toMatchObject({ kind: 'wake', why: 'failed', about: 'Push refusé : non-fast-forward' });
    expect(move({ ...scene, memory: { docs: true, woke: (woke as { key: string }).key } })).toEqual({ kind: 'wait' });
  });

  // Le refus est daté par le dernier commit de la branche (refused:pr:<commit>), pas par l'heure.
  it('le même refus sur le même commit, à une autre heure : un seul réveil, pas de nouvel essai', () => {
    const first = move(noPr(failed('Push refusé', AT))) as { key: string };
    expect(first.key).toMatch(/^refused:pr:[0-9a-f]{40}$/);
    expect(move({ ...noPr(failed('Push refusé', AT + 1)), memory: { docs: true, woke: first.key, wakes: [first.key] } })).toEqual({ kind: 'wait' });
  });

  it('un nouveau commit après le refus réveillé : un nouvel essai (le nouveau refus réveille de nouveau : controllers/engine.test.ts)', () => {
    const first = move(noPr(failed('Push refusé', AT))) as { key: string };
    const commit = (v: VibeView): VibeView => ({ ...v, commits: [...v.commits, { hash: 'e'.repeat(40), subject: 'correction', fixup: false, files: [] }] });
    const memory = { docs: true, woke: first.key, wakes: [first.key] };

    // le commit de plus : un nouvel essai part (la PR n'a pas encore rendu de nouveau résultat)
    expect(move({ ...noPr(compose(failed('Push refusé', AT), commit)), memory })).toEqual(start('pr'));
  });

  it('un échec d’avant le départ du moteur, ou un résultat réussi : la PR est lancée', () => {
    expect(move(noPr(failed('Push refusé', OLD)))).toEqual(start('pr'));
    expect(move(noPr(failed('Fait', AT, true)))).toEqual(start('pr'));
  });
});

describe('wakeText : la situation et les avis gardés', () => {
  const wake = { kind: 'wake', why: 'failed', key: 'k', about: 'modules' } as const;

  it('la raison, puis les avis dans l’ordre', () => {
    const text = wakeText(wake, 'fr', ['VibeCoder : « a » terminée.', 'VibeCoder : « b » en échec.']).split('\n');
    expect(text[0]).toContain('modules');
    expect(text.slice(1)).toEqual(['VibeCoder : « a » terminée.', 'VibeCoder : « b » en échec.']);
  });

  it('aucun avis : rien de plus que la raison', () => {
    expect(wakeText(wake, 'fr', [])).not.toContain('\n');
    expect(wakeText(wake, 'en', [])).not.toContain('\n');
  });

  it('chaque raison dit son fichier ou sa course, dans la langue', () => {
    for (const why of ['question', 'failed', 'denied', 'settle', 'outside', 'stuck', 'docs', 'final'] as const) {
      for (const lang of ['fr', 'en'] as const) {
        const text = wakeText({ kind: 'wake', why, key: 'k', about: 'align.md' }, lang, []);
        expect(text.length).toBeGreaterThan(10);
        if (!['docs', 'final', 'outside'].includes(why)) expect(text).toContain('align.md');
      }
    }
    expect(wakeText({ ...wake, why: 'question' }, 'fr', [])).not.toEqual(wakeText({ ...wake, why: 'question' }, 'en', []));
  });
});
