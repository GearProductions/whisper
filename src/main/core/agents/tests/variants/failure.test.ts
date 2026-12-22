// Pourquoi un tour a échoué : la limite d'usage et son heure, ce qu'en dit Claude Code, la conversation effacée.
import { expect, it } from 'vitest';
import { failureText, isLost, limitOf } from '../../failure';

const now = new Date(2026, 11, 22, 10, 0).getTime();
const seconds = (...d: [number, number, number]) => new Date(2026, 11, ...d).getTime() / 1000;

it('la limite d\'usage : atteinte seulement si Claude refuse, sans dépassement permis', () => {
  expect(limitOf({ status: 'rejected', resetsAt: 12 } as never)).toEqual({ until: 12000 });
  expect(limitOf({ status: 'rejected' } as never)).toEqual({ until: null });
  expect(limitOf({ status: 'rejected', resetsAt: 12, overageStatus: 'allowed' } as never)).toBeNull();
  expect(limitOf({ status: 'allowed_warning', resetsAt: 12 } as never)).toBeNull();
  expect(limitOf(undefined)).toBeNull();
});

it('l\'heure à laquelle elle se libère, avec le jour quand ce n\'est pas aujourd\'hui', () => {
  expect(failureText('x', '', limitOf({ status: 'rejected', resetsAt: seconds(22, 14, 30) } as never), now)).toBe('Limite d\'usage atteinte : elle se libère à 14:30.');
  expect(failureText('x', '', limitOf({ status: 'rejected', resetsAt: seconds(28, 9, 0) } as never), now)).toBe('Limite d\'usage atteinte : elle se libère lundi à 09:00.');
  expect(failureText('x', '', { until: null }, now)).toBe('Limite d\'usage atteinte.');
});

it('sinon l\'échec en clair, puis ce qu\'en dit Claude Code ; interrompu reste court', () => {
  expect(failureText('error_max_turns', '', null, now)).toBe('L\'agent s\'est arrêté : trop d\'étapes.');
  expect(failureText('error_during_execution', 'API 529', null, now)).toBe('L\'agent a rencontré une erreur pendant l\'exécution.\nAPI 529');
  expect(failureText('', '', null, now)).toContain('erreur inconnue');
  expect(failureText('interrupted', 'aborted', null, now)).toBe('Interrompu.');
});

it('une conversation que Claude Code a effacée se reconnaît', () => {
  expect(isLost('No conversation found with session ID: 12')).toBe(true);
  expect(isLost('API 529')).toBe(false);
});
