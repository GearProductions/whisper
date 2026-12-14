// Variantes de caller : sur quel robot agit un appelant, et par quelle porte ; l'environnement d'un robot.
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { callerRobot, robotAt, robotEnv } from 'core/commands';

// Un chemin écrit à la façon de Linux, au séparateur du système (Windows : \\).
const P = (p: string) => p.split('/').join(path.sep);

const robots = [{ id: 'a1', dir: P('/p') }, { id: 'a2', dir: P('/p2') }, { id: 'a3', dir: P('/p') }];

describe('robotAt', () => {
  it('l’affiché sur ce dossier passe avant le premier', () => {
    expect(robotAt(P('/p'), robots, 'a3')).toBe('a3');
    expect(robotAt(P('/p'), robots, null)).toBe('a1');
  });
  it('l’affiché ailleurs ne compte pas : le premier du dossier', () => {
    expect(robotAt(P('/p'), robots, 'a2')).toBe('a1');
  });
  it('un sous-dossier compte', () => {
    expect(robotAt(P('/p/sous/dossier'), robots, null)).toBe('a1');
  });
  it('/p2 n’est pas sous /p', () => {
    expect(robotAt(P('/p2'), [{ id: 'a1', dir: P('/p') }], null)).toBeNull();
    expect(robotAt(P('/p2/x'), robots, null)).toBe('a2');
  });
  it('aucun robot ici : null', () => {
    expect(robotAt(P('/autre'), robots, 'a1')).toBeNull();
    expect(robotAt(P('/p'), [], null)).toBeNull();
  });
});

describe('callerRobot', () => {
  it.each<[string, string, string, string, boolean, unknown]>([
    ['screen : le robot du dossier, porte écran', 'screen', '/p2/x', 'a1', false, { robot: 'a2', door: 'screen' }],
    ['outside, réglage activé : le robot du dossier, porte agent', 'outside', '/p2', 'a1', true, { robot: 'a2', door: 'agent' }],
    ['outside, aucun robot ici : robot null', 'outside', '/autre', 'a1', true, { robot: null, door: 'agent' }],
    ['outside, réglage désactivé : null', 'outside', '/p', 'a1', false, null],
    ['un robot : lui, même si target désigne un autre robot', 'a2', '/p', 'a1', false, { robot: 'a2', door: 'agent' }],
    ['un robot retiré : null', 'a9', '/p', 'a1', true, null],
  ])('%s', (_, caller, dir, shown, outside, expected) => {
    expect(callerRobot(caller, P(dir), robots, shown, outside)).toEqual(expected);
  });
});

describe('robotEnv', () => {
  it('garde la base, ajoute les deux variables, ne modifie pas la base', () => {
    const base = { PATH: '/bin', GONE: undefined };
    const env = robotEnv(base, 4242, 'tok');
    expect(env).toEqual({ PATH: '/bin', GONE: undefined, VIBECODER_PORT: '4242', VIBECODER_TOKEN: 'tok' });
    expect(base).toEqual({ PATH: '/bin', GONE: undefined });
  });
});
