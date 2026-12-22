import { describe, expect, it } from 'vitest';
import { lastShown, nextWaiting, recent, shortcut } from 'core/switcher';
import type { AgentActivity, AgentView } from 'technicals/bridge';

const key = (k: string, ctrl = true, shift = false) => shortcut({ key: k, ctrl, shift });

describe('shortcut', () => {
  it('Ctrl+K, Ctrl+Tab, Ctrl+N, Ctrl+Maj+B (b ou B)', () => {
    expect([key('k'), key('K'), key('Tab'), key('n'), key('b', true, true), key('B', true, true)])
      .toEqual(['palette', 'palette', 'last', 'new-agent', 'branches', 'branches']);
  });
  it('Ctrl+J (j ou J) : next-waiting ; Ctrl+Maj+J, J seul : rien', () => {
    expect([key('j'), key('J')]).toEqual(['next-waiting', 'next-waiting']);
    expect([key('j', true, true), key('j', false)]).toEqual([null, null]);
  });
  it('Ctrl+B : les espaces', () => { expect(key('b')).toBe('spaces'); });
  it('sans Ctrl, ou une autre combinaison : rien', () => {
    expect([key('k', false), key('b', false), key('k', true, true), key('Tab', true, true), key('x')]).toEqual([null, null, null, null, null]);
  });
});

describe('recent / lastShown', () => {
  it('l\'affiché passe en tête, sans doublon, au plus 10', () => {
    expect(recent(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b']);
    const long = Array.from({ length: 12 }, (_, i) => `x${i}`);
    expect(recent(long, 'new')).toHaveLength(10);
  });
  it('Ctrl+Tab : le premier autre que l\'affiché, ou null', () => {
    expect(lastShown(['c', 'a', 'b'], 'c')).toBe('a');
    expect(lastShown(['a'], 'a')).toBeNull();
    expect(lastShown([], null)).toBeNull();
  });
});

const bar = (spec: string): AgentView[] => spec.split(' ').map((s) => {
  const [id, activity = 'idle'] = s.split(':');
  return { id, name: id, color: '#fff', repo: 'gear', title: 'main', branch: null, step: null, activity: activity as AgentActivity, wait: null, detail: null, parent: null };
});

describe('nextWaiting : Ctrl+J', () => {
  it('le suivant qui attend après l\'affiché, dans l\'ordre de la barre (il saute ceux qui n\'attendent pas)', () => {
    expect(nextWaiting(bar('a b:waiting c:working d:waiting e'), 'a')).toBe('b');
    expect(nextWaiting(bar('a b:waiting c:working d:waiting e'), 'b')).toBe('d');
  });
  it('seul « waiting » compte : ni working, ni idle', () => {
    const others = ['working', 'idle'].map((a) => `x${a}:${a}`).join(' ');
    expect(nextWaiting(bar(`a ${others}`), 'a')).toBeNull();
  });
  it('en boucle : après le dernier, le premier', () => {
    expect(nextWaiting(bar('a:waiting b c:waiting d'), 'd')).toBe('a');
    expect(nextWaiting(bar('a:waiting b c:waiting d'), 'c')).toBe('a');
  });
  it('l\'affiché seul à attendre : lui ; aucun : null', () => {
    expect(nextWaiting(bar('a b:waiting c'), 'b')).toBe('b');
    expect(nextWaiting(bar('a b c'), 'b')).toBeNull();
    expect(nextWaiting([], 'a')).toBeNull();
    expect(nextWaiting([], null)).toBeNull();
  });
  it('rien d\'affiché (ou un affiché hors de la barre) : le premier qui attend', () => {
    expect(nextWaiting(bar('a b:waiting c:waiting'), null)).toBe('b');
    expect(nextWaiting(bar('a b:waiting c:waiting'), 'zz')).toBe('b');
  });
});
