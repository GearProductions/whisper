import { describe, expect, it } from 'vitest';
import { journal } from 'core/vibecoder';
import type { VibeStepId, VibeView } from 'technicals/bridge';

const IDS: VibeStepId[] = ['note', 'forme', 'invariants', 'modules', 'revue', 'pr'];
// Le relevé : les étapes jusqu'à `current` (exclue) sont faites, avec leurs faits ; le reste vide.
const view = (current: VibeStepId | null, over: Partial<VibeView> = {}, facts: Partial<Record<VibeStepId, string>> = {}): VibeView => ({
  agentId: 'a1', lang: 'fr', flow: 'create', agent: { model: '', effort: '', mode: '' }, repo: null, error: null,
  steps: IDS.map((id) => ({
    id, facts: facts[id] ?? '',
    status: current === null || IDS.indexOf(id) < IDS.indexOf(current) ? 'done' : id === current ? 'current' : 'todo',
  })),
  note: null, questions: [], modules: [], invariants: [], variants: [], commits: [], outputs: {}, checklist: [], actions: [], skills: [],
  pr: null, prs: null, draft: [], time: 0, ...over,
});
const out = (files: Record<string, string>, time = 1) => Object.fromEntries(Object.entries(files).map(([k, text]) => [k, { text, time }]));
const remarks = (n: number) => Array.from({ length: n }, (_, i) => `- src/a${i}.ts:L${i + 1} [agent] — dead: code mort — à retirer`).join('\n');
const applied = (n: number) => JSON.stringify({ applied: Array.from({ length: n }, (_, i) => `src/a${i}.ts:L${i + 1}`) });

describe('journal', () => {
  it('trois étapes faites : trois lignes, dans l\'ordre du fil, leurs faits', () => {
    const j = journal(view('modules', {}, { note: 'validée', forme: '6 modules', invariants: '13 cas, alignés' }));
    expect(j?.steps.map((s) => [s.id, s.result])).toEqual([['note', 'validée'], ['forme', '6 modules'], ['invariants', '13 cas, alignés']]);
    expect(j?.steps.every((s) => s.name)).toBe(true);
    expect(j?.decisions).toEqual([]);
  });

  it('une étape en cours ou à venir : pas dans le journal', () => {
    expect(journal(view('note'))?.steps).toEqual([]);
    expect(journal(view('forme'))?.steps.map((s) => s.id)).toEqual(['note']);
  });

  it('une étape faite sans fait : sa ligne, un résultat vide', () => {
    expect(journal(view('forme'))?.steps).toEqual([expect.objectContaining({ id: 'note', result: '' })]);
  });

  it('deux rubriques [agent] dans align.md : deux décisions, l\'alignement', () => {
    const md = '## [agent] Test A\nle cas manque (a.test.ts:3)\n\n## [agent] Test B\nborne\n';
    const d = journal(view('pr', { outputs: out({ 'align.md': md }) }))?.decisions;
    expect(d).toEqual([
      { source: 'align', text: 'Test A\nle cas manque (a.test.ts:3)' },
      { source: 'align', text: 'Test B\nborne' },
    ]);
  });

  it('une rubrique [toi] : jamais une décision', () => {
    const md = '## [toi] Contrat\nà trancher\n\n## [agent] Test\nécart\n';
    expect(journal(view('pr', { outputs: out({ 'align.md': md }) }))?.decisions).toEqual([{ source: 'align', text: 'Test\nécart' }]);
    expect(journal(view('pr', { outputs: out({ 'align.md': '## [toi] Contrat\nx\n' }) }))?.decisions).toEqual([]);
  });

  it('un titre dans un bloc de code n\'est pas une rubrique', () => {
    const md = '## [agent] Vrai\n```\n## [agent] Faux\n```\n';
    expect(journal(view('pr', { outputs: out({ 'align.md': md }) }))?.decisions.map((d) => d.text.split('\n')[0])).toEqual(['Vrai']);
  });

  it('dix remarques [agent], neuf appliquées : une décision, la revue, et le compte sur la ligne de la Revue', () => {
    const v = view('pr', { outputs: { 'ponytail.md': { text: remarks(10), time: 1 }, 'ponytail-applied.json': { text: applied(9), time: 2 } } }, { revue: 'vérifs ok' });
    const j = journal(v);
    expect(j?.decisions).toEqual([{ source: 'review', text: 'src/a9.ts:L10 — dead: code mort — à retirer' }]);
    const revue = j?.steps.find((s) => s.id === 'revue');
    expect(revue?.result).toContain('10 remarques, 9 appliquées, 1 écartée');
    expect(revue?.result).toContain('vérifs ok');
  });

  it('apply pas encore passé (fichier absent ou plus vieux) : aucune remarque écartée', () => {
    const md = { text: remarks(3), time: 5 };
    expect(journal(view('pr', { outputs: { 'ponytail.md': md } }))?.decisions).toEqual([]);
    const old = journal(view('pr', { outputs: { 'ponytail.md': md, 'ponytail-applied.json': { text: applied(1), time: 4 } } }));
    expect(old?.decisions).toEqual([]);
    expect(old?.steps.find((s) => s.id === 'revue')?.result).not.toContain('remarque');
  });

  it('apply passé sans rien appliquer ([]) : toutes écartées ; au même instant : passé', () => {
    const v = view('pr', { outputs: { 'ponytail.md': { text: remarks(2), time: 5 }, 'ponytail-applied.json': { text: '{"applied":[]}', time: 5 } } });
    expect(journal(v)?.decisions).toHaveLength(2);
    expect(journal(v)?.steps.find((s) => s.id === 'revue')?.result).toBe('2 remarques, 0 appliquée, 2 écartées');
  });

  it('ponytail-applied.json illisible : aucune remarque écartée', () => {
    const v = view('pr', { outputs: { 'ponytail.md': { text: remarks(2), time: 1 }, 'ponytail-applied.json': { text: '{pas du json', time: 2 } } });
    expect(journal(v)?.decisions).toEqual([]);
  });

  it('une remarque [toi] n\'est ni comptée ni une décision ; la ligne de score non plus', () => {
    const md = '- src/a.ts:L1 [toi] — note: contrat\n- src/b.ts:L2 [agent] — dead: x\nnet : -3 lignes possibles.\n';
    const v = view('pr', { outputs: { 'ponytail.md': { text: md, time: 1 }, 'ponytail-applied.json': { text: applied(0), time: 2 } } });
    expect(journal(v)?.decisions).toEqual([{ source: 'review', text: 'src/b.ts:L2 — dead: x' }]);
  });

  it('une remarque de ponytail.md : son adresse et son texte, sans l\'étiquette (adresse en code, plage permise)', () => {
    const md = '- `src/a.ts:L4-9` [agent] — shrink: une ligne\n';
    const v = view('pr', { outputs: { 'ponytail.md': { text: md, time: 1 }, 'ponytail-applied.json': { text: applied(0), time: 2 } } });
    expect(journal(v)?.decisions).toEqual([{ source: 'review', text: 'src/a.ts:L4-9 — shrink: une ligne' }]);
  });

  it('un point [agent] de ci.md : une décision, la CI', () => {
    const md = '[agent] ✗ 1/5 échec\n\n## [agent] lint\nrègle cassée\n';
    expect(journal(view('pr', { outputs: out({ 'ci.md': md }) }))?.decisions).toEqual([{ source: 'ci', text: 'lint\nrègle cassée' }]);
  });

  it('ci.md : ses seules rubriques [agent] ; sa première ligne, une rubrique [toi] ou la CI verte : rien', () => {
    expect(journal(view('pr', { outputs: out({ 'ci.md': '[agent] ✗ 1/5 échec\n' }) }))?.decisions).toEqual([]);
    expect(journal(view('pr', { outputs: out({ 'ci.md': '[toi] ✗ 1/5 échec\n\n## [toi] lint\nx\n' }) }))?.decisions).toEqual([]);
    expect(journal(view('pr', { outputs: out({ 'ci.md': '[agent] ✓ 5/5\n' }) }))?.decisions).toEqual([]);
  });

  it('preuve.md sans ligne [agent] : aucune décision de la preuve ; avec : une', () => {
    expect(journal(view('pr', { outputs: out({ 'preuve.md': '## [prouvé] règle A\nmutant\n\n## [toi] règle B\nrien\n' }) }))?.decisions).toEqual([]);
    expect(journal(view('pr', { outputs: out({ 'preuve.md': '## [agent] règle C\nécart\n' }) }))?.decisions).toEqual([{ source: 'proof', text: 'règle C\nécart' }]);
  });

  it('les décisions, dans l\'ordre des sources : alignement, preuve, revue, CI', () => {
    const v = view('pr', {
      outputs: {
        'ci.md': { text: '## [agent] c\n', time: 1 }, 'ponytail.md': { text: remarks(1), time: 1 }, 'ponytail-applied.json': { text: applied(0), time: 2 },
        'preuve.md': { text: '## [agent] p\n', time: 1 }, 'align.md': { text: '## [agent] a\n', time: 1 },
      },
    });
    expect(journal(v)?.decisions.map((d) => d.source)).toEqual(['align', 'proof', 'review', 'ci']);
  });

  it('aucun compte rendu : les étapes faites, aucune décision', () => {
    expect(journal(view('revue'))).toEqual({ steps: expect.any(Array), decisions: [] });
    expect(journal(view('revue'))?.steps).toHaveLength(4);
    expect(journal(view('pr', { outputs: out({ 'align.md': '', 'ci.md': '', 'preuve.md': '' }) }))?.decisions).toEqual([]);
  });

  it('en anglais : les mots de la langue', () => {
    const v = view('pr', { lang: 'en', outputs: { 'ponytail.md': { text: remarks(1), time: 1 }, 'ponytail-applied.json': { text: applied(1), time: 2 } } });
    expect(journal(v)?.steps.find((s) => s.id === 'revue')?.result).toBe('1 remark, 1 applied, 0 dropped');
  });

  it('relecteur, ou relevé en erreur : null', () => {
    expect(journal(view('pr', { flow: 'review' }))).toBeNull();
    expect(journal(view('pr', { error: 'git a échoué' }))).toBeNull();
  });
});
