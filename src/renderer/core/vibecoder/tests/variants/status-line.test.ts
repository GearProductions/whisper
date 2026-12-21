import { describe, expect, it } from 'vitest';
import { statusLine, waitingLine } from 'core/vibecoder';
import { awaitsUser, phrases } from 'shared/status-line';
import type { VibeCi, VibeNote, VibePause, VibeRun, VibeStepId, VibeView } from 'technicals/bridge';

const IDS: VibeStepId[] = ['note', 'forme', 'invariants', 'modules', 'revue', 'pr'];
const note = (over: Partial<VibeNote> = {}): VibeNote => ({
  id: 'n', path: 'docs/tickets/feat/x.md', text: '# x', before: null, filled: true, mustNot: [], mark: 'ok', formeMark: null, ...over,
});
const run = (over: Partial<VibeRun> = {}): VibeRun => ({
  id: 'generate', label: 'Générer', who: 'opus', state: 'running', since: 0, end: null, reply: '', permission: null, ...over,
});
// Une note validée, l'étape en cours ; le reste vide. L'étape Note est faite si la note a son ✓ et que l'étape en cours la suit
// (comme le relevé) ; les autres étapes avant l'étape en cours le sont.
const view = (current: VibeStepId, over: Partial<VibeView> = {}): VibeView => {
  const n = over.note === undefined ? note() : over.note;
  const done = (id: VibeStepId) => IDS.indexOf(id) < IDS.indexOf(current) && (id !== 'note' || n?.mark === 'ok');
  return {
    agentId: 'a1', lang: 'fr', flow: 'create', agent: { model: '', effort: '', mode: '' }, repo: null, error: null,
    steps: IDS.map((id) => ({ id, status: id === current ? 'current' : done(id) ? 'done' : 'todo', facts: '' })),
    note: n, questions: [], modules: [], invariants: [], variants: [], commits: [], outputs: {}, checklist: [], actions: [], skills: [],
    pr: null, prs: null, draft: [], time: 0, ...over,
  };
};
// Le relecteur : quatre arrêts, la PR chargée et le dossier sur sa tête, rien à lancer ; les arrêts d'avant le courant sont faits.
const RIDS: VibeStepId[] = ['note', 'invariants', 'revue', 'pr'];
const rview = (current: VibeStepId | null, over: Partial<VibeView> = {}): VibeView => ({
  ...view('note', { note: null }), flow: 'review', pr: { ...pr, head: 'feat/x' }, repo: { branch: 'feat/x', base: 'master', changed: 3 }, prepare: [], screen: [],
  steps: RIDS.map((id) => ({ id, status: current === null || RIDS.indexOf(id) < RIDS.indexOf(current) ? 'done' : id === current ? 'current' : 'todo', facts: '' })),
  ...over,
});
const tests = (marks: Record<string, 'ok' | 'ko' | null>) => [{ id: 't0', path: 'tests/invariants/a.test.ts', blob: 'b', cases: Object.keys(marks), lines: [1, 2, 3], source: '', reading: null, marks }] as VibeView['invariants'];
const ci = (first: string) => ({ 'ci.md': { text: `${first}\n`, time: 1 } });
const pr = { number: 7, title: 't', url: 'u', author: 'a', base: 'master', head: 'b', body: '', state: 'OPEN' as const };
// La CI d'une PR : lue par gh (view.pr.ci), jamais ci.md.
const withCi = (state: VibeCi['state'], failed: string[] = []) => ({ ...pr, ci: { state, failed } });
const ok = withCi('ok'), pending = withCi('pending'), ko = withCi('ko', ['lint']);
const q = (n: number) => ({ n, text: `question ${n}`, options: [] });

describe('statusLine', () => {
  it('pas de note : demander la note à l\'agent', () => {
    expect(statusLine(view('note', { note: null }))).toEqual({ text: 'Demandez la note à l\'agent, dans la conversation', yours: true });
    expect(statusLine(view('note', { note: note({ filled: false }) }))?.text).toBe('Demandez la note à l\'agent, dans la conversation');
  });

  it('deux questions ouvertes : leur nombre, le questionnaire, à l\'utilisateur ; une seule : au singulier', () => {
    expect(statusLine(view('note', { questions: [q(1), q(2)] }))).toEqual({ text: '2 questions : répondez dans le questionnaire', yours: true });
    expect(statusLine(view('forme', { questions: [q(1)] }))?.text).toBe('1 question : répondez dans le questionnaire');
  });

  it('des questions pendant que le moteur enchaîne : les questions d\'abord', () => {
    expect(statusLine(view('modules', { vibe: true, questions: [q(1)], runs: [run()] }))).toEqual({ text: '1 question : répondez dans le questionnaire', yours: true });
  });

  it('la note rédigée, sans son ✓ : vérifier, puis valider', () => {
    for (const mark of [null, 'changed'] as const) {
      expect(statusLine(view('note', { note: note({ mark }) }))).toEqual({ text: 'Vérifiez, puis validez la note', yours: true });
    }
  });

  it('la note retouchée pendant les modules (étape Note faite, ✓ « changed » qui compte encore) : la ligne du moteur, pas « validez la note »', () => {
    const steps = IDS.map((id) => ({ id, status: id === 'modules' ? 'current' : IDS.indexOf(id) < 3 ? 'done' : 'todo', facts: '' })) as VibeView['steps'];
    expect(statusLine(view('modules', { vibe: true, note: note({ mark: 'changed' }), steps }))).toEqual({ text: 'Le système écrit les modules', yours: false });
  });

  it('la note commitée qui a perdu son ✓ : elle attend sa validation (la ligne de pause)', () => {
    expect(statusLine(view('forme', { note: note({ mark: 'changed' }), pause: 'note' }))).toEqual({ text: 'La note a changé : vérifiez-la, puis validez-la', yours: true });
  });

  it('la pause \'note\', la PR ouverte : la note d\'abord, à l\'utilisateur, pas over (même PR verte, chaque étape faite)', () => {
    const v = view('pr', { note: note({ mark: 'changed' }), pause: 'note', pr: ok });
    const steps = v.steps.map((x) => ({ ...x, status: x.id === 'note' ? 'todo' as const : 'done' as const }));
    expect(statusLine({ ...v, steps })).toEqual({ text: 'La note a changé : vérifiez-la, puis validez-la', yours: true });
    expect(statusLine({ ...v, steps, lang: 'en' })?.text).toBe('The note changed: check it, then approve it');
  });

  it('la note revalidée, pas commitée (note.git \'modified\'), la PR ouverte : reprendre pour que le système l\'applique, pas over', () => {
    const v = view('pr', { note: note({ git: 'modified' }), pr: ok });
    expect(statusLine(v)).toEqual({ text: 'La note est validée : reprenez pour que le système l\'applique', yours: true });
    expect(statusLine({ ...v, lang: 'en' })?.text).toBe('The note is approved: resume for the system to apply it');
    const allDone = { ...v, steps: v.steps.map((x) => ({ ...x, status: 'done' as const })) };
    expect(statusLine(allDone)?.over).toBeUndefined();
    // aux pauses et le moteur en route : leur ligne d'abord
    expect(statusLine(view('forme', { note: note({ git: 'modified' }), pause: 'invariants' }))?.text).toBe('Regardez vos règles, puis reprenez');
    expect(statusLine(view('modules', { note: note({ git: 'modified' }), vibe: true }))?.text).toBe('Le système écrit les modules');
  });

  it('la note revalidée, pas commitée, la PR fusionnée ou fermée : sa ligne, over, pas « reprenez »', () => {
    expect(statusLine(view('pr', { note: note({ git: 'modified' }), pr: { ...pr, state: 'MERGED' } }))).toEqual({ text: 'La PR est fusionnée', yours: false, over: true });
    expect(statusLine(view('pr', { note: note({ git: 'modified' }), pr: { ...pr, state: 'CLOSED' } }))).toEqual({ text: 'La PR est fermée, sans avoir été fusionnée', yours: false, over: true });
  });

  it('la note jamais commitée (note.git \'new\') ou commitée (absent) : pas « validée : reprenez »', () => {
    expect(statusLine(view('pr', { note: note({ git: 'new' }), pr: ok }))?.text).toBe('La PR est verte : à vous de la fusionner');
    expect(statusLine(view('forme', { note: note({ git: 'new' }) }))?.text).toBe('Le système est arrêté : reprenez');
  });

  it('un ✓ d\'étape retiré à la main : la ligne nomme l\'étape', () => {
    const l = statusLine(view('invariants', { pause: 'withdrawn:invariants' }));
    expect(l?.yours).toBe(true);
    expect(l?.text).toContain('invariants');
    expect(statusLine(view('forme', { pause: 'withdrawn:forme' }))?.text).toContain('forme');
    expect(statusLine(view('modules', { pause: 'withdrawn:modules' }))?.text).toContain('modules');
  });

  it('des tests notés « À revoir » : leur nombre, et à qui le dire ; à l\'utilisateur', () => {
    const tests = (marks: Record<string, 'ok' | 'ko' | null>) => [{ id: 't0', path: 'tests/invariants/a.test.ts', blob: 'b', cases: Object.keys(marks), lines: [1, 2, 3], source: '', reading: null, marks }];
    const at = (marks: Record<string, 'ok' | 'ko' | null>, over: Partial<VibeView> = {}) =>
      statusLine(view('invariants', { pause: 'withdrawn:invariants', invariants: tests(marks) as VibeView['invariants'], ...over }));
    expect(at({ x: 'ko', y: 'ok', z: null })).toEqual({ text: '1 test à revoir : dites à l\'agent quoi corriger', yours: true });
    expect(at({ x: 'ko', y: 'ko' })?.text).toBe('2 tests à revoir : dites à l\'agent quoi corriger');
    // le moteur en route : la même ligne (la pause l'arrête)
    expect(at({ x: 'ko' }, { vibe: true })?.text).toBe('1 test à revoir : dites à l\'agent quoi corriger');
    // aucun test à revoir : la ligne du ✓ retiré, comme avant
    expect(at({ x: 'ok' })?.text).toContain('retiré');
    expect(at({ x: 'ko' }, { lang: 'en' })?.text).toBe('1 test to review: tell the agent what to fix');
  });

  it('le moteur en route, une course en cours : ce que fait cette course, son avancement compris', () => {
    const progress = { wave: 2, done: 1, total: 3, fixes: 0, opus: false };
    const l = statusLine(view('modules', { vibe: true, runs: [run({ progress })] }));
    expect(l).toEqual({ text: 'Le système travaille : Générer · vague 2 · 1/3 modules', yours: false });
    expect(statusLine(view('modules', { vibe: true, runs: [run({ id: 'x', label: 'Prouver', state: 'asking' })] }))?.text).toBe('Le système travaille : Prouver');
  });

  it('une course finie ou en échec n\'est pas ce que le système fait (une arrêtée : line.held, plus bas)', () => {
    const done = [run({ state: 'done' }), run({ state: 'failed' })];
    expect(statusLine(view('modules', { vibe: true, runs: done }))?.text).toBe('Le système écrit les modules');
  });

  it('le moteur en route, aucune course : ce que fait l\'étape en cours', () => {
    expect(statusLine(view('modules', { vibe: true }))).toEqual({ text: 'Le système écrit les modules', yours: false });
    expect(statusLine(view('forme', { vibe: true }))?.text).toBe('Le système pose la forme');
    expect(statusLine(view('invariants', { vibe: true }))?.text).toBe('Le système écrit les invariants');
    expect(statusLine(view('revue', { vibe: true }))?.text).toBe('Le système relit le diff');
    expect(statusLine(view('pr', { vibe: true }))?.yours).toBe(false);
  });

  it('le moteur en route sans étape en cours : une phrase quand même', () => {
    const v = view('modules', { vibe: true });
    expect(statusLine({ ...v, steps: v.steps.map((x) => ({ ...x, status: x.id === 'modules' ? 'todo' as const : x.status })) })).toEqual({ text: 'Le système travaille', yours: false });
  });

  it('la pause après les invariants et après les modules', () => {
    expect(statusLine(view('forme', { pause: 'invariants' }))).toEqual({ text: 'Regardez vos règles, puis reprenez', yours: true });
    expect(statusLine(view('revue', { pause: 'modules' }))).toEqual({ text: 'Essayez l\'appli, puis reprenez', yours: true });
  });

  it('la pause après les invariants revenue (des tests changés depuis leur validation) : elle le dit', () => {
    const v = view('modules', { pause: 'invariants' });
    const changed = { ...v, steps: v.steps.map((x) => (x.id === 'invariants' ? { ...x, check: { state: 'changed' as const, now: 'h' } } : x)) };
    expect(statusLine(changed)).toEqual({ text: 'Des tests ont changé : regardez vos règles, puis reprenez', yours: true });
    expect(statusLine({ ...changed, lang: 'en' })?.text).toBe('Some tests changed: look at your rules, then resume');
    // témoin : la première fois (jamais validés), la ligne d'avant
    expect(statusLine(v)?.text).toBe('Regardez vos règles, puis reprenez');
  });

  it('le moteur arrêté hors d\'une pause : il est arrêté, reprenez', () => {
    expect(statusLine(view('modules'))).toEqual({ text: 'Le système est arrêté : reprenez', yours: true });
  });

  it.each([
    ['la CI en cours (pr.ci pending) : la CI tourne, pas over', pending, { text: 'La PR est ouverte, la CI tourne', yours: false }],
    ['la CI en échec (pr.ci ko) : elle le dit, sans les noms (la vue de la PR les liste), à vous, pas over', ko, { text: 'La PR est ouverte, la CI est en échec', yours: true }],
    ['la PR verte (pr.ci ok) : à vous de la fusionner, à l\'utilisateur', ok, { text: 'La PR est verte : à vous de la fusionner', yours: true }],
  ])('la PR ouverte, %s', (_name, p, want) => {
    expect(statusLine(view('pr', { pr: p }))).toEqual(want);
  });

  it('la PR ouverte, la CI inconnue (pr.ci absent ou null, gh sans réponse) : elle le dit, ni verte ni over', () => {
    for (const p of [pr, { ...pr, ci: null }]) {
      expect(statusLine(view('pr', { pr: p }))).toEqual({ text: 'La PR est ouverte : état de la CI inconnu', yours: false });
    }
    expect(statusLine(view('pr', { pr, lang: 'en' }))?.text).toBe('The PR is open: CI state unknown');
  });

  it('un ci.md ✓ sans pr.ci : jamais vert ; un ci.md ⏳ avec pr.ci ok : vert (gh seul fait foi)', () => {
    for (const p of [pr, { ...pr, ci: null }]) {
      const allDone = view('pr', { pr: p, outputs: ci('✓ tout passe') });
      const l = statusLine({ ...allDone, steps: allDone.steps.map((x) => ({ ...x, status: 'done' as const })) });
      expect(l).toEqual({ text: 'La PR est ouverte : état de la CI inconnu', yours: false });
    }
    expect(statusLine(view('pr', { pr: ok, outputs: ci('⏳ 0/2') }))?.text).toBe('La PR est verte : à vous de la fusionner');
    expect(statusLine(view('pr', { pr: pending, outputs: ci('✓ tout passe') }))?.text).toBe('La PR est ouverte, la CI tourne');
  });

  it('le parcours fini (over) : la PR verte et chaque étape faite, fusionnée, fermée — rien à reprendre ; verte avec une étape pas faite, la CI en cours ou en échec : non', () => {
    const allDone = (over: Partial<VibeView>) => { const v = view('pr', over); return { ...v, steps: v.steps.map((x) => ({ ...x, status: 'done' as const })) }; };
    expect(statusLine(allDone({ pr: ok }))).toEqual({ text: 'La PR est verte : à vous de la fusionner', yours: true, over: true });
    expect(statusLine(view('pr', { pr: ok }))).toEqual({ text: 'La PR est verte : à vous de la fusionner', yours: true });   // une étape reste : Reprendre garde son sens
    for (const p of [pending, ko, pr]) expect(statusLine(allDone({ pr: p }))?.over).toBeUndefined();
    expect(statusLine(view('modules'))?.over).toBeUndefined();
  });

  it('la PR fusionnée : dite, rien n\'attend l\'utilisateur ; fermée sans être fusionnée : dite aussi, sans « reprenez »', () => {
    expect(statusLine(view('pr', { pr: { ...pr, state: 'MERGED' } }))).toEqual({ text: 'La PR est fusionnée', yours: false, over: true });
    expect(statusLine(view('pr', { pr: { ...pr, state: 'CLOSED' } }))).toEqual({ text: 'La PR est fermée, sans avoir été fusionnée', yours: false, over: true });
    expect(statusLine(view('pr', { lang: 'en', pr: { ...pr, state: 'CLOSED' } }))?.text).toBe('The PR is closed, not merged');
  });

  it('une PR dont l\'état est inconnu (fiche d\'avant la 0.8.0-rc.2) : ouverte, comme pr-view', () => {
    const unknown = { ...pr, state: null };
    expect(statusLine(view('pr', { pr: { ...unknown, ci: pending.ci } }))).toEqual({ text: 'La PR est ouverte, la CI tourne', yours: false });
    expect(statusLine(view('pr', { pr: { ...unknown, ci: ok.ci } }))?.text).toBe('La PR est verte : à vous de la fusionner');
  });

  it('l\'ordre : questions > note > ✓ retiré > moteur > pause > PR > arrêté', () => {
    const withdrawn = { pause: 'withdrawn:forme' as VibePause };
    expect(statusLine(view('forme', { note: null, questions: [q(1)] }))?.text).toContain('Demandez la note');
    expect(statusLine(view('forme', { note: note({ mark: null }), questions: [q(1)], ...withdrawn }))?.text).toContain('question');
    expect(statusLine(view('forme', { note: note({ mark: null }), ...withdrawn }))?.text).toBe('Vérifiez, puis validez la note');
    expect(statusLine(view('forme', { vibe: true, ...withdrawn }))?.text).toContain('forme');
    expect(statusLine(view('modules', { vibe: true, pause: 'modules', pr: ok }))?.text).toBe('Le système écrit les modules');
    expect(statusLine(view('revue', { pause: 'modules', pr: ok }))?.text).toBe('Essayez l\'appli, puis reprenez');
  });

  it('un relevé en erreur : aucune ligne', () => {
    expect(statusLine(view('note', { error: 'pas un dépôt', note: null }))).toBeNull();
    expect(statusLine(rview('note', { error: 'pas un dépôt' }))).toBeNull();
  });

  it('en anglais : la même ligne, en anglais', () => {
    const en = (current: VibeStepId, over: Partial<VibeView> = {}) => statusLine(view(current, { lang: 'en', ...over }));
    expect(en('note', { note: null })).toEqual({ text: 'Ask the agent for the note, in the conversation', yours: true });
    expect(en('note', { questions: [q(1), q(2)] })?.text).toBe('2 questions: answer in the questionnaire');
    expect(en('note', { questions: [q(1)] })?.text).toBe('1 question: answer in the questionnaire');
    expect(en('note', { note: note({ mark: null }) })?.text).toBe('Check, then approve the note');
    expect(en('forme', { note: note({ mark: null }), pause: 'note' })?.text).toBe('The note changed: check it, then approve it');
    expect(en('invariants', { pause: 'withdrawn:invariants' })?.text).toContain('invariants');
    expect(en('modules', { vibe: true, runs: [run({ progress: { wave: 1, done: 0, total: 2, fixes: 0, opus: false } })] })?.text).toBe('The system is working: Générer · wave 1 · 0/2 modules');
    expect(en('modules', { vibe: true })?.text).toBe('The system is writing the modules');
    expect(en('forme', { pause: 'invariants' })?.text).toBe('Look at your rules, then resume');
    expect(en('revue', { pause: 'modules' })?.text).toBe('Try the app, then resume');
    expect(en('modules')?.text).toBe('The system is stopped: resume');
    expect(en('pr', { pr: pending })?.text).toBe('The PR is open, the CI is running');
    expect(en('pr', { pr: ko })?.text).toBe('The PR is open, the CI failed');
    expect(en('pr', { pr: ok })?.text).toBe('The PR is green: yours to merge');
    expect(en('pr', { pr: { ...pr, state: 'MERGED' } })?.text).toBe('The PR is merged');
  });
});

// 0.16.0 : l'express visible (docs/tickets/feat/0.16.0-express-visible.md), la ligne du correctif express.
describe('statusLine du correctif express', () => {
  const noNote = (over: Partial<VibeView> = {}) => statusLine(view('note', { note: null, ...over }));
  const fix = (over: Partial<VibeRun> = {}) => run({ id: 'express-fix', label: 'Correctif express', ...over });
  const progress = (stage?: string) => ({ wave: 0, done: 0, total: 0, fixes: 0, opus: false, ...(stage && { stage }) });

  it('sur la base sans note, le correctif en cours : la ligne le dit, son étape, pas à l\'utilisateur', () => {
    expect(noNote({ runs: [fix({ progress: progress('Code') })] })).toEqual({ text: 'Le système travaille : Correctif express · Code', yours: false });
    expect(noNote({ runs: [fix()] })).toEqual({ text: 'Le système travaille : Correctif express', yours: false });
    expect(noNote({ runs: [fix({ progress: progress('Test') })], lang: 'en' })?.text).toBe('The system is working: Correctif express · Test');
  });

  it('sans note ni PR, le correctif fini ou en échec : « Demandez la note », comme avant (arrêté : line.held)', () => {
    for (const state of ['done', 'failed'] as const) {
      expect(noNote({ runs: [fix({ state })] })).toEqual({ text: 'Demandez la note à l\'agent, dans la conversation', yours: true });
    }
  });

  it('sans note, une PR ouverte, sa CI en cours : la CI tourne, pas à l\'utilisateur', () => {
    expect(noNote({ pr: pending })).toEqual({ text: 'La PR est ouverte, la CI tourne', yours: false });
    expect(noNote({ pr: pending, runs: [fix({ state: 'done' })] })?.text).toBe('La PR est ouverte, la CI tourne');
  });

  it('sans note, la CI en échec, ou inconnue : sa ligne, jamais verte, pas over', () => {
    expect(noNote({ pr: ko })).toEqual({ text: 'La PR est ouverte, la CI est en échec', yours: true });
    for (const p of [pr, { ...pr, ci: null }, { ...pr, state: null }]) {
      expect(noNote({ pr: p })).toEqual({ text: 'La PR est ouverte : état de la CI inconnu', yours: false });
    }
  });

  it('sans note, la PR verte : à vous de la fusionner, over (aucune étape à attendre)', () => {
    expect(noNote({ pr: ok })).toEqual({ text: 'La PR est verte : à vous de la fusionner', yours: true, over: true });
    expect(noNote({ pr: ok, lang: 'en' })?.text).toBe('The PR is green: yours to merge');
  });

  it('sans note, la PR fusionnée ou fermée : sa ligne, over', () => {
    expect(noNote({ pr: { ...pr, state: 'MERGED' } })).toEqual({ text: 'La PR est fusionnée', yours: false, over: true });
    expect(noNote({ pr: { ...pr, state: 'CLOSED' } })).toEqual({ text: 'La PR est fermée, sans avoir été fusionnée', yours: false, over: true });
  });

  it('une note pas rédigée (filled false) avec une PR : la ligne de la PR aussi', () => {
    expect(noNote({ note: note({ filled: false }), pr: ok })?.text).toBe('La PR est verte : à vous de la fusionner');
  });

  it('sans note, le correctif en cours et une PR : le correctif d\'abord, questions comprises', () => {
    expect(noNote({ pr: ok, runs: [fix({ progress: progress('PR') })] })).toEqual({ text: 'Le système travaille : Correctif express · PR', yours: false });
    expect(noNote({ pr: ok, questions: [q(1)], runs: [fix()] })?.yours).toBe(false);
  });

  it('le correctif en cours avant tout, même avec une note : sa ligne, pas « arrêté »', () => {
    expect(statusLine(view('modules', { runs: [fix()] }))?.text).toBe('Le système travaille : Correctif express');
  });

  it('le correctif qui demande (asking) tourne encore ; deux correctifs : le premier', () => {
    expect(noNote({ runs: [fix({ state: 'asking' })] })?.yours).toBe(false);
    expect(noNote({ runs: [fix({ state: 'done' }), fix({ progress: progress('Code') }), fix({ progress: progress('PR') })] })?.text).toBe('Le système travaille : Correctif express · Code');
  });

  it('une autre course en cours, sans moteur : pas la ligne du correctif', () => {
    expect(noNote({ runs: [run()] })?.text).toBe('Demandez la note à l\'agent, dans la conversation');
  });

  it('le relecteur : ses lignes, comme avant', () => {
    expect(statusLine(rview('note', { runs: [fix({ state: 'done' })] }))?.text).toBe('Lisez la note, puis jugez-la');
    expect(statusLine(rview('note', { runs: [fix()] }))?.text).toBe('Le système lit : Correctif express');
  });
});

// 0.16.0 : la revue essentielle (docs/tickets/feat/0.16.0-revue-essentielle.md), la ligne du relecteur.
describe('statusLine du relecteur', () => {
  const text = (current: VibeStepId | null, over: Partial<VibeView> = {}) => statusLine(rview(current, over));

  it('pas de PR chargée : choisir la PR à relire, à l\'utilisateur', () => {
    expect(text('note', { pr: null })).toEqual({ text: 'Choisissez la PR à relire, dans la vue des branches', yours: true });
  });

  it('le dossier sur une autre branche : passer sur la branche de la PR, avant toute lecture', () => {
    const elsewhere = { repo: { branch: 'master', base: 'master', changed: 0 }, prepare: ['review-note'], runs: [run()] };
    expect(text('note', elsewhere)).toEqual({ text: 'Passez sur la branche de la PR', yours: true });
  });

  it('deux lectures en cours : ce que le système lit, pas à l\'utilisateur ; une lecture finie n\'y est pas', () => {
    const runs = [run({ id: 'review-note', label: 'Relire la note' }), run({ id: 'align', label: 'Vérifier l\'alignement', state: 'asking' }), run({ id: 'screen', label: 'Plan', state: 'done' })];
    expect(text('note', { runs, prepare: ['read-invariants'] })).toEqual({ text: 'Le système lit : Relire la note, Vérifier l\'alignement', yours: false });
  });

  it('des lectures à lancer : préparer la revue', () => {
    expect(text('note', { prepare: ['review-note', 'screen'] })).toEqual({ text: 'Préparez la revue', yours: true });
  });

  it('tout lu, la note pas jugée : la lire, puis la juger', () => {
    expect(text('note')).toEqual({ text: 'Lisez la note, puis jugez-la', yours: true });
  });

  it('des tests sans verdict : leur nombre, à juger ; un seul au singulier ; un « À revoir » est jugé', () => {
    const at = (marks: Record<string, 'ok' | 'ko' | null>) => text('invariants', { invariants: tests(marks) })?.text;
    expect(at({ a: null, b: null, c: null, d: 'ok', e: 'ko' })).toBe('3 tests à juger');
    expect(at({ a: null, b: 'ok' })).toBe('1 test à juger');
    expect(text('invariants', { invariants: tests({ a: null }), lang: 'en' })?.text).toBe('1 test to judge');
  });

  it('deux cases du plan pas cochées : leur nombre, essayer l\'appli', () => {
    const screen = [{ text: 'a', done: true }, { text: 'b', done: false }, { text: 'c', done: null }];
    expect(text('revue', { screen })).toEqual({ text: 'Essayez l\'appli : 2 cases à cocher', yours: true });
    expect(text('revue', { screen: [{ text: 'a', done: false }] })?.text).toBe('Essayez l\'appli : 1 case à cocher');
    expect(text('revue', { screen: [{ text: 'a', done: false }, { text: 'b', done: false }], lang: 'en' })?.text).toBe('Try the app: 2 boxes to tick');
  });

  it('pas de plan, rien à lancer : essayer l\'appli, sans nombre', () => {
    expect(text('revue')?.text).toBe('Essayez l\'appli');
  });

  it('tout jugé, la revue pas publiée : la publier', () => {
    expect(text('pr')).toEqual({ text: 'Publiez la revue', yours: true });
  });

  it('la revue publiée : la ligne le dit, parcours fini', () => {
    expect(text(null)).toEqual({ text: 'La revue est publiée', yours: false, over: true });
  });

  it('l\'ordre : PR > branche > lectures en cours > à lancer > les arrêts dans leur ordre', () => {
    expect(text('note', { pr: null, repo: null })?.text).toContain('Choisissez');
    expect(text('note', { runs: [run()], prepare: ['screen'] })?.text).toContain('lit');
    expect(text('invariants', { prepare: ['screen'] })?.text).toBe('Préparez la revue');
    // un arrêt pas fait plus loin dans le fil ne passe pas devant le courant
    const steps = rview('note').steps.map((x) => ({ ...x, status: x.id === 'pr' ? 'done' as const : x.status }));
    expect(text('note', { steps })?.text).toBe('Lisez la note, puis jugez-la');
  });

  it('un relevé sans lectures (prepare absent) : rien à lancer', () => {
    expect(text('pr', { prepare: undefined })?.text).toBe('Publiez la revue');
  });

  it('en anglais : la même ligne, en anglais', () => {
    const en = (current: VibeStepId | null, over: Partial<VibeView> = {}) => text(current, { lang: 'en', ...over })?.text;
    expect(en('note', { pr: null })).toBe('Pick the PR to review, in the branch view');
    expect(en('note', { repo: { branch: 'master', base: 'master', changed: 0 } })).toBe('Switch to the PR\'s branch');
    expect(en('note', { runs: [run({ label: 'Review the note' })] })).toBe('The system is reading: Review the note');
    expect(en('note', { prepare: ['screen'] })).toBe('Prepare the review');
    expect(en('note')).toBe('Read the note, then judge it');
    expect(en('revue', { screen: [{ text: 'a', done: false }] })).toBe('Try the app: 1 box to tick');
    expect(en('pr')).toBe('Publish the review');
    expect(en(null)).toBe('The review is published');
  });
});

// 0.16.0 : le parcours entre deux tickets (docs/tickets/fix/0.16.0-parcours-entre-tickets.md), l'action arrêtée d'abord.
describe('une action arrêtée passe avant toute autre phrase', () => {
  const held = { text: 'Une action arrêtée attend : Garder ou Annuler, dans l’onglet Actions', yours: true };
  const stopped = (over: Partial<VibeRun> = {}) => run({ state: 'stopped', ...over });

  it('la note validée : line.held, à l\'utilisateur', () => {
    expect(statusLine(view('modules', { runs: [stopped()] }))).toEqual(held);
    expect(statusLine(view('modules', { runs: [stopped()], lang: 'en' }))).toEqual({ text: phrases('en').line.held, yours: true });
  });

  it('le moteur en route : line.held, pas l\'étape', () => {
    expect(statusLine(view('modules', { vibe: true, runs: [stopped()] }))).toEqual(held);
  });

  it('le correctif express en cours : line.held, pas « le système travaille »', () => {
    const fix = run({ id: 'express-fix', label: 'Correctif express' });
    expect(statusLine(view('modules', { runs: [fix, stopped()] }))).toEqual(held);
    expect(statusLine(view('note', { note: null, runs: [stopped(), fix] }))).toEqual(held);
  });

  it('avant les questions, la pause, la PR et l\'absence de note', () => {
    expect(statusLine(view('note', { note: null, runs: [stopped()] }))).toEqual(held);
    expect(statusLine(view('note', { questions: [q(1)], runs: [stopped()] }))).toEqual(held);
    expect(statusLine(view('forme', { pause: 'invariants', runs: [stopped()] }))).toEqual(held);
    expect(statusLine(view('pr', { pr: ok, runs: [stopped()] }))).toEqual(held);
  });

  it('le relecteur : line.held aussi', () => {
    expect(statusLine(rview('note', { runs: [stopped()] }))).toEqual(held);
    expect(statusLine(rview('note', { pr: null, runs: [stopped()] }))).toEqual(held);
  });

  it('un relevé en erreur : aucune ligne, même avec une action arrêtée', () => {
    expect(statusLine(view('modules', { error: 'boom', runs: [stopped()] }))).toBeNull();
  });

  it('une course asking, finie ou en échec : la ligne d\'avant', () => {
    expect(statusLine(view('modules', { runs: [run({ state: 'asking' })] }))).toEqual({ text: 'Le système est arrêté : reprenez', yours: true });
    expect(statusLine(view('modules', { runs: [run({ state: 'failed' }), run({ state: 'done' })] }))?.text).toBe('Le système est arrêté : reprenez');
  });

  it('aucune course : la ligne d\'avant', () => {
    expect(statusLine(view('modules', { runs: [] }))?.text).toBe('Le système est arrêté : reprenez');
  });

  it('waitingLine la reprend : à l\'utilisateur, la même phrase', () => {
    expect(waitingLine(view('modules', { vibe: true, runs: [stopped()] }))).toBe(held.text);
    expect(waitingLine(view('note', { note: null, runs: [stopped()] }))).toBe(held.text);
    expect(waitingLine(rview('note', { pr: null, runs: [stopped()] }))).toBe(held.text);
  });
});

describe('awaitsUser', () => {
  it('vrai pour stopped et asking, faux sinon', () => {
    const at = (state: VibeRun['state']) => awaitsUser(run({ state }));
    expect(at('stopped')).toBe(true);
    expect(at('asking')).toBe(true);
    for (const state of ['running', 'done', 'failed', 'kept', 'undone'] as const) expect(at(state)).toBe(false);
  });
});

describe('waitingLine : la phrase quand l\'agent attend l\'utilisateur', () => {
  it('« Demandez la note » : null, un agent au repos n\'attend personne', () => {
    expect(waitingLine(view('note', { note: null }))).toBeNull();
    expect(waitingLine(view('note', { note: note({ filled: false }) }))).toBeNull();
  });

  it('« Choisissez la PR à relire » : null ; les autres arrêts du relecteur à vous : leur phrase', () => {
    expect(waitingLine(rview('note', { pr: null }))).toBeNull();
    expect(waitingLine(rview('note'))).toBe('Lisez la note, puis jugez-la');
    expect(waitingLine(rview('pr'))).toBe('Publiez la revue');
  });

  it('une question ouverte : sa phrase, la même que la ligne', () => {
    expect(waitingLine(view('note', { questions: [q(1), q(2)] }))).toBe('2 questions : répondez dans le questionnaire');
    expect(waitingLine(view('modules', { vibe: true, questions: [q(1)], runs: [run()] }))).toBe('1 question : répondez dans le questionnaire');
  });

  it('le moteur arrêté hors d\'une pause : « reprenez »', () => {
    expect(waitingLine(view('modules'))).toBe('Le système est arrêté : reprenez');
  });

  it('la CI en échec, la PR verte, une pause : à vous ; la CI en cours, fusionnée : non', () => {
    expect(waitingLine(view('pr', { pr: ko }))).toBe('La PR est ouverte, la CI est en échec');
    expect(waitingLine(view('pr', { pr: ok }))).toBe('La PR est verte : à vous de la fusionner');
    expect(waitingLine(view('modules', { pause: 'modules' }))).toBe('Essayez l\'appli, puis reprenez');
    expect(waitingLine(view('pr', { pr: pending }))).toBeNull();
    expect(waitingLine(view('pr', { pr: { ...pr, state: 'MERGED' } }))).toBeNull();
  });

  it('sans note, la PR du correctif en échec ou verte : à vous (ce n\'est plus « Demandez la note »)', () => {
    expect(waitingLine(view('note', { note: null, pr: ko }))).toBe('La PR est ouverte, la CI est en échec');
    expect(waitingLine(view('note', { note: null, pr: ok }))).toBe('La PR est verte : à vous de la fusionner');
  });

  it('le système travaille : null', () => {
    expect(waitingLine(view('modules', { vibe: true, runs: [run()] }))).toBeNull();
    expect(waitingLine(rview('note', { runs: [run()] }))).toBeNull();
  });

  it('un relevé en erreur : null', () => {
    expect(waitingLine(view('modules', { error: 'boom' }))).toBeNull();
  });

  it('un relevé en anglais : les phrases en anglais', () => {
    expect(waitingLine(view('modules', { lang: 'en' }))).toBe('The system is stopped: resume');
    expect(waitingLine(view('note', { lang: 'en', questions: [q(1)] }))).toBe('1 question: answer in the questionnaire');
    expect(waitingLine(view('note', { lang: 'en', note: null }))).toBeNull();
    expect(waitingLine(rview('note', { lang: 'en', pr: null }))).toBeNull();
  });
});

describe('phrases', () => {
  it('l\'attente que la ligne ne dit pas : une phrase par cas, dans les deux langues, l\'autorisation nomme l\'outil', () => {
    for (const lang of ['fr', 'en'] as const) {
      const w = phrases(lang).wait;
      expect(w.permission('Bash')).toContain('Bash');
      for (const text of [w.question, w.answer, w.failed, w.error]) expect(text.length).toBeGreaterThan(10);
    }
    expect(phrases('en').wait.answer).not.toBe(phrases('fr').wait.answer);
  });

  it('une langue inconnue : le français', () => {
    expect(phrases('xx' as 'fr').line.stopped).toBe(phrases('fr').line.stopped);
  });
});

describe('les verdicts comptés par clé de cas', () => {
  it('un titre en double : « a » et « a n° 2 » sont deux cas ; une marque d\'un cas disparu ne compte pas ; deux fichiers s\'ajoutent', () => {
    const file = (cases: string[], marks: Record<string, 'ok' | 'ko' | null>) => ({ ...tests(marks)[0], cases, marks });
    const at = (invariants: VibeView['invariants'], over: Partial<VibeView> = {}) => statusLine(rview('invariants', { invariants, ...over }))?.text;
    expect(at([file(['a', 'a'], { a: 'ok', 'a n° 2': null })])).toBe('1 test à juger');
    expect(at([file(['a', 'a'], { a: 'ok', 'a n° 2': 'ko' })])).toBe('0 test à juger');   // les deux jugés : l'étape reste courante, d'après le relevé
    expect(at([file(['a'], { a: null, gone: 'ok' })])).toBe('1 test à juger');
    expect(at([file(['a'], { a: null }), file(['b', 'c'], { b: 'ok', c: null })])).toBe('2 tests à juger');
  });
});
