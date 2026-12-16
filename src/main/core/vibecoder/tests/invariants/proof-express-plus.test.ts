// Invariant de la preuve des invariants en Express+ (note 0.16.0, docs/tickets/feat/0.16.0-express-plus-validation-auto.md,
// « Ce que ça ne doit pas faire » ; I-66, changée en Express+ seulement) :
//   - « En Express+, trancher un invariant non prouvé […] : l'IA l'accepte non prouvé […], et la validation des modules
//     admet en Express+ seulement une ligne dont la rubrique de preuve est [toi], jamais une rubrique absente ni une
//     étiquette inconnue (I-66 changée en Express+ […] ; inchangée en express et au rythme par défaut) ».
// La porte de la preuve des modules (proofPasses) et l'étape Modules du relevé : en Express+, une rubrique [toi] passe,
// jamais une ligne sans rubrique, pas de preuve.md, une rubrique sans étiquette ou sous une étiquette inconnue ; hors
// d'Express+, une rubrique [toi] ne passe toujours pas ; la ligne acceptée en [toi] reste non prouvée dans le relevé.
// Chaque refus a son témoin : la même ligne en [toi], en Express+, passe (c'est bien la rubrique ou le rythme qui retient).
// Les cas d'avant (I-66 en express, l'étape Modules comprise) : proof.test.ts (même dossier), inchangés. La CLI (step.validate) :
// app/controllers/tests/invariants/proof-gate-express-plus.test.ts.
// Protégé : si un test échoue, corriger le code.
//
// Sur les fonctions pures : proofPasses (la porte, pour les lignes de la note) et vibeView, appelée sur un relevé où chaque
// module est commité ; seuls preuve.md et le rythme changent.
import { describe, expect, it } from 'vitest';
import {
  blobSha, noteDesign, parseNote, proofPasses, vibeView, type ActionDef, type JourneyInput, type Marks,
} from 'core/vibecoder';

// Les actions du brief, en français.
const A = (id: string, flow: ActionDef['flow'], step: ActionDef['step'], text: string, needs: ActionDef['needs'] = 'none'): ActionDef =>
  ({ id, flow, step, kind: 'send', needs, label: id, hint: '', text });
const ACTIONS: ActionDef[] = [
  A('note', 'create', 'note', '/vibecoder:note {{lang}} {{out}} {{text}}', 'text'),
  A('forme', 'create', 'forme', '/vibecoder:forme {{lang}} {{out}} {{text}}'),
  A('invariants', 'create', 'invariants', '/vibecoder:invariants {{lang}} {{out}} {{text}}'),
  A('align', 'both', 'invariants', '/vibecoder:aligner {{lang}} {{out}} {{ref}}'),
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

// La note du ticket, validée, avec une ligne « → invariant » ; son test d'invariant, son cas validé ; chaque module commité.
const NOTE_PATH = 'docs/tickets/feat/G2-1-bouton.md';
const NOTE = ['# G2-1 — Un bouton', '', '## Ce que ça fait', 'Un bouton qui dit bonjour.', '',
  '## Ce que ça ne doit pas faire', '- Lire un autre fichier. → invariant', '',
  '## Forme', '```', 'src/core/hello.ts    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
// La ligne « → invariant » de la note, telle que la note la donne.
const LINE = parseNote(NOTE).mustNot[0].text;
// Une seconde ligne « → invariant », pour une note qui en a deux.
const LINE_2 = 'Écrire hors du dossier. → invariant';
const TEST_PATH = 'src/core/tests/invariants/hello.test.ts';
const TEST = 'it("ne lit rien d\'autre", () => {});\n';
const BLOB = blobSha(TEST);
const ok = (text: string) => ({ hash: blobSha(text), verdict: 'ok' as const });
const MARKS: Marks = {
  note: ok(noteDesign(NOTE)), forme: ok(parseNote(NOTE).forme),
  [`case:${TEST_PATH}:ne lit rien d'autre`]: { hash: BLOB, verdict: 'ok' },
};
// Les mêmes marques, l'étape Modules validée (le ✓ posé par step.validate, comme les variants du parcours le posent) :
// l'étape Modules est faite par sa validation et la preuve qui passe (note 0.16.0-boucle-modules).
const MODULES_OK: Marks = { ...MARKS, modules: ok('modules') };
const commit = (hash: string, subject: string, files: string[]) => ({ hash: hash.repeat(40).slice(0, 40), subject, files });
const COMMITS = [commit('a', 'Note, forme, invariants', [NOTE_PATH, TEST_PATH]), commit('b', 'Les modules', ['src/core/hello.ts'])];
const NOW = 1_700_000_000_000;

// preuve.md : la ligne laissée à l'utilisateur ([toi], ce que l'IA accepte non prouvé en Express+) ; sous une étiquette que
// personne n'écrit ; une rubrique sans étiquette ; une rubrique [toi] pour une ligne qui n'est pas dans la note.
const TOI = `## [toi] ${LINE}\n\nLe test reste vert sur chaque mutant essayé.\n`;
const UNKNOWN = `## [vert] ${LINE}\n\nLe test passe.\n`;
const BARE = `## ${LINE}\n\nLe test reste vert.\n`;
const OTHER_LINE = '## [toi] Une ligne qui n’est pas dans la note.\n\nLe test reste vert.\n';
const out = (text: string) => ({ 'preuve.md': { text, time: NOW - 60_000 } });

const input = (over: Partial<JourneyInput> = {}): JourneyInput => ({
  agentId: 'a1', lang: 'fr', flow: 'create', pr: null, agent: { model: 'opus', effort: 'high', mode: 'default' },
  busy: false, running: [], runs: [],
  repo: { branch: 'feat/G2-1-bouton', base: 'origin/main', changed: [NOTE_PATH, TEST_PATH, 'src/core/hello.ts'], commits: COMMITS },
  error: null, note: { path: NOTE_PATH, text: NOTE, before: null }, tests: [{ path: TEST_PATH, blob: BLOB, text: TEST }],
  readings: {}, outputs: {}, marks: MARKS, draft: [], actions: ACTIONS,
  who: {}, model: {}, skills: [], exists: () => false, now: NOW, ...over,
});
// Le relevé en Express+ (l'express aussi vrai, comme le contrôleur le passe), pendant Vibe.
const plus = (over: Partial<JourneyInput> = {}) => vibeView(input({ vibe: true, express: true, expressPlus: true, ...over }));
// L'étape Modules du relevé.
const modulesStep = (v: ReturnType<typeof vibeView>) => v.steps.find((s) => s.id === 'modules')!;

describe('I-66 en Express+ : la porte de la preuve n’admet que la rubrique [toi]', () => {
  // Deux lignes dans la note, une seule rubrique.
  it('Express+, une ligne de la note sans rubrique, l’autre en [toi] : la porte ne passe pas', () => {
    const one = proofPasses(TOI, [LINE], true);

    const two = proofPasses(TOI, [LINE, LINE_2], true);

    // témoin : la ligne en [toi] seule passe en Express+
    expect(one).toBe(true);
    // la ligne sans rubrique retient la porte
    expect(two).toBe(false);
  });

  it('Express+, pas de preuve.md, une ligne dans la note : la porte ne passe pas', () => {
    const toi = proofPasses(TOI, [LINE], true);

    const none = proofPasses(null, [LINE], true);

    // témoin : la même ligne en [toi] passe en Express+
    expect(toi).toBe(true);
    // sans fichier, la porte ne passe pas
    expect(none).toBe(false);
  });

  // Une rubrique [toi] existe, mais pour une ligne que la note n'a pas : la ligne de la note n'a pas de rubrique.
  it('Express+, une rubrique [toi] pour une ligne qui n’est pas dans la note : la porte ne passe pas', () => {
    const toi = proofPasses(TOI, [LINE], true);

    const other = proofPasses(OTHER_LINE, [LINE], true);

    // témoin : la ligne de la note en [toi] passe en Express+
    expect(toi).toBe(true);
    // la rubrique d'une autre ligne ne vaut pas pour celle de la note
    expect(other).toBe(false);
  });

  // Une étiquette que le skill n'écrit pas (ni [prouvé], ni [proved], ni [toi]).
  it('Express+, la rubrique de la ligne sous une étiquette inconnue : la porte ne passe pas', () => {
    const toi = proofPasses(TOI, [LINE], true);

    const unknown = proofPasses(UNKNOWN, [LINE], true);

    // témoin : la même ligne en [toi] passe en Express+
    expect(toi).toBe(true);
    // une étiquette inconnue ne passe pas
    expect(unknown).toBe(false);
  });

  // Le titre de la rubrique est la ligne seule, sans étiquette entre crochets.
  it('Express+, la rubrique de la ligne sans étiquette : la porte ne passe pas', () => {
    const toi = proofPasses(TOI, [LINE], true);

    const bare = proofPasses(BARE, [LINE], true);

    // témoin : la même ligne en [toi] passe en Express+
    expect(toi).toBe(true);
    // une rubrique sans étiquette ne passe pas
    expect(bare).toBe(false);
  });

  // Hors d'Express+ (express seul ou rythme par défaut : la porte ne reçoit que le booléen d'Express+).
  it('hors d’Express+, la ligne en [toi] : la porte ne passe pas', () => {
    const inPlus = proofPasses(TOI, [LINE], true);

    const outside = proofPasses(TOI, [LINE], false);

    // témoin : la même ligne en [toi] passe en Express+
    expect(inPlus).toBe(true);
    // hors d'Express+, [toi] ne passe pas
    expect(outside).toBe(false);
  });
});

describe('I-66 en Express+ : l’étape Modules n’est faite qu’avec chaque ligne en [prouvé] ou [toi]', () => {
  it('Express+, pas de preuve.md : l’étape Modules n’est pas faite', () => {
    const toi = plus({ marks: MODULES_OK, outputs: out(TOI) });

    const missing = plus({ marks: MODULES_OK, outputs: {} });

    // témoin : les mêmes modules, la ligne en [toi], l'étape est faite en Express+
    expect(modulesStep(toi).status).toBe('done');
    // sans preuve, l'étape n'est pas faite
    expect(modulesStep(missing).status).not.toBe('done');
  });

  // Une rubrique sous une étiquette que le skill n'écrit pas.
  it('Express+, la rubrique sous une étiquette inconnue : l’étape Modules n’est pas faite', () => {
    const toi = plus({ marks: MODULES_OK, outputs: out(TOI) });

    const unknown = plus({ marks: MODULES_OK, outputs: out(UNKNOWN) });

    // témoin : les mêmes modules, la ligne en [toi], l'étape est faite en Express+
    expect(modulesStep(toi).status).toBe('done');
    // une étiquette inconnue laisse l'étape pas faite
    expect(modulesStep(unknown).status).not.toBe('done');
  });

  it('au rythme par défaut, Vibe en cours, la preuve en [toi] : l’étape Modules n’est pas faite', () => {
    const toi = plus({ marks: MODULES_OK, outputs: out(TOI) });

    const byDefault = vibeView(input({ vibe: true, marks: MODULES_OK, outputs: out(TOI) }));

    // témoin : les mêmes modules, la même preuve, l'étape est faite en Express+
    expect(modulesStep(toi).status).toBe('done');
    // au rythme par défaut, [toi] laisse l'étape pas faite
    expect(modulesStep(byDefault).status).not.toBe('done');
  });

  // L'IA l'accepte non prouvé : le relevé ne la dit pas prouvée pour autant (rien n'est accepté en silence).
  it('Express+, la preuve en [toi] : le relevé porte la ligne non prouvée', () => {
    const v = plus({ outputs: out(TOI) });

    // la ligne de la note est montrée parmi celles qui ne sont pas prouvées
    expect((v.proof?.lines ?? []).filter((l) => !l.proved).map((l) => l.line)).toContain(LINE);
  });
});
