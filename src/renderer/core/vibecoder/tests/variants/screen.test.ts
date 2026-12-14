import { describe, expect, it } from 'vitest';
import { convWidth, runningRuns } from 'core/vibecoder';
import type { VibeRun } from 'technicals/bridge';

describe('convWidth', () => {
  it.each([
    ['dans les bornes : telle quelle, arrondie', 420.4, 1280, 420],
    ['300 px au moins', 120, 1280, 300],
    ['300 px au moins, négative', -50, 1280, 300],
    ['60 % de l\'écran au plus', 1000, 1280, 768],
    ['écran trop étroit pour les deux bornes : 300 px', 400, 400, 300],
  ])('%s', (_name, width, screen, want) => {
    expect(convWidth(width, screen)).toBe(want);
  });
});

describe('runningRuns', () => {
  const run = (id: string, state: VibeRun['state']): VibeRun =>
    ({ id, label: id, who: 'sonnet', state, since: 0, end: null, reply: '', permission: null });

  it('en cours et en attente d\'autorisation, dans l\'ordre reçu ; ni arrêtées, ni finies', () => {
    const runs = [run('a', 'done'), run('b', 'asking'), run('c', 'stopped'), run('d', 'running'),
      run('e', 'failed'), run('f', 'kept'), run('g', 'undone')];
    expect(runningRuns(runs).map((r) => r.id)).toEqual(['b', 'd']);
  });

  it('aucune : vide', () => {
    expect(runningRuns([])).toEqual([]);
  });
});
