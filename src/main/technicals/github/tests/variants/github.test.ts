// Variants de gh (note 0.8.0, « Relire » et l'étape PR de « Créer ») : ce qui
// est lu de ses réponses ; un échec, ou une réponse illisible : null.
import { describe, expect, it } from 'vitest';
import { ciOf, githubReader, LIGHT_PR_FIELDS, PR_LIST_FIELDS, prItems, reviewsOf, type GhRun } from 'technicals/github';

const answering = (text: string | null): GhRun => async () => text;

// Les formes lues sur gh pr view --json statusCheckRollup : CheckRun (status COMPLETED, IN_PROGRESS, QUEUED ; conclusion
// vide tant qu'il tourne) et StatusContext (state SUCCESS, FAILURE, ERROR, PENDING, EXPECTED).
const run = (name: string, status: string, conclusion = ''): object => ({ __typename: 'CheckRun', name, status, conclusion });
const done = (name: string, conclusion: string) => run(name, 'COMPLETED', conclusion);
const ctx = (context: string, state: string): object => ({ __typename: 'StatusContext', context, state });

describe('la CI d’après statusCheckRollup', () => {
  it('tous les checks SUCCESS (CheckRun et StatusContext) : ok', () => {
    expect(ciOf([done('a', 'SUCCESS'), ctx('b', 'SUCCESS')])).toEqual({ state: 'ok', failed: [] });
  });

  it('NEUTRAL ou SKIPPED : comptent comme passés', () => {
    expect(ciOf([done('a', 'NEUTRAL'), done('b', 'SKIPPED'), done('c', 'SUCCESS')])).toEqual({ state: 'ok', failed: [] });
  });

  it('un FAILURE, CANCELLED, TIMED_OUT (ou un statut ERROR, FAILURE) : ko, son nom', () => {
    expect(ciOf([done('a', 'SUCCESS'), done('b', 'FAILURE')])).toEqual({ state: 'ko', failed: ['b'] });
    expect(ciOf([done('c', 'CANCELLED')])).toEqual({ state: 'ko', failed: ['c'] });
    expect(ciOf([done('t', 'TIMED_OUT')])).toEqual({ state: 'ko', failed: ['t'] });
    expect(ciOf([ctx('s', 'ERROR'), ctx('f', 'FAILURE')])).toEqual({ state: 'ko', failed: ['s', 'f'] });
  });

  it('un en échec et un en cours : ko', () => {
    expect(ciOf([run('a', 'IN_PROGRESS'), done('b', 'FAILURE')])).toEqual({ state: 'ko', failed: ['b'] });
  });

  it('un QUEUED ou IN_PROGRESS (un statut PENDING) : pending', () => {
    expect(ciOf([done('a', 'SUCCESS'), run('b', 'QUEUED')])).toEqual({ state: 'pending', failed: [] });
    expect(ciOf([done('a', 'SUCCESS'), run('b', 'IN_PROGRESS')])).toEqual({ state: 'pending', failed: [] });
    expect(ciOf([done('a', 'SUCCESS'), ctx('s', 'PENDING')])).toEqual({ state: 'pending', failed: [] });
  });

  it('aucun check (juste après un push, dépôt sans CI) : pending', () => {
    expect(ciOf([])).toEqual({ state: 'pending', failed: [] });
  });

  it('un rollup illisible (pas un tableau, entrées sans forme) : pending, jamais ok', () => {
    for (const r of [undefined, null, 'x', 3, {}]) expect(ciOf(r)).toEqual({ state: 'pending', failed: [] });
    expect(ciOf([null, 'x', {}])).toEqual({ state: 'pending', failed: [] });
    expect(ciOf([done('a', 'SUCCESS'), null])).toEqual({ state: 'pending', failed: [] });
  });

  it('ACTION_REQUIRED : un échec, ko', () => {
    expect(ciOf([done('a', 'ACTION_REQUIRED')])).toEqual({ state: 'ko', failed: ['a'] });
  });

  it('un check relancé : seul le plus récent compte (relancé, vert : ok ; relancé, en cours : pending ; relancé, rouge : ko)', () => {
    const at = (o: object, startedAt: string) => ({ ...o, startedAt });
    expect(ciOf([at(done('a', 'FAILURE'), '2026-01-01T10:00:00Z'), at(done('a', 'SUCCESS'), '2026-01-01T10:05:00Z')])).toEqual({ state: 'ok', failed: [] });
    expect(ciOf([at(done('a', 'SUCCESS'), '2026-01-01T10:05:00Z'), at(done('a', 'FAILURE'), '2026-01-01T10:00:00Z')])).toEqual({ state: 'ok', failed: [] });
    expect(ciOf([at(done('a', 'FAILURE'), '2026-01-01T10:00:00Z'), at(run('a', 'IN_PROGRESS'), '2026-01-01T10:05:00Z')])).toEqual({ state: 'pending', failed: [] });
    expect(ciOf([at(done('a', 'SUCCESS'), '2026-01-01T10:00:00Z'), at(done('a', 'FAILURE'), '2026-01-01T10:05:00Z')])).toEqual({ state: 'ko', failed: ['a'] });
    // un même nom dans deux workflows : deux checks
    const wf = (workflowName: string, c: object) => ({ ...c, workflowName });
    expect(ciOf([wf('w1', done('a', 'FAILURE')), wf('w2', done('a', 'SUCCESS'))])).toEqual({ state: 'ko', failed: ['a'] });
  });

  it('un échec sans nom lisible : ko quand même', () => {
    expect(ciOf([{ __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' }])).toEqual({ state: 'ko', failed: [''] });
  });
});

describe('la PR d’une branche', () => {
  const card = '"number":7,"title":"t","url":"u","state":"MERGED","baseRefName":"main","headRefName":"feat/x"';

  it('sa fiche, aux noms de pr.json (base, head), plus ses checks (ci)', async () => {
    const gh = githubReader(answering(`{${card},"statusCheckRollup":[{"__typename":"CheckRun","name":"a","status":"COMPLETED","conclusion":"SUCCESS"}]}`));
    expect(await gh.prForBranch('feat/x')).toEqual({ number: 7, title: 't', url: 'u', state: 'MERGED', base: 'main', head: 'feat/x', ci: { state: 'ok', failed: [] },
      reviews: { decision: null, items: [] } });
  });

  it('statusCheckRollup demandé dans son --json, la branche après --', async () => {
    const calls: string[][] = [];
    await githubReader(async (args) => { calls.push(args); return `{${card}}`; }).prForBranch('feat/x');
    expect(calls).toHaveLength(1);
    expect(calls[0].slice(0, 2)).toEqual(['pr', 'view']);
    expect(calls[0][calls[0].indexOf('--json') + 1].split(',')).toEqual(expect.arrayContaining(['statusCheckRollup', 'reviewDecision', 'reviews', 'comments']));
    expect(calls[0].slice(-2)).toEqual(['--', 'feat/x']);
  });

  it('headRefOid lu : headOid ; absent ou pas hexadécimal : absent', async () => {
    const oid = '0123456789abcdef0123456789abcdef01234567';
    const headOid = async (v?: unknown) => {
      const pr = (await githubReader(answering(`{${card}${v === undefined ? '' : `,"headRefOid":${JSON.stringify(v)}`}}`)).prForBranch('feat/x'))!;
      expect('headOid' in pr).toBe(pr.headOid !== undefined);   // absent : pas de clé du tout
      return pr.headOid;
    };
    expect(await headOid(oid)).toBe(oid);
    expect(await headOid()).toBeUndefined();
    for (const bad of ['', 'xyz', 'abc123 ', `${oid}\n--force`, 'ABCDEF0123', 'abc', 42, null, {}, [oid]]) expect(await headOid(bad)).toBeUndefined();
  });

  it('un seul gh pr view pour la PR, ses checks et son commit de tête', async () => {
    const calls: string[][] = [];
    await githubReader(async (args) => { calls.push(args); return `{${card}}`; }).prForBranch('feat/x');
    expect(calls).toHaveLength(1);
    expect(calls[0].slice(0, 2)).toEqual(['pr', 'view']);
    expect(calls[0][calls[0].indexOf('--json') + 1].split(',')).toEqual(expect.arrayContaining(['headRefOid', 'statusCheckRollup']));
  });

  it('sans rollup dans la réponse : ci pending, jamais ok', async () => {
    expect((await githubReader(answering(`{${card}}`)).prForBranch('feat/x'))!.ci).toEqual({ state: 'pending', failed: [] });
  });

  it('gh en échec (pas de PR, pas connecté), ou une réponse illisible : null', async () => {
    expect(await githubReader(answering(null)).prForBranch('feat/x')).toBeNull();
    expect(await githubReader(answering('pas du json')).prForBranch('feat/x')).toBeNull();
    expect(await githubReader(answering('{"number":"7"}')).prForBranch('feat/x')).toBeNull();
  });
});

// Les trois listes (note 0.16.0-interface-lecture) : les mêmes champs, lus comme mes PR par prItems.
describe('les PR ouvertes', () => {
  const item = (number: number, o: object = {}) => ({ number, title: `t${number}`, author: { login: 'bob' }, url: `https://x/pull/${number}`,
    headRefName: `feat/${number}`, isDraft: false, mergeable: 'MERGEABLE', reviewDecision: '', latestReviews: [], statusCheckRollup: [],
    createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z', ...o });
  const read = (n: number) => ({ number: n, title: `t${n}`, head: `feat/${n}`, draft: false, mergeable: 'MERGEABLE', ci: { state: 'pending', failed: [] },
    reviews: { decision: null, items: [] }, noCi: true, author: 'bob', url: `https://x/pull/${n}`, createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z' });
  const lists = (mine: unknown[], searched: unknown[], full: unknown[]): GhRun => async (args) =>
    JSON.stringify(args.includes('--author') ? mine : args.includes('--search') ? searched : full);

  it('trois gh pr list : PR_LIST_FIELDS pour les miennes et à relire, plus reviewRequests et --limit 100 pour toutes', async () => {
    const calls: string[][] = [];
    await githubReader(async (args) => { calls.push(args); return '[]'; }).openPrs();
    expect(calls).toEqual([
      ['pr', 'list', '--author', '@me', '--json', PR_LIST_FIELDS],
      ['pr', 'list', '--search', 'review-requested:@me', '--json', PR_LIST_FIELDS],
      ['pr', 'list', '--limit', '100', '--json', `${PR_LIST_FIELDS},reviewRequests`],
    ]);
  });

  it('trois listes de PR lues (prItems) : les miennes, à relire, toutes', async () => {
    const gh = githubReader(lists([item(1)], [item(2)], [item(1), item(2), item(3)]));
    expect(await gh.openPrs()).toEqual({ mine: [read(1)], review: [read(2)], all: [read(1), read(2), read(3)] });
  });

  it('à relire : aussi une PR dont la demande de relecture me nomme, que la recherche (en retard) ne voit pas encore ; une fois', async () => {
    const asked = (n: number, ...logins: object[]) => item(n, { reviewRequests: logins });
    const gh = githubReader(lists([], [item(2)], [asked(2, { login: 'moi' }), asked(3, { login: 'moi' }), asked(4, { login: 'autre' }, { name: 'équipe' })]));
    const r = await gh.openPrs('moi');
    expect(r!.review).toEqual([read(2), read(3)]);
    expect(r!.all).toEqual([read(2), read(3), read(4)]);   // reviewRequests n'est pas gardé
  });

  it('à relire : une entrée sans numéro dans la liste entière ne décale rien', async () => {
    const asked = item(3, { reviewRequests: [{ login: 'moi' }] });
    const r = await githubReader(lists([], [], [null, { title: 'x' }, asked])).openPrs('moi');
    expect(r!.review).toEqual([read(3)]);
    expect(r!.all).toEqual([read(3)]);
  });

  it('sans identifiant lisible : la recherche seule', async () => {
    const gh = githubReader(lists([], [], [item(3, { reviewRequests: [{ login: 'moi' }] })]));
    expect((await gh.openPrs())!.review).toEqual([]);
    expect((await gh.openPrs('-x'))!.review).toEqual([]);
  });

  it('une liste qui échoue avec les champs lourds est redemandée avec les légers et rendue bare ; les autres gardent leurs champs', async () => {
    const calls: string[][] = [];
    const run: GhRun = async (args) => {
      calls.push(args);
      const fields = args[args.indexOf('--json') + 1];
      if (args.includes('--limit') && fields !== LIGHT_PR_FIELDS) return null;   // la liste entière, lourde : en échec
      return JSON.stringify(args.includes('--limit') ? [{ number: 5, title: 't5', author: { login: 'bob' }, url: 'https://x/pull/5' }] : [item(1)]);
    };
    const r = await githubReader(run).openPrs();
    expect(r!.mine).toEqual([read(1)]);
    expect(r!.review).toEqual([read(1)]);
    expect(r!.all).toEqual([{ number: 5, title: 't5', head: '', draft: false, mergeable: 'UNKNOWN', ci: { state: 'pending', failed: [] },
      reviews: { decision: null, items: [] }, noCi: true, author: 'bob', url: 'https://x/pull/5', createdAt: '', updatedAt: '', bare: true }]);
    expect(calls.filter((a) => a.includes('--limit')).map((a) => a[a.indexOf('--json') + 1]))
      .toEqual([`${PR_LIST_FIELDS},reviewRequests`, LIGHT_PR_FIELDS]);
    expect(calls).toHaveLength(4);
  });

  it('une liste qui échoue aussi avec les champs légers : null', async () => {
    const run: GhRun = async (args) => (args.includes('--search') ? null : '[]');
    expect(await githubReader(run).openPrs()).toBeNull();
  });

  it('[] : aucune', async () => {
    expect(await githubReader(answering('[]')).openPrs()).toEqual({ mine: [], review: [], all: [] });
  });

  it('une liste en échec ou illisible : null (pas une liste vide)', async () => {
    expect(await githubReader(answering(null)).openPrs()).toBeNull();
    expect(await githubReader(answering('{}')).openPrs()).toBeNull();
    expect(await githubReader(async (args) => (args.includes('--search') ? null : '[]')).openPrs()).toBeNull();
  });
});

describe('une liste de PR lue par prItems', () => {
  it('une entrée sans numéro entre deux autres ne décale ni auteur, ni adresse, ni dates', () => {
    const at = (n: number) => ({ number: n, title: `t${n}`, author: { login: `a${n}` }, url: `u${n}`, createdAt: `c${n}`, updatedAt: `m${n}` });
    expect(prItems([at(1), null, { title: 'x', author: { login: 'zz' } }, at(2)]).map((p) => [p.number, p.author, p.url, p.createdAt, p.updatedAt]))
      .toEqual([[1, 'a1', 'u1', 'c1', 'm1'], [2, 'a2', 'u2', 'c2', 'm2']]);
  });

  const pr = (o: object = {}) => ({ number: 7, title: 't', author: { login: 'bob' }, url: 'u', headRefName: 'feat/x', isDraft: false, mergeable: 'MERGEABLE',
    reviewDecision: '', latestReviews: [], statusCheckRollup: [], createdAt: 'c', updatedAt: 'm', ...o });

  it('checks, revue, conflit, brouillon, branche, auteur, adresse et dates lus', () => {
    const [a, b] = prItems([
      pr({ statusCheckRollup: [done('a', 'SUCCESS'), done('b', 'FAILURE')], isDraft: true, mergeable: 'CONFLICTING', reviewDecision: 'APPROVED',
        latestReviews: [{ author: { login: 'ana' }, state: 'APPROVED', body: 'ok', submittedAt: '2026-11-27T10:00:00Z' }] }),
      pr({ number: 8, statusCheckRollup: [done('a', 'SUCCESS')] }),
    ]);
    expect(a).toEqual({ number: 7, title: 't', head: 'feat/x', draft: true, mergeable: 'CONFLICTING', ci: { state: 'ko', failed: ['b'] },
      reviews: { decision: 'APPROVED', items: [{ author: 'ana', state: 'APPROVED', body: 'ok', at: '2026-11-27T10:00:00Z' }] },
      author: 'bob', url: 'u', createdAt: 'c', updatedAt: 'm' });
    expect(b.ci).toEqual({ state: 'ok', failed: [] });
    expect('noCi' in b).toBe(false);
  });

  it('aucun check : CI en cours et noCi', () => {
    expect(prItems([pr()])[0]).toMatchObject({ ci: { state: 'pending', failed: [] }, noCi: true });
  });

  it('une entrée sans numéro entier positif : écartée ; les autres gardées, dans l’ordre', () => {
    expect(prItems([pr({ number: 3 }), pr({ number: undefined }), null, 'x', pr({ number: '4' }), pr({ number: 0 }), pr({ number: 5 })]).map((p) => p.number)).toEqual([3, 5]);
  });

  it('dates absentes ou pas des chaînes : chaîne vide', () => {
    const r = prItems([pr({ createdAt: undefined, updatedAt: undefined }), pr({ number: 8, createdAt: 42, updatedAt: null }), pr({ number: 9, createdAt: {}, updatedAt: ['x'] })]);
    expect(r.map((p) => [p.createdAt, p.updatedAt])).toEqual([['', ''], ['', ''], ['', '']]);
  });

  it('auteur, adresse, titre ou branche absents ou illisibles (pas des chaînes pour l’auteur et l’adresse) : chaînes vides', () => {
    const [a, b, c] = prItems([{ number: 1 }, pr({ number: 2, author: null, url: 3, title: undefined, headRefName: null }), pr({ number: 3, author: { login: 5 } })]);
    expect(a).toMatchObject({ author: '', url: '', title: '', head: '', draft: false, mergeable: 'UNKNOWN', createdAt: '', updatedAt: '' });
    expect(b).toMatchObject({ author: '', url: '', title: '', head: '' });
    expect(c.author).toBe('');
  });

  it('[] : aucune', () => {
    expect(prItems([])).toEqual([]);
  });
});

// Mes PR (note 0.16.0-mes-pr) : un seul gh pr list --author @me, tout lu de sa réponse.
describe('mes PR d’après gh pr list --author @me', () => {
  const pr = (o: object = {}) => ({ number: 7, title: 't', headRefName: 'feat/x', isDraft: false, mergeable: 'MERGEABLE', reviewDecision: '',
    latestReviews: [], statusCheckRollup: [], ...o });
  const listing = (...l: unknown[]) => githubReader(answering(JSON.stringify(l)));

  it('un seul appel : pr list --author @me et ses huit champs', async () => {
    const calls: string[][] = [];
    await githubReader(async (args) => { calls.push(args); return '[]'; }).myPrs();
    expect(calls).toEqual([['pr', 'list', '--author', '@me', '--json',
      'number,title,headRefName,isDraft,mergeable,reviewDecision,latestReviews,statusCheckRollup']]);
  });

  it('une PR : numéro, titre, branche de tête, sans brouillon ni conflit', async () => {
    expect(await listing(pr()).myPrs()).toEqual([{ number: 7, title: 't', head: 'feat/x', draft: false, mergeable: 'MERGEABLE',
      ci: { state: 'pending', failed: [] }, reviews: { decision: null, items: [] }, noCi: true }]);
  });

  it('aucun check : CI en cours et noCi ; un check en échec : rouge ; tous verts : ok', async () => {
    const [a, b, c] = (await listing(pr(), pr({ number: 8, statusCheckRollup: [done('a', 'SUCCESS'), done('b', 'FAILURE')] }),
      pr({ number: 9, statusCheckRollup: [done('a', 'SUCCESS')] })).myPrs())!;
    expect(a.ci).toEqual({ state: 'pending', failed: [] });
    expect([a.noCi, b.noCi, c.noCi]).toEqual([true, undefined, undefined]);   // aucun check : noCi
    expect(b.ci).toEqual({ state: 'ko', failed: ['b'] });
    expect(c.ci).toEqual({ state: 'ok', failed: [] });
  });

  it('la revue : la décision et les dernières revues lues', async () => {
    const [p] = (await listing(pr({ reviewDecision: 'CHANGES_REQUESTED', latestReviews: [
      { author: { login: 'bob' }, state: 'CHANGES_REQUESTED', body: 'Renomme x', submittedAt: '2026-11-27T10:00:00Z' }] })).myPrs())!;
    expect(p.reviews).toEqual({ decision: 'CHANGES_REQUESTED', items: [{ author: 'bob', state: 'CHANGES_REQUESTED', body: 'Renomme x', at: '2026-11-27T10:00:00Z' }] });
  });

  it('mergeable CONFLICTING gardé ; absent ou autre : UNKNOWN', async () => {
    const r = (await listing(pr({ mergeable: 'CONFLICTING' }), pr({ number: 8, mergeable: 'UNKNOWN' }), pr({ number: 9, mergeable: 'BIZARRE' }),
      pr({ number: 10, mergeable: undefined }), pr({ number: 11, mergeable: 3 })).myPrs())!;
    expect(r.map((p) => p.mergeable)).toEqual(['CONFLICTING', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN', 'UNKNOWN']);
  });

  it('isDraft vrai : en brouillon ; autre chose que vrai : non', async () => {
    const r = (await listing(pr({ isDraft: true }), pr({ number: 8, isDraft: 'true' }), pr({ number: 9, isDraft: undefined })).myPrs())!;
    expect(r.map((p) => p.draft)).toEqual([true, false, false]);
  });

  it('une entrée sans numéro : écartée ; les autres gardées, dans l’ordre', async () => {
    const r = (await listing(pr({ number: 3 }), pr({ number: undefined }), null, 'x', pr({ number: '4' }), pr({ number: 0 }), pr({ number: 5 })).myPrs())!;
    expect(r.map((p) => p.number)).toEqual([3, 5]);
  });

  it('une PR sans titre ni branche lisibles : chaînes vides', async () => {
    const [p] = (await listing({ number: 1 }).myPrs())!;
    expect(p).toMatchObject({ title: '', head: '', draft: false, mergeable: 'UNKNOWN' });
  });

  it('[] : aucune ; gh en échec, une sortie illisible ou pas une liste : null', async () => {
    expect(await githubReader(answering('[]')).myPrs()).toEqual([]);
    expect(await githubReader(answering(null)).myPrs()).toBeNull();
    expect(await githubReader(answering('pas du json')).myPrs()).toBeNull();
    expect(await githubReader(answering('{}')).myPrs()).toBeNull();
    expect(await githubReader(answering('null')).myPrs()).toBeNull();
  });
});

// Les issues ouvertes (note 0.16.0-a-faire-issues-github) : un seul gh issue list, tout lu de sa réponse.
describe('les issues ouvertes d’après gh issue list', () => {
  const listing = (...l: unknown[]) => githubReader(answering(JSON.stringify(l)));

  it('un seul appel : issue list --limit 100 --json number,title,body', async () => {
    const calls: string[][] = [];
    await githubReader(async (args) => { calls.push(args); return '[]'; }).openIssues();
    expect(calls).toEqual([['issue', 'list', '--limit', '100', '--json', 'number,title,body']]);
  });

  it('numéro, titre et texte lus, dans l’ordre reçu', async () => {
    expect(await listing({ number: 9, title: 'b', body: '- [ ] #3' }, { number: 3, title: 'a', body: '' }).openIssues())
      .toEqual([{ number: 9, title: 'b', body: '- [ ] #3' }, { number: 3, title: 'a', body: '' }]);
  });

  it('une entrée sans numéro entier positif : écartée ; les autres gardées, dans l’ordre', async () => {
    const i = (number: unknown) => ({ number, title: 't', body: 'b' });
    const r = (await listing(i(3), i(undefined), null, 'x', i('4'), i(0), i(-1), i(1.5), i(5)).openIssues())!;
    expect(r.map((x) => x.number)).toEqual([3, 5]);
  });

  it('titre ou texte absents ou pas des chaînes : chaîne vide ou chaîne ; un texte null (issue sans texte) : vide', async () => {
    expect(await listing({ number: 1 }, { number: 2, title: 'x', body: null }).openIssues())
      .toEqual([{ number: 1, title: '', body: '' }, { number: 2, title: 'x', body: '' }]);
  });

  it('[] : aucune ; gh en échec, une sortie illisible ou pas une liste : null', async () => {
    expect(await githubReader(answering('[]')).openIssues()).toEqual([]);
    expect(await githubReader(answering(null)).openIssues()).toBeNull();
    expect(await githubReader(answering('pas du json')).openIssues()).toBeNull();
    expect(await githubReader(answering('{}')).openIssues()).toBeNull();
    expect(await githubReader(answering('null')).openIssues()).toBeNull();
  });
});

describe('l’état d’une PR', () => {
  it('OPEN, CLOSED, MERGED ; autre chose : null', async () => {
    expect(await githubReader(answering('{"state":"MERGED"}')).prState(7)).toBe('MERGED');
    expect(await githubReader(answering('{"state":"DRAFT"}')).prState(7)).toBeNull();
  });
});

describe('l’identifiant de l’utilisateur', () => {
  it('la ligne de gh api user, sans son saut de ligne', async () => {
    expect(await githubReader(answering('Reykugo-Gear\n')).login()).toBe('Reykugo-Gear');
  });

  it('gh en échec, ou autre chose qu’un identifiant : null', async () => {
    expect(await githubReader(answering(null)).login()).toBeNull();
    expect(await githubReader(answering('')).login()).toBeNull();
    expect(await githubReader(answering('-x')).login()).toBeNull();
    expect(await githubReader(answering('a b')).login()).toBeNull();
  });
});

describe('les personnes d’une PR', () => {
  it('l’auteur et les assignés ; un login douteux est écarté', async () => {
    const calls: string[][] = [];
    const gh = githubReader(async (args) => {
      calls.push(args);
      return JSON.stringify({
        author: { login: 'bob' }, assignees: [{ login: 'kb' }, { login: '-x' }],
      });
    });
    expect(await gh.prPeople(7)).toEqual({ author: 'bob', assignees: ['kb'] });
    expect(calls).toEqual([['pr', 'view', '--json', 'author,assignees', '--', '7']]);
  });

  it('un numéro qui n’est pas un entier positif : null, sans lancer gh', async () => {
    let ran = 0;
    const gh = githubReader(async () => { ran++; return '{}'; });
    for (const n of [0, -1, 1.5, '7', null, undefined]) expect(await gh.prPeople(n)).toBeNull();
    expect(ran).toBe(0);
  });

  it('gh en échec, ou une réponse illisible : null', async () => {
    expect(await githubReader(answering(null)).prPeople(7)).toBeNull();
    expect(await githubReader(answering('pas du json')).prPeople(7)).toBeNull();
    expect(await githubReader(answering('null')).prPeople(7)).toBeNull();
  });
});

// La revue reçue (demandé le 27 novembre 2026) : la décision de GitHub, les revues et les commentaires de la PR, lus par le même
// gh pr view que la PR de la branche ; les commentaires dans le code ne sont pas dans cette lecture (gh api : hors liste, I-39).
describe('la revue reçue d’après gh pr view', () => {
  const review = (login: string, state: string, body: string, at: string) => ({ author: { login }, state, body, submittedAt: at });
  const comment = (login: string, body: string, at: string) => ({ author: { login }, body, createdAt: at });

  it('la décision, puis les revues et les commentaires, du plus ancien au plus récent', () => {
    expect(reviewsOf({
      reviewDecision: 'CHANGES_REQUESTED',
      reviews: [review('bob', 'CHANGES_REQUESTED', 'Renomme x', '2026-11-27T10:00:00Z'), review('ana', 'APPROVED', '', '2026-11-27T12:00:00Z')],
      comments: [comment('bob', 'Et le test ?', '2026-11-27T11:00:00Z')],
    })).toEqual({
      decision: 'CHANGES_REQUESTED',
      items: [
        { author: 'bob', state: 'CHANGES_REQUESTED', body: 'Renomme x', at: '2026-11-27T10:00:00Z' },
        { author: 'bob', state: 'COMMENT', body: 'Et le test ?', at: '2026-11-27T11:00:00Z' },
        { author: 'ana', state: 'APPROVED', body: '', at: '2026-11-27T12:00:00Z' },
      ],
    });
  });

  it('une revue en brouillon (PENDING), une revue commentée sans texte (ses commentaires sont dans le code) : écartée ; gardée', () => {
    const r = reviewsOf({ reviews: [review('bob', 'PENDING', 'brouillon', '2026-11-27T10:00:00Z'), review('ana', 'COMMENTED', '', '2026-11-27T11:00:00Z')] });
    expect(r.items).toEqual([{ author: 'ana', state: 'COMMENTED', body: '', at: '2026-11-27T11:00:00Z' }]);
  });

  it('une décision inconnue ou absente : null ; des listes illisibles : vides ; un login hors forme : vide', () => {
    expect(reviewsOf({ reviewDecision: 'BIZARRE', reviews: 'x', comments: null })).toEqual({ decision: null, items: [] });
    expect(reviewsOf(null)).toEqual({ decision: null, items: [] });
    expect(reviewsOf({ comments: [comment('a b', 'x', '2026-11-27T10:00:00Z')] }).items[0].author).toBe('');
  });

  it('bornée : 50 entrées au plus (les plus récentes), 4 000 caractères par texte', () => {
    const many = Array.from({ length: 60 }, (_, i) => comment('bob', `c${i}`, `2026-11-27T10:${String(i).padStart(2, '0')}:00Z`));
    const r = reviewsOf({ comments: many });
    expect(r.items).toHaveLength(50);
    expect(r.items[0].body).toBe('c10');
    expect(reviewsOf({ comments: [comment('bob', 'x'.repeat(5000), '2026-11-27T10:00:00Z')] }).items[0].body).toHaveLength(4000);
  });

  it('prForBranch : la revue reçue sur la fiche (reviews)', async () => {
    const card = '"number":7,"title":"t","url":"u","state":"OPEN","baseRefName":"main","headRefName":"feat/x"';
    const gh = githubReader(async () => `{${card},"reviewDecision":"APPROVED","reviews":[{"author":{"login":"ana"},"state":"APPROVED","body":"ok","submittedAt":"2026-11-27T10:00:00Z"}]}`);
    expect((await gh.prForBranch('feat/x'))!.reviews).toEqual({ decision: 'APPROVED', items: [{ author: 'ana', state: 'APPROVED', body: 'ok', at: '2026-11-27T10:00:00Z' }] });
  });
});
