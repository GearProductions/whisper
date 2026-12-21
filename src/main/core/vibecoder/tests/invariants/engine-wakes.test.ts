// Invariant du moteur de l'appli : un réveil par situation (note 0.16.0, docs/tickets/fix/0.16.0-parcours-entre-tickets.md,
// « Ce que ça ne doit pas faire ») :
//   - « Réveiller le modèle deux fois pour la même situation, le moteur en route, tant que rien n'a changé ».
// Deux situations ouvertes ensemble (deux fichiers de retour qui portent des points [agent], ou une réponse « Appels
// refusés » et un fichier de retour) : chacune réveille le modèle une fois, puis le moteur ne réveille plus ni l'une ni
// l'autre. La mémoire du moteur est celle que la Forme décrit : la clé du dernier réveil (woke) et celles de chaque réveil
// depuis son départ (wakes). Chaque absence a son témoin : la seconde situation réveille bien le modèle après la première.
// Le rappel unique de la documentation avant la PR est une autre situation (décision sous la ligne) : seul réveil permis au
// troisième geste ; un réveil qui revient sur l'une des deux situations fait toujours échouer le test.
// Un refus d'ouvrir la PR est daté par le dernier commit de la branche, pas par l'heure (décision sous la ligne) : refusée de
// nouveau plus tard, sans commit entre les deux, la PR ne réveille pas le modèle une seconde fois.
// Protégé : si un test échoue, corriger le code.
//
// Sur les fonctions pures : vibeView, appelée sur un relevé à la Revue (modules prouvés, vérifications et ponytail review
// finies), puis engineMove sur ce relevé ; seules la mémoire du moteur et la réponse de la dernière course changent.
import { describe, expect, it } from 'vitest';
import type { VibeRun, VibeView } from 'shared/bridge';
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

// La note du ticket, avec une ligne « → invariant » ; son test d'invariant, un cas ; chaque module commité.
const NOTE_PATH = 'docs/tickets/feat/G2-1-bouton.md';
const NOTE = ['# G2-1 — Un bouton', '', '## Ce que ça fait', 'Un bouton qui dit bonjour.', '',
  '## Ce que ça ne doit pas faire', '- Lire un autre fichier. → invariant', '',
  '## Forme', '```', 'src/core/hello.ts    hello() · ne connaît pas : le DOM', '```', ''].join('\n');
const LINE = parseNote(NOTE).mustNot[0].text;
const TEST_PATH = 'src/core/tests/invariants/hello.test.ts';
const TEST = 'i' + 't("ne lit rien d\'autre", () => {});\n';
const BLOB = blobSha(TEST);
const commit = (hash: string, subject: string, files: string[]) => ({ hash: hash.repeat(40).slice(0, 40), subject, files });
const COMMITS = [commit('a', 'Note, forme, invariants', [NOTE_PATH, TEST_PATH]), commit('b', 'Les modules', ['src/core/hello.ts'])];

const NOW = 1_700_000_000_000;
const SINCE = NOW - 60_000;   // le départ du moteur
const AT = NOW - 10_000;      // la fin des courses et l'écriture de leurs fichiers, après ce départ

// Les fichiers de retour de la Revue : la ligne prouvée ; une vérification rouge [agent] ; des remarques [agent] de ponytail.
const PROVED = `## [prouvé] ${LINE}\n\nUn mutant fait échouer le test.\n`;
const CHECKS_RED = JSON.stringify({ items: [{ name: 'tests', ok: false, level: 'error', detail: '[agent] Un test échoue.' }], time: AT });
const CHECKS_OK = JSON.stringify({ items: [{ name: 'tests', ok: true, level: 'ok', detail: '[agent] Tout passe.' }], time: AT });
const REMARKS = '- [agent] Fusionner les deux fonctions.\n';
// Une réponse de course qui dit que des appels lui ont été refusés.
const DENIED = 'Appels refusés : Bash(rm -rf dist).\n\nVérifications faites.';

// Une course de l'écran, finie à AT.
const run = (id: string, reply = 'Fait.'): VibeRun =>
  ({ id, label: id, who: 'opus', state: 'done', since: AT - 5_000, end: AT, reply, permission: null });

// Ce que le moteur reçoit : le relevé à la Revue, en express, le moteur en route ; la mémoire donnée ; le relevé retouché
// au besoin (patch).
function scene(outputs: Record<string, string>, runs: VibeRun[], memory: Partial<EngineMemory>, patch: (v: VibeView) => VibeView = (v) => v): EngineInput {
  const ok = (text: string) => ({ hash: blobSha(text), verdict: 'ok' as const });
  const input: JourneyInput = {
    agentId: 'a1', lang: 'fr', flow: 'create', pr: null, agent: { model: 'opus', effort: 'high', mode: 'default' },
    vibe: true, express: true, expressPlus: false, busy: false, running: [], runs, queued: [],
    repo: { branch: 'feat/G2-1-bouton', base: 'origin/main', changed: [NOTE_PATH, TEST_PATH, 'src/core/hello.ts'], commits: COMMITS },
    error: null, note: { path: NOTE_PATH, text: NOTE, before: null },
    tests: [{ path: TEST_PATH, blob: BLOB, text: TEST, base: null }],
    readings: {}, outputs: Object.fromEntries(Object.entries(outputs).map(([name, text]) => [name, { text, time: AT }])),
    draft: [], actions: ACTIONS,
    marks: {
      note: ok(noteDesign(NOTE)), forme: ok(parseNote(NOTE).forme),
      [`case:${TEST_PATH}:ne lit rien d'autre`]: { hash: BLOB, verdict: 'ok' }, modules: ok('modules'),
    },
    who: {}, model: {}, skills: [], exists: () => false, now: NOW,
  };
  return {
    view: patch(vibeView(input)), mode: 'on', express: true, expressPlus: false, released: null, busy: false,
    memory: { since: SINCE, resumed: false, green: [], docs: false, woke: null, ...memory },
  };
}

// La clé d'un réveil ; undefined pour un autre geste.
const keyOf = (m: ReturnType<typeof engineMove>) => (m.kind === 'wake' ? m.key : undefined);
// Pourquoi le modèle est réveillé ; undefined pour un autre geste.
const whyOf = (m: ReturnType<typeof engineMove>) => (m.kind === 'wake' ? m.why : undefined);
// Le troisième geste permis, rien n'ayant changé : aucun réveil, ou le rappel unique de la documentation avant la PR (une
// autre situation, décision écrite sous la ligne de la note). Tout autre réveil revient sur une situation déjà réveillée.
const ALLOWED_THIRD = [undefined, 'docs'];

describe('le moteur ne réveille le modèle qu’une fois par situation', () => {
  // Deux fichiers de retour portent des points [agent] : la vérification rouge et les remarques de ponytail.
  it('deux fichiers de retour à trancher, chacun réveillé une fois : aucun n’est réveillé de nouveau', () => {
    const outputs = { 'preuve.md': PROVED, 'checks.json': CHECKS_RED, 'ponytail.md': REMARKS };
    const runs = [run('ponytail'), run('checks')];
    const first = keyOf(engineMove(scene(outputs, runs, {})));
    const second = keyOf(engineMove(scene(outputs, runs, { woke: first, wakes: [first!] })));

    const third = engineMove(scene(outputs, runs, { woke: second, wakes: [first!, second!] }));

    // témoin : la première situation réveille le modèle
    expect(first).toBeDefined();
    // témoin : la seconde, ouverte en même temps, le réveille ensuite
    expect(second).toBeDefined();
    expect(second).not.toEqual(first);
    // rien n'a changé : le troisième geste n'est pas un réveil, sauf le rappel de la documentation
    expect(ALLOWED_THIRD).toContain(whyOf(third));
  });

  // La dernière course répond « Appels refusés » ; ponytail.md porte des remarques [agent].
  it('des appels refusés et des remarques à trancher, chacun réveillé une fois : aucun n’est réveillé de nouveau', () => {
    const outputs = { 'preuve.md': PROVED, 'checks.json': CHECKS_OK, 'ponytail.md': REMARKS };
    const runs = [run('checks', DENIED), run('ponytail')];
    const first = keyOf(engineMove(scene(outputs, runs, {})));
    const second = keyOf(engineMove(scene(outputs, runs, { woke: first, wakes: [first!] })));

    const third = engineMove(scene(outputs, runs, { woke: second, wakes: [first!, second!] }));

    // témoin : la première situation réveille le modèle
    expect(first).toBeDefined();
    // témoin : la seconde, ouverte en même temps, le réveille ensuite
    expect(second).toBeDefined();
    expect(second).not.toEqual(first);
    // rien n'a changé : le troisième geste n'est pas un réveil, sauf le rappel de la documentation
    expect(ALLOWED_THIRD).toContain(whyOf(third));
  });

  // La PR refusée deux fois, à deux heures différentes, sans commit entre les deux (repo.commits identiques) : le même refus
  // sur le même commit (décision sous la ligne : un refus d'ouvrir la PR est daté par le dernier commit, pas par l'heure).
  it('la PR refusée de nouveau sur le même commit, réveillée une fois : le nouveau refus ne réveille pas de nouveau', () => {
    const outputs = { 'preuve.md': PROVED, 'checks.json': CHECKS_OK };
    const refusedAt = (time: number) => (v: VibeView): VibeView => ({
      ...v, actions: v.actions.map((a) => ({
        ...a, primary: a.id === 'pr',
        ...(a.id === 'pr' && { direct: { running: false, last: { ok: false, line: 'Refused: uncommitted changes in this folder.', detail: '', time } } }),
      })),
    });
    const first = engineMove(scene(outputs, [], { docs: true }, refusedAt(AT)));

    const again = engineMove(scene(outputs, [], { docs: true, woke: keyOf(first)!, wakes: [keyOf(first)!] }, refusedAt(AT + 5_000)));

    // témoin : le refus de la PR réveille le modèle
    expect(whyOf(first)).toBe('failed');
    // le même refus sur le même commit, à une autre heure : pas un nouveau réveil
    expect(whyOf(again)).toBeUndefined();
  });
});
