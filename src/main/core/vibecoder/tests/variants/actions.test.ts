import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { VibeView } from 'shared/bridge';
import { buildMessage, DIRECT_ACTIONS, headField, ignoredText, listSkill, ownRun, EFFORT_LEVELS, DIRECT_ONLY, parseActions, readArgs, roleDefs, skillModel, SKILL_MODELS, targetModule, whoOf, type ActionDef, type MessageContext } from 'core/vibecoder';

const ROOT = path.resolve(__dirname, '../../../../../../resources/vibecoder');
const load = (lang: string) => parseActions(JSON.parse(fs.readFileSync(path.join(ROOT, `actions.${lang}.json`), 'utf8')));

const C1 = '9fceb02d0ae598e95dc970b74767f19372d61af8';
const BLOB = '3b18e512dba79e4c8300dd08aeb37f8e728b8dad';
// Un relevé de Créer : une note, deux modules (le premier déjà touché), un test pas encore lu, un commit.
const view: VibeView = {
  agentId: 'a1', lang: 'fr', flow: 'create', autonomy: 'guide',
  agent: { model: 'opus', effort: 'high', mode: 'default' },
  repo: { branch: 'feat/G2-1-x', base: 'origin/main', changed: 3 }, error: null, steps: [],
  note: { id: 'n', path: 'docs/tickets/feat/G2-1-x.md', text: '# x', before: null, filled: true, mustNot: [], mark: null, formeMark: null },
  questions: [],
  modules: [
    { path: 'src/core/a.ts', paths: ['src/core/a.ts'], contract: 'a()', file: null, touched: true, commits: [C1] },
    { path: 'src/core/b.ts', paths: ['src/core/b.ts'], contract: 'b() · ne connaît pas : a', file: null, touched: false, commits: [] },
  ],
  invariants: [
    { id: 't0', path: 'src/core/tests/invariants/a.test.ts', blob: BLOB, cases: ['x'], lines: [1], source: '', reading: null, marks: {} },
    { id: 't1', path: 'src/core/tests/invariants/b.test.ts', blob: 'b'.repeat(40), cases: ['y'], lines: [1], source: '', reading: [{ title: 'y', pseudo: 'p', edges: [], guarantees: 'g', warning: null }], marks: {} },
  ],
  variants: [], commits: [{ hash: C1, subject: 'Note, forme, invariants', fixup: false, files: [] }],
  outputs: {}, checklist: [], screen: [], actions: [], skills: [], pr: null, prs: null,
  draft: [{ id: 1, target: 'note', text: 'Trop vague' }, { id: 2, target: 'commit 9fceb02', text: 'Hors périmètre' }], time: 0,
};
const ctx: MessageContext = { view, out: '/u/vibecoder-out/a1', lang: 'fr', prefix: '' };
const review: MessageContext = { ...ctx, view: { ...view, flow: 'review', pr: { number: 12, title: 't', url: '', author: '', base: 'main', head: 'x', body: '', state: 'OPEN' } } };
const action = (text: string, needs: ActionDef['needs'] = 'none'): ActionDef => (
  { id: 'essai', flow: 'both', step: null, kind: 'send', needs, label: 'Essai', hint: '', text });
type Args = Parameters<typeof buildMessage>[1];
const build = (text: string, args: Args = {}, c = ctx, needs: ActionDef['needs'] = 'none') => buildMessage(action(text, needs), args, c);

describe('buildMessage : chaque variable', () => {
  const { prefix: _, ...noPrefix } = ctx;
  const multi = { ...view, modules: [{ path: 'src/core/c.ts', paths: ['src/core/c.ts'], contract: 'c()\nne connaît pas : a\n- un cas', file: null, touched: false, commits: [] }] };
  const verifier = '/vibecoder:verifier {{lang}} {{out}} {{prefix}}';
  it.each<[string, string, Args, MessageContext, unknown]>([
    ['{{text}} : le champ, sans ses blancs autour', '{{text}}', { text: '  une demande \n' }, ctx, { text: 'une demande' }],
    ['{{out}} et {{lang}} : le dossier de sorties et la langue', '{{out}} {{lang}}', {}, ctx, { text: '/u/vibecoder-out/a1 fr' }],
    ['{{branch}} et {{base}} : du relevé', '{{branch}}...{{base}}', {}, ctx, { text: 'feat/G2-1-x...origin/main' }],
    ['{{note}} : le chemin de la note', '{{note}}', {}, ctx, { text: 'docs/tickets/feat/G2-1-x.md' }],
    ['{{ref}} en Créer : WORKTREE', '{{ref}}', {}, ctx, { text: 'WORKTREE' }],
    ['{{ref}} en Relire : HEAD, la PR chargée dans le dossier', '{{ref}}', {}, review, { text: 'HEAD' }],
    ['{{files}} : les tests d\'invariants pas encore lus, chemin@blob', '{{files}}', {}, ctx, { text: `src/core/tests/invariants/a.test.ts@${BLOB}` }],
    ['{{module}} sans rang : le premier module non touché, avec son contrat', '{{module}}', {}, ctx, { text: 'src/core/b.ts — b() · ne connaît pas : a' }],
    ['{{module}} : un contrat sur plusieurs lignes part sur une seule (aucun caractère de contrôle dans le message)', '{{module}}', {},
      { ...ctx, view: multi }, { text: 'src/core/c.ts — c() ne connaît pas : a - un cas' }],
    ['{{module}} avec un rang : ce module du relevé', '{{module}}', { module: 0 }, ctx, { text: 'src/core/a.ts — a()' }],
    ['{{commit}} sans commit : WORKTREE', '{{commit}}', {}, ctx, { text: 'WORKTREE' }],
    ['{{commit}} : un commit du relevé', '{{commit}}', { commit: C1 }, ctx, { text: C1 }],
    ['{{pr}} : le numéro donné', '{{pr}}', { pr: 7 }, ctx, { text: '7' }],
    ['{{pr}} sans numéro : la PR du relevé', '{{pr}}', {}, review, { text: '12' }],
    ['{{answers}} : une réponse par ligne, numérotée ; une vide dit qu\'il n\'y en a pas', '{{answers}}', { answers: ['Une', ' '] }, ctx,
      { text: '1. Une\n2. (pas de réponse)' }],
    ['{{answers}} en anglais', '{{answers}}', { answers: [''] }, { ...ctx, lang: 'en' }, { text: '1. (no answer)' }],
    ['{{verdict}} : approve, comment ou request-changes', '{{verdict}}', { verdict: 'request-changes' }, ctx, { text: 'request-changes' }],
    ['{{draft}} : une ligne « - [cible] texte » par remarque', '{{draft}}', {}, ctx, { text: '- [note] Trop vague\n- [commit 9fceb02] Hors périmètre' }],
    ['{{prefix}} : le préfixe donné, en fin de message', verifier, {}, { ...ctx, prefix: 'distrobox enter dev --' },
      { text: `/vibecoder:verifier fr ${ctx.out} distrobox enter dev --` }],
    ['{{prefix}} : vide permis', verifier, {}, ctx, { text: `/vibecoder:verifier fr ${ctx.out} ` }],
    ['{{prefix}} sans préfixe dans le contexte : vide', '[{{prefix}}]', {}, noPrefix, { text: '[]' }],
    ['{{prefix}} avec un caractère de contrôle : variable', '{{prefix}}', {}, { ...ctx, prefix: 'distrobox\nrm -rf ~' }, { error: 'variable' }],
    ['{{ lang }} avec des blancs : la même variable', '{{ lang }}', {}, ctx, { text: 'fr' }],
  ])('%s', (_, template, args, c, expected) => {
    expect(build(template, args, c)).toEqual(expected);
  });

  it('targetModule sans rang : passe les commencés, prend le premier qui n\'a que son squelette', () => {
    const mod = (path: string, touched: boolean, started?: boolean) => ({ path, paths: [path], contract: '', file: null, touched, started, commits: [] });
    // b : touché (le squelette est dans un commit) mais pas commencé ; a : commencé
    expect(targetModule({}, [mod('a', true, true), mod('b', true, false), mod('c', false, false)])?.path).toBe('b');
    expect(targetModule({}, [mod('a', true, true)])).toBeUndefined();
  });
});

describe('buildMessage : ce qui manque refuse l\'action', () => {
  const ABC = 'b'.repeat(40);
  const ONE_READ = { text: `src/core/tests/invariants/b.test.ts@${ABC}` };
  const READ = (inv: object) => ({ ...ctx, view: { ...view, invariants: [{ ...view.invariants[1], ...inv }] } });
  const noPr = { ...review, view: { ...review.view, pr: null } };
  const withView = (over: object) => ({ ...ctx, view: { ...view, ...over } });
  const reading = (title: string) => [{ title, pseudo: 'p', edges: [], guarantees: 'g', warning: null }];
  it.each<[string, string, Args, MessageContext, unknown, ActionDef['needs']?]>([
    ['needs text et champ vide : text', '{{text}}', { text: '   ' }, ctx, { error: 'text' }, 'text'],
    ['un champ de plus de 20 000 caractères : text', '{{text}}', { text: 'x'.repeat(20001) }, ctx, { error: 'text' }],
    ['{{branch}} sans dépôt : repo', '{{branch}}', {}, withView({ repo: null }), { error: 'repo' }],
    ['{{note}} sans note : note', '{{note}}', {}, withView({ note: null }), { error: 'note' }],
    ['{{files}} : un test lu dont la lecture est périmée est relu (le moteur le lance sans fichier)', '{{files}}', {},
      READ({ stale: true, staleCases: ['y'] }), ONE_READ],
    ['{{files}} : un test lu dont un cas est sauté par la lecture est relu (la lecture à la bonne empreinte, un cas sans ligne)', '{{files}}', {},
      READ({ cases: ['cas a', 'cas b'], reading: reading('cas a') }), ONE_READ],
    ['{{files}} : un cas périmé (staleCases) est relu, même si stale manque', '{{files}}', {},
      READ({ cases: ['cas a'], staleCases: ['cas a'], reading: reading('cas a') }), ONE_READ],
    ['{{files}} quand tout est lu : files', '{{files}}', {}, withView({ invariants: view.invariants.slice(1) }), { error: 'files' }],
    ['{{module}} quand tous sont touchés : module', '{{module}}', {}, withView({ modules: view.modules.slice(0, 1) }), { error: 'module' }],
    ['{{ref}} en Relire sans PR : pr', '{{ref}}', {}, noPr, { error: 'pr' }],
    ['{{pr}} ni donné ni dans le relevé : pr', '{{pr}}', {}, ctx, { error: 'pr' }],
    ['{{answers}} absent : answers', '{{answers}}', {}, ctx, { error: 'answers' }],
    ['{{answers}} : plus de 50 réponses : answers', '{{answers}}', { answers: Array(51).fill('a') }, ctx, { error: 'answers' }],
    ['{{answers}} : une réponse de plus de 2 000 caractères : answers', '{{answers}}', { answers: ['x'.repeat(2001)] }, ctx, { error: 'answers' }],
    ['{{verdict}} inconnu : verdict', '{{verdict}}', { verdict: 'merge' as never }, ctx, { error: 'verdict' }],
    ['{{draft}} vide : draft', '{{draft}}', {}, withView({ draft: [] }), { error: 'draft' }],
    ['{{quote}} dans un message envoyé : variable', 'À propos de « {{quote}} »', {}, ctx, { error: 'variable' }],
  ])('%s', (_, template, args, c, expected, needs) => {
    expect(build(template, args, c, needs)).toEqual(expected);
  });
});

// Une entrée d'actions.<langue>.json valide, à retoucher.
const entry = (over: Record<string, unknown> = {}) => (
  { id: 'note', flow: 'create', step: 'note', kind: 'send', needs: 'text', label: 'Rédiger la note', hint: 'h', text: '/vibecoder:note {{text}}', reads: false, ...over });

describe('parseActions : seulement les entrées valides', () => {
  it('une entrée valide est gardée telle quelle', () => {
    expect(parseActions([entry()])).toEqual([entry()]);
  });

  it.each([
    ['pas un tableau', { actions: [entry()] }],
    ['une étape inconnue', [entry({ step: 'deploy' })]],
    ['un flow inconnu', [entry({ flow: 'all' })]],
    ['un kind inconnu', [entry({ kind: 'run' })]],
    ['un needs inconnu', [entry({ needs: 'pr' })]],
    ['sans libellé', [entry({ label: '' })]],
    ['sans gabarit', [entry({ text: 42 })]],
    ['pas un objet', ['note', null]],
    ['un « prefill » avec une autre variable que {{quote}}', [entry({ kind: 'prefill', text: 'Voir {{quote}} sur {{branch}}' })]],
  ])('%s : écarté', (_, input) => {
    expect(parseActions(input)).toEqual([]);
  });

  it('un id déjà vu : la seconde est écartée', () => {
    expect(parseActions([entry(), entry({ label: 'Autre' })]).map((a) => a.label)).toEqual(['Rédiger la note']);
  });

  it('un « prefill » avec {{quote}} : gardé', () => {
    expect(parseActions([entry({ kind: 'prefill', needs: 'none', text: 'À propos de « {{quote}} » : ' })])).toHaveLength(1);
  });

  it('hint, needs et step absents : leurs valeurs par défaut', () => {
    const { hint: _h, needs: _n, step: _s, ...rest } = entry();
    expect(parseActions([rest])[0]).toEqual({ ...rest, hint: '', needs: 'none', step: null });
  });

  it('un champ en trop n\'est pas repris', () => {
    expect(parseActions([entry({ model: 'fable' })])[0]).not.toHaveProperty('model');
  });

  it('"reads": true : elle lit seulement ; absent ou autre chose que true : elle modifie la branche', () => {
    const { reads: _r, ...bare } = entry();
    expect([entry({ reads: true }), bare, entry({ id: 'x', reads: 'yes' })].flatMap((e) => parseActions([e])).map((a) => a.reads))
      .toEqual([true, false, false]);
  });

  it('les entrées valides gardent leur ordre', () => {
    expect(parseActions([entry({ id: 'b' }), entry({ id: 'x', step: '?' }), entry({ id: 'a' })]).map((a) => a.id)).toEqual(['b', 'a']);
  });
});

describe('parseActions sur les actions livrées', () => {
  const shipped = (lang: string) => JSON.parse(fs.readFileSync(path.join(ROOT, `actions.${lang}.json`), 'utf8'));

  it('actions.fr.json : toutes valides', () => {
    expect(parseActions(shipped('fr'))).toHaveLength(shipped('fr').length);
  });

  it('actions.en.json : toutes valides', () => {
    expect(parseActions(shipped('en'))).toHaveLength(shipped('en').length);
  });

  it('les lectures lisent, les autres modifient la branche', () => {
    const reads = (lang: string) => Object.fromEntries(parseActions(shipped(lang)).map((a) => [a.id, a.reads]));
    for (const lang of ['fr', 'en']) {
      expect([reads(lang).ponytail, reads(lang)['read-invariants'], reads(lang).forme, reads(lang).invariants])
        .toEqual([true, true, false, false]);
    }
  });

  it('Appliquer la revue : une remarque citée (Appliquer) ou aucune (Tout appliquer)', () => {
    const apply = parseActions(shipped('fr')).find((a) => a.id === 'apply')!;
    const one = buildMessage(apply, { text: 'src/a.ts:L3 — dead: x() — personne ne l\'appelle' }, ctx);
    expect('text' in one && one.text).toBe('/vibecoder:appliquer-revue fr /u/vibecoder-out/a1 src/a.ts:L3 — dead: x() — personne ne l\'appelle');
    const all = buildMessage(apply, {}, ctx);
    expect('text' in all && all.text.trimEnd()).toBe('/vibecoder:appliquer-revue fr /u/vibecoder-out/a1');
  });
});

const skill = (head: string) => `---\nname: x\ndescription: "y"\n${head}\n---\n\n# x\n`;

describe('whoOf : qui travaille, d\'après l\'en-tête du skill', () => {
  it.each([
    ['haiku, effort faible : le modèle seul', skill('context: fork\nmodel: haiku\neffort: low'), 'fr', 'haiku'],
    ['sonnet, effort moyen', skill('model: sonnet\neffort: medium'), 'fr', 'sonnet · moyen'],
    ['opus, effort élevé', skill('model: opus\neffort: high'), 'fr', 'opus · élevé'],
    ['opus, effort élevé, en anglais', skill('model: opus\neffort: high'), 'en', 'opus · high'],
    ['effort max', skill('model: opus\neffort: max'), 'fr', 'opus · max'],
    ['un modèle entre guillemets', skill('model: "sonnet"'), 'fr', 'sonnet'],
    ['sans modèle : l\'agent', skill('disable-model-invocation: true'), 'fr', 'agent'],
    ['sans skill : l\'agent', null, 'en', 'agent'],
    ['un model: hors de l\'en-tête ne compte pas', '# x\n\nmodel: opus\n', 'fr', 'agent'],
  ])('%s', (_, md, lang, expected) => {
    expect(whoOf(md, lang as 'fr' | 'en')).toBe(expected);
  });
});

describe('whoOf avec un choix des réglages', () => {
  const opus = skill('model: opus\neffort: high');

  it('le modèle et l\'effort choisis remplacent ceux du skill', () => {
    expect(whoOf(opus, 'fr', { model: 'haiku', effort: 'max' })).toBe('haiku · max');
  });

  it('un seul des deux choisi : l\'autre reste celui du skill', () => {
    expect(whoOf(opus, 'fr', { model: 'sonnet' })).toBe('sonnet · élevé');
    expect(whoOf(opus, 'en', { effort: 'medium' })).toBe('opus · medium');
  });

  it('un choix hors de SKILL_MODELS (Fable, I-36) ou d\'EFFORT_LEVELS est sans effet', () => {
    expect(whoOf(opus, 'fr', { model: 'fable', effort: 'ultra' })).toBe('opus · élevé');
  });

  it('sans choix : comme avant', () => {
    expect(whoOf(opus, 'fr', {})).toBe('opus · élevé');
    expect(whoOf(opus, 'fr', undefined)).toBe('opus · élevé');
  });
});

describe('skillModel : un skill qui fixe son modèle, qu\'on peut changer', () => {
  it('sous-contexte sur opus : opus', () => {
    expect(skillModel(skill('context: fork\nmodel: opus\neffort: high'))).toBe('opus');
  });

  it('dans la conversation (sans context: fork) : son modèle aussi', () => {
    expect(skillModel(skill('model: sonnet'))).toBe('sonnet');
  });

  it('sans modèle, ou sur un autre (fable, inherit) : null', () => {
    expect([skill('context: fork'), skill('model: fable'), skill('context: fork\nmodel: inherit')].map(skillModel))
      .toEqual([null, null, null]);
  });

  it('note, forme (livrés) et le texte de answers (sans skill) : null, « agent » (F-109)', () => {
    const ROOT = path.resolve(__dirname, '../../../../../../resources/vibecoder/plugin/skills');
    const shipped = ['note', 'forme'].map((n) => fs.readFileSync(path.join(ROOT, n, 'SKILL.md'), 'utf8'));
    for (const md of [...shipped, null]) {
      expect(skillModel(md)).toBeNull();
      expect(whoOf(md, 'fr')).toBe('agent');
    }
  });
});

describe('buildMessage : un autre modèle que le conseillé', () => {
  const shown = (models: string[], model: string | null) => ({
    id: 'essai', step: null, label: 'Essai', hint: '', who: 'opus', models, model, kind: 'send' as const, needs: 'none' as const,
    usesText: false, primary: false, disabled: null, hidden: false, running: false,
  });
  const withAction = (models = SKILL_MODELS, model: string | null = 'opus') => ({ ...ctx, view: { ...view, actions: [shown(models, model)] } });
  const RELIRE = '/vibecoder:relire {{lang}} {{out}} {{commit}}';

  const OUT = '/u/vibecoder-out/a1';
  it.each([
    ['un autre modèle proposé : la variante du skill', RELIRE, { model: 'haiku' }, withAction(), { text: `/vibecoder:relire--haiku fr ${OUT} WORKTREE` }],
    ['le modèle conseillé : le skill tel quel', RELIRE, { model: 'opus' }, withAction(), { text: `/vibecoder:relire fr ${OUT} WORKTREE` }],
    ['un modèle hors de ceux proposés (fable) : ignoré, le skill tel quel', RELIRE, { model: 'fable' }, withAction(),
      { text: `/vibecoder:relire fr ${OUT} WORKTREE`, ignored: ['model'] }],
    ['une action sans choix de modèle (dans la conversation) : ignoré', RELIRE, { model: 'haiku' }, withAction([], null),
      { text: `/vibecoder:relire fr ${OUT} WORKTREE`, ignored: ['model'] }],
    ['un modèle qui n\'est pas un texte : ignoré', RELIRE, { model: ['haiku'] as never }, withAction(),
      { text: `/vibecoder:relire fr ${OUT} WORKTREE`, ignored: ['model'] }],
    ['un autre modèle proposé, gabarit sans skill : ignoré', '{{lang}}', { model: 'haiku' }, withAction(), { text: 'fr', ignored: ['model'] }],
  ])('%s', (_, template, args, c, expected) => {
    expect(build(template, args, c)).toEqual(expected);
  });
});

describe('buildMessage : l\'effort', () => {
  const shown = (efforts: string[], model: string | null) => ({
    id: 'essai', step: null, label: 'Essai', hint: '', who: 'opus', models: model ? SKILL_MODELS : [], efforts, model, kind: 'send' as const,
    needs: 'none' as const, usesText: false, primary: false, disabled: null, hidden: false, running: false,
  });
  const withAction = (efforts = EFFORT_LEVELS, model: string | null = 'opus') => ({ ...ctx, view: { ...view, actions: [shown(efforts, model)] } });
  const RELIRE = '/vibecoder:relire {{lang}}';

  it('EFFORT_LEVELS : la liste du menu de l\'agent, sans « par défaut »', () => {
    expect(EFFORT_LEVELS).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
  });

  it.each<[string, { model?: string; effort: string }, { text: string; ignored?: string[] }]>([
    ['un effort proposé : <skill>--<modèle conseillé>--<effort>', { effort: 'max' }, { text: '/vibecoder:relire--opus--max fr' }],
    ['un effort et un autre modèle : <skill>--<modèle choisi>--<effort>', { model: 'haiku', effort: 'xhigh' }, { text: '/vibecoder:relire--haiku--xhigh fr' }],
    ['un effort et un modèle hors des choix : le modèle ignoré, l\'effort sur le conseillé', { model: 'fable', effort: 'low' }, { text: '/vibecoder:relire--opus--low fr', ignored: ['model'] }],
  ])('%s', (_, args, expected) => {
    expect(build(RELIRE, args, withAction())).toEqual(expected);
  });

  it('pas d\'effort : le nom d\'aujourd\'hui', () => {
    expect(build(RELIRE, {}, withAction())).toEqual({ text: '/vibecoder:relire fr' });
    expect(build(RELIRE, { model: 'sonnet' }, withAction())).toEqual({ text: '/vibecoder:relire--sonnet fr' });
  });

  it('un effort hors de la liste, ou qui n\'est pas un texte : ignoré, le skill tel quel', () => {
    expect(build(RELIRE, { effort: 'ultra' }, withAction())).toEqual({ text: '/vibecoder:relire fr', ignored: ['effort'] });
    expect(build(RELIRE, { effort: ['low'] as never }, withAction())).toEqual({ text: '/vibecoder:relire fr', ignored: ['effort'] });
  });

  it('une action sans choix d\'effort, ou un gabarit sans skill : ignoré', () => {
    expect(build(RELIRE, { effort: 'low' }, withAction([], null))).toEqual({ text: '/vibecoder:relire fr', ignored: ['effort'] });
    expect(build('{{lang}}', { effort: 'low' }, withAction())).toEqual({ text: 'fr', ignored: ['effort'] });
  });

  it('modèle et effort ignorés ensemble : dans cet ordre', () => {
    expect(build('{{lang}}', { model: 'haiku', effort: 'low' }, withAction())).toEqual({ text: 'fr', ignored: ['model', 'effort'] });
  });
});

describe('buildMessage : un argument qu\'aucune variable ne lit est ignoré, l\'action part', () => {
  it('modules restants demandés avec model et module : les deux ignorés (F-115)', () => {
    expect(build('/vibecoder:modules {{lang}} {{out}}', { module: 0, model: 'opus' }))
      .toEqual({ text: '/vibecoder:modules fr /u/vibecoder-out/a1', ignored: ['module', 'model'] });
  });

  it('commit, file, check, pr, answers, verdict sans leur variable : ignorés, même d\'un autre type', () => {
    const args = { commit: 'x', file: 't9', check: -1, pr: 0, answers: [], verdict: 'merge' as never };
    expect(build('{{lang}}', args)).toEqual({ text: 'fr', ignored: ['commit', 'file', 'check', 'pr', 'answers', 'verdict'] });
  });

  it('pieces : ignorées sans {{text}} ni {{answers}}, lues avec l\'un des deux (F-115)', () => {
    const pieces = { selection: 'x', files: [], images: [] };
    expect(build('{{lang}}', { pieces })).toEqual({ text: 'fr', ignored: ['pieces'] });
    expect(build('{{text}}', { text: 'a', pieces })).toEqual({ text: 'a' });
    expect(build('{{answers}}', { answers: ['a'], pieces })).toEqual({ text: '1. a' });
  });

  it('text, direct, un argument absent : jamais signalés', () => {
    expect(build('{{lang}}', { text: 'champ', direct: true, module: undefined })).toEqual({ text: 'fr' });
  });

  it('une variable qui le lit refuse encore une valeur fausse', () => {
    expect(build('{{commit}}', { commit: 'x', pr: 3 })).toEqual({ error: 'commit' });
  });
});

describe('buildMessage : {{check}}', () => {
  const checks = (items: unknown) => ({ ...ctx, view: { ...view, outputs: { 'checks.json': { text: JSON.stringify({ items }), time: 1 } } } });
  const two = checks([{ name: 'invariants', ok: false }, { name: 'tests', ok: true }]);

  it.each<[string, () => unknown, unknown]>([
    ['absent : toutes', () => build('{{check}}', {}, two), { text: '*' }],
    ['le rang d\'un élément de checks.json', () => build('{{check}}', { check: 1 }, two), { text: '1' }],
    ['hors de la liste, négatif, pas entier, pas un nombre : check', () => [2, -1, 0.5, '0' as never].map((check) => build('{{check}}', { check }, two)), Array(4).fill({ error: 'check' })],
  ])('%s', (_, actual, expected) => {
    expect(actual()).toEqual(expected);
  });

  it('sans checks.json, ou illisible : check', () => {
    const bad = { ...ctx, view: { ...view, outputs: { 'checks.json': { text: '{', time: 1 } } } };
    expect([build('{{check}}', { check: 0 }), build('{{check}}', { check: 0 }, bad), build('{{check}}', { check: 0 }, checks('x'))])
      .toEqual(Array(3).fill({ error: 'check' }));
  });
});

describe('les actions directes', () => {
  it.each([
    ['stash, unload-pr, new-here, new-worktree', ['stash', 'unload-pr', 'new-here', 'new-worktree']],
    ['switch-branch, pull, rebase, push, fetch, request-review', ['switch-branch', 'pull', 'rebase', 'push', 'fetch', 'request-review']],
    ['copy-artifact', ['copy-artifact']],
    ['add-artifact', ['add-artifact']],
    ['pr (ouvrir la PR, sans modèle)', ['pr']],
    ['les sept actions de gestion des artefacts', ['rename-artifact', 'new-artifact-file', 'new-artifact-folder', 'trash-artifacts', 'move-artifacts',
      'copy-artifacts', 'duplicate-artifacts']],
  ])('%s : directes, et seulement par l\'appli', (_, ids) => {
    for (const id of ids) {
      expect(DIRECT_ACTIONS).toContain(id);
      expect(DIRECT_ONLY).toContain(id);
    }
  });

  it('ci reste une course : ni directe, ni seulement directe', () => {
    expect(DIRECT_ACTIONS).not.toContain('ci');
    expect(DIRECT_ONLY).not.toContain('ci');
  });

  it('chaque action seulement directe est une action directe', () => {
    expect(DIRECT_ONLY.every((id) => DIRECT_ACTIONS.includes(id))).toBe(true);
  });
});

describe('ignoredText : le texte du champ qu’un gabarit laisse tomber', () => {
  it('un text non vide et un gabarit sans {{text}} : vrai', () => {
    expect(ignoredText({ text: '/vibecoder:modules {{lang}} {{out}}' }, { text: 'une consigne' })).toBe(true);
  });

  it('un gabarit avec {{text}}, même espacé : faux', () => {
    expect(ignoredText({ text: '/vibecoder:note {{text}}' }, { text: 'x' })).toBe(false);
    expect(ignoredText({ text: '/vibecoder:note {{ text }}' }, { text: 'x' })).toBe(false);
  });

  it('pas de texte, un texte vide ou blanc, un texte qui n’en est pas un : faux', () => {
    const def = { text: '{{lang}}' };
    expect(ignoredText(def, {})).toBe(false);
    expect(ignoredText(def, { text: '' })).toBe(false);
    expect(ignoredText(def, { text: '  \n' })).toBe(false);
    expect(ignoredText(def, { text: 42 as never })).toBe(false);
  });
});

describe('les actions de resources/vibecoder (fr et en)', () => {
  const OUT = '/u/vibecoder-out/a1';
  const NOTE = 'note=docs/tickets/feat/G2-1-x.md';
  const BASE = 'base=origin/main';
  const noNote = { ...ctx, view: { ...view, note: null } };
  // Chaque action, ses arguments nommés ; une action absente d'ici n'en porte aucun.
  const NAMED: Record<string, string[]> = {
    'design-check': ['note'], forme: ['note'], invariants: ['note'], vibe: ['note'],
    modules: ['note', 'base'], prove: ['note', 'base'],
    module: ['base'], 'commit-modules': ['base'], align: ['base'], 'commit-prepare': ['base'], 'review-diff': ['base'],
    ponytail: ['base'], fixups: ['base'], screen: ['base'], 'express-fix': ['base'],
  };
  for (const lang of ['fr', 'en']) {
    const all = load(lang);
    const byId = (id: string) => all.find((a) => a.id === id);

    it(`${lang} : S'assigner la PR et Me retirer de la PR sont directes, seulement par l'appli, sans étape`, () => {
      for (const id of ['assign-pr', 'unassign-pr']) {
        expect(byId(id)).toMatchObject({ flow: 'both', step: null });
        expect(DIRECT_ACTIONS).toContain(id);
        expect(DIRECT_ONLY).toContain(id);
      }
    });

    it(`${lang} : Relire le code, le plan de test et Publier la revue changent d'étape`, () => {
      expect(byId('review-commits')?.step).toBe('pr');
      expect(byId('screen')?.step).toBe('revue');
      expect(byId('publish')?.step).toBe('pr');
    });

    it(`${lang} : design-check, créateur, étape Note, en lecture ; son message : le gabarit et la note, sans le champ`, () => {
      expect(byId('design-check')).toMatchObject({ flow: 'create', step: 'note', kind: 'send', needs: 'none', reads: true });
      expect(buildMessage(byId('design-check')!, { text: 'le texte du champ' }, ctx)).toEqual({ text: '/vibecoder:conception fr /u/vibecoder-out/a1 note=docs/tickets/feat/G2-1-x.md' });
    });

    it(`${lang} : align modifie la branche (chez le créateur, elle corrige les tests) ; en relecteur, son message porte la base et HEAD`, () => {
      expect(byId('align')?.reads).toBe(false);
      expect(buildMessage(byId('align')!, {}, review)).toEqual({ text: '/vibecoder:aligner fr /u/vibecoder-out/a1 base=origin/main HEAD' });
    });

    // Note 0.16.0-flow-allege : la note et la base données aux skills, des arguments nommés juste après {{out}}.
    const send = (id: string, args = {}, c = ctx) => buildMessage(byId(id)!, args, c);

    it(`${lang} : chaque action porte exactement ses arguments nommés, tout de suite après {{out}}`, () => {
      for (const a of all) {
        const named = [...a.text.matchAll(/ (note|base)=\{\{\1\}\}/g)].map((m) => m[1]);
        expect({ id: a.id, named }).toEqual({ id: a.id, named: NAMED[a.id] ?? [] });
        if (named.length) expect(a.text).toContain(`{{out}} ${named.map((n) => `${n}={{${n}}}`).join(' ')}`);
      }
    });

    it(`${lang} : Poser la forme avec une note au relevé : « note= » avant le champ ; sans note : refusée`, () => {
      expect(send('forme', { text: 'x' })).toEqual({ text: `/vibecoder:forme fr ${OUT} ${NOTE} x` });
      expect(send('forme', { text: 'x' }, noNote)).toEqual({ error: 'note' });
    });

    it(`${lang} : Générer les modules : « note= » et « base= » avant le préfixe`, () => {
      expect(send('modules', {}, { ...ctx, prefix: 'distrobox enter dev --' }))
        .toEqual({ text: `/vibecoder:modules fr ${OUT} ${NOTE} ${BASE} distrobox enter dev --` });
    });

    it(`${lang} : Prouver les invariants : en lecture, étape Modules, créateur, entre Générer les modules et Commiter les modules`, () => {
      expect(byId('prove')).toMatchObject({ flow: 'create', step: 'modules', kind: 'send', needs: 'none', reads: true });
      const ids = all.map((a) => a.id);
      expect(ids.indexOf('prove')).toBe(ids.indexOf('modules') + 1);
      expect(ids.indexOf('commit-modules')).toBe(ids.indexOf('prove') + 1);
    });

    it(`${lang} : Prouver les invariants : « note= », « base= » et le préfixe ; sans note au relevé : refusée`, () => {
      expect(send('prove', {}, { ...ctx, prefix: 'distrobox enter dev --' }))
        .toEqual({ text: `/vibecoder:prouver fr ${OUT} ${NOTE} ${BASE} distrobox enter dev --` });
      expect(send('prove', {}, noNote)).toEqual({ error: 'note' });
    });

    it(`${lang} : l'action vibe : ni son libellé ni son aide ne disent « Vibe » (son id, son skill inchangés)`, () => {
      const vibe = byId('vibe')!;
      expect(vibe.label).toBe(lang === 'fr' ? 'Reprendre' : 'Resume');
      expect(vibe.hint).not.toBe('');
      expect(`${vibe.label} ${vibe.hint}`).not.toMatch(/\bvibe\b/i);
      expect(send('vibe')).toEqual({ text: `/vibecoder:vibe fr ${OUT} ${NOTE}` });
    });

    // Trouvé en route : Vérifier la conception est un geste à part, Valider la note un autre.
    it(`${lang} : Vérifier la conception : un geste à part, son aide ne dit pas qu'elle valide la note`, () => {
      const hint = byId('design-check')!.hint;
      expect(hint).not.toMatch(/part de valider|starts from validate|la note est validée|the note is validated/i);
      expect(hint).toMatch(lang === 'fr' ? /Valider la note/ : /Validate the note/);
      expect(hint).toMatch(lang === 'fr' ? /ne valide jamais la note/ : /never validates the note/);
    });

    it(`${lang} : Générer ce module : « base= », le module et le préfixe à leur place`, () => {
      expect(send('module', {}, { ...ctx, prefix: 'p' }))
        .toEqual({ text: `/vibecoder:module fr ${OUT} ${BASE} src/core/b.ts — b() · ne connaît pas : a\np` });
    });

    it(`${lang} : Commiter les modules et Générer ce module sans note au relevé : le message part, sans « note= »`, () => {
      expect(send('commit-modules', {}, noNote)).toEqual({ text: `/vibecoder:commiter-modules fr ${OUT} ${BASE} ` });
      const module = send('module', {}, noNote);
      expect(module).toEqual({ text: `/vibecoder:module fr ${OUT} ${BASE} src/core/b.ts — b() · ne connaît pas : a\n` });
    });

    it(`${lang} : Rédiger la note, Préparer le commit, Relire la note sans note au relevé : le message part, sans « note= »`, () => {
      const messages = [send('note', { text: 'x' }, noNote), send('commit-prepare', {}, noNote), send('review-note', { pr: 12 }, { ...noNote, view: { ...noNote.view, flow: 'review' } })];
      for (const m of messages) expect(m).toEqual({ text: expect.not.stringContaining('note=') });
      expect(messages[1]).toEqual({ text: `/vibecoder:commit-preparer fr ${OUT} ${BASE}` });
    });

    it(`${lang} : Appliquer la revue : son message d'aujourd'hui, inchangé`, () => {
      expect(send('apply', { text: 'une remarque' })).toEqual({ text: `/vibecoder:appliquer-revue fr ${OUT} une remarque` });
    });
  }
});

describe('les actions de resources/vibecoder : le français et l\'anglais portent les mêmes variables', () => {
  const vars = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]);

  it('chaque action : les mêmes variables, dans le même ordre, dans les deux langues (prove comprise)', () => {
    const [fr, en] = [load('fr'), load('en')];
    expect(en.map((a) => a.id)).toEqual(fr.map((a) => a.id));
    expect(fr.some((a) => a.id === 'prove')).toBe(true);
    for (const a of fr) expect({ id: a.id, vars: vars(en.find((b) => b.id === a.id)!.text) }).toEqual({ id: a.id, vars: vars(a.text) });
  });
});

describe('readArgs : les arguments que lit un gabarit', () => {
  it('ceux de READ_BY dont la variable est dans le gabarit, et text si {{text}}', () => {
    expect(readArgs({ text: '/x {{module}} {{ commit }} {{files}} {{text}}' })).toEqual(['module', 'commit', 'file', 'text']);
    expect(readArgs({ text: '{{pr}} {{answers}} {{verdict}} {{check}}' })).toEqual(['check', 'pr', 'answers', 'verdict']);
  });

  it('rien d’autre : model, effort, pieces, direct ne sont lus par aucune variable', () => {
    expect(readArgs({ text: '/x {{lang}} {{out}} {{ref}}' })).toEqual([]);
  });

  it('{{text}} seul : text', () => {
    expect(readArgs({ text: '{{text}}' })).toEqual(['text']);
  });
});

describe('un test à relire est pris dans le dernier relevé, par son id', () => {
  // Le relevé de invariants/actions.test.ts : pas de test d'invariant ; `ctx` y est le sien.
  const ctx: MessageContext = { view: { ...view, invariants: [] }, out: '/u/vibecoder-out/a1', lang: 'fr', prefix: '' };
  const LIRE = action('/vibecoder:lire-invariants {{lang}} {{out}} {{ref}} {{files}}');
  // Deux tests d'invariants : le premier déjà lu, le second pas encore.
  const B1 = '3b18e512dba79e4c8300dd08aeb37f8e728b8dad';
  const B2 = 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3';
  const lus = { ...ctx, view: { ...view, invariants: [
    { id: 't0', path: 'src/x/tests/invariants/a.test.ts', blob: B1, cases: ['cas a'], lines: [1], source: '', reading: [], marks: {} },
    { id: 't1', path: 'src/x/tests/invariants/b.test.ts', blob: B2, cases: ['cas b'], lines: [1], source: '', reading: null, marks: {} },
  ] } };

  it('un test déjà lu, par son id : lui seul, relu', () => {
    // relire : le test choisi, même lu, et aucun autre
    expect(buildMessage(LIRE, { file: 't0' }, lus)).toEqual({ text: `/vibecoder:lire-invariants fr ${ctx.out} WORKTREE src/x/tests/invariants/a.test.ts@${B1}` });
  });

  it('« * » : tous les tests du relevé, lus ou non', () => {
    // tout relire : chaque test du relevé, dans son ordre
    expect(buildMessage(LIRE, { file: '*' }, lus)).toEqual({
      text: `/vibecoder:lire-invariants fr ${ctx.out} WORKTREE src/x/tests/invariants/a.test.ts@${B1} src/x/tests/invariants/b.test.ts@${B2}`,
    });
  });

  it('« * » sans test d’invariant au relevé : refusé', () => {
    // rien à relire
    expect(buildMessage(LIRE, { file: '*' }, ctx)).toEqual({ error: 'files' });
  });
});

describe('roleDefs : le catalogue tel que le rôle le lance', () => {
  const def = (id: string, step: ActionDef['step'], reads?: boolean): ActionDef =>
    ({ ...action(id), id, step, ...(reads === undefined ? {} : { reads }) });
  const defs = [def('align', 'invariants', false), def('read', 'forme', true), def('chat', null, false), def('write', 'modules')];

  it('relecteur, l\'alignement : une lecture', () => {
    expect(roleDefs(defs, 'review').find((d) => d.id === 'align')?.reads).toBe(true);
  });

  it('relecteur, une action déjà en lecture : inchangée', () => {
    expect(roleDefs(defs, 'review').find((d) => d.id === 'read')).toEqual(defs[1]);
  });

  it('relecteur, une action sans étape (un message de la conversation) : inchangée', () => {
    expect(roleDefs(defs, 'review').find((d) => d.id === 'chat')).toEqual(defs[2]);
  });

  it('relecteur, une action d\'étape sans reads (écrite à la main) : une lecture', () => {
    expect(roleDefs(defs, 'review').find((d) => d.id === 'write')?.reads).toBe(true);
  });

  it('créateur, l\'alignement : il modifie toujours la branche', () => {
    const out = roleDefs(defs, 'create');
    expect(out).toBe(defs);
    expect(out.find((d) => d.id === 'align')?.reads).toBe(false);
  });

  it('l\'ordre et le reste de chaque définition : inchangés, sans toucher à l\'entrée', () => {
    const before = structuredClone(defs);
    const out = roleDefs(defs, 'review');
    expect(out.map((d) => d.id)).toEqual(['align', 'read', 'chat', 'write']);
    expect(out.map(({ reads, ...rest }) => rest)).toEqual(before.map(({ reads, ...rest }) => rest));
    expect(defs).toEqual(before);
  });
});

// Note 0.16.0-sans-context-fork : une course d'étape est déjà une conversation neuve, son skill ne forke plus ; les 3 skills qui
// tournent dans la conversation de l'agent gardent le fork (il les isole d'une longue conversation, F-106).
describe('context: fork dans les skills livrés', () => {
  const context = (name: string) => headField(fs.readFileSync(path.join(ROOT, 'plugin', 'skills', name, 'SKILL.md'), 'utf8'), 'context');

  for (const lang of ['fr', 'en']) {
    it(`${lang} : les skills appelés par une action ownRun n'ont aucun context: fork`, () => {
      const defs = load(lang).filter(ownRun);
      const skills = [...new Set(defs.map((d) => listSkill(d.id, d.text)).filter((n): n is string => !!n))];
      expect(skills.length).toBeGreaterThan(10);
      expect(skills.filter((n) => context(n) === 'fork')).toEqual([]);
    });
  }

  it('charger-pr, nouvelle-demande, lancement (la conversation) : context: fork gardé', () => {
    for (const name of ['charger-pr', 'nouvelle-demande', 'lancement']) expect(context(name), name).toBe('fork');
  });
});
