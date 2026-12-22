import { describe, expect, it } from 'vitest';
import { askProtected, guardCommand, isProtected } from 'core/vibecoder';

const verdict = (command: string) => {
  const v = guardCommand(command);
  return v === null ? null : 'deny' in v ? 'deny' : 'ask';
};

describe('guardCommand', () => {
  it.each([
    'git push --force', 'git push -f origin feat/x', 'git push -uf origin HEAD', 'git push origin +feat/x',
    'cd /p && git -C /q push --force', 'distrobox enter dev -- git push --force', 'npm test; /usr/bin/git -c a=b push --force',
  ])('refusé : %s', (command) => expect(verdict(command)).toBe('deny'));

  it.each([
    'gh pr merge 12 --squash', 'gh release create v1', 'gh release delete v1', 'gh repo delete x',
    'git push origin --delete feat/x', 'git push origin :feat/x', 'git push -d origin v1',
  ])('à confirmer : %s', (command) => expect(verdict(command)).toBe('ask'));

  it.each([
    'git push', 'git push --force-with-lease', 'git push --force-with-lease=feat/x origin feat/x', 'git push -u origin HEAD',
    'gh pr create --title x', 'gh pr view 3', 'gh release list', 'rm -rf dist', 'npm test',
    'git commit -m "interdit git push --force"', 'git commit -F - <<\'EOF\'\ngit push --force\nEOF\n', 'grep -rn "git push --force" docs',
  ])('laissé au mode de l’agent : %s', (command) => expect(guardCommand(command)).toBeNull());
});

it('une demande dit en mots simples pourquoi, même en auto', () => {
  expect(guardCommand('gh pr merge 12 --squash')).toMatchObject({ ask: expect.stringMatching(/^Fusionner une PR .*même en auto/) });
});

describe('un fichier protégé', () => {
  it('les tests d’invariants, et eux seuls', () => {
    expect(isProtected('src/a/tests/invariants/x.test.ts')).toBe(true);
    expect(isProtected('tests/invariants/x.test.ts')).toBe(true);
    expect(isProtected('C:\\projet\\src\\a\\tests\\invariants\\x.test.ts')).toBe(true);
    expect(isProtected('src/a/tests/variants/x.test.ts')).toBe(false);
    expect(isProtected('docs/invariants.md')).toBe(false);
  });

  it('la demande nomme le fichier, et se retient par fichier', () => {
    expect(askProtected('tests/invariants/x.test.ts')).toEqual({ ask: expect.stringContaining('tests/invariants/x.test.ts'), key: 'tests/invariants/x.test.ts' });
  });
});
