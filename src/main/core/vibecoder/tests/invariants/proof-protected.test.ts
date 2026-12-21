// Invariant de la preuve des invariants en Express+ sur un test protégé (note 0.16.0,
// docs/tickets/fix/0.16.0-parcours-entre-tickets.md, « Ce que ça ne doit pas faire » ; I-66 en Express+) :
//   - « Laisser passer seul, en Express+, une preuve bloquée qui demande de toucher un test protégé ».
// Une rubrique [toi] de preuve.md dont la ligne « vert : <fichier> » nomme un test d'invariant qui existait à la base de
// la branche demande de toucher un test protégé : en Express+, ni la porte de la preuve (proofPasses), ni l'étape Modules
// du relevé, ni le moteur (même la note écrivant la décision prise seule) ne la laissent passer. Chaque refus a son témoin :
// la même rubrique sur un test que la branche crée passe (c'est bien le fichier d'avant la branche qui retient).
// Sur le vrai principal (step.validate de l'orchestrateur) : app/controllers/tests/invariants/proof-gate-protected.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur les fonctions pures : proofPasses (la porte), vibeView (l'étape Modules) et engineMove (le geste du moteur), sur un
// relevé où chaque module est commité ; seuls preuve.md et la base du test d'invariant changent.
import { describe, expect, it } from 'vitest';
import type { VibeRun } from 'shared/bridge';
import {
  blobSha, engineMove, noteDesign, parseNote, proofPasses, vibeView, type ActionDef, type JourneyInput,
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
  A('pr', 'create', 'pr', '/vibecoder:pr {{lang}} {{out}}'),
  A('vibe', 'create', null, '/vibecoder:vibe {{lang}} {{out}}'),
];

// La note du ticket, avec une ligne « → invariant » ; la même dont la ligne porte la décision prise seule en Express+.
const NOTE_PATH = 'docs/tickets/feat/G2-1-bouton.md';
const NOTE = ['# G2-1 — Un bouton', '', '## Ce que ça fait', 'Un bouton qui dit bonjour.', '',
  '## Ce que ça ne doit pas faire', '- Lire un autre fichier. → invariant', '',
  '## Forme', '```', 'src/core/hello.ts    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
const NOTE_DECIDED = NOTE.replace('- Lire un autre fichier. → invariant',
  "- Lire un autre fichier. → invariant\n  Décision : accepté non prouvé, le test reste vert — décidé seul par l'agent (Express+).");
const LINE = parseNote(NOTE).mustNot[0].text;

// Le test d'invariant de la ligne, un cas ; chaque module commité après le premier commit.
const TEST_PATH = 'src/core/tests/invariants/hello.test.ts';
const TEST = 'i' + 't("ne lit rien d\'autre", () => {});\n';
const BLOB = blobSha(TEST);
const commit = (hash: string, subject: string, files: string[]) => ({ hash: hash.repeat(40).slice(0, 40), subject, files });
const COMMITS = [commit('a', 'Note, forme, invariants', [NOTE_PATH, TEST_PATH]), commit('b', 'Les modules', ['src/core/hello.ts'])];
const NOW = 1_700_000_000_000;
const AT = NOW - 10_000;

// preuve.md : la ligne laissée à l'utilisateur parce que son test reste vert, la ligne fixe « vert : <fichier> » du skill
// prouver nommant le test d'invariant (la rubrique d'une ligne donnée : celle de la note, ou celle qui porte la décision).
const GREEN = (line = LINE) => `## [toi] ${line}\n\nLe test reste vert sur chaque mutant.\nvert : ${TEST_PATH}\n`;

// Le relevé en Express+, Vibe en cours ; before : le texte du test à la base de la branche (null : la branche le crée).
function input(o: { before: string | null; note?: string; proof: string; modules?: boolean }): JourneyInput {
  const ok = (text: string) => ({ hash: blobSha(text), verdict: 'ok' as const });
  const note = o.note ?? NOTE;
  const runs: VibeRun[] = [{ id: 'prove', label: 'prove', who: 'opus', state: 'done', since: AT - 5_000, end: AT, reply: 'Fait.', permission: null }];
  return {
    agentId: 'a1', lang: 'fr', flow: 'create', pr: null, agent: { model: 'opus', effort: 'high', mode: 'default' },
    vibe: true, express: true, expressPlus: true, busy: false, running: [], runs, queued: [],
    repo: { branch: 'feat/G2-1-bouton', base: 'origin/main', changed: [NOTE_PATH, TEST_PATH, 'src/core/hello.ts'], commits: COMMITS },
    error: null, note: { path: NOTE_PATH, text: note, before: null },
    tests: [{ path: TEST_PATH, blob: BLOB, text: TEST, base: o.before }],
    readings: {}, outputs: { 'preuve.md': { text: o.proof, time: AT } }, draft: [], actions: ACTIONS,
    marks: {
      note: ok(noteDesign(note)), forme: ok(parseNote(note).forme),
      [`case:${TEST_PATH}:ne lit rien d'autre`]: { hash: BLOB, verdict: 'ok' },
      ...(o.modules && { modules: ok('modules') }),
    },
    who: {}, model: {}, skills: [], exists: () => false, now: NOW,
  };
}
// L'étape Modules du relevé.
const modulesStep = (i: JourneyInput) => vibeView(i).steps.find((s) => s.id === 'modules')!;
// Le geste du moteur en route, en Express+, sur ce relevé.
const move = (i: JourneyInput) => engineMove({
  view: vibeView(i), mode: 'on', express: true, expressPlus: true, released: null, busy: false,
  memory: { since: NOW - 60_000, resumed: false, green: [], docs: false, woke: null },
});

describe('Express+ ne laisse jamais passer seul une preuve bloquée sur un test protégé', () => {
  it('la porte de la preuve, la rubrique [toi] nomme un test d’avant la branche : elle ne passe pas', () => {
    const created = proofPasses(GREEN(), [LINE], true, [TEST_PATH]);

    const existing = proofPasses(GREEN(), [LINE], true, []);

    // témoin : la même rubrique sur un test que la branche crée passe en Express+
    expect(created).toBe(true);
    // sur un test d'avant la branche, la porte ne passe pas
    expect(existing).toBe(false);
  });

  it('l’étape Modules validée, la rubrique [toi] nomme un test d’avant la branche : l’étape n’est pas faite', () => {
    const created = modulesStep(input({ before: null, proof: GREEN(), modules: true }));

    const existing = modulesStep(input({ before: TEST, proof: GREEN(), modules: true }));

    // témoin : la même rubrique sur un test que la branche crée, l'étape est faite en Express+
    expect(created.status).toBe('done');
    // sur un test d'avant la branche, l'étape n'est pas faite
    expect(existing.status).not.toBe('done');
  });

  // La note écrit la décision prise seule sous sa ligne : le moteur ne la suit pas sur un test protégé.
  it('le moteur, la note qui écrit la décision, la rubrique [toi] nomme un test d’avant la branche : rien n’est validé ni lancé', () => {
    const decided = parseNote(NOTE_DECIDED).mustNot[0].text;
    const created = move(input({ before: null, note: NOTE_DECIDED, proof: GREEN(decided) }));

    const existing = move(input({ before: TEST, note: NOTE_DECIDED, proof: GREEN(decided) }));

    // témoin : sur un test que la branche crée, le moteur valide les modules
    expect(created.kind).toBe('validate');
    // sur un test d'avant la branche, les modules ne sont pas validés
    expect(existing.kind).not.toBe('validate');
    // et aucune course ne part : la décision revient à l'utilisateur
    expect(existing.kind).not.toBe('start');
  });
});
