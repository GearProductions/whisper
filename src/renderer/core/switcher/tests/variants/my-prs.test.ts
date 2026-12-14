import { expect, it } from 'vitest';
import { prPick, prsWaiting } from 'core/switcher';
import type { MyPr } from 'technicals/bridge';

const pr = (o: Partial<MyPr> = {}): MyPr => ({
  key: 'gear#1', repo: 'gear', number: 1, title: 't', ci: 'ok', conflict: false, color: '', review: 'none', ready: false, waiting: false, agentId: null, url: null, ...o,
});

it.each([
  ['un agent sur sa branche → le montrer (son id), même avec une adresse', { agentId: 'a1', url: 'https://github.com/o/r/pull/1' }, { show: 'a1' }],
  ['sans agent, une adresse → l\'ouvrir (celle du principal, telle quelle)', { url: 'https://github.com/o/r/pull/1' }, { open: 'https://github.com/o/r/pull/1' }],
  ['ni agent ni adresse → rien', {}, null],
] as [string, Partial<MyPr>, unknown][])('prPick : %s', (_name, over, expected) => {
  expect(prPick(pr(over))).toEqual(expected);
});

it('prsWaiting : le nombre de PR waiting ; absent ou vide : 0', () => {
  expect(prsWaiting([pr({ waiting: true }), pr({ key: 'gear#2' }), pr({ key: 'gear#3', waiting: true })])).toBe(2);
  expect([prsWaiting(undefined), prsWaiting([])]).toEqual([0, 0]);
});
