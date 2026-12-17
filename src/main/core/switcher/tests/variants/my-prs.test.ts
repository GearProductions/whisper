import { describe, expect, it } from 'vitest';
import type { AgentView, MyPr, VibeReview, VibeReviews } from 'shared/bridge';
import type { GhMyPr, GhPrItem } from 'technicals/github';
import { myPrViews, prCard, prEvents, prsWaitingCount, readyOf, reviewOf } from 'core/switcher';

const item = (state: VibeReview['state']): VibeReview => ({ author: 'bob', state, body: '', at: '2026-12-02T10:00:00Z' });
const rev = (decision: VibeReviews['decision'], ...states: VibeReview['state'][]): VibeReviews => ({ decision, items: states.map(item) });
// Une PR prête par défaut : CI verte, approuvée, sans conflit, hors brouillon.
const gh = (number: number, more: Partial<GhMyPr> = {}): GhMyPr => ({
  number, title: `t${number}`, head: `feat/${number}`, draft: false, mergeable: 'MERGEABLE',
  ci: { state: 'ok', failed: [] }, reviews: rev('APPROVED', 'APPROVED'), ...more,
});
const ci = (state: 'ok' | 'ko' | 'pending') => ({ state, failed: state === 'ko' ? ['build'] : [] });
const agent = (id: string, repo: string, branch: string | null): AgentView =>
  ({ id, name: id, color: '#fff', repo, title: 'worktree', branch, step: null, activity: 'idle', detail: null, parent: null });
const page = 'https://github.com/o/r';
const view = (prs: GhMyPr[], agents: AgentView[] = [], repo = 'r', p: string | null = page) => myPrViews([{ repo, page: p, prs }], agents);
const mine = (key: string, waiting: boolean): MyPr =>
  ({ key, repo: key.split('#')[0], number: 1, title: 't', ci: 'ok', conflict: false, color: '', review: 'none', ready: waiting, waiting, agentId: null, url: null });

describe('reviewOf', () => {
  it('la décision CHANGES_REQUESTED, ou une dernière revue qui en demande sans décision : changes', () => {
    expect(reviewOf(rev('CHANGES_REQUESTED'))).toBe('changes');
    expect(reviewOf(rev(null, 'COMMENTED', 'CHANGES_REQUESTED'))).toBe('changes');
    expect(reviewOf(rev('APPROVED', 'APPROVED', 'CHANGES_REQUESTED'))).toBe('changes');
  });
  it('approuvée ; des commentaires seuls : commented ; rien : none', () => {
    expect(reviewOf(rev('APPROVED'))).toBe('approved');
    expect(reviewOf(rev(null, 'APPROVED'))).toBe('approved');
    expect(reviewOf(rev(null, 'COMMENTED'))).toBe('commented');
    expect(reviewOf(rev(null, 'COMMENT'))).toBe('commented');
    expect(reviewOf(rev(null))).toBe('none');
    expect(reviewOf(rev('REVIEW_REQUIRED'))).toBe('none');
  });
  it('une approbation et un commentaire : approuvée', () => {
    expect(reviewOf(rev(null, 'COMMENT', 'APPROVED'))).toBe('approved');
  });
});

describe('readyOf', () => {
  it('CI verte, approuvée, MERGEABLE : prête', () => {
    expect(readyOf(gh(1))).toBe(true);
  });
  it('revue non requise (aucune décision, aucun changement demandé) : prête', () => {
    expect(readyOf(gh(1, { reviews: rev(null) }))).toBe(true);
    expect(readyOf(gh(1, { reviews: rev(null, 'COMMENT') }))).toBe(true);
  });
  it('aucun check (CI en cours), CI rouge, CONFLICTING, UNKNOWN : pas prête', () => {
    expect(readyOf(gh(1, { ci: ci('pending') }))).toBe(false);
    expect(readyOf(gh(1, { ci: ci('ko') }))).toBe(false);
    expect(readyOf(gh(1, { mergeable: 'CONFLICTING' }))).toBe(false);
    expect(readyOf(gh(1, { mergeable: 'UNKNOWN' }))).toBe(false);
  });
  it('changements demandés, REVIEW_REQUIRED, en brouillon : pas prête', () => {
    expect(readyOf(gh(1, { reviews: rev('CHANGES_REQUESTED') }))).toBe(false);
    expect(readyOf(gh(1, { reviews: rev(null, 'CHANGES_REQUESTED') }))).toBe(false);
    expect(readyOf(gh(1, { reviews: rev('REVIEW_REQUIRED') }))).toBe(false);
    expect(readyOf(gh(1, { draft: true }))).toBe(false);
  });
});

describe('myPrViews', () => {
  it('t\'attend : prête ou CI rouge, sans agent sur sa branche', () => {
    const [ready, red, pending, conflict] = view([
      gh(1), gh(2, { ci: ci('ko') }), gh(3, { ci: ci('pending') }), gh(4, { mergeable: 'CONFLICTING' }),
    ]);
    expect([ready.waiting, red.waiting, pending.waiting, conflict.waiting]).toEqual([true, true, false, false]);
    expect(ready).toMatchObject({ key: 'r#1', repo: 'r', number: 1, title: 't1', ci: 'ok', review: 'approved', ready: true, agentId: null });
    expect(red).toMatchObject({ ci: 'ko', ready: false });
  });
  it('un agent du même projet sur sa branche : agentId, ne t\'attend pas', () => {
    const [v, other] = view([gh(1), gh(2)], [agent('a1', 'r', 'feat/1')]);
    expect(v).toMatchObject({ agentId: 'a1', ready: true, waiting: false });
    expect(other).toMatchObject({ agentId: null, waiting: true });
  });
  it('un agent d\'un autre projet sur une branche du même nom : rien', () => {
    const [v] = view([gh(1)], [agent('a1', 'autre', 'feat/1'), agent('a2', 'r', null)]);
    expect(v).toMatchObject({ agentId: null, waiting: true });
  });
  it('l\'adresse : <page>/pull/<n> ; sans page GitHub : null', () => {
    expect(view([gh(12)])[0].url).toBe(`${page}/pull/12`);
    expect(view([gh(12)], [], 'r', null)[0].url).toBeNull();
  });
  it('la même PR deux fois dans un projet : une seule ligne', () => {
    expect(view([gh(1), gh(1), gh(2)]).map((p) => p.key)).toEqual(['r#1', 'r#2']);
  });
  it('plusieurs projets : dans l\'ordre donné, le même numéro dans deux projets : deux lignes', () => {
    const list = myPrViews([
      { repo: 'a', page: null, prs: [gh(1)] }, { repo: 'b', page: null, prs: [gh(1)] }, { repo: 'a', page: null, prs: [gh(1)] },
    ], []);
    expect(list.map((p) => p.key)).toEqual(['a#1', 'b#1']);
  });
});

describe('prEvents', () => {
  it('une PR qui passe en attente : un passage', () => {
    expect(prEvents([mine('r#1', false)], [mine('r#1', true)], ['r']).map((p) => p.key)).toEqual(['r#1']);
  });
  it('une PR nouvelle qui attend, dans un projet connu : un passage', () => {
    expect(prEvents([], [mine('r#1', true)], ['r']).map((p) => p.key)).toEqual(['r#1']);
  });
  it('déjà en attente : aucun ; qui n\'attend pas : aucun', () => {
    expect(prEvents([mine('r#1', true)], [mine('r#1', true)], ['r'])).toEqual([]);
    expect(prEvents([mine('r#1', true)], [mine('r#1', false)], ['r'])).toEqual([]);
    expect(prEvents([], [mine('r#1', false)], ['r'])).toEqual([]);
  });
  it('un projet à sa première liste : aucun', () => {
    expect(prEvents([], [mine('r#1', true), mine('s#1', true)], ['s']).map((p) => p.key)).toEqual(['s#1']);
    expect(prEvents([], [mine('r#1', true)], [])).toEqual([]);
  });
});

describe('prsWaitingCount', () => {
  it('les PR qui t\'attendent seulement', () => {
    expect(prsWaitingCount([mine('r#1', true), mine('r#2', false), mine('r#3', true)])).toBe(2);
    expect(prsWaitingCount([])).toBe(0);
  });
});

const listed = (more: Partial<GhPrItem> = {}): GhPrItem => ({
  ...gh(7), author: 'kb', url: `${page}/pull/7`, createdAt: '2026-12-01T09:00:00Z', updatedAt: '2026-12-03T10:00:00Z', ...more,
});

describe('prCard : la carte d\'une PR de la vue des branches', () => {
  it('la branche, le brouillon et les deux dates, tels quels', () => {
    expect(prCard(listed({ draft: true }))).toEqual({
      head: 'feat/7', ci: 'ok', review: 'approved', conflict: false, draft: true,
      createdAt: '2026-12-01T09:00:00Z', updatedAt: '2026-12-03T10:00:00Z',
    });
    expect(prCard(listed({ createdAt: '', updatedAt: '' }))).toMatchObject({ createdAt: '', updatedAt: '' });
  });
  it('la CI : verte ok, rouge ko, en cours pending, aucun check none', () => {
    expect(prCard(listed()).ci).toBe('ok');
    expect(prCard(listed({ ci: ci('ko') })).ci).toBe('ko');
    expect(prCard(listed({ ci: ci('pending') })).ci).toBe('pending');
    expect(prCard(listed({ ci: ci('pending'), noCi: true })).ci).toBe('none');
  });
  it('la revue : changements demandés, approuvée, commentée, aucune', () => {
    expect(prCard(listed({ reviews: rev('CHANGES_REQUESTED') })).review).toBe('changes');
    expect(prCard(listed({ reviews: rev('APPROVED') })).review).toBe('approved');
    expect(prCard(listed({ reviews: rev(null, 'COMMENTED') })).review).toBe('commented');
    expect(prCard(listed({ reviews: rev(null) })).review).toBe('none');
  });
  it('mergeable CONFLICTING : conflit ; MERGEABLE et UNKNOWN : pas de conflit', () => {
    expect(prCard(listed({ mergeable: 'CONFLICTING' })).conflict).toBe(true);
    expect(prCard(listed({ mergeable: 'MERGEABLE' })).conflict).toBe(false);
    expect(prCard(listed({ mergeable: 'UNKNOWN' })).conflict).toBe(false);
  });
  it('rien d\'autre que la carte (ni titre, ni auteur, ni numéro)', () => {
    expect(Object.keys(prCard(listed())).sort()).toEqual(['ci', 'conflict', 'createdAt', 'draft', 'head', 'review', 'updatedAt']);
  });
});

describe('myPrViews : ce que la ligne montre (retours du 3 déc.)', () => {
  it('aucun check : ci none, jamais prête ; des checks verts : ok', () => {
    expect(view([gh(1, { ci: ci('pending'), noCi: true })])[0]).toMatchObject({ ci: 'none', ready: false });
    expect(view([gh(2)])[0]).toMatchObject({ ci: 'ok', ready: true });
  });
  it('un conflit : conflict, pas prête ; sinon pas de conflit', () => {
    expect(view([gh(1, { mergeable: 'CONFLICTING' })])[0]).toMatchObject({ conflict: true, ready: false });
    expect(view([gh(2)])[0].conflict).toBe(false);
    expect(view([gh(3, { mergeable: 'UNKNOWN' })])[0].conflict).toBe(false);
  });
  it('la couleur du projet : celle de ses robots, même sans agent sur la branche ; aucun agent du projet : vide', () => {
    expect(view([gh(1)], [{ ...agent('a1', 'r', 'main'), color: '#e57' }])[0]).toMatchObject({ color: '#e57', agentId: null });
    expect(view([gh(1)], [{ ...agent('a1', 'autre', 'main'), color: '#e57' }])[0].color).toBe('');
  });
});
