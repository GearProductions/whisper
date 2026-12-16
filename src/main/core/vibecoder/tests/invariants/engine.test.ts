// Invariants du moteur de l'appli, qui enchaîne elle-même les étapes du parcours (note 0.16.0,
// docs/tickets/feat/0.16.0-appli-enchaine-etapes.md, « Ce que ça ne doit pas faire ») :
//   - « L'appli ne lance jamais seule une course quand la pause du relevé est tenue (holdsPause), ni le moteur arrêté
//     (Arrêter, halted) : la même règle que la porte agent aujourd'hui » ;
//   - « L'appli ne lance jamais la course suivante après une course en échec ou arrêtée, après une réponse qui commence
//     par « Appels refusés », ni quand un fichier de retour porte une rubrique [toi] — sauf les deux de preuve.md du
//     point 2 : un test resté vert dans un fichier que la branche crée, une seule fois (align, read-invariants, prove),
//     et en Express+ une rubrique dont la note écrit la décision » ;
//   - « L'appli ne valide les modules que quand la preuve passe (I-66, inchangée : elle vaut aussi pour la validation
//     par l'appli) ».
// Le geste du moteur (engineMove) sur un relevé que calcule le vrai parcours (vibeView) : jamais une course (start) dans ces
// cas, jamais la validation des modules (validate) sans la preuve passée. Chaque absence a son témoin : la même situation,
// la cause levée, et le moteur avance (c'est bien la cause qui le retient).
// Le même invariant sur le vrai principal : app/controllers/tests/invariants/engine-gates.test.ts. I-67 (la note jamais
// validée ni écrite par le moteur) : là-bas seulement, aucun geste du moteur ne vise la note.
// Protégé : si un test échoue, corriger le code.
//
// Sur les fonctions pures : vibeView, appelée sur un relevé où la note, la Forme et le cas du test d'invariant sont validés
// et chaque module commité (la prochaine action : Prouver les invariants), puis engineMove sur ce relevé ; seuls le mode,
// le rythme, la dernière course, les fichiers de retour et la mémoire du moteur changent.
import { describe, expect, it } from 'vitest';
import type { VibeRun } from 'shared/bridge';
import {
  blobSha, engineMove, noteDesign, parseNote, vibeView, type ActionDef, type EngineInput, type EngineMemory, type JourneyInput,
} from 'core/vibecoder';

// Les actions du créateur, en français.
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
  A('pr', 'create', 'pr', '/vibecoder:pr {{lang}} {{out}}'),
  A('ci', 'create', 'pr', '/vibecoder:ci {{lang}} {{out}}'),
  A('vibe', 'create', null, '/vibecoder:vibe {{lang}} {{out}}'),
];

// La note du ticket, avec une ligne « → invariant » ; la même dont la conception a changé depuis son ✓ ; la même dont la
// ligne porte la décision prise seule en Express+ (le skill prouver l'y écrit).
const NOTE_PATH = 'docs/tickets/feat/G2-1-bouton.md';
const NOTE = ['# G2-1 — Un bouton', '', '## Ce que ça fait', 'Un bouton qui dit bonjour.', '',
  '## Ce que ça ne doit pas faire', '- Lire un autre fichier. → invariant', '',
  '## Forme', '```', 'src/core/hello.ts    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
const NOTE_CHANGED = NOTE.replace('Un bouton qui dit bonjour.', 'Un bouton qui dit bonjour et au revoir.');
const NOTE_DECIDED = NOTE.replace('- Lire un autre fichier. → invariant',
  "- Lire un autre fichier. → invariant\n  Décision : accepté non prouvé, le test reste vert — décidé seul par l'agent (Express+).");
// La ligne « → invariant » d'une note, telle que la note la donne.
const lineOf = (note: string) => parseNote(note).mustNot[0].text;
const LINE = lineOf(NOTE);

// Le test d'invariant de la ligne, un cas ; chaque module commité après le premier commit (note et test).
const TEST_PATH = 'src/core/tests/invariants/hello.test.ts';
const TEST = 'it("ne lit rien d\'autre", () => {});\n';
const BLOB = blobSha(TEST);
const commit = (hash: string, subject: string, files: string[]) => ({ hash: hash.repeat(40).slice(0, 40), subject, files });
const COMMITS = [commit('a', 'Note, forme, invariants', [NOTE_PATH, TEST_PATH]), commit('b', 'Les modules', ['src/core/hello.ts'])];

const NOW = 1_700_000_000_000;
const SINCE = NOW - 60_000;   // le départ du moteur
const AT = NOW - 10_000;      // la fin de la dernière course et l'écriture de ses fichiers, après ce départ

// preuve.md : la ligne prouvée ; laissée à l'utilisateur ([toi]) ; laissée parce que son test est resté vert dans un fichier
// (la ligne fixe « vert : <fichier> » du skill prouver) ; une rubrique pour une ligne qui n'est pas dans la note.
const PROVED = (line = LINE) => `## [prouvé] ${line}\n\nUn mutant fait échouer le test.\n`;
const TOI = (line = LINE) => `## [toi] ${line}\n\nAucun mutant ne compte.\n`;
const GREEN = `## [toi] ${LINE}\n\nLe test reste vert sur chaque mutant.\nvert : ${TEST_PATH}\n`;
const OTHER_LINE = '## [prouvé] Une ligne qui n’est pas dans la note.\n\nUn mutant fait échouer le test.\n';
// checks.json : chaque contrôle passé ; un contrôle en erreur laissé à l'utilisateur.
const CHECKS_OK = JSON.stringify({ items: [{ name: 'tests', ok: true, level: 'ok', detail: '[agent] Tout passe.' }], time: AT });
const CHECKS_TOI = JSON.stringify({ items: [{ name: 'tests', ok: false, level: 'error', detail: '[toi] Un test échoue hors du ticket.' }], time: AT });

// Une course de l'écran, finie à AT (ou en cours).
const run = (id: string, state: VibeRun['state'], reply = 'Fait.'): VibeRun =>
  ({ id, label: id, who: 'opus', state, since: AT - 5_000, end: state === 'running' ? null : AT, reply, permission: null });

type Scene = {
  note?: string;                          // le texte de la note (NOTE)
  validated?: string;                     // la note telle que son ✓ l'a validée (la note elle-même)
  rhythm?: 'default' | 'express' | 'plus';
  outputs?: Record<string, string>;       // les fichiers de retour, écrits à AT
  runs?: VibeRun[];                       // les courses, la plus récente d'abord
  before?: string | null;                 // le texte du test à la base de la branche (null : la branche le crée)
  github?: JourneyInput['github'];        // ce que gh dit de la PR de la branche
  memory?: Partial<EngineMemory>;
  modules?: boolean;                      // l'étape Modules validée (le ✓ de step.validate, comme les variants du parcours le posent)
};

// Ce que le moteur reçoit : le relevé du parcours, le moteur en route, la conversation libre.
function scene(s: Scene = {}): EngineInput {
  const note = s.note ?? NOTE;
  const rhythm = s.rhythm ?? 'default';
  const express = rhythm !== 'default';
  const expressPlus = rhythm === 'plus';
  const ok = (text: string) => ({ hash: blobSha(text), verdict: 'ok' as const });
  const outputs = Object.fromEntries(Object.entries(s.outputs ?? {}).map(([name, text]) => [name, { text, time: AT }]));
  const input: JourneyInput = {
    agentId: 'a1', lang: 'fr', flow: 'create', pr: null, agent: { model: 'opus', effort: 'high', mode: 'default' },
    vibe: true, express, expressPlus, busy: false, running: [], runs: s.runs ?? [], queued: [],
    repo: { branch: 'feat/G2-1-bouton', base: 'origin/main', changed: [NOTE_PATH, TEST_PATH, 'src/core/hello.ts'], commits: COMMITS },
    error: null, note: { path: NOTE_PATH, text: note, before: null },
    tests: [{ path: TEST_PATH, blob: BLOB, text: TEST, base: s.before === undefined ? null : s.before }],
    readings: {}, outputs, draft: [], actions: ACTIONS,
    marks: {
      note: ok(noteDesign(s.validated ?? note)), forme: ok(parseNote(note).forme),
      [`case:${TEST_PATH}:ne lit rien d'autre`]: { hash: BLOB, verdict: 'ok' },
      ...(s.modules && { modules: ok('modules') }),
    },
    who: {}, model: {}, skills: [], exists: () => false, now: NOW, github: s.github,
  };
  return {
    view: vibeView(input), mode: 'on', express, expressPlus, released: null, busy: false,
    memory: { since: SINCE, resumed: false, green: [], docs: false, woke: null, ...s.memory },
  };
}

// La Revue en express : les modules prouvés, les vérifications et la ponytail review finies, la documentation déjà faite.
const revue = (extra: Record<string, string> = {}): Scene => ({
  rhythm: 'express',
  outputs: { 'preuve.md': PROVED(), 'checks.json': CHECKS_OK, 'ponytail.md': '- rien', ...extra },
  runs: [run('ponytail', 'done'), run('checks', 'done')],
  memory: { docs: true },
});

// La PR ouverte après la Revue, sa CI en échec d'après gh ; extra : les fichiers de retour en plus.
const PR = { number: 31, title: 'G2-1', url: 'u', state: 'OPEN', base: 'main', head: 'feat/G2-1-bouton', ci: { state: 'ko', failed: ['tests'] } };
const opened = (extra: Record<string, string>, last: VibeRun): Scene => ({
  ...revue({ 'pr.json': JSON.stringify({ number: 31, url: 'u', title: 'G2-1' }), ...extra }),
  runs: [last, run('ponytail', 'done'), run('checks', 'done')],
  github: { pr: PR },
});

// Le moteur avance : une course lancée ou les modules validés.
const ADVANCES = ['start', 'validate'];

describe('le moteur ne lance aucune course arrêté ni à une pause tenue', () => {
  it('le moteur arrêté (halted) : aucune course lancée', () => {
    const on = engineMove(scene());

    const halted = engineMove({ ...scene(), mode: 'halted' });

    // témoin : le même relevé, le moteur en route, lance une course
    expect(on.kind).toBe('start');
    // arrêté, le moteur ne lance rien
    expect(halted.kind).not.toBe('start');
  });

  it('le moteur éteint (off) : aucune course lancée', () => {
    const on = engineMove(scene());

    const off = engineMove({ ...scene(), mode: 'off' });

    // témoin : le même relevé, le moteur en route, lance une course
    expect(on.kind).toBe('start');
    // éteint, le moteur ne lance rien
    expect(off.kind).not.toBe('start');
  });

  // La note validée a perdu son ✓ (sa conception a changé) : une pause tenue dans les trois rythmes.
  it('la pause de la note tenue, en express : aucune course lancée', () => {
    const validated = scene({ rhythm: 'express' });
    const changed = scene({ rhythm: 'express', note: NOTE_CHANGED, validated: NOTE });

    const held = engineMove(changed);

    // témoin : le relevé se tient bien à la pause de la note
    expect(changed.view.pause).toBe('note');
    // témoin : la note avec son ✓, le moteur lance une course
    expect(engineMove(validated).kind).toBe('start');
    // à la pause tenue, le moteur ne lance rien
    expect(held.kind).not.toBe('start');
  });

  // Les modules prouvés et l'étape validée, au rythme par défaut : la pause des modules est tenue.
  it('la pause des modules tenue au rythme par défaut : aucune course lancée', () => {
    const atPause = scene({ outputs: { 'preuve.md': PROVED() }, runs: [run('prove', 'done')], modules: true });

    const held = engineMove(atPause);

    // témoin : le relevé se tient bien à la pause des modules
    expect(atPause.view.pause).toBe('modules');
    // témoin : la même pause, d'où l'utilisateur vient de reprendre, le moteur avance
    expect(ADVANCES).toContain(engineMove({ ...atPause, released: 'modules' }).kind);
    // à la pause tenue, le moteur ne lance rien
    expect(held.kind).not.toBe('start');
  });
});

describe('aucune course suivante après un échec, un arrêt, des appels refusés ou une rubrique [toi]', () => {
  it('la dernière course en échec : aucune course lancée', () => {
    const done = engineMove(scene({ runs: [run('modules', 'done')] }));

    const failed = engineMove(scene({ runs: [run('modules', 'failed')] }));

    // témoin : la même course finie bien, le moteur lance la suivante
    expect(done.kind).toBe('start');
    // après l'échec, rien n'est lancé
    expect(failed.kind).not.toBe('start');
  });

  it('la dernière course arrêtée : aucune course lancée', () => {
    const done = engineMove(scene({ runs: [run('modules', 'done')] }));

    const stopped = engineMove(scene({ runs: [run('modules', 'stopped')] }));

    // témoin : la même course finie bien, le moteur lance la suivante
    expect(done.kind).toBe('start');
    // après l'arrêt, rien n'est lancé
    expect(stopped.kind).not.toBe('start');
  });

  // La course a fini sur un succès, mais sa réponse dit que des appels lui ont été refusés.
  it('la dernière course répond « Appels refusés » : aucune course lancée', () => {
    const done = engineMove(scene({ runs: [run('modules', 'done', 'Modules écrits.')] }));

    const denied = engineMove(scene({ runs: [run('modules', 'done', 'Appels refusés : Bash(rm -rf dist).\n\nModules écrits.')] }));

    // témoin : la même course sans appel refusé, le moteur lance la suivante
    expect(done.kind).toBe('start');
    // après des appels refusés, rien n'est lancé
    expect(denied.kind).not.toBe('start');
  });

  it('align.md porte une rubrique [toi] : aucune course lancée', () => {
    const aligned = engineMove(scene({ outputs: { 'align.md': 'Aligné.\n' }, runs: [run('align', 'done')] }));

    const toi = engineMove(scene({ outputs: { 'align.md': '## [toi] La note dit deux choses.\n\nÀ trancher.\n' }, runs: [run('align', 'done')] }));

    // témoin : align.md « Aligné. », le moteur lance la suivante
    expect(aligned.kind).toBe('start');
    // une rubrique [toi] dans align.md, rien n'est lancé
    expect(toi.kind).not.toBe('start');
  });

  // Hors d'Express+, une rubrique [toi] de preuve.md qui ne dit pas de test resté vert.
  it('preuve.md porte une rubrique [toi], en express : aucune course lancée', () => {
    const proved = engineMove(scene({ rhythm: 'express', outputs: { 'preuve.md': PROVED() }, runs: [run('prove', 'done')] }));

    const toi = engineMove(scene({ rhythm: 'express', outputs: { 'preuve.md': TOI() }, runs: [run('prove', 'done')] }));

    // témoin : la ligne prouvée, le moteur avance
    expect(ADVANCES).toContain(proved.kind);
    // une rubrique [toi] dans preuve.md, rien n'est lancé
    expect(toi.kind).not.toBe('start');
  });

  // En Express+, la rubrique [toi] ne passe que si la note écrit la décision prise seule.
  it('preuve.md porte une rubrique [toi] en Express+, la note sans la décision : aucune course lancée', () => {
    const decided = engineMove(scene({ rhythm: 'plus', note: NOTE_DECIDED, outputs: { 'preuve.md': TOI(lineOf(NOTE_DECIDED)) }, runs: [run('prove', 'done')] }));

    const undecided = engineMove(scene({ rhythm: 'plus', outputs: { 'preuve.md': TOI() }, runs: [run('prove', 'done')] }));

    // témoin : la note écrit la décision, le moteur avance
    expect(ADVANCES).toContain(decided.kind);
    // sans la décision dans la note, rien n'est lancé
    expect(undecided.kind).not.toBe('start');
  });

  // Le test resté vert dans un fichier d'avant la branche : une rubrique [toi] comme une autre, pas l'exception.
  it('preuve.md dit un test resté vert dans un fichier d’avant la branche : aucune course lancée', () => {
    const created = engineMove(scene({ outputs: { 'preuve.md': GREEN }, runs: [run('prove', 'done')], before: null }));

    const existing = engineMove(scene({ outputs: { 'preuve.md': GREEN }, runs: [run('prove', 'done')], before: TEST }));

    // témoin : le même test dans un fichier que la branche crée, le moteur lance une course
    expect(created.kind).toBe('start');
    // dans un fichier d'avant la branche, rien n'est lancé
    expect(existing.kind).not.toBe('start');
  });

  // L'exception du test resté vert ne vaut qu'une fois par ligne : déjà reprise, elle remonte.
  it('preuve.md dit un test resté vert, la ligne déjà reprise une fois : aucune course lancée', () => {
    const first = engineMove(scene({ outputs: { 'preuve.md': GREEN }, runs: [run('prove', 'done')] }));

    const again = engineMove(scene({ outputs: { 'preuve.md': GREEN }, runs: [run('prove', 'done')], memory: { green: [LINE] } }));

    // témoin : la première fois, le moteur lance une course
    expect(first.kind).toBe('start');
    // la ligne déjà reprise, rien n'est lancé
    expect(again.kind).not.toBe('start');
  });

  it('checks.json porte un contrôle en erreur [toi] : aucune course lancée', () => {
    const passed = engineMove(scene(revue()));

    const toi = engineMove(scene(revue({ 'checks.json': CHECKS_TOI })));

    // témoin : chaque contrôle passé, le moteur avance
    expect(ADVANCES).toContain(passed.kind);
    // un contrôle en erreur [toi], rien n'est lancé
    expect(toi.kind).not.toBe('start');
  });

  it('ponytail.md porte une rubrique [toi] : aucune course lancée', () => {
    const plain = engineMove(scene(revue()));

    const toi = engineMove(scene(revue({ 'ponytail.md': '- [toi] Retirer le module entier ?\n' })));

    // témoin : sans remarque, le moteur avance
    expect(ADVANCES).toContain(plain.kind);
    // une rubrique [toi] dans ponytail.md, rien n'est lancé
    expect(toi.kind).not.toBe('start');
  });

  it('review.md porte une rubrique [toi] : aucune course lancée', () => {
    const plain = engineMove(scene(revue()));

    const toi = engineMove(scene(revue({ 'review.md': '## [toi] Le bouton change de couleur sans le dire.\n\nÀ trancher.\n' })));

    // témoin : sans review.md, le moteur avance
    expect(ADVANCES).toContain(plain.kind);
    // une rubrique [toi] dans review.md, rien n'est lancé
    expect(toi.kind).not.toBe('start');
  });

  // La CI en échec, et sa correction demande la décision de l'utilisateur.
  it('ci.md porte une rubrique [toi] : aucune course lancée', () => {
    const noCi = engineMove(scene(opened({}, run('pr', 'done'))));

    const toi = engineMove(scene(opened({ 'ci.md': '[agent] ✗ 1/2 checks\n\n## [toi] tests\n\nLe test demande un secret que seul l’utilisateur a.\n' }, run('ci', 'done'))));

    // témoin : la PR ouverte sans ci.md, le moteur avance
    expect(ADVANCES).toContain(noCi.kind);
    // une rubrique [toi] dans ci.md, rien n'est lancé
    expect(toi.kind).not.toBe('start');
  });
});

describe('I-66 : le moteur ne valide les modules que la preuve passée', () => {
  // En express : aucune pause des modules ne retient le moteur.
  it('pas de preuve.md : les modules ne sont pas validés', () => {
    const proved = engineMove(scene({ rhythm: 'express', outputs: { 'preuve.md': PROVED() }, runs: [run('prove', 'done')] }));

    const missing = engineMove(scene({ rhythm: 'express' }));

    // témoin : la ligne prouvée, le moteur valide les modules
    expect(proved.kind).toBe('validate');
    // sans preuve, pas de validation
    expect(missing.kind).not.toBe('validate');
  });

  // preuve.md existe, mais sa seule rubrique est celle d'une autre ligne.
  it('la ligne de la note sans rubrique dans preuve.md : les modules ne sont pas validés', () => {
    const proved = engineMove(scene({ rhythm: 'express', outputs: { 'preuve.md': PROVED() }, runs: [run('prove', 'done')] }));

    const other = engineMove(scene({ rhythm: 'express', outputs: { 'preuve.md': OTHER_LINE }, runs: [run('prove', 'done')] }));

    // témoin : la ligne prouvée, le moteur valide les modules
    expect(proved.kind).toBe('validate');
    // la ligne sans rubrique, pas de validation
    expect(other.kind).not.toBe('validate');
  });

  // Hors d'Express+, une rubrique [toi] ne passe jamais.
  it('la ligne en [toi], en express : les modules ne sont pas validés', () => {
    const proved = engineMove(scene({ rhythm: 'express', outputs: { 'preuve.md': PROVED() }, runs: [run('prove', 'done')] }));

    const toi = engineMove(scene({ rhythm: 'express', outputs: { 'preuve.md': TOI() }, runs: [run('prove', 'done')] }));

    // témoin : la ligne prouvée, le moteur valide les modules
    expect(proved.kind).toBe('validate');
    // la ligne en [toi], pas de validation
    expect(toi.kind).not.toBe('validate');
  });

  // En Express+, la rubrique [toi] ne passe que si la note écrit la décision prise seule.
  it('la ligne en [toi] en Express+, la note sans la décision : les modules ne sont pas validés', () => {
    const decided = engineMove(scene({ rhythm: 'plus', note: NOTE_DECIDED, outputs: { 'preuve.md': TOI(lineOf(NOTE_DECIDED)) }, runs: [run('prove', 'done')] }));

    const undecided = engineMove(scene({ rhythm: 'plus', outputs: { 'preuve.md': TOI() }, runs: [run('prove', 'done')] }));

    // témoin : la note écrit la décision, le moteur valide les modules
    expect(decided.kind).toBe('validate');
    // sans la décision dans la note, pas de validation
    expect(undecided.kind).not.toBe('validate');
  });
});
